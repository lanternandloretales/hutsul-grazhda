import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/.playwright'))
  process.env.PLAYWRIGHT_BROWSERS_PATH=resolve('node_modules/.playwright')
const { launchGameBrowser }=await import('./headless.mjs')
import { createServer } from 'vite'

const reference = JSON.parse(readFileSync("qa/release/before/metrics.json","utf8"))
const dir = 'node_modules/release10'
mkdirSync(dir,{recursive:true})
const server = await (await createServer({server:{host:'127.0.0.1',port:5196,hmr:false},plugins:[{
  name:'qa-only', enforce:'pre',
  transform(src,id) {
    if (id.endsWith('/src/render/terrain.ts')) return src + '\nObject.assign(window,{terrainPaths,terrainURL,Assets})'
    if (id.endsWith('/src/main.ts')) return src.replace('const view = scene',`const view = scene
      Object.assign(window,{view,hud,audio,library,target,issue,interior,replace,sitePosition,state:()=>state})
      const fixture = newGame('Іван')
      fixture.elder.introduced = true
      fixture.speed = 0
      fixture.hours = 12
      fixture.plots.cabin.stage = 'roof'
      fixture.camp = 'packed'
      Object.assign(fixture.hero.position,{ x:18.5, y:34.6 })
      Object.assign(fixture.buildings,{well:1,barrel:1,woodshed:1,komora:1,cellar:2,carpentry:1,gate:1})
      for(const [i,id] of ['garden','garden2','garden3'].entries())
        Object.assign(fixture.plots[id],{stage:'sown',crop:['potato','vegetables','corn'][i],readyAt:24})
      fixture.guest.phase = 'done'
      fixture.stoveHours = 6
      Object.assign(fixture.stock,{ tent:1, wood:11, stone:5, rope:2, water:4, herbs:3, bread:3, banosh:1 })
      replace(fixture)`)
  }
}]})).listen()

const report = {}
const errors = []
function measure(){
  const rects = []
  for(const el of document.querySelectorAll('.hud-top,.hud-bottom,.hero-card,.field-tools button,.field-caption,.goal,.yard-tools button,.world-label,.work-panel,.field-status>*:not([data-visitors]),[data-visitors] button,.menus,.orders,.mini-reserves,.speeds.expanded')) {
    const {x,y,right,bottom,width,height} = el.getBoundingClientRect()
    if(!width||!height||getComputedStyle(el).visibility==='hidden'||rects.some(r=>r.el.contains(el)&&getComputedStyle(el).position!=='fixed'))continue
    rects.push({name:el.className||el.tagName,x,y,right,bottom,el})
  }
  const collisions=[]
  const pixels = new Uint8Array(innerWidth*innerHeight)
  for (const [i,a] of rects.entries()){
    if(a.x<-.1||a.y<-.1||a.right>innerWidth+.1||a.bottom>innerHeight+.1)collisions.push(a.name+' overflow')
    for(const b of rects.slice(0,i)) if(!a.el.contains(b.el)&&Math.min(b.right,a.right)>Math.max(b.x,a.x)+.1&&Math.min(b.bottom,a.bottom)>Math.max(b.y,a.y)+.1)collisions.push([a.name,b.name])
    for(let y=Math.max(0,Math.floor(a.y));y<Math.min(innerHeight,a.bottom);y++)
      pixels.fill(1,y*innerWidth+Math.max(0,Math.floor(a.x)),y*innerWidth+Math.min(innerWidth,Math.ceil(a.right)))
  }
  const canvas=document.querySelector('canvas').getBoundingClientRect()
  if(canvas.x>1||canvas.y>1||canvas.right<innerWidth-1||canvas.bottom<innerHeight-1)collisions.push('canvas')
  // Catch transparent wrappers that intercept taps outside painted rectangles.
  for(let y=8;y<innerHeight;y+=16) for(let x=8;x<innerWidth;x+=16)
    if (!pixels[y*innerWidth+x] && !document.elementFromPoint(x,y)?.matches('canvas')) {
      collisions.push('blocked tap '+x+','+y)
      break
    }
  const covered=[]
  if (hud.worldTarget) for (const key of [hud.worldTarget,'hero']) {
    const p=view.screenBounds(key)
    if(!p)continue
    const {left,right,top,bottom}=hud.panel.getBoundingClientRect()
    if(p.left<right&&p.right>left&&p.bottom>top&&p.top<bottom||p.left<0||p.right>innerWidth||p.top<0||p.bottom>innerHeight)covered.push(key)
  }
  return {free:+(100-100*pixels.reduce((a,b)=>a+b,0)/pixels.length).toFixed(2),collisions,covered}
}
function memory(){
  const sources=new Set()
  function add(t){if(t?.source&&!t.source.destroyed)sources.add(t.source)}
  const walk=n=>{add(n.texture);for(const c of n.children??[])walk(c)}
  for(const t of library.textures.values())add(t)
  const slope=view.slope
  add(slope.baked)
  walk(view.app.stage);walk(slope.bakeRoot)
  return {MiB:+([...sources].reduce((sum,s)=>sum+s.pixelWidth*s.pixelHeight*4,0)/1048576).toFixed(2),sprites:library.textures.size,slopes:Object.keys(terrainPaths).filter(s=>Assets.cache.has(terrainURL(s))).length}
}
async function profile(){
  let changes=0, clears=0,filters=0
  const times=[], counts={}
  let draws=0
  const onDraw=()=>{ draws++ }
  view.app.ticker.add(onDraw)
  const observer=new MutationObserver(ms=>{changes+=ms.length;for(const m of ms){const key=m.attributeName||m.type;counts[key]=(counts[key]||0)+1}})
  const proto=Object.getPrototypeOf(view.flames)
  const clear=proto.clear
  proto.clear=function(){clears++;return clear.call(this)}
  observer.observe(document.querySelector('#app'),{subtree:true,childList:true,attributes:true,characterData:true})
  const start=performance.now()
  let last=start
  while(last-start<4000){
    await new Promise(requestAnimationFrame)
    const now=performance.now()
    times.push(now-last);last=now
  }
  proto.clear=clear
  view.app.ticker.remove(onDraw)
  observer.disconnect()
  const walk=n=>{if(!n.visible)return;filters+=n.filters?.filter(f=>f.enabled).length||0;for(const c of n.children??[])walk(c)}
  walk(view.app.stage)
  times.shift()
  times.sort((a,b)=>a-b)
  const ms=q=>+times[Math.floor(q*times.length)].toFixed(1)
  return {changes:+(changes*1000/(last-start)).toFixed(2),counts,clears:+(clears/(times.length+1)).toFixed(2),filters,drawsPerSecond:+(draws*1000/(last-start)).toFixed(1),frames:times.length,p50:ms(.5),p95:ms(.95),max:ms(.9999),slow:times.filter(t=>t>16.7).length}
}

async function stress(page) {
  const cdp = await page.context().newCDPSession(page)
  const snapshot = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    const {jsEventListeners} = await cdp.send('Memory.getDOMCounters')
    return {listeners:jsEventListeners,...await page.evaluate(()=>{
      let sprites=0
      function visit(node) {
        // Graphics.texture is a drawing method, not a sprite's texture.
        if (node instanceof view.hero.sprite.constructor) sprites++
        for (const child of node.children ?? []) visit(child)
      }
      visit(view.app.stage)
      return {sprites,tickers:view.app.ticker.count,voices:audio.synth.sources.size}
    })}
  }
  await page.keyboard.press('Shift')
  await page.waitForFunction(()=>audio.synth?.ctx.state==='running')
  await page.evaluate(()=>{
    view.camera.focus(state().hero.position)
    hud.atmospherePreview.weather='storm'
    target('tree-0',true)
  })
  await page.waitForTimeout(900)
  const tree = await page.evaluate(measure)
  await page.evaluate(()=>hud.closePanel())
  const before=await snapshot()
  const run=await page.evaluate(async()=>{
    const s=state()
    const near=(key,dx,dy)=>{
      const p=sitePosition(s,key)
      Object.assign(s.hero.position,{x:p.x+dx,y:p.y+dy})
    }
    near('tree-0',.65,.28)
    s.lastSpeed=4
    issue('tree-0','chop')
    const start=performance.now(), phases={}
    let peakVoices=0
    let t=0,room=false,sleep=false,slept=false,last=0
    while(t<15000) {
      await new Promise(requestAnimationFrame)
      t=performance.now()-start
      peakVoices=Math.max(peakVoices,audio.synth.sources.size)
      const phase=t<6000?'stormChop':t<8000?'room':t<12000?'sleep':'rain'
      const samples=phases[phase]??=[]
      samples.push(t-last)
      last=t
      if(t<6000||t>12000) view.camera.focus({x:18+5*Math.sin(t/1000),y:22+4*Math.cos(t/1200)})
      if(!room&&t>=6000){interior(true);room=true}
      if(!sleep&&t>=8000){
        interior(false)
        hud.atmospherePreview.weather='rain'
        near('cabin',.6,2.1)
        issue('cabin','sleep')
        sleep=true
      }
      if(s.hero.queue[0]?.sleepStart) slept=true
    }
    for(const [id,samples] of Object.entries(phases)){
      samples.sort((a,b)=>a-b)
      phases[id]={frames:samples.length,slow:samples.filter(x=>x>16.7).length,p95:+samples[Math.floor(samples.length*.95)].toFixed(1),max:+samples.at(-1).toFixed(1)}
    }
    const chopped=s.trees[0]==='stump'
    const completed=slept&&!s.hero.queue.length
    hud.callbacks.settings({muted:true})
    const pending=[...audio.synth.sources]
    audio.reset(s.settings)
    await new Promise(done=>setTimeout(done,350))
    const retained=pending.filter(node=>node.onended!==null).length
    return {chopped,completed,peakVoices,retained,phases}
  })
  await page.waitForTimeout(600)
  const after=await snapshot()
  return {tree,before,...run,after}
}


function scanHUD(){
  const lines=[],problems=[]
  const walker=document.createTreeWalker(document.getElementById('app'),NodeFilter.SHOW_TEXT)
  for(let text=walker.nextNode();text;text=walker.nextNode()){
    const label=text.data.trim(), parent=text.parentElement
    if(!label || !parent || getComputedStyle(parent).visibility==='hidden') continue
    const range=new Range()
    range.selectNodeContents(text)
    for(const rect of range.getClientRects()){
      if(!rect.width||!rect.height)continue
      const {left,right,top,bottom}=rect
      let p=parent
      while(p){
        const box=p.getBoundingClientRect()
        const css=getComputedStyle(p)
        if((css.overflowX!=='visible' && (left<box.left-1 || right>box.right+1)) ||
          (css.overflowY!=='visible' && (top<box.top-1 || bottom>box.bottom+1))) {
          problems.push([label,'clipped',p.className]); break
        }
        p=p.parentElement
      }
      if(left<0||top<0||right>innerWidth||bottom>innerHeight) problems.push([label,'outside'])
      for(const b of lines)if(Math.min(right,b.right)-Math.max(left,b.left)>.5 && Math.min(bottom,b.bottom)-Math.max(top,b.top)>.5)
        problems.push([b.label,label,'overlap',top,b.bottom])
      lines.push({label,left,right,top,bottom})
    }
  }
  const box=selector=>document.querySelector(selector).getBoundingClientRect()
  const bars=Array.from(document.querySelectorAll('[data-need]'),n=>n.getBoundingClientRect())
  return {problems,labels:lines.map(l=>l.label),top:box('.hud-top').height,dock:box('.hud-bottom').height,
    resources:[...document.querySelectorAll('.holding')].filter(e=>e.getBoundingClientRect().width>0).length,
    gaps:bars.slice(1).map((b,i)=>Math.max(b.left-bars[i].right,b.top-bars[i].bottom)), resolution:view.app.renderer.resolution}
}
function geometry(){
  const buildings=['cabin','cellar','komora','barrel','woodshed','carpentry','gate','garden','garden2','garden3','hero']
  return Object.fromEntries(buildings.map(id=>{
    const node=view.nodes.get(id)
    return [id,{...view.screenBounds(id),width:node.hasImage?node.sprite.texture.width:0,
      key:[...library.textures].find(([k,t])=>t===node.sprite.texture)?.[0],x0:node.root.x,y0:node.root.y}]
  }))
}
async function examine(browser,engine,width,height){
  const mobile=width!==1366
  const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile?3:1.5})
  const key=engine+'-'+width
  const r=report[key]={}
  page.setDefaultTimeout(20000)
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}})
  const shot=async name=>page.screenshot({path:dir+'/'+key+'-'+name+'.jpg',quality:93,scale:'css'})
  const snap=async name=>{
    await page.waitForTimeout(650)
    await page.waitForFunction(()=>[...document.querySelectorAll('img[data-art]')].every(img=>!img.getClientRects().length||img.naturalWidth))
    r[name]=await page.evaluate(measure)
    await shot(name)
  }
  const click=async selector=>page.locator(selector)[mobile?'tap':'click']()
  const close=async()=>click('[data-panel] [data-close]')
  const frames=async()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  const panel=page.locator('[data-panel]')
  try{
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForFunction(()=>window.view?.nodes.get('gate').hasImage&&!library.loading&&!library.queue.length,null,{timeout:60000})
    await page.waitForTimeout(700)
    await snap('yard')
    r.hud=await page.evaluate(scanHUD)
    r.geometry=await page.evaluate(geometry)
    console.log(key,r.yard,r.hud)
    const {problems,labels,gaps,resources,top,dock,resolution}=r.hud
    r.renderer=await page.evaluate(()=>{
      const gl=view.app.renderer.gl, ext=gl.getExtension('WEBGL_debug_renderer_info')
      return gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)
    })
    assert.deepEqual(problems,[])
    assert.deepEqual(r.yard.collisions,[])
    assert.ok(r.yard.free>=80 && top<=42 && dock<=44)
    assert.equal(resources,6)
    assert.ok(gaps.length===3&&Math.min(...gaps)>=8)
    assert.ok(resolution<=(mobile?1.25:1.5))
    assert.doesNotMatch(labels.join(' '),/Етап|Що далі|Подвір|Поміняти|Події в календарі|Черга наказів/)
    const g=r.geometry
    assert.equal(g.carpentry.key,'carpentry_bench')
    assert.match(g.gate.key,/^fence_gate_lvl1_/)
    assert.ok(g.gate.width>1&&g.carpentry.width>1)
    assert.ok(g.gate.bottom-g.gate.top > g.hero.bottom-g.hero.top)
    assert.ok(g.barrel.left<g.cabin.right+4&&g.barrel.x>g.cabin.x&&g.barrel.top<=g.cabin.bottom)
    for(const id of ['carpentry','woodshed'])assert.ok(Math.hypot(g.cabin.x0-g[id].x0,g.cabin.y0-g[id].y0)<355)
    for(const id of ['garden','garden2','garden3']){
      assert.ok(g[id].width>1 && g[id].bottom>g[id].top)
      for(const other of ['cabin','komora','cellar','woodshed','carpentry','barrel','gate'])
        assert.ok(g[id].left>=g[other].right || g[id].right<=g[other].left || g[id].top>=g[other].bottom,id+' behind '+other)
    }
    const bottom=(await page.locator('.hud-bottom').boundingBox()).y
    assert.ok(g.garden.bottom<bottom)
    await click('[data-hero] .portrait-card')
    const rest=await page.locator('[data-detail=rest]').boundingBox()
    const health=await page.locator('[data-detail=health]').boundingBox()
    assert.ok(rest&&health&&Math.max(health.x-rest.x-rest.width,health.y-rest.y-rest.height)>=8)
    await close()
    await click('[data-reserves]')
    assert.ok(await page.locator('.mini-reserves').isVisible())
    await click('[data-reserves]')
    await click('[data-menu=build]')
    assert.equal(await page.locator('[data-tab]').count(),4)
    await click('[data-tab="2"]')
    await snap('build')
    assert.ok(await page.locator('[data-site=carpentry] img').evaluate(el=>el.naturalWidth>0&&el.dataset.art==='carpentry_bench'))
    await close()
    await click('[data-menu=store]')
    await snap('store')
    await close()
    await page.evaluate(()=>view.camera.focus(sitePosition(state(),'well')))
    await frames()
    const well=await page.evaluate(()=>view.screenBounds('well'))
    await page[mobile?'touchscreen':'mouse'][mobile?'tap':'click'](well.x,(well.top+well.bottom)/2)
    await page.locator('[data-action=drawWater]').waitFor()
    await snap('well')
    const sheet=await panel.boundingBox()
    if(mobile)assert.ok(width<height?sheet.height<=height*.34:sheet.width<=width*.36)
    assert.deepEqual(r.well.covered,[])
    assert.deepEqual(r.well.collisions,[])
    await click('[data-action=drawWater]')
    assert.ok(await panel.isHidden())
    assert.equal(await page.evaluate(()=>state().hero.queue[0]?.action),'drawWater')
    await click('.cancel-job')
    assert.ok(await page.locator('[data-queue]').isHidden())
    await click('.menus [data-menu=home]')
    await page.waitForFunction(()=>view.room.root.visible&&view.room.pieces.get('shell')?.visible&&view.room.pieces.get('stove')?.visible)
    await page.waitForFunction(()=>!library.loading&&!library.queue.length,null,{timeout:30000})
    await page.locator('[data-toast]').waitFor({state:'hidden'})
    await snap('room')
    const scale=async()=>page.evaluate(()=>view.room.root.scale.x)
    const base=await scale()
    await page.mouse.move(width/2,height/2)
    const scroll=deltaY=>page.mouse.wheel(0,deltaY)
    await scroll(engine==='chrome'&&mobile?-600:-240)
    await page.waitForFunction(b=>view.room.root.scale.x>b*1.22,base)
    const wheel=await scale()
    const start=await page.evaluate(()=>view.room.root.x)
    await page.mouse.down()
    await page.mouse.move(width/2+43,height/2+10,{steps:3})
    await page.mouse.up()
    await frames()
    assert.ok(Math.abs(await page.evaluate(()=>view.room.root.x)-start)>10)
    r.zoom={base,wheel}
    if(engine==='chrome'&&mobile){
      const client=await page.context().newCDPSession(page)
      const touch=(type,span)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:span?[1,-1].map((d,i)=>({x:width/2+d*span,y:height/2,id:i+1})):[]})
      await touch('touchStart',32)
      await touch('touchMove',54)
      await touch('touchMove',78)
      await touch('touchEnd')
      await page.waitForFunction(b=>view.room.root.scale.x>b*2.1,base)
      r.zoom.pinch=await scale()
      assert.ok(r.zoom.pinch<=2.251*base)
    }
    assert.ok(await page.evaluate(()=>!state().hero.queue.length&&!hud.callbacks.moving()&&!hud.target))
    await scroll(3800)
    await page.waitForFunction(b=>view.room.root.scale.x<b*.88,base)
    assert.ok(await scale()>=base*.849)
    await click('.menus [data-menu=home]')
    await page.evaluate(()=>{view.camera.focus(state().hero.position);state().speed=0;hud.updated(state())})
    await page.waitForTimeout(1500)
    if(!process.env.QUICK){
      r.idle=await page.evaluate(profile)
      r.memory=await page.evaluate(memory)
      r.idle.resolution=await page.evaluate(()=>view.app.renderer.resolution)
      for(const season of ['Літо','Осінь','Зима']){
        await page.evaluate(season=>{hud.atmospherePreview.season=season},season)
        await page.waitForFunction(season=>view.season===season&&!view.slope.loading&&!library.loading&&!library.queue.length,season,{timeout:30000})
      }
      r.year=await page.evaluate(memory)
      console.log(key,r.idle,r.year)
      assert.ok(r.idle.changes<=4 && !r.idle.filters && !r.idle.clears)
      assert.ok(r.year.slopes===1 && r.year.MiB < reference[mobile?width>height?844:390:1366].year.MiB/2)
      if(engine==='chrome'){
        r.stress=await stress(page)
        const {tree,before,after,completed,chopped}=r.stress
        assert.deepEqual(tree.covered,[])
        assert.ok(chopped && completed)
        assert.ok(r.stress.peakVoices>0 && r.stress.peakVoices<100)
        assert.equal(r.stress.retained,0)
        assert.equal(after.voices,0)
        assert.equal(after.tickers,before.tickers)
        assert.equal(after.sprites,before.sprites)
        assert.ok(after.listeners<=before.listeners+2)
      }
    }
    // Exercise the daily loop with three ripe beds. Commands must be queued
    // through the real buttons, including on touch browsers.
    await page.evaluate(()=>{
      const s=state()
      Object.assign(s.hero.needs,{satiety:90,rest:90,warmth:90})
      s.speed=0
      for(const id of ['garden','garden2','garden3'])s.plots[id].readyAt=s.hours
      view.camera.focus(sitePosition(s,'garden2'))
      hud.updated(s)
    })
    await frames()
    await click('[data-clock]')
    await click('[data-next-goal]')
    await click('[data-harvest-all]')
    assert.ok(await panel.isHidden())
    assert.deepEqual(await page.evaluate(()=>state().hero.queue.map(q=>q.target)),['garden','garden2','garden3'])
    await page.evaluate(()=>{state().speed=0;hud.updated(state())})
    if(await page.evaluate(()=>state().settings.muted))await click('[data-mute]')
    for(const mode of ['nature','silent','all']){
      await click('[data-mute]')
      assert.equal(await page.evaluate(()=>state().settings.muted?'silent':state().settings.musicVolume?'all':'nature'),mode)
    }
    console.log(key,'OK')
  }catch(err){
    await page.screenshot({path:'node_modules/'+key+'-error.jpg'}).catch(()=>{})
    throw err
  }finally{
    writeFileSync(dir+'/metrics.json',JSON.stringify(report,null,2))
    await page.close()
  }
}
try{
  for(const engine of ['chrome']){
    if(process.env.ENGINE&&process.env.ENGINE!==engine)continue
    const browser=await launchGameBrowser()
    try{
      for(const [width,height] of [[393,660],[750,340],...(engine==='chrome'?[[1366,768]]:[])]){
        if(!process.env.WIDTH||+process.env.WIDTH===width)await examine(browser,engine,width,height)
      }
    }finally{await browser.close()}
  }
  assert.deepEqual(errors,[])
}finally{await server.close()}
