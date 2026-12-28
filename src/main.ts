import './style.css'
import { createLoop, order } from './core/game'
import { decode, load, save, saveTitle } from './core/saves'
import { newGame, type GameState } from './core/state'
import { Scene } from './render/scene'
import { SpriteLibrary } from './render/sprites'
import { actions, sites } from './systems/actions'
import { gateOpen } from './systems/animals'
import { hasInterior } from './systems/construction'
import { isInteriorTarget } from './systems/interior'
import { trade } from './systems/market'
import { answerGuest } from './systems/visitor'
import { Hud } from './ui/hud'
import { forest, home, meadow } from './world/map'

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
  let scene: Scene | undefined
  const library = new SpriteLibrary()
  const loop = createLoop(message => hud.notify(message))
  let indoors = false
  function interior(next: boolean) {
    if (next && !hasInterior(state.plots.cabin.stage)) return
    indoors = next
    scene?.interior(next)
    hud.interior(next)
  }
  function replace(next: GameState) {
    state = next
    hasGame = true
    loop.reset()
    interior(false)
    scene?.reset(state.hero.position)
    hud.dismissGuest()
    hud.names.close()
    hud.closePanel()
    hud.updated(state)
    autosave()
  }

  function target(id: string, fromMenu = false) {
    if (id === 'hero') {
      hud.select()
      return
    }
    if (id === 'guest') {
      hud.showGuest()
      return
    }
    if (id === 'spouse') {
      hud.showSpouse()
      return
    }
    if (isInteriorTarget(id)) {
      if (!indoors) interior(true)
      if (indoors) {
        hud.select()
        hud.openTarget(id)
      }
      return
    }
    if (id === 'gate' && !fromMenu && state.buildings.gate) {
      toggleGate()
      return
    }
    if (!hud.selected && !fromMenu) {
      hud.notify(`Спершу виберіть героя (${state.hero.name}) на нижній панелі.`)
      return
    }
    hud.select()
    if (fromMenu) {
      if (indoors) interior(false)
      scene?.camera.focus(sites[id])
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

  const hud = new Hud(root, {
    state: () => state,
    speed: value => { state.speed = value; hud.updated(state) },
    target,
    toggleGate,
    table() {
      state.tableSet = !state.tableSet
      hud.updated(state)
      autosave()
    },
    trade(good, deal) {
      const message = trade(state, good, deal)
      if (message) hud.notify(message)
      hud.updated(state)
      autosave()
    },
    order(id, action) {
      const reason = order(state, id, action)
      hud.notify(reason ?? `Додано до черги · ${actions[action].name}`)
      hud.updated(state)
    },
    cancel(index) {
      state.hero.queue.splice(index, 1)
      hud.notify('Завдання скасовано.')
      hud.updated(state)
    },
    focus(id) {
      if (indoors) interior(false)
      const point = id === 'hero' ? state.hero.position : id === 'forest' ? forest : id === 'meadow' ? meadow : home
      scene?.camera.focus(point)
    },
    interior,
    save(id) {
      try {
        save(id, state)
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
      try {
        if (file.size > 1_000_000) throw new Error('Файл завеликий для збереження гри.')
        replace(decode(await file.text()))
        hud.notify('Поступ відновлено з файлу JSON.')
      } catch { hud.notify('Не вдалося відкрити файл збереження. Перевірте формат і версію гри.') }
    },
    guest(reply) {
      const message = answerGuest(state, reply)
      if (!message) return
      hud.dismissGuest()
      hud.notify(message)
      hud.updated(state)
      autosave()
    },
    wildlifeSeen: autosave,
    newGame: (name, preferred) => replace(newGame(name, preferred)),
    familyChanged() {
      hud.updated(state)
      autosave()
    },
  }, library)

  hud.updated(state)
  if (!hasGame) hud.startGame(true)
  if (startupNotice) hud.notify(startupNotice)
  try { scene = await Scene.create(hud.field, target, library) }
  catch (error) {
    console.error(error)
    hud.field.innerHTML = '<p class="renderer-error parchment">Не вдалося відкрити карту. Перевірте, чи доступна текстура карти та чи підтримує браузер WebGL.</p>'
    return
  }
  const view = scene
  view.reset(state.hero.position)
  let uiTime = 0
  view.app.ticker.add(ticker => {
    const elapsed = Math.min(ticker.elapsedMS / 1000, .25)
    if (hasGame && !hud.names.open) loop.advance(state, elapsed)
    if (hasGame && hud.showWildlifeEncounter()) autosave()
    view.render(state, elapsed, hud.selected, hud.target, hud.eventOpen)
    uiTime += elapsed
    if (uiTime >= .16) {
      uiTime = 0
      hud.updated(state)
    }
  })
  window.setInterval(() => {
    autosave()
    hud.refreshPanel(true)
  }, 15_000)
  window.addEventListener('pagehide', autosave)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') autosave()
  })
}

const root = document.querySelector<HTMLElement>('#app')
if (root) void start(root)
