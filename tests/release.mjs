import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { launchGameBrowser } from './headless.mjs'
import { createServer } from 'vite'

const reference = JSON.parse(readFileSync("qa/release/before/metrics.json","utf8"))
const dir = 'qa/release/after'
mkdirSync(dir,{recursive:true})
const server = await (await createServer({server:{host:'127.0.0.1',port:5196,hmr:false},plugins:[{
  name:'qa-only', enforce:'pre',
  transform(src,id) {
    if (id.endsWith('/src/main.ts')) return src.replace('const view = scene',`const view = scene
      Object.assign(window,{view,hud,audio,library,target,issue,interior,replace,sitePosition,state:()=>state})
      const fixture = newGame('Іван')
      fixture.elder.introduced = true
      fixture.speed = 0
      fixture.hours = 12
      fixture.plots.cabin.stage = 'roof'
      fixture.camp = 'kuren'
      fixture.guest.phase = 'done'
      fixture.stoveHours = 6
      Object.assign(fixture.stock,{ logs:6, wood:11, stone:5, rope:2, water:4, herbs:3, bread:3, banosh:1 })
      replace(fixture)`)
  }
}]})).listen()
const browser = await launchGameBrowser()
const report = {}
const errors = []
function measure(){
  const rects = []
  for(const el of document.querySelectorAll('.hud-top,.hud-bottom,.field-tools button,.field-caption,.goal,.yard-tools button,.world-label,.work-panel,.field-status>*:not([data-visitors]),[data-visitors] button,.menus,.orders,.mini-reserves,.speeds.expanded')) {
    const {x,y,right,bottom,width,height} = el.getBoundingClientRect()
    if(!width||!height||getComputedStyle(el).visibility==='hidden'||rects.some(r=>r.el.contains(el)))continue
    rects.push({name:el.className||el.tagName,x,y,right,bottom,el})
  }
  const collisions=[]
  const pixels = new Uint8Array(innerWidth*innerHeight)
  for (const [i,a] of rects.entries()){
    if(a.x<-.1||a.y<-.1||a.right>innerWidth+.1||a.bottom>innerHeight+.1)collisions.push(a.name+' overflow')
    for(const b of rects.slice(0,i)) if(Math.min(b.right,a.right)>Math.max(b.x,a.x)+.1&&Math.min(b.bottom,a.bottom)>Math.max(b.y,a.y)+.1)collisions.push([a.name,b.name])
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
  for(const t of slope.ready.values())add(t)
  add(slope.base.baked);add(slope.incoming.baked)
  walk(view.app.stage);walk(slope.bakeRoot)
  return {MiB:+([...sources].reduce((sum,s)=>sum+s.pixelWidth*s.pixelHeight*4,0)/1048576).toFixed(2),sprites:library.textures.size,slopes:slope.ready.size}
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

try{
for(const [width,height] of [[844,390],[390,844],[1366,768]]){
  const mobile=width!==1366
  const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:2})
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}})
  const r=report[width]={}
  const snap=async key=>{
    await page.waitForTimeout(1150)
    await page.waitForFunction(()=>[...document.querySelectorAll('img[data-art]')].every(img=>!img.getClientRects().length||img.naturalWidth))
    r[key]=await page.evaluate(measure)
    await page.screenshot({path:dir+'/'+width+'-'+key+'.jpg',quality:91,scale:'css'})
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(()=>window.view?.nodes.get('cabin').hasImage&&!library.loading&&!library.queue.length,null,{timeout:90000})
  await page.waitForTimeout(2200)
  await snap('yard')
  r.idle=await page.evaluate(profile)
  r.memory=await page.evaluate(memory)
  if(mobile){
    await page.locator('[data-reserves]').tap()
    assert.ok(await page.locator('.mini-reserves').isVisible())
    await page.mouse.move(35,160)
    await page.mouse.down()
    await page.mouse.move(68,160)
    await page.mouse.up()
    assert.ok(!await page.locator('.mini-reserves').isVisible())
    await page.waitForTimeout(450)
  }
  await page.evaluate(()=>target('cabin',true))
  await snap('cabin')
  await page.locator('[data-panel] [data-close]').click()
  await page.locator('[data-menu=store]').click()
  await snap('store')
  await page.locator('[data-panel] [data-close]').click()
  await page.evaluate(()=>interior(true))
  await page.waitForFunction(()=>view.room.pieces.get('shell')?.visible && view.room.pieces.get('stove')?.visible)
  await page.waitForFunction(()=>!library.loading&&!library.queue.length)
  await snap('room')
  await page.evaluate(()=>interior(false))
  for(const season of ['Літо','Осінь','Зима']){
    await page.evaluate(season=>{hud.atmospherePreview.season=season},season)
    await page.waitForFunction(season=>view.season===season&&view.slope.fade===1&&!library.loading&&!library.queue.length,season)
  }
  r.year=await page.evaluate(memory)
  r.stress=await stress(page)
  console.log(width,JSON.stringify(r))
  writeFileSync(dir+'/metrics.json',JSON.stringify(report,null,2))
  await page.close()
}
assert.deepEqual(errors,[])
for (const [key,r] of Object.entries(report)) {
  const {tree,before,after,completed,chopped}=r.stress
  for(const result of [r.yard,r.cabin,r.store,r.room,tree]) {
    assert.deepEqual(result.collisions,[],key+' UI collision')
    assert.deepEqual(result.covered,[],key+' occlusion')
  }
  if (+key!==1366) assert.ok(r.yard.free>=82 && r.cabin.free>=60 && tree.free>=60)
  assert.ok(r.idle.changes<=4 && !r.idle.filters && !r.idle.clears)
  assert.ok(r.year.slopes===1 && r.year.MiB < reference[key].year.MiB/2)
  assert.ok(chopped && completed)
  assert.ok(r.stress.peakVoices>0 && r.stress.peakVoices<100)
  assert.equal(r.stress.retained,0)
  assert.equal(after.voices,0)
  assert.equal(after.tickers,before.tickers)
  assert.equal(after.sprites,before.sprites)
  assert.ok(after.listeners<=before.listeners+2)
}
}finally{await browser.close();await server.close()}
