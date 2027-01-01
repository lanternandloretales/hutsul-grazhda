import assert from 'node:assert/strict'
import { preview } from 'vite'
import { launchGameBrowser } from './headless.mjs'

const server = await preview({ preview:{host:'127.0.0.1',port:5197} })
const browser = await launchGameBrowser()
try {
  const page = await browser.newPage({ viewport:{width:393,height:660}, isMobile:true,hasTouch:true })
  const errors = [], requests = []
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>requests.push(r.url()))
  page.on('response',r=>{if(r.status()>=400) errors.push(r.status()+' '+r.url())})
  page.on('console',m=>{if(m.type()==='warning' && /audio/i.test(m.text())) errors.push(m.text())})
  const url = server.resolvedUrls.local[0]
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', {
    offline:false, latency:80, downloadThroughput:1_250_000, uploadThroughput:375_000, connectionType:'cellular4g'
  })
  await page.goto(url)
  await page.locator('[data-begin]').click()
  await page.locator('[name=hero]').waitFor()
  await page.waitForFunction(()=>!document.querySelector('#splash'))
  console.log('Cold start to naming (10 Mbps, 80 ms):',await page.evaluate(()=>Math.round(performance.now())),'ms')
  await cdp.detach()
  await page.locator('[name=hero]').fill('Марко')
  await page.locator('[data-names] button[type=submit]').click()
  await page.locator('[data-menu=settings]').tap()
  assert.equal(await page.locator('[data-debug],[data-preview],[data-light],.dev-events').count(),0)
  await page.locator('[data-panel] [data-close]').tap()
  await page.waitForFunction(()=>navigator.serviceWorker.controller)
  const icons = await page.evaluate(async()=>{
    const manifest=await (await fetch('./manifest.webmanifest')).json()
    return Promise.all(manifest.icons.map(async i=>{
      const bmp = await createImageBitmap(await (await fetch(i.src)).blob())
      return [i.sizes,bmp.width+'x'+bmp.height]
    }))
  })
  assert.deepEqual(icons,[['192x192','192x192'],['512x512','512x512']])
  await page.waitForFunction(async()=>!!await caches.match('./assets/terrain/slope_spring.webp') &&
    !!await caches.match('./assets/characters/hero_daily_full.webp') &&
    !!await caches.match('./assets/nature/berries_herbs.webp'),null,{timeout:60000})
  assert.ok(requests.every(path=>!path.includes('telegram.org')))
  await page.context().setOffline(true)
  await page.reload()
  await page.locator('[data-continue]').click()
  await page.locator('canvas').waitFor()
  await page.waitForFunction(()=>!document.querySelector('#splash'))
  assert.equal(await page.locator('[data-hero-name]').textContent(),'Марко')
  await page.context().setOffline(false)
  await page.goto(url+'?debug=1')
  await page.locator('[data-continue]').tap()
  await page.locator('[data-menu=settings]').tap()
  assert.equal(await page.locator('[data-debug]').count(),3)
  // A fresh installation can have a manual slot restored without any active family.
  const recovered = await browser.newPage({ viewport:{width:393,height:660}, isMobile:true,hasTouch:true })
  recovered.on('pageerror',e=>errors.push(e.message))
  await recovered.addInitScript(raw=>{
    localStorage.setItem('grazhda.wave1.1', '{')
    localStorage.setItem('grazhda.wave1.2', raw)
  },await page.evaluate(()=>localStorage.getItem('grazhda.wave1.auto')))
  await recovered.goto(url)
  await recovered.locator('[data-continue]').waitFor()
  assert.match(await recovered.locator('[data-continue]').innerText(),/Марко/)
  assert.equal(await recovered.evaluate(()=>localStorage.getItem('grazhda.wave1.auto')),null)
  await recovered.locator('[data-continue]').tap()
  assert.equal(await recovered.evaluate(()=>JSON.parse(localStorage.getItem('grazhda.wave1.auto')).hero.name),'Марко')
  await recovered.locator('[data-menu=craft]').tap()
  await recovered.locator('[data-workshop=mill]').tap()
  await recovered.locator('[data-plan=mill] [data-locate=stone]').waitFor()
  await recovered.close()
  assert.deepEqual(errors,[])
  console.log('OK production offline restart, manifest icons, no Telegram requests')
} finally { await browser.close();server.httpServer.close() }
