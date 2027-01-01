import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { launchGameBrowser } from './headless.mjs'

mkdirSync('node_modules/release10',{recursive:true})
const server = await (await createServer({ server:{ host:'127.0.0.1', port:5198, hmr:false }, plugins:[{
  name:'telegram-fixtures', enforce:'pre',
  transform(src,id) {
    if (id.endsWith('/src/main.ts')) return src.replace('if (!clock.paused) view.app.start()',`
      Object.assign(window,{hud,view,loop,clock,replace,newGame,state:()=>state,autosave})
      if (!clock.paused) view.app.start()`)
  },
}]})).listen()
const browser = await launchGameBrowser()
const errors = []
try {
  const page = await browser.newPage({viewport:{width:393,height:660},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(30000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.addInitScript(()=>{
    const events = {}, calls = []
    const emit = name => events[name]?.forEach(fn=>fn())
    const app = {
      initData:'test', safeAreaInset:{top:44,bottom:34,left:0,right:0}, contentSafeAreaInset:{top:46,bottom:16,left:0,right:0},
      viewportStableHeight:660, onEvent(name,fn){ (events[name]??=[]).push(fn) },
      BackButton:{show(){app.back=true},hide(){app.back=false},onClick(fn){app.backClick=fn}},
      DeviceStorage:{
        getItem(key,cb){setTimeout(()=>cb(null,sessionStorage.getItem(key)),5)},
        setItem(key,value,cb){sessionStorage.setItem(key,value);cb(null,true)},
      },
      ready(){ calls.push('ready') }, expand(){ calls.push('expand') },
      disableVerticalSwipes(){calls.push('disable')}, enableClosingConfirmation(){calls.push('confirm')},
      requestFullscreen(){app.isFullscreen=true;emit('fullscreenChanged')},
      exitFullscreen(){app.isFullscreen=false;emit('fullscreenChanged')},
      openTelegramLink(link){ app.shared=link },
      HapticFeedback:{impactOccurred(){calls.push('impact')}},
    }
    Object.assign(window,{Telegram:{WebApp:app},tg:app,emit,calls})
  })
  const shot = async name=>{
    await page.waitForFunction(()=>[...document.querySelectorAll('img[data-art]')].every(i=>!i.getClientRects().length || i.naturalWidth))
    await page.screenshot({path:'node_modules/release10/telegram-'+name+'.jpg',quality:94})
  }
  const tap = selector => page.locator(selector).tap()
  const back = async () => {
    await page.waitForFunction(()=>tg.back)
    await page.evaluate(()=>tg.backClick())
    await page.waitForTimeout(150)
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(()=>window.view)
  assert.deepEqual(await page.evaluate(()=>calls),['ready','expand','disable','confirm'])
  await page.evaluate(()=>{
    const s = newGame('Олекса')
    s.elder.introduced = s.elder.endorsed = true
    s.speed = 0
    s.hours = 170*24+10
    s.camp = 'packed'
    s.plots.cabin.stage='roof'
    s.buildings.well=1
    s.furnishings.table=1
    s.stoveHours=8
    s.hero.needs.health=40
    Object.assign(s.plots.garden,{stage:'sown',crop:'potato',readyAt:20})
    Object.assign(s.stock,{bread:2,cheese:1,herbs:3,water:3,honey:1,tent:1})
    s.chronicle.push({at:86*24,text:'Під стріхою висохла перша в’язка чебрецю. Дід відніс її сусідам.'})
    s.guest.phase='waiting'
    replace(s)
  })
  await page.waitForFunction(()=>view.season==='Осінь' && !view.library.loading && !view.library.queue.length)
  const top = async()=> (await page.locator('.hud-top').boundingBox()).y
  assert.ok(await top()>=90)
  const dock = await page.locator('.hud-bottom').boundingBox()
  await shot('safe')
  assert.ok(dock.y+dock.height<=610,JSON.stringify(dock))
  await page.evaluate(()=>{tg.contentSafeAreaInset.top=65;emit('contentSafeAreaChanged')})
  assert.ok(await top()>=109)
  await page.evaluate(()=>{tg.contentSafeAreaInset.top=46;emit('viewportChanged')})
  await tap('[data-menu=store]')
  assert.match(await page.locator('[data-panel]').innerText(),/Готовність до зими/)
  await back()
  assert.ok(await page.locator('[data-panel]').isHidden())
  await tap('[data-menu=home]')
  await page.waitForFunction(()=>view.room.root.visible)
  await back()
  await page.waitForFunction(()=>!view.room.root.visible)
  await tap('[data-menu=store]')
  await page.goBack()
  await page.waitForFunction(()=>document.querySelector('[data-panel]').hidden)
  await tap('[data-menu=settings]')
  await tap('[data-fullscreen]')
  assert.ok(await page.evaluate(()=>tg.isFullscreen))
  await tap('[data-fullscreen]')
  await page.evaluate(async()=>{(await import('/src/platform/telegram.ts')).pulse(state().settings.vibration)})
  await tap('[data-vibration]')
  await page.evaluate(async()=>{(await import('/src/platform/telegram.ts')).pulse(state().settings.vibration)})
  assert.equal(await page.evaluate(()=>calls.filter(c=>c==='impact').length),1)
  await back()
  await page.evaluate(()=>hud.showGuest())
  await shot('petro')
  await back()
  await page.evaluate(()=>{state().elder.visit='cold';hud.showElder()})
  await shot('elder')
  await back()
  await tap('[data-menu=travel]')
  await tap('[data-toloka=garden]')
  assert.equal(await page.evaluate(()=>state().stock.potato),7)
  assert.equal(await page.locator('[data-toloka]').count(),0)
  await back()
  await tap('[data-menu=family]')
  await tap('[data-menu=chronicle]')
  await shot('chronicle')
  await tap('[data-share]')
  const share = new URL(await page.evaluate(()=>tg.shared))
  assert.equal(share.origin+share.pathname,'https://t.me/share/url')
  assert.match(share.searchParams.get('text'),/Олекса.+Покоління/)
  assert.ok(!share.searchParams.get('url').includes('tgWebAppData'))
  await back()
  for (const [key,expected] of Object.entries({satiety:'eat',warmth:'cookRichTea',health:'cookRichTea',rest:'sleep'})) {
    await tap('[data-need='+key+']')
    assert.equal(await page.evaluate(()=>state().hero.queue[0]?.action),expected)
    await page.evaluate(()=>{hud.callbacks.cancel(0);hud.callbacks.interior(false)})
  }
  const segments = await page.evaluate(async()=>{
    const {walkPath,yardGeometry}=await import('/src/world/navigation.ts')
    const {roomPath,roomWalkable,approaches}=await import('/src/world/room.ts')
    const s=state()
    s.hero.position={x:14,y:33}
    const route=walkPath(s,{x:22,y:33},true)
    const room=roomPath(s,approaches.bed)
    return [route.length,room.length,route.every((p,i)=>yardGeometry(s).clear(route[i-1]??s.hero.position,p)),
      room.every((p,i)=>roomWalkable(s,room[i-1]??s.room.position,p))]
  })
  assert.ok(segments[0]>1&&segments[1]>1&&segments[2]&&segments[3],JSON.stringify(segments))
  await page.evaluate(()=>{state().money=87;state().speed=0;emit('deactivated')})
  assert.equal(await page.evaluate(()=>clock.paused),true)
  await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('grazhda_wave1_auto'))?.money===87)
  await page.waitForFunction(async()=>new Promise(resolve=>{
    const db=indexedDB.open('grazhda')
    db.onsuccess=()=>{
      const req=db.result.transaction('saves').objectStore('saves').get('grazhda.wave1.auto')
      req.onsuccess=()=>resolve(JSON.parse(req.result)?.money===87)
    }
  }))
  await page.evaluate(()=>{localStorage.clear();sessionStorage.clear()})
  await page.reload()
  await page.waitForFunction(()=>window.view)
  assert.equal(await page.evaluate(()=>state().money),87)
  await page.evaluate(()=>{emit('deactivated');emit('activated')})
  assert.equal(await page.evaluate(()=>clock.paused),false)
  await page.evaluate(()=>{
    emit('deactivated')
  })
  await page.addInitScript(()=>{
    const remote=JSON.parse(localStorage.getItem('grazhda.wave1.auto'))
    remote.savedAt+=60000
    remote.money=92
    sessionStorage.setItem('grazhda_wave1_auto',JSON.stringify(remote))
  })
  await page.reload()
  await page.waitForFunction(()=>window.view)
  assert.deepEqual(await page.evaluate(()=>[state().money,state().settings.vibration]),[92,false])
  assert.deepEqual(errors,[])
  console.log('OK Telegram safe areas, back, lifecycle, storage, actions, routes and toloka')
} finally { await browser.close();await server.close() }
