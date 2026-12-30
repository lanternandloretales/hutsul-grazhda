import './style.css'
import { GameAudio } from './core/audio'
import { seasonAt } from './core/calendar'
import { cancelOrder, createLoop, order, setSpeed } from './core/game'
import { importSave, load, migrateAutosave, save, saveTitle } from './core/saves'
import { newGame, type GameState } from './core/state'
import { dayPartHours, weatherAt } from './core/weather'
import { Scene } from './render/scene'
import { pairedSprites, SpriteLibrary } from './render/sprites'
import type { Good, Meal } from './entities/inventory'
import { actions, blocked, harvestYield, siteActions, sitePosition, sites, type ActionKey } from './systems/actions'
import { gateOpen } from './systems/animals'
import { hasInterior } from './systems/construction'
import { interiorTargetAvailable, isInteriorTarget, toggleLoom } from './systems/interior'
import { away, barter, buyAnimal, departForFair, inviteMerchant, offersAt, openMarket, trade } from './systems/market'
import { answerElder, debugElderVisit } from './systems/elder'
import { answerEvent, previewFeast } from './systems/community'
import { answerGuest } from './systems/visitor'
import { succeed } from './systems/dynasty'
import { Hud } from './ui/hud'
import { defaultYardSlots, elderPlace, guestPlace, merchantPlace, forest, home, isYardProp, meadow, type Point, type YardProp } from './world/map'

async function start(root: HTMLElement) {
  let state = newGame()
  let hasGame = false
  let startupNotice: string | undefined
  try {
    const saved = load('auto')
    if (saved) {
      state = saved
      hasGame = true
    }
  }
  catch { startupNotice = 'Не вдалося відкрити автозбереження. За потреби завантажте місце або файл JSON.' }

  if (!startupNotice) {
    try { migrateAutosave() }
    catch { startupNotice = 'Не вдалося створити резервну копію. Експортуйте поступ у JSON.' }
  }

  function autosave() {
    if (!hasGame) return
    try { save('auto', state) }
    catch {
      if (!storageWarning) hud.notify('Автозбереження недоступне. Поступ можна експортувати у файл JSON.')
      storageWarning = true
      return
    }
    storageWarning = false
  }

  let storageWarning = false
  let uiTime = 0
  let session = 0
  let skipElapsed = true
  let scene: Scene | undefined
  const library = new SpriteLibrary()
  const campReady = Promise.all([
    library.imageUrl('elder_portrait'), library.imageUrl('card_frame_parchment_vertical'),
    library.preload(['elder_idle', 'hero_daily_full', 'campfire', 'tent_military']),
  ])
  const audio = new GameAudio()
  audio.setMix(state.settings)
  audio.visibility(document.hidden)
  for (const event of ['pointerdown', 'pointerup', 'touchend', 'keydown'])
    root.addEventListener(event, () => audio.unlock(), { passive: true, capture: true })
  window.addEventListener('pagehide', () => audio.visibility(true))
  window.addEventListener('pageshow', () => audio.visibility(document.hidden))
  document.addEventListener('visibilitychange', () => audio.visibility(document.hidden))
  const loop = createLoop(message => hud.notify(message), action => {
    if (action === 'chop' || action === 'chopGrove') audio.play('fall')
  }, () => {
    if (scene) scene.storm.steam = 1.35
    audio.quench()
  })
  let indoors = false
  let swapping = false
  let selectedProp: YardProp | undefined
  function swapMode(active: boolean) {
    swapping = active
    selectedProp = undefined
    if (active) {
      loop.stopMoving(state)
      hud.closePanel()
    }
    scene?.yardSwap(active)
    hud.yardSwap(active)
  }
  function swapTo(destination: number) {
    if (!selectedProp || destination < 0 || destination >= state.yardPropSlots.length) return
    const slots = state.yardPropSlots
    const from = slots.indexOf(selectedProp)
    if (from !== destination) {
      slots[from] = slots[destination]
      slots[destination] = selectedProp
      autosave()
    }
    selectedProp = undefined
    scene?.yardSwap(true)
    hud.yardSwap(true)
  }
  function interior(next: boolean) {
    if (next && (!hasInterior(state.plots.cabin.stage) || away(state, 'hero'))) return
    if (swapping) swapMode(false)
    if (next !== indoors) loop.stopMoving(state)
    indoors = next
    scene?.interior(next)
    hud.interior(next)
    hud.updated(state)
  }
  function replace(next: GameState) {
    session++
    lastTap = undefined
    state = next
    hasGame = true
    uiTime = 0
    skipElapsed = true
    loop.reset()
    hud.resetSession()
    scene?.reset(state)
    interior(false)
    audio.reset(state.settings)
    autosave()
  }

  function converse(id: string) {
    if ((id === 'elder' && scene?.residentInside('elder')) || (id === 'spouse' && scene?.residentInside('spouse'))) {
      if (away(state,'hero')) return hud.notify('Герой у дорозі на ярмарок.')
      interior(true)
      if (id === 'elder') hud.showElder()
      else hud.showSpouse()
      return
    }
    if (indoors) interior(false)
    hud.closePanel()
    scene?.focusObject(id)
    const show = () => {
      if (id === 'elder') hud.showElder()
      if (id === 'guest') hud.showGuest()
      if (id === 'merchant') hud.showMarket('merchant')
      if (id === 'spouse') hud.showSpouse()
    }
    const spot = id === 'elder' ? elderPlace : id === 'guest' ? guestPlace : id === 'merchant' ? merchantPlace
      : state.dynasty.spouse.job ? sitePosition(state, state.dynasty.spouse.job.target) : sitePosition(state, 'cabin')
    if (away(state, 'hero')) hud.notify('Герой у дорозі на ярмарок.')
    else loop.move(state, { x: spot.x + .8, y: spot.y + .4 }, true, show, id)
    hud.updated(state)
  }

  function issue(id: string, action: ActionKey, meal?: Meal) {
    let summary = ''
    const reason = order(state, id, action, message => { summary = message }, meal)
    if (!reason) {
      loop.stopMoving()
      if (action === 'sleep') hud.closePanel()
    }
    hud.notify(reason ?? (summary || 'Додано до черги · ' + actions[action].name))
    hud.updated(state)
  }

  function locate(good: Good) {
    const hero = state.hero.position
    const distance = (id: string) => {
      const p = sitePosition(state, id)
      return Math.hypot((p.x - hero.x) * 16 / 9, p.y - hero.y)
    }
    const nearest = Object.keys(sites).filter(id => siteActions(state, id).some(key =>
      harvestYield(state, id, key)[good] && !blocked(state, id, key)
    )).sort((a, b) => distance(a) - distance(b))[0]
    if (nearest) target(nearest, true)
    else if (openMarket(state, 'merchant') && offersAt(state, 'merchant').some(item => item === good)) converse('merchant')
    else {
      const advice: Partial<Record<Good, string>> = {
        tiles: 'Косівські кахлі продають на ярмарку після поручительства Старого від другого року.',
        stone: 'Камінь є на березі біля кладки. Від п’ятого дня його також продає купець.',
        logs: 'Колоди продає купець. Дерева відростають на узліссі зі зміною сезону, окрім зими.',
        rope: 'Мотузку можна придбати в купця взимку або на ярмарку.',
        herbs: 'Зберіть трави з кущів афин. Кущі відновлюються за три доби.',
        boards: 'У столярні розпиляйте колоду на дошки.',
        tools: 'Викуйте інструменти в кузні або придбайте їх на ярмарку.',
      }
      hud.notify(advice[good] ?? 'Поблизу немає готового джерела. Перевірте товари купця або ярмарку.')
    }
  }

  let lastTap: { id: string; time: number } | undefined
  function target(id: string, fromMenu = false) {
    if (swapping) {
      if (fromMenu) swapMode(false)
      else {
        if (id.startsWith('yard-slot-')) swapTo(Number(id.slice('yard-slot-'.length)))
        else if (isYardProp(id) && state.buildings[id]) {
          if (selectedProp) swapTo(state.yardPropSlots.indexOf(id))
          else {
            selectedProp = id
            scene?.yardSwap(true, id)
            hud.yardSwap(true, id)
          }
        }
        return
      }
    }
    if (id === 'hero') {
      hud.heroDetails()
      return
    }

    if (indoors && (id === 'elder' || id === 'spouse')) {
      hud.closePanel()
      if (id === 'elder') hud.showElder()
      else hud.showSpouse()
      return
    }
    if (indoors && id === 'door') {
      hud.closePanel()
      return !!loop.moveInside(state, 'door', () => interior(false))
    }
    if (id === 'furnish' || isInteriorTarget(id)) {
      if (isInteriorTarget(id) && !interiorTargetAvailable(state, id)) return
      if (!indoors) interior(true)
      if (indoors) {
        if (id === 'furnish') hud.openTarget(id)
        else {
          hud.closePanel()
          const destination = loop.moveInside(state, id, () => {
            hud.openTarget(id)
          })
          if (!destination) hud.notify('До цього місця немає проходу.')
          return !!destination
        }
      }
      return
    }
    const time = performance.now()
    const quick = !fromMenu && hud.worldTarget === id && lastTap?.id === id && time - lastTap.time < 400
    lastTap = fromMenu || quick ? undefined : { id, time }
    if (quick) {
      if (['elder', 'guest', 'merchant', 'spouse'].includes(id)) return converse(id)
      const action = siteActions(state, id)[0]
      if (['chop', 'chopGrove', 'uproot', 'forage', 'clear', 'pickMushrooms', 'pickApples'].includes(action)) return issue(id, action)
    }
    if (fromMenu) {
      if (indoors) interior(false)
      scene?.camera.focus(sitePosition(state, id))
    }
    hud.openTarget(id)
  }

  function toggleGate() {
    if (!state.buildings.gate) return
    state.gateOverride = !gateOpen(state)
    hud.notify(state.gateOverride ? 'Ворота відчинено.' : 'Ворота зачинено.')
    hud.updated(state)
    autosave()
  }

  function moveHero(point: Point, painted: boolean) {
    lastTap = undefined
    if (hud.worldTarget || hud.selected) hud.closePanel()
    if (hasGame && indoors && !hud.dialogOpen && !state.wildlifeEncounter) {
      const destination = loop.moveInside(state, point)
      if (destination) hud.closePanel()
      return destination
    }
    if (hasGame && !indoors && !swapping && !hud.dialogOpen && !away(state, 'hero') && !state.wildlifeEncounter) {
      return loop.move(state, point, painted)
    }
  }

  function changed(message?: string) {
    if (message) hud.notify(message)
    hud.updated(state)
    autosave()
  }

  const hud = new Hud(root, {
    state: () => state,
    visualSeason: () => scene?.season ?? seasonAt(state.hours),
    moving: () => loop.moving,
    speed: value => { setSpeed(state, value); changed() },
    target, converse, locate,
    toggleGate,
    table() {
      if (!state.furnishings.table) return
      state.tableSet = !state.tableSet
      hud.updated(state)
      autosave()
    },
    toggleLoom() {
      if (!toggleLoom(state)) return
      if (hud.target === 'loom') hud.openTarget('furnish')
      hud.updated(state)
      autosave()
    },
    toggleSwap: () => swapMode(!swapping),
    resetYard() {
      state.yardPropSlots = defaultYardSlots()
      selectedProp = undefined
      scene?.yardSwap(swapping)
      hud.yardSwap(swapping)
      hud.notify('Початкові місця відновлено.')
      autosave()
    },
    trade(source, good, deal) {
      const previous = state.money
      changed(trade(state, source, good, deal, text => hud.notify(text)))
      if (state.money !== previous) audio.play('coins')
    },
    barter(source, give, take, amount) {
      const previous = state.stock[give]
      changed(barter(state, source, give, take, amount, text => hud.notify(text)))
      if (state.stock[give] < previous) audio.play('coins')
    },
    buyAnimal(action) {
      const previous = state.money
      changed(buyAnimal(state, action, text => hud.notify(text)))
      if (state.money !== previous) audio.play('coins')
    },
    travel(traveler) {
      const originalTrip = state.market.trip
      const message = departForFair(state, traveler)
      if (state.market.trip !== originalTrip && traveler === 'hero') {
        loop.stopMoving()
        if (indoors) {
          interior(false)
          hud.showMarket('fair')
        }
      }
      changed(message)
    },
    waitForFair() {
      const trip = state.market.trip
      if (!trip) return
      loop.waitUntil(state, openMarket(state, 'fair') ? trip.returnsAt : trip.arrivesAt, indoors)
      changed()
    },
    elder(choice) {
      const wasEndorsed = state.elder.endorsed
      if (!answerElder(state, choice)) return
      hud.dismissGuest()
      changed(!wasEndorsed && state.elder.endorsed ? 'Відкрито ярмарок і толоку. Завітайте в «Сусіди / Подорожі».' : undefined)
    },
    occasion: entry => audio.occasion(entry),
    community(id, key, choice) {
      if (!answerEvent(state, id, key, choice)) return
      if (id !== 'memorial') audio.play('feast')
      hud.dismissGuest()
      changed(key.startsWith('preview-') ? 'Перегляд завершено.' : 'Рішення збережено в календарі.')
    },
    debug(event) {
      if (event === 'elder') {
        if (debugElderVisit(state)) hud.showElder()
        else hud.notify('Арка Діда завершена.')
      } else if (event === 'merchant') {
        inviteMerchant(state)
        hud.showMarket('merchant')
      } else {
        hud.showCommunity(event, previewFeast(state, event))
      }
      changed()
    },
    order: issue,
    cancel(index) {
      hud.notify(cancelOrder(state, index))
      autosave()
      hud.updated(state)
    },
    focus(id) {
      if (indoors) interior(false)
      const point = id === 'hero' ? state.hero.position : id === 'forest' ? forest : id === 'meadow' ? meadow : home
      scene?.camera.focus(point)
    },
    interior,
    save(id, title) {
      try {
        save(id, state, title)
        hud.notify(`Записано · ${saveTitle(id)}`)
        hud.refreshPanel(true)
      } catch { hud.notify('Браузер не дав записати збереження. Скористайтеся експортом JSON.') }
    },
    load(id) {
      try {
        const next = load(id)
        if (!next) { hud.notify('Це місце порожнє.'); return }
        replace(next)
        hud.notify(`Завантажено · ${saveTitle(id)}`)
      } catch { hud.notify('Не вдалося прочитати збереження.') }
    },
    async import(file) {
      const current = ++session
      try {
        const next = await importSave(file)
        if (session !== current) return
        replace(next)
        hud.notify('Поступ відновлено з файлу JSON.')
      } catch {
        if (session === current) hud.importError()
      }
    },
    guest(reply) {
      const message = answerGuest(state, reply, text => hud.notify(text))
      if (!message) return
      hud.dismissGuest()
      hud.notify(message)
      hud.updated(state)
      autosave()
    },
    wildlifeSeen: autosave,
    newGame(name, preferred) {
      const next = newGame(name, preferred)
      const { muted, musicVolume, ambienceVolume, sfxVolume } = state.settings
      Object.assign(next.settings, { muted, musicVolume, ambienceVolume, sfxVolume })
      replace(next)
    },
    familyChanged: () => changed(),
    settings(settings) {
      Object.assign(state.settings, settings)
      if (settings.freeTime !== undefined && !loop.moving && !state.hero.queue.length)
        setSpeed(state, settings.freeTime ? state.lastSpeed : 0)
      audio.setMix(state.settings)
      changed()
    },
    sound: effect => audio.play(effect),
    succession() {
      const message = succeed(state)
      if (!message) return
      loop.reset()
      scene?.reset(state)
      audio.play('feast')
      changed(message)
    },
  }, library)

  if (!hasGame) hud.startGame(true)
  hud.updated(state)
  if (startupNotice) hud.notify(startupNotice)
  try { scene = await Scene.create(hud.field, target, moveHero, library, seasonAt(state.hours)) }
  catch (error) {
    console.error(error)
    hud.field.innerHTML = '<p class="renderer-error parchment">Не вдалося відкрити карту. Перевірте, чи доступна текстура карти та чи підтримує браузер WebGL.</p>'
    return
  }
  const view = scene
  await campReady
  await library.preload(pairedSprites)
  view.reset(state)
  view.interior(indoors)
  view.yardSwap(swapping, selectedProp)
  view.app.ticker.add(ticker => {
    const elapsed = skipElapsed || document.hidden ? 0 : Math.min(ticker.elapsedMS / 1000, .25)
    skipElapsed = false
    const generation = state.dynasty.generation
    const speedBefore = state.speed
    if (hasGame && hud.effectiveSpeed) loop.advance(state, elapsed, indoors)
    if (speedBefore && !state.speed) {
      hud.updated(state)
      autosave()
    }
    if (state.dynasty.generation !== generation) {
      view.reset(state)
      audio.play('feast')
      autosave()
    }
    if (hasGame && !document.hidden && !hud.dialogOpen) {
      if (hud.showWildlifeEncounter()) autosave()
      else if (state.elder.visit === 'intro') hud.showElder()
    }
    view.render(state, elapsed, hud.selected, hud.target, hud.eventOpen, loop.moving, hud.atmospherePreview, hud.effectiveSpeed, loop.routeFor(state, indoors), hud.conversation)
    hud.positionOverlay(view, state)
    const preview = hud.atmospherePreview
    const activity = loop.activity
    if (hasGame) audio.update(state, {
      indoors, storm: view.storm, season: view.season, camera: view.camera.mapCenter,
      weather: preview.weather ?? weatherAt(state.hours, view.season),
      hour: preview.time ? dayPartHours[preview.time] : state.hours % 24,
      walking: activity.walking, working: activity.working, quiet: !hud.effectiveSpeed,
    })
    uiTime += elapsed
    if (uiTime >= .16) {
      uiTime = 0
      hud.updated(state)
    }
  })
  window.setInterval(() => {
    autosave()
    hud.refreshAutosave()
  }, 15_000)
  window.addEventListener('pagehide', autosave)
  document.addEventListener('visibilitychange', () => {
    skipElapsed = true
    hud.updated(state)
    if (document.visibilityState === 'hidden') autosave()
  })
}

const root = document.querySelector<HTMLElement>('#app')
if (root) void start(root)
if (import.meta.env.PROD && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  const base = new URL(import.meta.env.BASE_URL, document.baseURI)
  void navigator.serviceWorker.register(new URL('sw.js', base)).catch(error => {
    console.warn('Офлайн-кеш гри недоступний.', error)
  })
}
