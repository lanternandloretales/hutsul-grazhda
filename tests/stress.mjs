import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { launchGameBrowser } from './headless.mjs'

const server = await (await createServer({ server: { host:'127.0.0.1', port:5199, hmr:false } })).listen()
let browser
try {
  browser = await launchGameBrowser()
  for (const [width,height] of [[844,390],[2560,1080]]) {
    const page = await browser.newPage({ viewport:{width,height}, hasTouch: width===844, isMobile:width===844 })
    const cdp = await page.context().newCDPSession(page)
    const errors = []
    page.on('pageerror',e=>{if(!errors.length)console.error(e);errors.push(e.message)})
    page.on('console',m=>{ if (m.type()==='error') errors.push(m.text()) })
    page.setDefaultTimeout(60000)
    const loc = selector => page.locator(selector)
    const click = selector => loc(selector).click()
    await page.goto(server.resolvedUrls.local[0])
    const save = await page.evaluate(async () => {
      const {Scene} = await import('/src/render/scene.ts')
      const {newGame} = await import('/src/core/state.ts')
      const {hire} = await import('/src/systems/dynasty.ts')
      const {inviteMerchant,departForFair} = await import('/src/systems/market.ts')
      const {dateHours} = await import('/src/core/calendar.ts')
      const render = Scene.prototype.render
      Scene.prototype.render = function(...args) {
        const frame = render.apply(this,args)
        window.view = this
        window.preview = args[6]
        window.farm = args[0]
        return frame
      }
      const s = newGame('Лук’ян')
      s.speed = 0
      s.hours = dateHours(1845,12,9)+12
      s.guest.phase = 'done'
      s.camp = 'packed'
      s.plots.cabin.stage='fortress'
      s.houseLevel=2
      s.plots.garden={stage:'sown',readyAt:s.hours-1}
      Object.assign(s.buildings,{gate:3,haystack:1,stable:3,coop:1,kennel:1,cellar:2,komora:1,woodshed:1})
      Object.assign(s.livestock,{buySheep:1,buyHen:1,buyRooster:1,buyDog:1,adoptCat:1})
      Object.assign(s.furnishings,{table:2,bed:2,loom:1,loomDeployed:true,wheel:1,chest:2,cradle:1})
      Object.assign(s.elder,{introduced:true,endorsed:true,home:'resident',farewellAt:s.hours+720})
      s.cat = { name:'Мурко', choice:'guard' }
      s.family.spouse='Марічка'
      s.family.spouseType='carpathian'
      s.stoveHours=8
      s.money=346.75
      s.honor=172
      for (const key of Object.keys(s.stock)) s.stock[key]=15
      s.stock.hay=82
      hire(s,'shepherd','wool')
      inviteMerchant(s)
      departForFair(s,'hero')
      s.hours+=24
      return s
    })
    await click('[data-begin]')
    await click('[data-random-name]')
    await click('[data-names] button[type=submit]')
    const load = async s => {
      await loc('[data-import-file]').setInputFiles({name:'farm.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(s))})
      await page.waitForFunction(name=>window.farm?.hero.name===name && window.view.nodes.get('cabin').hasImage,s.hero.name)
    }
    async function check(label) {
      assert.ok(await loc('.holdings').evaluate(el=>{
        if (el.textContent.includes('aria-') || [...el.querySelectorAll('button.holding')].filter(b=>b.getClientRects().length).length!==6 || !el.querySelector('[data-reserves]')) return false
        el.scrollLeft=el.scrollWidth
        const accessible = el.lastElementChild.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1
        el.scrollLeft=0
        return accessible
      }))
      const faults = await page.evaluate(()=>{
        const bad = []
        for (const el of document.querySelectorAll('.hud-top,.hud-bottom,.work-panel,.holdings,button,select,summary')) {
          const r = el.getBoundingClientRect()
          if (!r.width || !r.height) continue
          if (el.matches('button,select,summary')) {
            const compact = innerWidth <= 920 || innerHeight <= 520
            const min = el.closest('.hud-top') ? 30 : el.closest('.menus') ? (compact ? 36 : 40) : el.closest('.hero-card') ? 36 : 44
            if (r.width<min-.01 || r.height<min-.01) bad.push([el.outerHTML.slice(0,60),r.width,r.height])
          } else if (r.left<0 || r.top<0 || r.right>innerWidth+1 || r.bottom>innerHeight+1 || el.scrollWidth>el.clientWidth+1 && !el.matches('.holdings')) {
            bad.push([el.className,r.toJSON(),el.scrollWidth])
          }
        }
        const panel = document.querySelector('[data-panel]')
        panel.scrollTop=panel.scrollHeight
        if (panel.scrollHeight-panel.clientHeight-panel.scrollTop>2) bad.push('scroll')
        panel.scrollTop=0
        return bad
      })
      if (faults.length) console.log(width,label,JSON.stringify(faults.slice(0,8)))
      errors.push(...faults)
      await page.screenshot({path:'node_modules/'+width+'-'+label+'.jpg'})
    }
    await load(save)
    await click('[data-menu=travel]')
    await click('[data-fair]')
    await loc('[data-deal]').first().waitFor()
    await check('fair')
    await loc('[data-buy-animal=buyCow]').click({trial:true})
    delete save.market.trip
    save.hero.name='Михайло'
    await load(save)
    await click('[data-menu=store]')
    await check('store')
    await click('[data-panel] [data-close]')
    await click('[data-menu=build]')
    await click('.plan-art[data-site=cabin]')
    await loc('[data-inside]').waitFor()
    await page.waitForTimeout(800)
    await check('yard')
    await click('[data-inside]')
    await page.waitForFunction(()=>['shell','elder','spouse','loom','table','stove','provisions','cat_sleep'].every(id=>window.view.room.pieces.get(id)?.visible))
    await check('room')
    assert.ok(await page.evaluate(()=>{
      const room=window.view.room
      const {x,y,width,height}=room.pieces.get('shell').getBounds()
      return x>=0 && x+width<=innerWidth && y>=document.querySelector('.hud-top').getBoundingClientRect().bottom &&
        y+height<=document.querySelector('.hud-bottom').getBoundingClientRect().top && !!document.querySelector('.worker:not([hidden])')
    }), 'room bounds and worker')
    await page.evaluate(()=>{
      window.farm.dynasty.spouse.job={target:'loom',action:'weave',duty:'textiles',progress:.25}
    })
    await page.waitForFunction(()=>window.view.room.pieces.get('loom').texture === window.view.library.textures.get('loom_weaving') && window.view.library.textures.has('loom_weaving'))
    await page.evaluate(()=>delete window.farm.dynasty.spouse.job)
    await click('[data-menu=home]')
    const states = [[0,0,'tilled',0,'haystack_base','drovitnia_empty','garden_empty'],
      [40,2,'sown',1,'haystack_half','drovitnia_empty','garden_plot'],
      [82,15,'sown',-1,'haystack','drovitnia','garden_ripe']]
    for (const row of states) {
      await page.evaluate(([hay,wood,stage,offset])=>{
        const s=window.farm
        Object.assign(s.stock,{hay,wood})
        s.plots.garden={stage,readyAt:s.hours+offset}
      },row)
      await page.waitForFunction(keys=>['haystack','woodshed','garden'].every((id,i)=>window.view.nodes.get(id).previous===keys[i]),row.slice(4))
    }
    console.log(width,'layout checked')
    if (!process.env.LAYOUT_ONLY) {
      async function cycle(i) {
        await page.evaluate(i=>{
          window.preview.season = ['Зима','Весна','Літо','Осінь'][i%4]
          window.preview.time = ['night','morning','day','evening'][i%4]
        },i)
        // Let the destination season render outdoors as well as indoors.
        // Otherwise a seasonal sprite may be requested for the first time after warm-up.
        await page.waitForFunction(()=>view.season===preview.season && view.slope.loading===false && !view.library.loading && !view.library.queue.length)
        await page.evaluate(()=>{
          document.querySelector('[data-menu=home]').click()
        })
        await page.waitForFunction(()=>view.room.root.visible && !view.library.loading && !view.library.queue.length)
        await page.evaluate(()=>document.querySelector('[data-menu=home]').click())
        await page.waitForFunction(()=>window.view.world.visible && window.view.nodes.get('cabin').hasImage)
        await page.waitForFunction(()=>window.view.nodes.get('sheep').root.visible === (window.preview.season !== 'Зима'))
      }
      async function sample() {
        // Compare the same settled state. An immediate 25-frame sample after
        // a season bake also measures shader warm-up and the GPU upload.
        await page.waitForFunction(()=>!view.library.loading && !view.library.queue.length && !view.slope.loading)
        await page.waitForTimeout(1000)
        await cdp.send('HeapProfiler.collectGarbage')
        // Let pending texture disposal and animation callbacks finish before
        // counting browser objects. Also compare actual live DOM listeners by type.
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
        await cdp.send('HeapProfiler.collectGarbage')
        const {usedSize} = await cdp.send('Runtime.getHeapUsage')
        const {jsEventListeners} = await cdp.send('Memory.getDOMCounters')
        const {result} = await cdp.send('Runtime.evaluate',{expression:
          '[window,document,document.querySelector("canvas"),document.querySelector("#app")].map(e=>getEventListeners(e).pointerdown?.length||0)',includeCommandLineAPI:true,returnByValue:true})
        const listeners = await cdp.send('Runtime.evaluate', {
          expression: `[window,document,...document.querySelectorAll('*')].reduce((counts, node) => {
            for (const [event, list] of Object.entries(getEventListeners(node))) {
              const key = (node.nodeName || 'window') + '/' + event
              counts[key] = (counts[key] || 0) + list.length
            }
            return counts
          }, {})`,
          includeCommandLineAPI:true,returnByValue:true
        })
        assert.ok(listeners.result.value, 'live DOM listener inventory')
        const counts = await page.evaluate(async ()=>{
          const v = window.view
          const stamps = []
          for(let i=0;i<122;i++) stamps.push(await new Promise(requestAnimationFrame))
          const intervals = stamps.slice(1).map((t,i)=>t-stamps[i]).sort((a,b)=>a-b)
          return {ticker:v.app.ticker.count,taps:v.app.stage.listenerCount('pointertap'),world:v.world.listenerCount('pointertap'),
            keys:[...v.library.textures.keys()].sort(), pieces:v.room.pieces.size, nodes:v.nodes.size,textures:v.library.textures.size, fps:Math.round(10000/intervals[60])/10}
        })
        return {...counts, live:listeners.result.value, pointerdown:result.value, listeners:jsEventListeners,heapMiB:Math.round(usedSize/104857.6)/10}
      }
      for (let i=1;i<=4;i++) await cycle(i)
      const {keys:initialKeys,live:initialListeners,...before}=await sample()
      console.log(width,'warm',before)
      for (let i=1;i<=30;i++) {
        await cycle(i)
        if (i%10===0) console.log(width,'cycles',i)
      }
      await page.evaluate(()=>{window.preview.season='Зима'; window.preview.time='night'})
      await page.waitForFunction(()=>window.view.season==='Зима' && window.view.slope.loading===false)
      const {keys:finalKeys,live:finalListeners,...after}=await sample()
      console.log(width,'after',after)
      assert.deepEqual(finalListeners,initialListeners,'live listeners changed after warm-up')
      assert.deepEqual(finalKeys,initialKeys,'sprite cache changed after warm-up')
      for (const key of ['pointerdown','ticker','taps','world','pieces','nodes','textures']) assert.deepEqual(after[key],before[key],key)
      assert.ok(after.heapMiB < before.heapMiB+8 && after.listeners<=before.listeners+4)
      assert.ok(after.fps>=before.fps*.7,'sustained FPS loss')
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
