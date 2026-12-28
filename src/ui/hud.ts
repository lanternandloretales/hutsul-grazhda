import { calendar, holidayAt, seasons, type Season } from '../core/calendar'
import { exportSave, saveIds, saveTitle, slotDescription, type SaveId } from '../core/saves'
import type { GameState, Speed } from '../core/state'
import { dayPartHours, dayParts, previewWeather, weatherAt, weatherNames, type AtmospherePreview } from '../core/weather'
import { dialect, foodCount, goods, tableFoods, type Good } from '../entities/inventory'
import { brides, isBride, suggestedName, type BrideId, type FamilyEvent } from '../entities/family'
import { needs, type Need } from '../entities/person'
import type { SpriteKey } from '../render/assetPaths'
import { currency, itemArt } from '../render/itemArt'
import type { SpriteLibrary } from '../render/sprites'
import { elderAsset, heroAsset, spouseAsset, treeName } from '../render/variants'
import { actionPrice, actions, blocked, food, getCost, siteActions, treeIndex, type ActionKey } from '../systems/actions'
import { gateOpen, isLivestockAction, livestockActions, livestockOffers, type LivestockAction } from '../systems/animals'
import { buildings, buildingStage, constructionLock, dwelling, dwellingPhase, hasInterior, hasShelter, hayCapacity, stageHints } from '../systems/construction'
import { interiorTargetAvailable, interiorTargets, roomLevel, stoveNames, type InteriorTarget } from '../systems/interior'
import { animalBlock, animalPrice, away, barterCost, fairAnimals, fairTravelHours, marketGoods, marketPrice, offersAt, openMarket,
  travelers, type Deal, type MarketGood, type MarketSource, type Traveler } from '../systems/market'
import { communityEvents, eventCard, eventEffects, eventOptions, eventTitle, nextFeasts, queueEvent, seasonalFeasts,
  type CommunityEvent, type SeasonalFeast } from '../systems/community'
import { elderCard, elderPresent } from '../systems/elder'
import { replies, visitorName, type Reply } from '../systems/visitor'
import { wildlifeEvents } from '../systems/wildlife'
import { buildingIds, plots, yardProps, type BuildingId, type YardProp } from '../world/map'
import { NameDialog } from './names'

type Menu = keyof typeof menus | 'settings'
type FamilyMember = 'hero' | 'spouse' | number
const menus = {
  build: ['⌂', 'Будівництво', 'Житло, город і господарські споруди'],
  store: ['▤', 'Комора', 'Запаси в торбі та біля намету'],
  craft: ['⚒', 'Ремесла', 'Хатні й дворові ремесла'],
  travel: ['◇', 'Сусіди / Подорожі', 'Краєвиди та візити сусідів'],
  home: ['△', 'У хату', 'Знайти намет або зведену колибу'],
  family: ['♧', 'Родина', 'Імена та події родини'],
  saves: ['▣', 'Збереження', 'Автозбереження, три місця та файли JSON'],
}
function plotStatus(state: GameState, id: string) {
  const { stage, readyAt } = state.plots[id]
  if (dwellingPhase(stage)) return dwelling[stage].label
  if (stage === 'sown' && readyAt <= state.hours) return 'Бульба достигла'
  const labels = {
    tree: 'Стоїть смерека', stump: 'Треба викорчувати пень', rocks: 'Лишилися валуни',
    empty: 'Ділянку розчищено', tilled: 'Землю скопано', sown: 'Бульбу посаджено',
  }
  return labels[stage]
}

function buildingStatus(state: GameState, id: BuildingId) {
  const level = state.buildings[id]
  const phase = buildings[id].phases[level - 1]
  if (!phase) return 'Місце під забудову'
  if (id === 'gate') return `${phase.label} · ${gateOpen(state) ? 'Відчинено' : 'Зачинено'}`
  if (id === 'woodshed') return `Дрова · ${state.stock.wood}`
  if (id === 'haystack') return `Сіно · ${state.stock.hay} / ${hayCapacity}`
  return phase.label
}
function buildingTitle(state: GameState, id: BuildingId) {
  const stage = buildingStage(state)
  if (id === 'smokehouse' && stage < 2 && state.buildings.smokehouse < 2) return 'Сушарня-навіс'
  if (id === 'stable' && stage < 3 && state.buildings.stable < 3) return 'Кошара'
  if (id === 'gate' && stage < 2 && state.buildings.gate < 2) return 'Засіка й ворота'
  if (id === 'well' && stage === 1 && state.buildings.well < 2) return 'Криниця-журавель'
  return buildings[id].name
}

const buildPreviews = [
  ['Зрубна колиба', 'Город'],
  ['Крита криниця', 'Комора'],
  ['Замкнена ґражда', 'Тепла стайня'],
  [],
]
const needClass: Record<Need, string> = { satiety: 'satiety', warmth: 'warmth', rest: 'rest', health: 'health' }
const fmt = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 })
const help = (label: string, tip: string, className = '') =>
  `<button type="button" class="tip ${className}" data-tip="${tip}" aria-label="${label.startsWith('<') ? tip : `${label}. ${tip}`}" aria-expanded="false">${label}</button>`
const button = (label: string, data: string, disabled = false) =>
  `<button type="button" ${data}${disabled ? ' disabled' : ''}>${label}</button>`
const escapeText = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const art = (key: SpriteKey, className = 'slot-art') => `<img class="${className}" data-art="${key}" alt="" decoding="async">`
const frame = (vertical = false) => art(vertical ? 'card_frame_parchment_vertical' : 'card_frame_parchment', 'slot-frame')
const portraitCard = (key?: SpriteKey) => `<span class="portrait-card">${frame(true)}${key ? art(key) : ''}</span>`
const icon = (good: Good) => itemArt[good]

function wallet(state: GameState) {
  const quantities = [Math.floor(state.money / 60), Math.floor(state.money % 60), (state.money % 1) * 4]
  return `<div class="wallet">${currency.map(({ art: key, name }, index) =>
    `<div class="square-slot">${frame()}${art(key)}<span class="slot-count">${quantities[index]}</span><span class="slot-label">${name}</span></div>`).join('')}</div>`
}

function inventory(state: GameState, keys: readonly Good[]) {
  return `<div class="inventory-grid">${keys.map(key => {
    const asset = icon(key)
    const label = dialect[key] ? help(goods[key], dialect[key]!) : goods[key]
    return `<div class="square-slot">${frame()}${asset ? art(asset) : ''}<span class="slot-count">${state.stock[key]}</span><span class="slot-label">${label}</span></div>`
  }).join('')}</div>`
}

export interface HudCallbacks {
  state: () => GameState
  visualSeason: () => Season
  speed: (speed: Speed) => void
  target: (id: string, fromMenu?: boolean) => void
  toggleGate: () => void
  table: () => void
  trade: (source: MarketSource, good: MarketGood, deal: Deal) => void
  barter: (source: MarketSource, give: MarketGood, take: MarketGood, amount: number) => void
  buyAnimal: (action: LivestockAction) => void
  travel: (traveler: Traveler) => void
  waitForFair: () => void
  elder: (choice: string) => void
  community: (id: CommunityEvent, key: string, choice: string) => void
  debug: (event: 'elder' | 'merchant' | SeasonalFeast) => void
  order: (id: string, action: ActionKey) => void
  cancel: (index: number) => void
  focus: (id: string) => void
  interior: (indoors: boolean) => void
  toggleLoom: () => void
  toggleSwap: () => void
  resetYard: () => void
  save: (id: SaveId) => void
  load: (id: SaveId) => void
  import: (file: File) => Promise<void>
  guest: (reply: Reply) => void
  wildlifeSeen: () => void
  newGame: (name: string, preferred: GameState['family']['preferred']) => void
  familyChanged: () => void
}

export class Hud {
  readonly atmospherePreview: AtmospherePreview = {}
  private panel: HTMLElement
  private guest: HTMLDialogElement
  private tooltip: HTMLElement
  private toast: HTMLElement
  private activeTip?: HTMLElement
  private pinnedTip = false
  private card: HTMLButtonElement
  readonly names: NameDialog
  private input: HTMLInputElement
  private menu?: Menu
  private marketView?: MarketSource
  private calendarOpen = false
  private showEmpty = false
  private barterGive?: MarketGood
  private barterTake?: MarketGood
  private barterAmount = 1
  private debugFeast: SeasonalFeast = 'christmas'
  private weddingNaming = false
  private panelMarkup = ''
  private lastSpeed?: Speed
  private lastQueue = ''
  private lastStatus = ''
  private notices = 0
  private indoors = false
  selected = false
  target?: string

  constructor(private root: HTMLElement, private callbacks: HudCallbacks, private library: SpriteLibrary) {
    root.innerHTML = `
      <header class="hud-top wood">
        <div class="game-title" aria-label="Гуцульська ґражда"><span class="brand-mark" aria-hidden="true">❖</span><span>Гуцульська <strong>ґражда</strong></span></div>
        <div class="chronicle"><strong data-date></strong><span><span data-season></span><i></i><span data-weather></span></span></div>
        <div class="clock"><span data-sun aria-hidden="true">☀</span><strong data-time></strong></div>
        <div class="speeds" role="group" aria-label="Швидкість часу">
          ${button('Ⅱ', 'data-speed="0" aria-label="Пауза"')}${[1, 2, 4].map(speed => button(`${speed}×`, `data-speed="${speed}" aria-label="Швидкість ${speed}×"`)).join('')}
        </div>
        ${button('⚙', 'class="settings-toggle" data-menu="settings" aria-label="Налаштування" aria-expanded="false"')}
        <div class="holdings">
          ${help(art('item_florins', 'holding-icon') + '<span data-money></span>', '1 ринський дорівнює 60 крейцарам. Дрібний обмін у грі враховує чверті крейцара.', 'holding money')}
          ${help('<span aria-hidden="true">✦</span><span class="stat-label">Честь</span><strong data-honor></strong>', 'Честь у горах. Відповіді в розмові з гостем змінюють вашу репутацію.', 'holding')}
          ${help(art('item_logs', 'holding-icon') + '<span class="stat-label">Колоди</span><strong data-logs></strong>', 'Колоди для будівництва й коління дров.', 'holding timber')}
          ${help(art('item_firewood', 'holding-icon') + '<span class="stat-label">Дрова</span><strong data-fuel></strong>', 'Дрова для вогнища й печі. Хмиз обліковується окремо в коморі.', 'holding timber')}
          ${help('<span aria-hidden="true">✿</span><span class="stat-label">Їжа</span><strong data-food></strong>', 'Їжа. Наявні порції борошна, ягід та бульби.', 'holding')}
        </div>
      </header>
      <div class="field" data-field></div>
      <div class="field-caption"><span aria-hidden="true">◇</span> <span data-location>Подвір’я біля потічка</span></div>
      <div class="field-tools">
        ${button('Надвір', 'data-outside class="wood" hidden')}
        ${button('◎', 'data-focus="hero" class="wood" aria-label="Перемістити камеру до героя"')}
        ${help('?', 'Камера: перетягніть карту мишею чи пальцем або натискайте WASD. Для наказу виберіть героя й торкніться об’єкта.', 'wood')}
      </div>
      <div class="yard-tools">
        ${button('Поміняти місцями', 'data-swap class="wood" aria-pressed="false" hidden')}
        ${button('Скинути місця', 'data-reset-yard class="wood" hidden')}
      </div>
      <aside class="work-panel parchment" data-panel aria-label="Дії й меню" hidden></aside>
      <section class="lower" aria-label="Персонажі й господарство">
        <div class="field-status"><span class="instruction" data-status></span><span class="notice" data-toast role="status" hidden></span></div>
        <div class="hud-bottom wood">
          <div class="hero-card">
          <button type="button" class="character" data-hero aria-pressed="false">
            ${portraitCard('hero_daily_portrait')}
            <span class="character-info"><strong data-hero-name></strong><small>Колишній цісарський вояк</small>
              <span class="needs">${(Object.keys(needs) as Need[]).map(key => `<span class="need ${needClass[key]}" data-need="${key}"><span>${needs[key]}</span><span class="track"><span></span></span></span>`).join('')}</span>
            </span>
          </button>
          ${button('✎', 'class="edit-hero" data-edit-name="hero" aria-label="Змінити ім’я героя"')}
          </div>
          <button type="button" class="spouse-card" data-spouse hidden>${portraitCard()}<span data-spouse-name></span></button>
          <div class="orders" data-queue aria-label="Черга наказів"></div>
          <nav class="menus" aria-label="Господарство">${Object.entries(menus).map(([key, [icon, label]]) =>
            button(`<span aria-hidden="true">${icon}</span><small>${label}</small>`, `data-menu="${key}" aria-label="${label}" aria-expanded="false"`)).join('')}</nav>
        </div>
      </section>
      <dialog class="guest-dialog parchment" data-guest aria-labelledby="visitor-title"></dialog>
      <dialog class="name-dialog wood" data-names aria-labelledby="name-title"></dialog>
      <input type="file" accept=".json,application/json" data-import-file hidden>
      <div class="tooltip parchment" data-tooltip role="tooltip" popover="manual"></div>
      <div class="rotate-cover" data-rotate>
        <div class="parchment rotate-card"><b aria-hidden="true">↻</b><p>Поверніть телефон горизонтально для кращої гри</p>${button('Продовжити', 'data-dismiss-rotate')}</div>
      </div>`
    this.panel = this.get('[data-panel]')
    this.guest = this.get('[data-guest]')
    this.names = new NameDialog(this.get('[data-names]'))
    this.tooltip = this.get('[data-tooltip]')
    this.toast = this.get('[data-toast]')
    this.card = this.get('[data-hero]')
    this.input = this.get('[data-import-file]')
    library.paint(root)
    this.input.addEventListener('change', () => {
      const file = this.input.files?.[0]
      this.input.value = ''
      if (file) void this.callbacks.import(file)
    })
    this.guest.addEventListener('cancel', event => {
      if (this.guest.dataset.event !== 'wildlife') return
      event.preventDefault()
      this.dismissWildlife()
    })
    root.addEventListener('click', event => this.onClick(event))
    this.panel.addEventListener('change', event => {
      const control = event.target
      if (!(control instanceof HTMLSelectElement)) return
      const { value } = control
      if (control.dataset.barter === 'give') this.barterGive = value as MarketGood
      if (control.dataset.barter === 'take') this.barterTake = value as MarketGood
      if (control.dataset.barter === 'amount') this.barterAmount = Number(value)
      if ('debugFeast' in control.dataset && seasonalFeasts.includes(value as SeasonalFeast)) this.debugFeast = value as SeasonalFeast
      const preview = this.atmospherePreview
      if (control.dataset.preview === 'season') preview.season = seasons.find(season => season === value)
      if (control.dataset.preview === 'weather') preview.weather = previewWeather.find(weather => weather === value)
      if (control.dataset.preview === 'time') preview.time = Object.keys(dayParts).find(part => part === value) as keyof typeof dayParts | undefined
      this.updated(this.callbacks.state())
    })
    root.addEventListener('pointerover', event => {
      if (event.pointerType !== 'mouse' || this.pinnedTip) return
      const tip = this.tipTarget(event.target)
      if (tip && tip !== this.activeTip) this.showTip(tip, false)
    })
    root.addEventListener('pointerout', event => {
      if (!this.pinnedTip && this.activeTip && !this.activeTip.contains(event.relatedTarget as Node | null)) this.closeTip()
    })
    document.addEventListener('pointerdown', event => {
      if (this.activeTip && !this.activeTip.contains(event.target as Node) && !this.tooltip.contains(event.target as Node)) this.closeTip()
    })
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        if (this.activeTip) this.closeTip()
        else if (!this.guest.open && !this.names.open) this.closePanel()
      }
    })
    window.addEventListener('resize', () => this.closeTip())
  }

  get field() { return this.get<HTMLElement>('[data-field]') }
  get dialogOpen() { return this.guest.open || this.names.open }
  get eventOpen() {
    return this.marketView === 'fair' && this.menu === 'travel' && openMarket(this.callbacks.state(), 'fair')
      || this.guest.open && ['courtship', 'celebration'].includes(this.guest.dataset.event ?? '')
      || this.names.open && this.weddingNaming
  }

  updated(state: GameState) {
    this.get('[data-swap]').hidden = this.indoors || !yardProps.some(id => state.buildings[id] > 0)
    const date = calendar(state.hours)
    const season = this.callbacks.visualSeason()
    const preview = this.atmospherePreview
    const weather = preview.weather ?? weatherAt(state.hours, season)
    const previewHour = preview.time ? dayPartHours[preview.time] : undefined
    this.set('[data-date]', date.date)
    this.set('[data-season]', season)
    this.set('[data-weather]', weatherNames[weather])
    this.set('[data-time]', previewHour === undefined ? date.time : `${String(previewHour).padStart(2, '0')}:00`)
    this.set('[data-sun]', (previewHour === undefined ? date.night : preview.time === 'night') ? '☾' : '☀')
    const florins = Math.floor(state.money / 60)
    this.set('[data-money]', `${florins ? `${florins} р. ` : ''}${fmt.format(state.money % 60)} кр.`)
    this.library.show(this.get('.holding.money .holding-icon'), state.money >= 60 ? 'item_florins'
      : state.money >= 1 ? 'item_kreuzers' : 'item_cut_coins')
    this.set('[data-honor]', String(state.honor))
    this.set('[data-logs]', String(state.stock.logs))
    this.set('[data-fuel]', String(state.stock.wood))
    this.set('[data-food]', String(foodCount(state.stock)))
    this.set('[data-hero-name]', state.hero.name)
    this.library.show(this.get('[data-hero] .slot-art'), heroAsset(state, 'portrait', this.eventOpen, season))
    const spouse = this.get<HTMLButtonElement>('[data-spouse]')
    spouse.hidden = !state.family.spouse
    if (state.family.spouse) {
      this.set('[data-spouse-name]', state.family.spouse)
      spouse.setAttribute('aria-label', `Поговорити з ${state.family.spouse}`)
      let image = spouse.querySelector<HTMLImageElement>('.slot-art')
      if (!image) {
        spouse.querySelector('.portrait-card')!.insertAdjacentHTML('beforeend', art(spouseAsset(state, 'portrait', this.eventOpen, season)))
        image = spouse.querySelector<HTMLImageElement>('.slot-art')!
      }
      this.library.show(image, spouseAsset(state, 'portrait', this.eventOpen, season))
    }
    this.card.setAttribute('aria-label', `Вибрати героя (${state.hero.name})`)
    if (this.lastSpeed !== state.speed) {
      this.lastSpeed = state.speed
      for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-speed]')) button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === state.speed))
    }
    for (const key of Object.keys(needs) as Need[]) {
      const row = this.get<HTMLElement>(`[data-need="${key}"]`)
      const value = Math.round(key === 'rest' ? 100 - state.hero.needs.rest : state.hero.needs[key])
      row.title = `${needs[key]}: ${value}%`
      row.style.setProperty('--value', `${value}%`)
    }
    const status = away(state, 'hero') ? 'Герой вирушив на ярмарок'
      : state.elder.visit ? 'Дід чекає на подвір’ї'
      : openMarket(state, 'merchant') ? 'Мандрівний купець на подвір’ї'
      : state.community.pending.length ? `Події в календарі · ${state.community.pending.length}`
      : state.guest.phase === 'waiting' ? 'Петро чекає на подвір’ї'
      : hasInterior(state.plots.cabin.stage) ? plotStatus(state, 'cabin')
        : this.selected ? 'Торкніться об’єкта на карті, щоб дати наказ' : `Виберіть героя (${state.hero.name}), щоб дати перший наказ`
    if (status !== this.lastStatus) {
      this.lastStatus = status
      this.set('[data-status]', status)
    }
    this.updateQueue(state)
    this.refreshPanel()
  }

  select() {
    this.selected = true
    this.card.setAttribute('aria-pressed', 'true')
  }

  openTarget(id: string) {
    this.closeTip()
    this.menu = undefined
    this.target = id
    this.refreshPanel()
  }

  closePanel() {
    this.closeTip()
    this.target = this.menu = undefined
    this.marketView = undefined
    this.calendarOpen = false
    this.refreshPanel()
  }

  resetSession() {
    this.showEmpty = false
    this.barterGive = this.barterTake = undefined
    this.barterAmount = 1
    this.dismissGuest()
    this.names.close()
    this.closePanel()
  }

  notify(message: string) {
    const current = ++this.notices
    this.toast.textContent = message
    this.toast.hidden = false
    window.setTimeout(() => { if (this.notices === current) this.toast.hidden = true }, 4200)
  }

  showGuest() {
    this.closeTip()
    const state = this.callbacks.state()
    if (state.guest.phase !== 'waiting' || this.guest.open) return
    this.guest.dataset.event = 'visit'
    this.guest.innerHTML = `
      <div class="panel-heading"><h2 id="visitor-title">${visitorName}</h2>${button('×', 'data-close-guest class="close" aria-label="Закрити розмову"')}</div>
      <div class="dialog-character">${portraitCard(heroAsset(state, 'portrait', this.eventOpen, this.callbacks.visualSeason()))}<p class="subtitle">Сусідній ${help('ґазда', 'Господар дому й землі.')}</p></div>
      <blockquote>Слава Ісусу! Я Петро з-за потічка. То тебе звати ${escapeText(state.hero.name)}? Як маєш чим пригостити подорожнього, сядемо біля вогню. А як ні — то я й слову радий.</blockquote>
      <div class="dialog-choices">
        ${button(`${replies.share}<small>−1 їжа · +4 дрова · +3 борошна · +3 Честь</small>`, 'data-reply="share"', !food(state))}
        ${button(`${replies.greet}<small>+2 садивні бульби · +1 Честь</small>`, 'data-reply="greet"')}
        ${button(`${replies.turnAway}<small>−2 Честь</small>`, 'data-reply="turnAway"')}
      </div>`
    this.library.paint(this.guest)
    this.guest.showModal()
  }

  dismissGuest() { if (this.guest.open) this.guest.close() }

  showElder(compromise = false) {
    const state = this.callbacks.state()
    if (!elderPresent(state) || this.dialogOpen) return
    const card = elderCard(state, compromise)
    const actions = card.choices.map(choice => button(
      choice.label + (choice.disabled && choice.hint ? `<small>${choice.hint}</small>` : ''),
      choice.id === 'compromise' ? 'data-elder-page="compromise"' : `data-elder-choice="${choice.id}"`, choice.disabled)).join('') +
      (compromise ? button('Назад до розмови', 'data-elder-page="request"') : '')
    this.showStory('elder', 'Дід-наставник', card.text, actions, elderAsset(this.callbacks.visualSeason(), 'portrait'))
  }

  showCommunity(id: CommunityEvent, key: string) {
    const state = this.callbacks.state()
    if (this.dialogOpen || !state.community.pending.some(entry => entry.id === id && entry.key === key)) return
    const card = eventCard(state, id)
    const actions = eventOptions(state, id).map(choice => button(
      `${choice.label}<small>${eventEffects(choice)}</small>`, `data-answer-event="${id}" data-event-key="${key}" data-choice="${choice.id}"`,
      choice.disabled)).join('')
    const celebration = seasonalFeasts.some(feast => feast === id) || id === 'wedding' || id === 'christening'
    this.showStory(celebration ? 'celebration' : 'story', card.title, card.text, actions, id === 'memorial'
      ? elderAsset(this.callbacks.visualSeason(), 'portrait') : undefined)
  }

  private showStory(kind: string, title: string, description: string, actions: string, image?: SpriteKey) {
    this.closeTip()
    this.guest.dataset.event = kind
    this.guest.innerHTML = `<article class="event-card">
      ${art('card_frame_parchment_vertical', 'event-frame')}
      <div class="event-body">
        <div class="panel-heading"><h2 id="visitor-title">${title}</h2>${button('×', 'data-close-guest class="close" aria-label="Закрити картку"')}</div>
        ${image ? art(image, 'event-portrait') : ''}
        <p>${description}</p><div class="panel-actions">${actions}</div>
      </div></article>`
    this.library.paint(this.guest)
    this.guest.showModal()
  }

  showWildlifeEncounter() {
    const encounter = this.callbacks.state().wildlifeEncounter
    if (!encounter || this.guest.open || this.names.open) return false
    this.closeTip()
    const { title, sprite, description } = wildlifeEvents[encounter.kind]
    this.guest.dataset.event = 'wildlife'
    this.guest.innerHTML = `
      <div class="panel-heading"><h2 id="visitor-title">${title}</h2></div>
      <div class="dialog-character">${portraitCard(sprite)}<div>
        <p>${description}</p>
        ${encounter.kind === 'wolfAttack' ? `<p class="subtitle">Втрати · ${livestockOffers[encounter.lost].resident.toLowerCase()}.</p>` : ''}
      </div></div>
      ${button('Продовжити', 'data-dismiss-wildlife')}`
    this.library.paint(this.guest)
    this.guest.showModal()
    return true
  }

  private dismissWildlife() {
    delete this.callbacks.state().wildlifeEncounter
    this.dismissGuest()
    this.callbacks.wildlifeSeen()
  }

  showSpouse() {
    const state = this.callbacks.state()
    const { spouse, spouseType } = state.family
    if (!spouse || this.guest.open || this.names.open) return
    this.closeTip()
    this.guest.dataset.event = 'spouse'
    const holiday = holidayAt(state.hours)
    this.guest.innerHTML = `
      <div class="panel-heading"><h2 id="visitor-title">${escapeText(spouse)}</h2>${button('×', 'data-close-guest class="close" aria-label="Закрити розмову"')}</div>
      <div class="dialog-character">${portraitCard(spouseAsset(state, 'portrait', this.eventOpen, this.callbacks.visualSeason()))}
        <div><p>${holiday ? `Нині свято, ${escapeText(state.hero.name)}. Зайдімо до хати.`
          : `Добридень, ${escapeText(state.hero.name)}. Як там робота?`}</p><p class="subtitle">${brides[spouseType ?? 'carpathian'].bonus}</p></div></div>
      ${button('Змінити ім’я', 'data-edit-name="spouse"')}`
    this.library.paint(this.guest)
    this.guest.showModal()
  }

  private courtship(id: BrideId) {
    const state = this.callbacks.state()
    if (state.family.spouse || this.dialogOpen || !openMarket(state, 'fair') || !away(state, 'hero')) return
    const bride = brides[id]
    this.guest.dataset.event = 'courtship'
    this.guest.innerHTML = `
      <div class="panel-heading"><h2 id="visitor-title">Сватання · ${bride.name}</h2>${button('×', 'data-close-guest class="close" aria-label="Закрити сватання"')}</div>
      <div class="dialog-character">${portraitCard(`bride_${id}_festive_portrait`)}<div>
        <p>Рада знайомству, ${escapeText(state.hero.name)}.</p><p class="subtitle">${bride.bonus}</p></div></div>
      <p>${hasInterior(state.plots.cabin.stage) ? 'Весілля можна відзначити вдома після повернення.'
        : 'Весілля можна відзначити після зведення колиби.'}</p>
      ${state.family.courtship === id ? '<p>Ви вже домовилися про сватання.</p>'
        : button('Домовитися про сватання', `data-betroth="${id}"`)}`
    this.library.paint(this.guest)
    this.guest.showModal()
  }

  private betroth(id: BrideId) {
    const state = this.callbacks.state()
    if (state.family.spouse || !openMarket(state, 'fair') || !away(state, 'hero')) return
    state.family.courtship = id
    this.dismissGuest()
    this.callbacks.familyChanged()
    this.notify('Про сватання домовлено.')
  }

  startGame(mandatory = false) {
    this.closeTip()
    this.weddingNaming = false
    const available = saveIds.filter(id => !['Порожньо', 'Недоступне збереження'].includes(slotDescription(id)))
    const saves = mandatory ? `<details><summary>Відновити збереження</summary><div class="panel-actions">
      ${available.map(id => button(saveTitle(id), `data-load="${id}"`)).join('')}
      ${button('Імпорт JSON', 'data-import')}</div></details>`
      : '<p>Після початку нової гри автозбереження буде перезаписано.</p>'
    this.names.start(mandatory, saves, this.callbacks.newGame)
  }

  private editName(member: FamilyMember) {
    const state = this.callbacks.state()
    const child = typeof member === 'number' ? state.family.children[member] : undefined
    const current = member === 'hero' ? state.hero.name : member === 'spouse' ? state.family.spouse : child?.name
    if (!current) return
    this.dismissGuest()
    this.weddingNaming = false
    const list = member === 'hero' ? 'hero-names' : child?.kind === 'son' ? 'sons-names' : 'women-names'
    this.names.name('Змінити ім’я', current, list, name => {
      if (member === 'hero') state.hero.name = name
      else if (member === 'spouse') state.family.spouse = name
      else if (child) child.name = name
      this.callbacks.familyChanged()
    })
  }

  private familyEvent(event: FamilyEvent) {
    const state = this.callbacks.state()
    const { family } = state
    const marriage = event === 'spouse'
    if (away(state, 'hero') || away(state, 'spouse')) return
    if (marriage ? family.spouse || !hasInterior(state.plots.cabin.stage)
      : !family.spouse || !state.furnishings.cradle || family.children.length >= 1000) return
    const bride = marriage ? family.courtship : undefined
    if (marriage && !bride) {
      this.showFair()
      return
    }
    this.dismissGuest()
    this.weddingNaming = marriage
    const title = marriage ? `Весілля · ${brides[bride!].name}` : event === 'son' ? 'Народився син' : 'Народилася донька'
    const scene = bride ? `<div class="wedding-pair">${portraitCard('hero_festive_full')}${portraitCard(`bride_${bride}_festive_full`)}</div>`
      : `<div class="dialog-character">${portraitCard(spouseAsset(state, 'portrait'))}</div>`
    this.names.name(title, suggestedName(family, event), event === 'son' ? 'sons-names' : 'women-names', name => {
      if (bride) {
        family.spouse = name
        family.spouseType = bride
        family.courtship = undefined
        family.celebrationUntil = state.hours + 24
        state.tableSet = state.furnishings.table > 0
        state.furnishings.pokut = 1
        state.furnishings.rug = 1
        queueEvent(state, 'wedding', 'wedding')
      } else if (event !== 'spouse') {
        family.children.push({ name, kind: event, bornAt: state.hours })
        queueEvent(state, 'christening', `child-${family.children.length}`)
      }
      this.callbacks.familyChanged()
    }, scene, marriage ? 'Відзначити весілля' : 'Зберегти ім’я')
    this.library.paint(this.root)
  }

  private showFair() {
    this.showMarket('fair')
  }

  showMarket(source: MarketSource) {
    if (source === 'merchant' && !openMarket(this.callbacks.state(), source)) return
    this.closePanel()
    this.menu = 'travel'
    this.marketView = source
    this.refreshPanel(true)
  }

  private showCalendar() {
    this.closePanel()
    this.menu = 'travel'
    this.calendarOpen = true
    this.refreshPanel(true)
  }

  interior(indoors: boolean) {
    this.indoors = indoors
    this.closePanel()
    this.get('[data-outside]').hidden = !indoors
    this.set('[data-location]', indoors ? 'У хаті' : 'Подвір’я біля потічка')
  }

  yardSwap(active: boolean, selected?: YardProp) {
    const swap = this.get<HTMLButtonElement>('[data-swap]')
    swap.textContent = active ? 'Завершити обмін' : 'Поміняти місцями'
    swap.setAttribute('aria-pressed', String(active))
    this.get('[data-reset-yard]').hidden = !active
    if (active) this.notify(selected ? `${buildings[selected].name} · торкніться іншої точки або предмета.` : 'Торкніться предмета, який хочете пересунути.')
  }

  refreshPanel(force = false) {
    const state = this.callbacks.state()
    const currentMenu = this.menu
    for (const control of this.root.querySelectorAll<HTMLButtonElement>('[data-menu]')) {
      control.setAttribute('aria-expanded', String(control.dataset.menu === currentMenu))
    }
    this.panel.hidden = !this.target && !currentMenu
    if (this.panel.hidden) return
    if (currentMenu === 'saves' && !force && this.panelMarkup.includes('class="save-slots"')) return
    const content = this.target ? this.targetMarkup(state, this.target) : this.menuMarkup(state, currentMenu!)
    if (content !== this.panelMarkup || (force && currentMenu !== 'settings')) {
      const active = document.activeElement
      const focusData = active instanceof HTMLElement && this.panel.contains(active) ? JSON.stringify(active.dataset) : undefined
      if (this.activeTip && this.panel.contains(this.activeTip)) this.closeTip()
      const scroll = this.panel.scrollTop
      this.panelMarkup = content
      this.panel.innerHTML = content
      for (const control of this.panel.querySelectorAll<HTMLSelectElement>('select[data-preview]')) {
        control.value = this.atmospherePreview[control.dataset.preview as keyof AtmospherePreview] ?? ''
      }
      this.library.paint(this.panel)
      this.panel.scrollTop = scroll
      if (focusData) [...this.panel.querySelectorAll('button')].find(control => JSON.stringify(control.dataset) === focusData)?.focus({ preventScroll: true })
    }
  }

  private targetMarkup(state: GameState, id: string) {
    if (id === 'queue') return this.heading('Черга наказів') + `<p class="subtitle">${escapeText(state.hero.name)}</p><div class="panel-actions">${state.hero.queue.map((job, index) =>
      button(`${index + 1}. ${actions[job.action].name}<small>Скасувати завдання</small>`, `data-cancel="${index}"`)).join('') || '<p>Черга порожня.</p>'}</div>`
    const plot = plots.find(plot => plot.id === id)
    const building = Object.hasOwn(buildings, id) ? id as BuildingId : undefined
    const titles: Record<string, string> = {
      fire: 'Вогнище', tent: 'Військовий намет', bag: 'Запаси й обмін', bridge: 'Кладка біля потічка', orchard: 'Садова яблуня',
      ...interiorTargets, furnish: 'Облаштування хати',
    }
    const title = plot?.name ?? (building ? buildingTitle(state, building) : titles[id]
      ?? (id.startsWith('bush-') ? 'Кущ афин' : id.startsWith('boulder-') ? 'Валуни' : id.startsWith('mushroom-') ? 'Білі гриби на узліссі'
        : state.trees[treeIndex(id)] === 'stump' ? 'Пень' : treeName(treeIndex(id))))
    let summary = ''
    if (plot) summary = (id === 'garden' && !['tilled', 'sown'].includes(state.plots.garden.stage)
      ? constructionLock(state, 'garden') : undefined) ?? plotStatus(state, id)
    else if (building) {
      const residents = livestockActions.filter(action => livestockOffers[action].site === building && state.livestock[action] !== undefined)
      summary = [buildingStatus(state, building), ...residents.map(action => livestockOffers[action].resident)].join(' · ')
    } else if (id === 'fire') summary = (state.fireHours > 0 ? `Горить · ще ≈ ${Math.ceil(state.fireHours)} год.` : 'Вогнище згасло.') +
      ` Дрова: ${state.stock.wood} · Хмиз: ${state.stock.brush}`
    else if (id === 'stove') summary = `${stoveNames[state.stoveLevel - 1]} · ${state.stoveHours > 0 ? `горить ще ≈ ${Math.ceil(state.stoveHours)} год.` : 'холодна'}`
    else if (id === 'orchard') summary = state.orchardReadyAt === null ? 'Місце для саджанця'
      : calendar(state.hours).season === 'Зима' ? 'Зимовий спокій' : state.orchardReadyAt <= state.hours ? 'Яблука достигли' : 'Яблуня росте'
    else if (id.startsWith('bush-')) summary = `Пожива · ${help('афини', 'Карпатська назва чорниць.')}, цілющі трави й хмиз`
    const jobs = siteActions(state, id).map(key => {
      const action = actions[key]
      const reason = away(state, 'hero') ? 'Герой у дорозі на ярмарок.' : blocked(state, id, key)
      const cost = getCost(key)
      const price = actionPrice(key)
      const expenses = (Object.keys(cost) as Good[]).map(good => `${goods[good]} × ${cost[good]}`)
      if (price) expenses.push(`${price} кр.`)
      const ingredients = expenses.join(' · ')
      const output = key === 'split' ? ' · +3 Дрова' : key === 'chop' ? ' · +3 Колоди, +2 Дрова'
        : key === 'uproot' ? ' · +2 Дрова' : key === 'fuel' ? ` · +${state.stock.wood ? 8 : 3} год тепла` : ''
      return button(`${action.name}<small>${reason ?? `${fmt.format(action.hours)} год${ingredients ? ` · ${ingredients}` : ''}${output}`}</small>`,
        `class="work-action" data-action="${key}"`, !!reason)
    }).join('')
    const gateControl = id === 'gate' && state.buildings.gate
      ? button(gateOpen(state) ? 'Зачинити ворота' : 'Відчинити ворота', 'data-toggle-gate') : ''
    const storeControl = id === 'komora' && state.buildings.komora ? button('Переглянути запаси', 'data-menu="store"') : ''
    if (id === 'chest') return this.heading(title) + inventory(state, ['wool', 'yarn', 'linen', 'lizhnyk', 'leather'])
    const tableControl = id === 'table'
      ? button(state.tableSet ? 'Прибрати зі столу' : 'Накрити стіл', 'data-table',
        !state.tableSet && !tableFoods.some(food => state.stock[food] > 0)) : ''
    const stock = id === 'bag' ? wallet(state) : id === 'table' && state.tableSet
      ? inventory(state, tableFoods.filter(food => state.stock[food] > 0)) : ''
    const loomControl = id === 'furnish' || id === 'loom' ? this.loomControl(state) : ''
    const furnishingHint = id === 'furnish' && roomLevel(state) === 1 ? '<p>Кросна можна змайструвати після розбудови хати.</p>' : ''
    const choices = gateControl + storeControl + tableControl + loomControl + jobs
    return this.heading(title) + (summary ? `<p class="subtitle">${summary}</p>` : '') +
      stock + `<div class="panel-actions">${choices || '<p>Усі роботи тут виконано.</p>'}</div>` + furnishingHint
  }

  private loomControl(state: GameState) {
    if (roomLevel(state) !== 2 || !state.furnishings.loom) return ''
    const working = state.hero.queue.some(job => job.action === 'weave' || job.action === 'weaveRug')
    return button(state.furnishings.loomDeployed ? 'Сховати в комору' : 'Розкласти кросна', 'data-toggle-loom', working)
  }

  private menuMarkup(state: GameState, menu: Menu) {
    if (menu === 'settings') {
      const select = (key: keyof AtmospherePreview, label: string, options: [string, string][]) =>
        `<label for="preview-${key}">${label}</label><select id="preview-${key}" data-preview="${key}">
          <option value="">Авто</option>${options.map(([value, name]) =>
          `<option value="${value}">${name}</option>`).join('')}</select>`
      return this.heading('Налаштування') + `<fieldset class="atmosphere-settings">
        <legend>Тест атмосфери</legend>
        ${select('season', 'Сезон', seasons.map(season => [season, season]))}
        ${select('weather', 'Погода', previewWeather.map(weather => [weather, weatherNames[weather]]))}
        ${select('time', 'Час доби', Object.entries(dayParts))}
      </fieldset><fieldset class="atmosphere-settings dev-events"><legend>Тест подій</legend>
        ${button('Візит Діда', 'data-debug="elder"')}${button('Візит Купця', 'data-debug="merchant"')}
        <label for="debug-feast">Свято</label><select id="debug-feast" data-debug-feast>
          ${seasonalFeasts.map(id => `<option value="${id}"${this.debugFeast === id ? ' selected' : ''}>${eventTitle(state, id)}</option>`).join('')}
        </select>
        ${button('Запустити свято', 'data-debug="feast"')}
      </fieldset>`
    }
    const heading = this.heading(menus[menu][1])
    switch (menu) {
      case 'build': {
        const stage = buildingStage(state)
        const gardenReady = stage > 0 || ['tilled', 'sown'].includes(state.plots.garden.stage)
        const allowed = buildingIds.filter(id => {
          const next = buildings[id].phases[state.buildings[id]]
          return state.buildings[id] > 0 || (!!next && !constructionLock(state, next.action))
        })
        const hints: [string, string][] = buildPreviews[stage].map(name => [name, stageHints[stage + 1]])
        const hayLock = constructionLock(state, 'buildHaystack')
        const dairyLock = constructionLock(state, 'buildDairy')
        if (stage > 0 && !state.buildings.haystack && hayLock) hints.unshift(['Стіг сіна', hayLock])
        if (stage === 3 && !state.buildings.dairy && dairyLock) hints.unshift(['Сироварня', dairyLock])
        return heading + `<div class="panel-actions">
          ${button(`Головне житло<small>${stage === 0 && !dwellingPhase(state.plots.cabin.stage) ? 'Поставити лісовий курінь' : plotStatus(state, 'cabin')}</small>`, 'data-site="cabin"')}
          ${gardenReady ? button(`Город<small>${plotStatus(state, 'garden')}</small>`, 'data-site="garden"') : ''}
          ${allowed.map(id => button(`${buildingTitle(state, id)}<small>${buildingStatus(state, id)}</small>`, `data-site="${id}"`)).join('')}
          ${hints.slice(0, 2).map(([name, hint]) => button(`${name}<small>${hint}</small>`, 'data-build-hint', true)).join('')}</div>`
      }
      case 'store': {
        const visible = (Object.keys(goods) as Good[]).filter(good => this.showEmpty || state.stock[good] > 0)
        return heading + `<div class="store-controls">${button('До торби', 'data-site="bag"')}
          ${button('Показати порожні', `data-empty-slots aria-pressed="${this.showEmpty}"`)}</div>`
          + wallet(state) + (visible.length ? inventory(state, visible) : '<p>Комора порожня.</p>')
      }
      case 'craft': {
        const stations: [string, string, Good][] = [
          ['fire', 'Вогнище', 'wood'], ['chopping', 'Колода для рубання', 'logs'], ['mill', 'Ручні жорна', 'flour'],
          ['apiary', 'Пасіка', 'honey'], ['dairy', 'Сироварня', 'cheese'], ['smokehouse', 'Сушарня', 'driedApples'],
          ['forge', 'Кузня', 'tools'],
        ]
        const usable = stations.filter(([id]) => id === 'fire' || state.buildings[id as BuildingId] > 0)
        for (const [id, title, good] of [['stove', 'Піч', 'bread'], ['wheel', 'Прядка', 'yarn'], ['loom', 'Верстат', 'lizhnyk']] as const) {
          if (interiorTargetAvailable(state, id)) usable.push([id, title, good])
        }
        return heading + `<div class="inventory-grid">${usable.map(([id, title, good]) =>
          button(`${frame()}${art(icon(good)!)}<span class="slot-label">${title}</span>`, `class="square-slot" data-site="${id}"`)).join('')}</div>`
      }
      case 'travel':
        if (this.calendarOpen) return this.calendarMarkup(state)
        if (this.marketView) return this.marketMarkup(state, this.marketView)
        return heading + `<div class="panel-actions">${button('Подвір’я біля потічка', 'data-focus="home"')}
          ${button('Дальній ліс', 'data-focus="forest"')}${button('Верхня полонина', 'data-focus="meadow"')}
          ${button('Садова яблуня', 'data-site="orchard"')}
          ${button('Ярмарок і вечорниці', 'data-fair')}
          ${button(`Календар подій${state.community.pending.length ? ` · ${state.community.pending.length}` : ''}`, 'data-calendar')}
          ${openMarket(state, 'merchant') ? button('Мандрівний купець', 'data-merchant') : ''}
          ${elderPresent(state) ? button('Поговорити з Дідом', 'data-talk-elder') : ''}
          ${state.guest.phase === 'waiting' ? button('Поговорити з Петром', 'data-talk') : ''}</div>`
      case 'home':
        return heading + `<div class="panel-actions">${hasShelter(state.plots.cabin.stage)
          ? button(plotStatus(state, 'cabin'), 'data-site="cabin"') : button('Військовий намет', 'data-site="tent"')}
          ${hasInterior(state.plots.cabin.stage) ? button('Зайти до хати', 'data-inside') +
          button('Облаштування хати', 'data-site="furnish"') +
          Object.entries(interiorTargets).filter(([id]) => interiorTargetAvailable(state, id as InteriorTarget))
            .map(([id, title]) => button(title, `data-site="${id}"`)).join('') : ''}</div>`
      case 'family': {
        const { spouse, spouseType, courtship, children } = state.family
        const card = (name: string, role: string, id: FamilyMember, key?: SpriteKey) =>
          `<div class="family-card">${portraitCard(key)}<div><strong>${escapeText(name)}</strong><small>${role}</small></div>
            ${button('✎', `data-edit-name="${id}" aria-label="Змінити ім’я (${role})"`)}</div>`
        const roomForChild = children.length < 1000
        return heading + `<p class="subtitle">Настрій родини · ${state.community.mood}/100
          ${state.elder.taughtChildren ? ` · Дід передав традиції дітям (${state.elder.taughtChildren})` : ''}
          ${state.elder.heirloom ? ' · Дідова бартка на вішаку' : ''}</p><div class="family-cards">
          ${card(state.hero.name, 'Герой', 'hero', heroAsset(state, 'portrait', false, this.callbacks.visualSeason()))}
          ${spouse ? card(spouse, `Дружина · ${brides[spouseType ?? 'carpathian'].name}`, 'spouse', spouseAsset(state, 'portrait', false, this.callbacks.visualSeason())) : ''}
          ${children.map((child, index) => card(child.name, child.kind === 'daughter' ? 'Донька' : 'Син', index)).join('')}
          </div><div class="panel-actions">${spouse
            ? roomForChild ? state.furnishings.cradle
              ? button('Народження доньки', 'data-family-event="daughter"') + button('Народження сина', 'data-family-event="son"')
              : button('Підготувати колиску до народження дитини', 'data-site="furnish"') : ''
            : (courtship && hasInterior(state.plots.cabin.stage) ? button(`Весілля · ${brides[courtship].name}`, 'data-family-event="spouse"') : '')
              + button('Знайомства на ярмарку', 'data-fair')}${button('Родинні обряди й календар', 'data-calendar')}</div>`
      }
      case 'saves':
        return heading + `<div class="save-slots">${saveIds.map(id => {
          const description = slotDescription(id)
          return `<div class="slot"><div><strong>${saveTitle(id)}</strong><small>${description}</small></div><div>
          ${id === 'auto' ? '' : button('Записати', `data-save="${id}"`)}
          ${button('Читати', `data-load="${id}" aria-label="Завантажити · ${saveTitle(id)}"`, description === 'Порожньо' || description === 'Недоступне збереження')}</div></div>`
        }).join('')}</div><div class="panel-actions save-files">${button('Експорт JSON', 'data-export')}${button('Імпорт JSON', 'data-import')}${button('Нова гра', 'data-new-game')}</div>`
    }
  }

  private calendarMarkup(state: GameState) {
    const upcoming = nextFeasts(state.hours).map(([id, date]) =>
      `<li><time>${calendar(date).date}</time><span>${eventTitle(state, id)}</span></li>`).join('')
    const ready = state.community.pending.map(({ id, key }) =>
      button(eventTitle(state, id), `data-open-event="${id}" data-event-key="${key}"`)).join('')
    const past = communityEvents.flatMap(id => {
      const saved = state.community.decisions[id]
      if (!saved) return []
      const choice = eventOptions(state, id).find(option => option.id === saved.choice)
      return [`<li><strong>${eventTitle(state, id)}</strong><span>${choice?.label ?? ''}</span></li>`]
    }).join('')
    return this.heading('Календар подій') + button('До подорожей', 'data-back-travel') +
      `<div class="panel-actions">${ready || '<p>Подій для вибору зараз немає.</p>'}</div>
        <h3>Наступні свята</h3><ul class="calendar-list">${upcoming}</ul>
        ${past ? `<details><summary>Рішення родини</summary><ul class="calendar-list">${past}</ul></details>` : ''}`
  }

  private marketMarkup(state: GameState, source: MarketSource) {
    const fair = source === 'fair'
    const title = this.heading(fair ? 'Ярмарок і вечорниці' : 'Мандрівний купець') + button('До подорожей', 'data-back-travel')
    const trip = state.market.trip
    if (!openMarket(state, source)) {
      if (!fair) return title + '<p>Купець пішов далі. Він повернеться наступного сезону.</p>'
      if (!state.elder.endorsed) return title + '<p>Від другого року Дід може поручитися за вас перед ґаздами й відкрити ярмарок.</p>' +
        (state.elder.visit ? button('Поговорити з Дідом', 'data-talk-elder') : '')
      if (trip) return title + `<p>До ярмарку ще ≈ ${Math.ceil(trip.arrivesAt - state.hours)} год.</p>` +
        button('Дочекатися ярмарку', 'data-wait-fair')
      return title + `<p>Туди й назад · ${fairTravelHours(state) / 24 === 1 ? '1 день' : '2 дні'}</p>
        <div class="panel-actions">${travelers(state).map(({ id, name }) =>
          button(`Вирушає ${escapeText(name)}`, `data-traveler="${id}"`)).join('')}</div>`
    }
    const candidates = !fair || state.family.spouse || !away(state, 'hero') ? '' : `<div class="bride-cards">${(Object.keys(brides) as BrideId[]).map(id =>
      button(`${portraitCard(`bride_${id}_festive_portrait`)}<strong>${brides[id].name}</strong><small>${brides[id].bonus}</small>`,
        `class="bride-card" data-bride="${id}"`)).join('')}</div>`
    const offers = offersAt(state, source)
    const stalls = offers.map(good => {
      const asset = icon(good)
      const deals = (['buy', 'sell'] as const).map(deal => {
        const price = marketPrice(state, good, deal)
        if (price === undefined) return ''
        const label = `${deal === 'buy' ? 'Купити' : 'Продати'} · ${fmt.format(price)} кр.`
        return button(label, `data-deal="${deal}" data-good="${good}" aria-label="${goods[good]} · ${label}"`,
          deal === 'buy' ? state.money < price : !state.stock[good])
      }).join('')
      return `<div class="stall"><div class="square-slot">${frame()}${asset ? art(asset) : ''}
        <span class="slot-count">${state.stock[good]}</span><span class="slot-label">${goods[good]}</span></div>${deals}</div>`
    }).join('')
    const livestock = fair ? `<h3>Худоба</h3><div class="panel-actions">${fairAnimals.map(action => {
      const reason = animalBlock(state, action)
      return button(`${livestockOffers[action].name}<small>${fmt.format(animalPrice(state, action))} кр.${reason ? ` · ${reason}` : ''}</small>`,
        `data-buy-animal="${action}"`, !!reason)
    }).join('')}</div>` : ''
    const homeward = fair && trip ? `<p>До повернення ≈ ${Math.ceil(trip.returnsAt - state.hours)} год.</p>
      ${button('Дочекатися повернення', 'data-wait-fair')}` : ''
    return title + homeward + candidates + wallet(state) + this.barterMarkup(state, offers) +
      `<div class="market-grid">${stalls}</div>` + livestock
  }

  private barterMarkup(state: GameState, offers: MarketGood[]) {
    const wanted = offers.filter(good => marketPrice(state, good, 'buy') !== undefined)
    const available = offers.filter(good => marketPrice(state, good, 'sell') !== undefined && state.stock[good] > 0)
    const give = available.find(good => good === this.barterGive) ?? available[0]
    const take = wanted.find(good => good === this.barterTake && good !== give) ?? wanted.find(good => good !== give)
    const amount = this.barterAmount
    const cost = give && take ? barterCost(state, give, take, amount) : undefined
    const option = (good: MarketGood, selected?: MarketGood) =>
      `<option value="${good}"${good === selected ? ' selected' : ''}>${goods[good]}</option>`
    return `<fieldset class="atmosphere-settings barter"><legend>Бартер</legend>
      <label for="barter-give">Віддати</label><select id="barter-give" data-barter="give"${give ? '' : ' disabled'}>
        ${available.map(good => option(good, give)).join('') || '<option>Немає товарів</option>'}</select>
      <label for="barter-take">Отримати</label><select id="barter-take" data-barter="take">
        ${wanted.filter(good => good !== give).map(good => option(good, take)).join('')}</select>
      <label for="barter-amount">Кількість</label><select id="barter-amount" data-barter="amount">
        ${Array.from({ length: 20 }, (_, index) => index + 1).map(value =>
          `<option value="${value}"${value === amount ? ' selected' : ''}>${value}</option>`).join('')}</select>
      ${button(cost ? `Виміняти · потрібно ${cost}` : 'Виміняти', `data-barter-submit data-give="${give ?? ''}" data-take="${take ?? ''}"`,
        !give || cost === undefined || state.stock[give] < cost)}
    </fieldset>`
  }

  private heading(title: string) {
    return `<div class="panel-heading"><h2>${title}</h2>${button('×', 'class="close" data-close aria-label="Закрити панель"')}</div>`
  }

  private updateQueue(state: GameState) {
    const { hero } = state
    const head = hero.queue[0]
    const jobStatus = head?.progress ? head.action === 'sleep' ? 'Сон' : 'Робота' : 'У дорозі'
    const heroLabel = escapeText(hero.name)
    const markup = head ? `<div class="current-job"><span>${heroLabel} · Наказ · ${jobStatus}</span>
      <strong>${actions[head.action].name}</strong><div class="job-track"></div></div>
      ${button('×', 'class="cancel-job" data-cancel="0" aria-label="Скасувати поточну роботу"')}
      ${hero.queue.length > 1 ? button(`+${hero.queue.length - 1}`, 'class="queue-count" data-queue-list aria-label="Переглянути чергу наказів"') : ''}`
      : `<div class="current-job"><span>${heroLabel} · Черга наказів</span><strong>Вільний</strong></div>`
    const queue = this.get('[data-queue]')
    if (markup !== this.lastQueue) {
      this.lastQueue = markup
      queue.innerHTML = markup
    }
    if (head) queue.querySelector<HTMLElement>('.job-track')?.style.setProperty('--progress', `${Math.floor(head.progress / actions[head.action].hours * 100)}%`)
  }

  private onClick(event: MouseEvent) {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!button) return
    const d = button.dataset
    if (d.tip) {
      if (button === this.activeTip && this.pinnedTip) this.closeTip()
      else this.showTip(button, true)
    } else if (d.speed !== undefined) this.callbacks.speed(Number(d.speed) as Speed)
    else if ('hero' in d) this.select()
    else if ('spouse' in d) this.showSpouse()
    else if ('fair' in d) this.showFair()
    else if ('merchant' in d) this.showMarket('merchant')
    else if ('calendar' in d) this.showCalendar()
    else if ('backTravel' in d) {
      this.closePanel()
      this.menu = 'travel'
      this.refreshPanel()
    }
    else if ('emptySlots' in d) { this.showEmpty = !this.showEmpty; this.refreshPanel() }
    else if ('talkElder' in d) this.showElder()
    else if (d.elderPage) {
      this.dismissGuest()
      this.showElder(d.elderPage === 'compromise')
    }
    else if (d.elderChoice) this.callbacks.elder(d.elderChoice)
    else if (d.openEvent && d.eventKey && communityEvents.includes(d.openEvent as CommunityEvent)) {
      this.showCommunity(d.openEvent as CommunityEvent, d.eventKey)
    }
    else if (d.answerEvent && d.eventKey && d.choice && communityEvents.includes(d.answerEvent as CommunityEvent)) {
      this.callbacks.community(d.answerEvent as CommunityEvent, d.eventKey, d.choice)
    }
    else if (d.debug === 'elder' || d.debug === 'merchant') this.callbacks.debug(d.debug)
    else if (d.debug === 'feast') this.callbacks.debug(this.debugFeast)
    else if (d.traveler !== undefined) this.callbacks.travel(d.traveler === 'hero' || d.traveler === 'spouse' ? d.traveler : Number(d.traveler))
    else if ('waitFair' in d) this.callbacks.waitForFair()
    else if (d.buyAnimal && isLivestockAction(d.buyAnimal)) this.callbacks.buyAnimal(d.buyAnimal)
    else if (d.bride && isBride(d.bride)) this.courtship(d.bride)
    else if (d.betroth && isBride(d.betroth)) this.betroth(d.betroth)
    else if (this.marketView && (d.deal === 'buy' || d.deal === 'sell') && marketGoods.includes(d.good as MarketGood)) {
      this.callbacks.trade(this.marketView, d.good as MarketGood, d.deal)
    }
    else if (this.marketView && 'barterSubmit' in d && marketGoods.includes(d.give as MarketGood) && marketGoods.includes(d.take as MarketGood)) {
      this.callbacks.barter(this.marketView, d.give as MarketGood, d.take as MarketGood, this.barterAmount)
    }
    else if (d.editName !== undefined) this.editName(d.editName === 'hero' || d.editName === 'spouse' ? d.editName : Number(d.editName))
    else if (d.familyEvent === 'spouse' || d.familyEvent === 'daughter' || d.familyEvent === 'son') this.familyEvent(d.familyEvent)
    else if ('close' in d) this.closePanel()
    else if (d.menu) {
      const next = d.menu as Menu
      if (this.menu === next) this.closePanel()
      else {
        this.closePanel()
        this.menu = next
        this.refreshPanel(true)
      }
    } else if (d.site) this.callbacks.target(d.site, true)
    else if ('toggleGate' in d) this.callbacks.toggleGate()
    else if ('toggleLoom' in d) this.callbacks.toggleLoom()
    else if ('swap' in d) this.callbacks.toggleSwap()
    else if ('resetYard' in d) this.callbacks.resetYard()
    else if ('table' in d) this.callbacks.table()
    else if (d.focus) this.callbacks.focus(d.focus)
    else if ('inside' in d) this.callbacks.interior(true)
    else if ('outside' in d) this.callbacks.interior(false)
    else if (d.action && this.target) this.callbacks.order(this.target, d.action as ActionKey)
    else if (d.cancel !== undefined) this.callbacks.cancel(Number(d.cancel))
    else if ('queueList' in d) this.showQueue()
    else if (d.save) this.callbacks.save(Number(d.save) as SaveId)
    else if (d.load) this.callbacks.load(d.load === 'auto' ? 'auto' : Number(d.load) as SaveId)
    else if ('export' in d) exportSave(this.callbacks.state())
    else if ('import' in d) this.input.click()
    else if ('newGame' in d) this.startGame()
    else if ('talk' in d) this.showGuest()
    else if (d.reply) this.callbacks.guest(d.reply as Reply)
    else if ('dismissWildlife' in d) this.dismissWildlife()
    else if ('dismissRotate' in d) this.get('[data-rotate]').hidden = true
    else if ('closeGuest' in d) this.dismissGuest()
  }

  private showQueue() {
    this.closePanel()
    this.target = 'queue'
    this.refreshPanel()
  }

  private tipTarget(target: EventTarget | null) {
    return target instanceof HTMLElement ? target.closest<HTMLElement>('[data-tip]') : null
  }

  private showTip(button: HTMLElement, pinned: boolean) {
    this.closeTip()
    this.activeTip = button
    this.pinnedTip = pinned
    button.setAttribute('aria-expanded', 'true')
    this.tooltip.textContent = button.dataset.tip ?? ''
    this.tooltip.showPopover()
    const box = button.getBoundingClientRect()
    const width = this.tooltip.offsetWidth
    const height = this.tooltip.offsetHeight
    this.tooltip.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, box.left + (box.width - width) / 2))}px`
    this.tooltip.style.top = `${box.bottom + height + 12 < window.innerHeight ? box.bottom + 7 : Math.max(8, box.top - height - 7)}px`
  }

  private closeTip() {
    if (!this.activeTip) return
    this.activeTip.setAttribute('aria-expanded', 'false')
    this.activeTip = undefined
    this.pinnedTip = false
    this.tooltip.hidePopover()
  }

  private get<T extends HTMLElement = HTMLElement>(selector: string) {
    return this.root.querySelector<T>(selector)!
  }

  private set(selector: string, value: string) {
    const node = this.get(selector)
    if (node.textContent !== value) {
      node.textContent = value
      const tip = node.closest<HTMLButtonElement>('button[data-tip]')
      if (tip) tip.setAttribute('aria-label', `${value}. ${tip.dataset.tip}`)
    }
  }
}
