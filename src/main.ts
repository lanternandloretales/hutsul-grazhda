import './style.css'
import {
  actionBlock, actionReward, actions, assignJob, dayLength, family, finishJob, gardenGrowth, loadGame,
  placeActions, places, resources, salePrices, saveGame, upgrades,
  type Action, type Place, type Resource, type Sale, type Speed, type Upgrade,
} from './game'
import { icon } from './icons'
import { FarmView, placeList } from './view'

const app = document.querySelector<HTMLElement>('#app')!
const state = loadGame()
const resourceKeys = Object.keys(resources) as Resource[]
const saleKeys = Object.keys(salePrices) as Sale[]
const upgradeKeys = Object.keys(upgrades) as Upgrade[]
const speeds = [
  { value: 0, icon: 'pause', text: 'Пауза', label: 'Пауза' },
  { value: 1, icon: 'play', text: '1×', label: 'Звичайна швидкість' },
  { value: 2, icon: 'fast', text: '2×', label: 'Подвійна швидкість' },
] as const

app.innerHTML = `
  <canvas id="farm" aria-hidden="true"></canvas>
  <div class="vignette" aria-hidden="true"></div>
  <header class="masthead">
    <div class="crest" aria-hidden="true"><i></i><b></b><i></i></div>
    <h1>Гуцульська ґражда</h1>
  </header>
  <section class="stock wood-frame" aria-label="Запаси">
    ${resourceKeys.map((key) => `<div class="resource ${key}">
      <span class="resource-icon">${icon(key)}</span>
      <span class="resource-text"><span>${resources[key]}</span><strong id="resource-${key}">${state.stock[key]}</strong></span>
    </div>`).join('')}
  </section>
  <section class="clock wood-frame" aria-label="Час гри">
    <div class="day"><span class="day-icon">${icon('sun')}</span><div><strong id="day">День 1</strong><span id="day-phase">Ранок</span></div><div class="day-track" aria-hidden="true"><i id="day-progress"></i></div></div>
    <div class="speed" role="group" aria-label="Швидкість гри">
      ${speeds.map(({ value, icon: symbol, text, label }) => `<button type="button" data-speed="${value}" aria-label="${label}">${icon(symbol)}<span>${text}</span></button>`).join('')}
    </div>
  </section>
  <div class="markers" aria-label="Місця у ґражді">
    ${placeList.map((place) => `<button type="button" class="marker" data-place="${place}" aria-label="${places[place].title}: ${places[place].hint}" aria-expanded="false">${icon(places[place].icon)}</button>`).join('')}
  </div>
  <div id="tooltip" class="tooltip" role="tooltip" hidden><strong></strong><span></span></div>
  <section class="family wood-frame" aria-label="Родина">
    ${family.map(({ name, color }, index) => `<div class="family-row">
      <span class="family-symbol ${color}" aria-hidden="true"><i></i></span>
      <div class="family-text"><strong>${name}</strong><span id="worker-${index}">По двору</span></div>
      <span class="family-meter" aria-hidden="true"><i id="job-${index}"></i></span>
    </div>`).join('')}
  </section>
  <div class="bottom-center">
    <div id="notice" class="notice" role="status" aria-live="polite"></div>
    <div id="menu" class="panel menu" hidden></div>
    <nav class="nav wood-frame" aria-label="Меню гри">
      <button type="button" data-menu="farm" aria-expanded="false">${icon('home')}<span>Господарство</span></button>
      <button type="button" data-menu="trade" aria-expanded="false">${icon('trade')}<span>Торгівля</span></button>
    </nav>
    <div class="save" id="save-status">${icon('check')}<span>Автозбереження</span></div>
  </div>
  <div id="place-panel" class="panel place-panel" hidden></div>
  <div class="camera-controls wood-frame" role="group" aria-label="Камера">
    <button type="button" data-camera="out" aria-label="Віддалити" title="Віддалити">${icon('minus')}</button>
    <button type="button" data-camera="reset" aria-label="Повернути камеру" title="Повернути камеру">${icon('focus')}</button>
    <button type="button" data-camera="in" aria-label="Наблизити" title="Наблизити">${icon('plus')}</button>
  </div>`

type Menu = 'farm' | 'trade'
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T
const farmCanvas = byId<HTMLCanvasElement>('farm')
const menu = byId('menu')
const placePanel = byId('place-panel')
const tooltip = byId('tooltip')
const notice = byId('notice')
const saveStatus = byId('save-status')
const markers = Array.from(app.querySelectorAll<HTMLButtonElement>('.marker'))
const speedButtons = Array.from(app.querySelectorAll<HTMLButtonElement>('[data-speed]'))
const menuButtons = Array.from(app.querySelectorAll<HTMLButtonElement>('[data-menu]'))
const counters = resourceKeys.map((key) => byId(`resource-${key}`))
const workers = family.map((_, index) => ({ label: byId(`worker-${index}`), meter: byId(`job-${index}`) }))
const day = byId('day')
const phase = byId('day-phase')
const progress = byId('day-progress')

let view: FarmView | undefined
let activeMenu: Menu | undefined
let activePlace: Place | undefined
let hoveredPlace: Place | undefined
let lastPanel = ''
let lastNotice = 0
let lastRefresh = 0
let lastAutoSave = 0

try {
  view = new FarmView(farmCanvas)
} catch (error) {
  console.error(error)
  farmCanvas.hidden = true
  app.classList.add('no-view')
  const fallback = document.createElement('p')
  fallback.className = 'fallback'
  fallback.textContent = 'Цей браузер не зміг відкрити 3D-краєвид. Доручайте роботи через меню «Господарство».'
  app.append(fallback)
}

function log(message: string) {
  notice.textContent = message
  notice.classList.add('visible')
  lastNotice = performance.now()
}

function persist() {
  const saved = saveGame(state)
  saveStatus.classList.toggle('save-error', !saved)
  saveStatus.querySelector('span')!.textContent = saved ? 'Автозбереження' : 'Сховище недоступне'
}

function refresh() {
  resourceKeys.forEach((key, index) => { counters[index].textContent = String(state.stock[key]) })
  const fraction = (state.time % dayLength) / dayLength
  day.textContent = `День ${Math.floor(state.time / dayLength) + 1}`
  phase.textContent = fraction < 0.26 ? 'Ранок' : fraction < 0.7 ? 'Полудень' : 'Вечір'
  progress.style.scale = `${Math.max(fraction, 0.045)} 1`
  speedButtons.forEach((button) => button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === state.speed)))
  workers.forEach(({ label, meter }, index) => {
    const job = state.jobs[index]
    const ready = view?.atWork(index) ?? true
    label.textContent = job ? (ready ? actions[job.action].title : `Йде: ${places[actions[job.action].place].title.toLowerCase()}`) : 'По двору'
    meter.parentElement!.classList.toggle('working', Boolean(job))
    meter.style.scale = `${job ? Math.max(0.08, job.elapsed / actions[job.action].duration) : 0} 1`
  })
  renderPanel()
}

function panelHeader(title: string, symbol: Parameters<typeof icon>[0]) {
  return `<header class="panel-header"><span class="panel-icon">${icon(symbol)}</span><h2>${title}</h2><button type="button" class="panel-close" data-close aria-label="Закрити">${icon('close')}</button></header>`
}

function renderPanel() {
  let content = ''
  let panel: HTMLElement | undefined

  if (activePlace) {
    const place = places[activePlace]
    const garden = activePlace === 'garden' && state.plantedAt !== null && gardenGrowth(state) < 1
    panel = placePanel
    content = panelHeader(place.title, place.icon) + `<div class="panel-body">
      ${placeActions(activePlace, state).map((action) => {
        const blocked = actionBlock(action, state)
        return `<button type="button" class="panel-action" data-action="${action}" ${blocked ? 'disabled' : ''}>
          <span>${actions[action].title}<small>${blocked || actionReward(action, state)}</small></span>${icon('chevron')}
        </button>`
      }).join('')}
      ${garden ? `<div class="crop-track" role="progressbar" aria-label="Достигання городини" aria-valuemin="0" aria-valuemax="100"><i></i></div>` : ''}</div>`
  } else if (activeMenu === 'farm') {
    panel = menu
    content = panelHeader('Господарство', 'home') + `<div class="panel-body farm-list">
      ${placeList.map((key) => `<button type="button" class="panel-action" data-open-place="${key}"><span class="list-icon">${icon(places[key].icon)}</span>
        <span>${places[key].title}<small>${places[key].hint}</small></span>${icon('chevron')}</button>`).join('')}</div>`
  } else if (activeMenu === 'trade') {
    panel = menu
    content = panelHeader('Торгівля', 'trade') + `<div class="panel-body trade-list"><h3>Продати</h3>
      ${saleKeys.map((key) => `<div class="trade-row"><span class="list-icon">${icon(key)}</span><div><strong>${resources[key]}</strong><small>У запасі: ${state.stock[key]}</small></div>
        <button type="button" data-sell="${key}" ${state.stock[key] === 0 ? 'disabled' : ''} aria-label="Продати: ${resources[key]}">+${salePrices[key]} ${icon('coins')}</button></div>`).join('')}
      <h3>Поліпшення</h3>
      ${upgradeKeys.map((key) => `<div class="trade-row"><span class="list-icon">${icon(upgrades[key].icon)}</span><div><strong>${upgrades[key].title}</strong><small>${upgrades[key].description}</small></div>
        <button type="button" data-buy="${key}" ${state.upgrades[key] || state.stock.coins < upgrades[key].cost ? 'disabled' : ''} aria-label="${state.upgrades[key] ? 'Придбано' : 'Купити'}: ${upgrades[key].title}">${state.upgrades[key] ? icon('check') : `${upgrades[key].cost} ${icon('coins')}`}</button></div>`).join('')}</div>`
  }

  if (panel && lastPanel !== content) {
    const focused = panel.contains(document.activeElement) ? document.activeElement as HTMLButtonElement : undefined
    const focusLabel = focused?.getAttribute('aria-label')
    panel.innerHTML = content
    if (focusLabel) Array.from(panel.querySelectorAll('button')).find((button) => button.getAttribute('aria-label') === focusLabel)?.focus()
  }
  lastPanel = content
  menu.hidden = panel !== menu
  placePanel.hidden = panel !== placePanel
  menuButtons.forEach((button) => button.setAttribute('aria-expanded', String(button.dataset.menu === activeMenu)))
  markers.forEach((marker) => marker.setAttribute('aria-expanded', String(marker.dataset.place === activePlace)))
  const cropTrack = placePanel.querySelector<HTMLElement>('.crop-track')
  if (cropTrack && !placePanel.hidden) {
    const growth = gardenGrowth(state)
    cropTrack.setAttribute('aria-valuenow', String(Math.round(growth * 100)))
    cropTrack.querySelector('i')!.style.scale = `${growth} 1`
  }
}

function openPlace(place: Place) {
  activeMenu = undefined
  activePlace = activePlace === place ? undefined : place
  showTooltip(undefined)
  renderPanel()
}

function closePanel() {
  const previousPlace = activePlace
  const previousMenu = activeMenu
  activePlace = undefined
  activeMenu = undefined
  renderPanel()
  if (previousPlace) {
    const trigger = view && markers.find((marker) => marker.dataset.place === previousPlace && !marker.hidden)
    const button = trigger || menuButtons[0]
    button.focus({ preventScroll: true })
  }
  if (previousMenu) menuButtons.find((button) => button.dataset.menu === previousMenu)?.focus({ preventScroll: true })
}

function showTooltip(place: Place | undefined) {
  if (hoveredPlace === place) return
  hoveredPlace = place
  farmCanvas.classList.toggle('pointing', Boolean(place))
  tooltip.hidden = !place || activePlace === place
  if (!place) return
  tooltip.querySelector('strong')!.textContent = places[place].title
  tooltip.querySelector('span')!.textContent = places[place].hint
}

function placeOverlays() {
  if (!view) {
    placePanel.style.left = `${window.innerWidth / 2}px`
    placePanel.style.top = `${window.innerHeight / 2}px`
    return
  }
  for (const marker of markers) {
    const { x, y } = view.project(marker.dataset.place as Place)
    marker.hidden = x < 20 || x > window.innerWidth - 20 || y < 22 || y > window.innerHeight - 22
    marker.style.translate = `${x}px ${y}px`
  }
  if (!tooltip.hidden && hoveredPlace) {
    const { x, y } = view.project(hoveredPlace)
    tooltip.style.left = `${Math.min(window.innerWidth - 99, Math.max(99, x))}px`
    tooltip.style.top = `${Math.max(72, y - 23)}px`
  }
  if (activePlace) {
    const { x, y } = view.project(activePlace)
    const half = placePanel.offsetWidth / 2 + 12
    placePanel.style.left = `${Math.min(window.innerWidth - half, Math.max(half, x))}px`
    placePanel.style.top = `${Math.min(window.innerHeight - placePanel.offsetHeight - 69, Math.max(12, y + 24))}px`
  }
}

app.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest('button')
  if (!button || button.disabled) return
  const data = button.dataset
  if (data.speed !== undefined) {
    state.speed = Number(data.speed) as Speed
    persist()
  } else if (data.menu) {
    activePlace = undefined
    activeMenu = activeMenu === data.menu ? undefined : data.menu as Menu
    showTooltip(undefined)
  } else if (data.place || data.openPlace) {
    openPlace((data.place || data.openPlace) as Place)
    if (data.openPlace || event.detail === 0) placePanel.querySelector('button')?.focus()
  } else if (data.close !== undefined) {
    closePanel()
  } else if (data.action) {
    const action = data.action as Action
    const worker = assignJob(action, state)
    if (worker) {
      log(`${worker} · ${actions[action].title.toLowerCase()}`)
      persist()
      closePanel()
    }
  } else if (data.sell) {
    const key = data.sell as Sale
    if (state.stock[key] > 0) {
      state.stock[key]--
      state.stock.coins += salePrices[key]
      log(`Продано · +${salePrices[key]} монети`)
      persist()
    }
  } else if (data.buy) {
    const key = data.buy as Upgrade
    if (!state.upgrades[key] && state.stock.coins >= upgrades[key].cost) {
      state.stock.coins -= upgrades[key].cost
      state.upgrades[key] = true
      log(`Придбано · ${upgrades[key].title}`)
      persist()
    }
  } else if (data.camera === 'reset') {
    view?.reset()
  } else if (data.camera) {
    view?.changeZoom(data.camera === 'in' ? 1.23 : 1 / 1.23)
  }
  refresh()
})

for (const marker of markers) {
  marker.addEventListener('pointerenter', () => showTooltip(marker.dataset.place as Place))
  marker.addEventListener('pointerleave', () => showTooltip(undefined))
  marker.addEventListener('focus', () => { if (marker.matches(':focus-visible')) showTooltip(marker.dataset.place as Place) })
  marker.addEventListener('blur', () => showTooltip(undefined))
}

const pointers = new Map<number, { x: number; y: number }>()
let dragged = false
let totalDrag = 0
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

farmCanvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return
  if (pointers.size === 0) {
    totalDrag = 0
    dragged = false
  } else {
    dragged = true
  }
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  farmCanvas.setPointerCapture(event.pointerId)
})

farmCanvas.addEventListener('pointermove', (event) => {
  const current = { x: event.clientX, y: event.clientY }
  const previous = pointers.get(event.pointerId)
  if (!previous) {
    showTooltip(view?.pick(current.x, current.y))
    return
  }
  const other = Array.from(pointers.entries()).find(([id]) => id !== event.pointerId)?.[1]
  if (other) {
    const before = distance(previous, other)
    if (before > 1) view?.changeZoom(Math.max(1, distance(current, other)) / before)
    view?.pan((current.x - previous.x) * 0.5, (current.y - previous.y) * 0.5)
  } else {
    totalDrag += distance(previous, current)
    dragged ||= totalDrag > 5
    if (dragged) view?.pan(current.x - previous.x, current.y - previous.y)
  }
  if (dragged) {
    farmCanvas.classList.add('dragging')
    showTooltip(undefined)
  }
  pointers.set(event.pointerId, current)
})

farmCanvas.addEventListener('pointerup', (event) => {
  if (!pointers.delete(event.pointerId)) return
  if (!dragged) {
    const place = view?.pick(event.clientX, event.clientY)
    if (place) openPlace(place)
    else closePanel()
  }
  if (!pointers.size) farmCanvas.classList.remove('dragging')
})

farmCanvas.addEventListener('lostpointercapture', (event) => {
  pointers.delete(event.pointerId)
  if (!pointers.size) farmCanvas.classList.remove('dragging')
})

farmCanvas.addEventListener('pointerleave', () => showTooltip(undefined))
farmCanvas.addEventListener('wheel', (event) => {
  event.preventDefault()
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 220 : 1)
  view?.changeZoom(Math.exp(-delta * 0.0014))
  showTooltip(undefined)
}, { passive: false })

window.addEventListener('keydown', (event) => {
  switch (event.key) {
    case 'ArrowLeft': view?.pan(35, 0); break
    case 'ArrowRight': view?.pan(-35, 0); break
    case 'ArrowUp': view?.pan(0, 35); break
    case 'ArrowDown': view?.pan(0, -35); break
    case '+': case '=': view?.changeZoom(1.2); break
    case '-': view?.changeZoom(1 / 1.2); break
    case 'Escape': closePanel(); break
    default: return
  }
  event.preventDefault()
})

window.addEventListener('resize', () => view?.resize())
window.addEventListener('pagehide', persist)
document.addEventListener('visibilitychange', () => { if (document.hidden) persist() })

let previousFrame = performance.now()
function frame(now: number) {
  const dt = Math.min(Math.max(0, (now - previousFrame) / 1000), 0.25)
  previousFrame = now
  const simulationDt = dt * state.speed
  const previousDay = Math.floor(state.time / dayLength)
  state.time += simulationDt
  if (Math.floor(state.time / dayLength) !== previousDay && state.upgrades.apiary) {
    state.stock.coins += 3
    log('Пасіка · +3 монети')
    persist()
  }

  view?.render(state, dt)
  if (simulationDt > 0) state.jobs.forEach((job, index) => {
    if (!job || (view && !view.atWork(index))) return
    job.elapsed += simulationDt
    if (job.elapsed >= actions[job.action].duration) {
      state.jobs[index] = null
      log(finishJob(job.action, state))
      persist()
    }
  })

  if (now - lastRefresh > 100) {
    refresh()
    lastRefresh = now
  }
  if (now - lastAutoSave > 2500) {
    persist()
    lastAutoSave = now
  }
  if (lastNotice && now - lastNotice > 3700) {
    notice.classList.remove('visible')
    lastNotice = 0
  }
  placeOverlays()
  requestAnimationFrame(frame)
}

refresh()
requestAnimationFrame(frame)
