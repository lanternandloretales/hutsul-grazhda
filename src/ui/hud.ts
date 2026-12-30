import { calendar, holidayAt, seasonAt, seasons, type Season } from '../core/calendar'
import type { Effect } from '../core/audio'
import { exportSave, saveIds, saveTitle, slotInfo, type SaveId } from '../core/saves'
import type { GameState, Speed } from '../core/state'
import { barrelCapacity, dayParts, previewWeather, weatherAt, weatherNames, type AtmospherePreview } from '../core/weather'
import { benefit, crafts, craftKeys, tier, thresholds, titles, type Skills } from '../entities/mastery'
import { dialect, edibleGoods, foodCount, goods, tableFoods, type Good, type Meal } from '../entities/inventory'
import { brides, isBride, suggestedName, type BrideId, type FamilyEvent } from '../entities/family'
import { contractKeys, contracts, duties, dutyKeys, paths, traitPair, traits, wageGoods,
  type ChildPath, type Contract, type Duty, type Hand, type WageGood } from '../entities/dynasty'
import { nameLimit, needs, type Need } from '../entities/person'
import type { SpriteKey } from '../render/assetPaths'
import { currency, itemArt } from '../render/itemArt'
import type { SpriteLibrary } from '../render/sprites'
import { elderAsset, heiress, heroAsset, spouseAsset, treeName } from '../render/variants'
import { mealValue, actionPrice, actions, blocked, cookedMeals, healAmount, food, resumable, getCost, harvestYield, siteActions, treeIndex, type ActionKey } from '../systems/actions'
import { gateOpen, isLivestockAction, livestockActions, livestockOffers, type LivestockAction } from '../systems/animals'
import { buildings, buildingStage, constructionLock, dwelling, dwellingPhase, hasInterior, buildMenu, camps, hayCapacity, stageHints } from '../systems/construction'
import { activeWeaving, interiorTargetAvailable, interiorTargets, roomLevel, stoveNames, type InteriorTarget } from '../systems/interior'
import { demand, animalBlock, animalPrice, away, barterCost, fairAnimals, fairTravelHours, marketGoods, marketPrice, offersAt, openMarket,
  travelers, type Deal, type MarketGood, type MarketSource, type Traveler } from '../systems/market'
import { clearPreviews, communityEvents, eventCard, eventEffects, eventOptions, eventTitle, nextFeasts, seasonalFeasts,
  type CommunityEvent, type EventEntry, type SeasonalFeast } from '../systems/community'
import { elderCard, elderPresent } from '../systems/elder'
import { betroth, marry, birth, canBirth, canSucceed, childAge, choosePath, heirEligible, heroAge, hire, marryChild, prioritize, requestDuty } from '../systems/dynasty'
import { hayPerDay, damageAt, heatingHours, storageProtection, toolNames, winterWarnings } from '../systems/survival'
import { replies, visitorName, type Reply } from '../systems/visitor'
import { actorColor } from '../render/selection'
import { wildlifeEvents } from '../systems/wildlife'
import { plots, yardProps, type BuildingId, type YardProp } from '../world/map'
import type { Scene } from '../render/scene'
import { visitors, WorldOverlay } from './worldOverlay'
import { NameDialog } from './names'

function attr(node: HTMLElement, key: string, value: string) {
  if (node.getAttribute(key) !== value) node.setAttribute(key, value)
}
function hide(node: HTMLElement, value: boolean) {
  if (node.hidden !== value) node.hidden = value
}

type Menu = keyof typeof menus | 'settings' | 'household' | 'chronicle'
const channels = {
  musicVolume: 'Музика', ambienceVolume: 'Природа й погода', sfxVolume: 'Праця та інтерфейс',
}
type Slider = keyof typeof channels | 'contrast' | 'sharpness'
const menuKeys: Partial<Record<string, Menu>> = {
  KeyB: 'build', KeyI: 'store', KeyK: 'store', KeyC: 'craft', KeyF: 'family', KeyL: 'chronicle',
}
const speedKeys: Partial<Record<string, Speed>> = { Digit1: 1, Digit2: 2, Digit3: 4, Numpad1: 1, Numpad2: 2, Numpad3: 4 }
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
  if (stage === 'roof' && state.houseLevel === 2) return 'Добротна хата · світлиця'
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
  if (damageAt(state, id)) return `Пошкоджено · ремонтів ${damageAt(state, id)}`
  if (id === 'gate') return `${phase.label} · ${gateOpen(state) ? 'Відчинено' : 'Зачинено'}`
  if (id === 'woodshed') return `Дрова · ${state.stock.wood}`
  if (id === 'haystack') {
    const daily = hayPerDay(state)
    return 'Сіно · ' + state.stock.hay + ' / ' + hayCapacity + (daily ? ' · на ' + Math.floor(state.stock.hay / daily) + ' діб' : '')
  }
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

const explanations: Record<Need, string> = {
  satiety: 'Праця забирає 2,6 за годину, сон — 0,75. Їжте з торби або за столом. Борошно з водою готують на вогні.',
  warmth: 'Ніч, дощ і сніг охолоджують швидше. Зігрійтеся біля ватри, розпаліть піч або поспіть під накриттям.',
  rest: 'Важка праця забирає 5 за годину. Сон повертає 12, лавка — 5. Роботу можна продовжити після відпочинку.',
  health: 'Голод, холод чи виснаження нижче 20% шкодять здоров’ю. Поїжте, зігрійтеся й поспіть. Трави лікують до 22%.',
}
const needClass: Record<Need, string> = { satiety: 'satiety', warmth: 'warmth', rest: 'rest', health: 'health' }
const fmt = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 })
const help = (label: string, tip: string, className = '') =>
  `<button type="button" class="tip ${className}" data-tip="${tip}" aria-label="${label.includes('<') ? tip : `${label}. ${tip}`}" aria-expanded="false">${label}</button>`
const button = (label: string, data: string, disabled = false) =>
  `<button type="button" ${data}${disabled ? ' disabled' : ''}>${label}</button>`
const escapeText = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const art = (key: SpriteKey, className = 'slot-art') => `<img class="${className}" data-art="${key}" alt="" decoding="async">`
const frame = (vertical = false) => art(vertical ? 'card_frame_parchment_vertical' : 'card_frame_parchment', 'slot-frame')
const portraitCard = (key?: SpriteKey) => `<span class="portrait-card">${frame(true)}${key ? art(key) : ''}</span>`
const icon = (good: Good) => itemArt[good]
const traitText = (seed: number) => traitPair(seed).map(trait => traits[trait].name).join(' · ')
const describeHand = (hand: Hand, seed: number) =>
  `Здоров’я ${Math.floor(hand.health)}% · ${traitText(seed)}`

function mastery(skills: Skills) {
  return '<section class="mastery"><h3>Майстерність і досвід</h3>' + craftKeys.map(key => {
    const xp = skills[key]
    const level = tier(xp)
    const next = thresholds[level + 1]
    const progress = next ? (xp - thresholds[level]) / (next - thresholds[level]) : 1
    return `<div><strong>${crafts[key]}</strong><span>${xp}${next ? ' / ' + next : ''} XP</span>
      <small>${titles[level]} · Рів. ${level + 1}${next ? ' → ' + titles[level+1] : ''}</small>
      <progress value="${progress}" max="1" aria-label="${crafts[key]}"></progress>
      <small>${level ? '' : 'Від рів. 2 · '}${benefit(key, level)}</small></div>`
  }).join('') + '</section>'
}

function nextGoal(state: GameState) {
  const warnings = winterWarnings(state, seasonAt(state.hours) === 'Осінь')
  if (warnings.length) return warnings[0]
  const cabin = state.plots.cabin.stage
  if (damageAt(state, 'cabin')) return 'Полагодьте житло'
  if (state.stock.wood === 0) return state.buildings.woodshed ? 'Назбирайте хмизу біля дровітні' : 'Зрубайте дерево або наколіть дров'
  if (elderPresent(state) && state.elder.visit) return 'Поговоріть із Дідом біля вогнища'
  if (cabin === 'tree' || cabin === 'stump' || cabin === 'rocks') return 'Розчистьте ділянку під житло'
  const n = state.hero.needs
  if (n.warmth < 20) return state.fireRemoved ? 'Холод · розпаліть піч' : 'Холод забирає здоров’я · зігрійтеся біля ватри'
  if (n.rest < 20) return 'Виснаження · поспіть під накриттям'
  if (n.satiety < 35) return food(state) ? 'Попоїжте · торкніться їжі вгорі' : 'Зберіть афини й трави на узліссі'
  if (state.camp === 'tent' && cabin === 'empty') return state.stock.logs < 2 ? 'Зрубайте смереку ліворуч від намету' : 'Торкніться намету й поставте каркас куреня'
  if (state.camp === 'kurenFrame') return 'Укрийте каркас куреня · 2 одиниці дров'
  if (!food(state) && (state.stock.flour >= 2 || state.stock.corn >= 2)) {
    if (!state.stock.water) return 'По воду · Ремесла → Берег потічка'
    return state.fireRemoved ? 'Зваріть кулешу в печі' : 'Зваріть кулешу на вогнищі'
  }
  if (!hasInterior(cabin)) {
    if (state.survival.toolQuality === 0) return 'Нагостріть сокиру на колоді для рубання'
    if (['hutSite', 'hutFooting'].includes(cabin)) return 'Камінь для основи · валуни на городі й біля стежки'
    return dwellingPhase(cabin) ? actions[dwelling[cabin].next!].name : 'Будівництво → розмітьте колибу'
  }
  const next = stageHints[buildingStage(state) + 1]
  if (next) return next
  if (cabin !== 'fortress') return 'Замкніть подвір’я ґражди'
  if (!state.family.spouse && state.elder.endorsed) return 'Завітайте на ярмарок і познайомтеся з нареченими'
  if (state.community.pending.length) return 'Родинні події · зазирніть до календаря'
  if (heatingHours(state) < 72 || state.stock.hay < hayPerDay(state) * 7) return 'Запасіть дрова й сіно на зиму'
  return 'Ґражда готова · перегляньте літопис роду'
}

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
  paused: () => boolean
  visualSeason: () => Season
  moving: () => boolean
  speed: (speed: Speed) => void
  target: (id: string, fromMenu?: boolean) => void
  converse: (id: string) => void
  locate: (good: Good) => void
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
  order: (id: string, action: ActionKey, meal?: Meal) => void
  cancel: (index: number) => void
  focus: (id: string) => void
  interior: (indoors: boolean) => void
  toggleLoom: () => void
  toggleSwap: () => void
  resetYard: () => void
  save: (id: SaveId, title: string) => void
  load: (id: SaveId) => void
  import: (file: File) => Promise<void>
  guest: (reply: Reply) => void
  wildlifeSeen: () => void
  newGame: (name: string, preferred: GameState['family']['preferred']) => void
  familyChanged: () => void
  settings: (settings: Partial<GameState['settings']>) => void
  sound: (effect: Effect) => void
  occasion: (entry: EventEntry) => void
  succession: () => void
}

export class Hud {
  readonly atmospherePreview: AtmospherePreview = {}
  private overlay: WorldOverlay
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
  private wage = new Map<Contract, WageGood>()
  private weddingNaming = false
  private panelMarkup = ''
  private bookTail?: GameState['chronicle'][number]
  private bookMarkup = ''
  private lastSpeed?: Speed
  private lastStatus?: string
  private notices = 0
  private indoors = false
  get selected() { return this.menu === 'family' }
  target?: string

  private readonly compact = matchMedia('(max-width: 920px), (max-height: 520px)')
  private readonly fixed = new Map<string, HTMLElement>()
  private musicLevel = .38

  constructor(private root: HTMLElement, private callbacks: HudCallbacks, private library: SpriteLibrary) {
    root.innerHTML = `
      <header class="hud-top wood">
        <button class="mobile-only mini-speed" data-tempo aria-label="Пауза і швидкість" aria-expanded="false">Ⅱ</button>
        <button class="mobile-only mini-time" data-clock><strong data-hour></strong><span data-sky></span></button>
        <div class="game-title" aria-label="Гуцульська ґражда"><span class="brand-mark" aria-hidden="true">❖</span><span>Гуцульська <strong>ґражда</strong></span></div>
        <div class="chronicle"><strong data-date></strong><span><span data-season></span><i></i><span data-weather></span><span data-forecast></span></span></div>
        <div class="clock"><span data-sun aria-hidden="true">☀</span><strong data-time></strong></div>
        <div class="speeds" role="group" aria-label="Швидкість часу">
          ${button('Ⅱ', 'data-speed="0" aria-label="Пауза"')}${[1, 2, 4].map(speed => button(`${speed}×`, `data-speed="${speed}" aria-label="Швидкість ${speed}×"`)).join('')}
        </div>
        <div class="hud-controls">
          ${button('♫', 'class="settings-toggle" data-mute aria-label="Вимкнути звук" aria-pressed="false"')}
          ${button('⚙', 'class="settings-toggle" data-menu="settings" aria-label="Налаштування" aria-expanded="false"')}
        </div>
        <div class="holdings">
          ${help(art('item_florins', 'holding-icon') + '<span data-money></span><span class="mobile-only" data-coins></span>', '1 ринський дорівнює 60 крейцарам. Дрібний обмін у грі враховує чверті крейцара.', 'holding money')}
          ${help('<span aria-hidden="true">✦</span><span class="stat-label">Честь</span><strong data-honor></strong>', 'Честь у горах. Відповіді в розмові з гостем змінюють вашу репутацію.', 'holding')}
          ${help(art(itemArt.logs, 'holding-icon') + `<span class="stat-label">${goods.logs}</span><strong data-logs></strong>`, 'Колоди для будівництва й коління дров.', 'holding timber')}
          ${help(art(itemArt.wood, 'holding-icon') + `<span class="stat-label">${goods.wood}</span><strong data-fuel></strong>`, 'Дрова для вогнища й печі.', 'holding timber')}
          ${(['stone','nails','rope','hardwood','water'] as const).map(key => help(
            (icon(key) ? art(icon(key)!, 'holding-icon') : '▥') + '<strong data-stock="' + key + '"></strong>', goods[key], 'holding ' + key)).join('')}
          ${button('<span aria-hidden="true">♨</span><strong data-food></strong>⌄', 'class="holding dishes" data-meals title="Готова їжа" aria-label="Готова їжа"')}
          ${help(art(itemArt.herbs, 'holding-icon') + '<strong data-stock="herbs"></strong>', goods.herbs, 'holding')}
          <button class="mobile-only mini-more" data-reserves aria-expanded="false">+ Запаси</button>
        </div>
      </header>
      <aside class="mini-reserves wood" hidden></aside>
      <div class="field" data-field></div>
      <div class="sleep-shade" data-sleep hidden><div class="wood"><strong data-sleep-time></strong>
        ${button('Прокинутися раніше', 'data-wake')}</div></div>
      <div class="feedback" data-feedback aria-live="polite"></div>
      <div class="field-caption"><span aria-hidden="true">◇</span> <span data-location>Подвір’я біля потічка</span></div>
      <div class="goal wood">
        ${button('Що далі', 'data-goal-toggle aria-controls="next-goal" aria-expanded="true"')}
        <span id="next-goal" data-goal></span>
      </div>
      <div class="field-tools">
        ${button('Надвір', 'data-outside class="wood" hidden')}
        ${button('◎', 'data-focus="hero" class="wood" aria-label="Перемістити камеру до героя"')}
        ${help('?', 'Перетягуйте карту або рухайте її клавішами WASD. Зум коліщатком чи двома пальцями. Торкніться об’єкта для дій або двічі для швидкого наказу. Пробіл — пауза, 1/2/3 — темп, H — хата, B — будівництво, I/K — комора, C — ремесла, F — родина, L — літопис, Esc — закрити або відкрити збереження.', 'wood')}
      </div>
      <div class="yard-tools">
        ${button('Поміняти місцями', 'data-swap class="wood" aria-pressed="false" hidden')}
        ${button('Скинути місця', 'data-reset-yard class="wood" hidden')}
      </div>
      <aside class="work-panel parchment" data-panel aria-label="Дії й меню" hidden></aside>
      <section class="lower" aria-label="Персонажі й господарство">
        <div class="field-status"><div data-visitors></div><span class="instruction" data-status></span><span class="notice" data-toast role="status" hidden></span></div>
        <div class="hud-bottom wood">
          <div class="hero-card">
          <button type="button" class="character" data-hero aria-pressed="false">
            ${portraitCard('hero_daily_portrait')}
            <span class="character-info"><strong data-hero-name></strong><small data-hero-role></small>
              <span class="needs">${(Object.keys(needs) as Need[]).map(key => `<span class="need ${needClass[key]}" data-need="${key}"><span>${needs[key]}</span><span class="track"><span></span></span></span>`).join('')}</span>
            </span>
          </button>
          ${button('✎', 'class="edit-hero" data-edit-name="hero" aria-label="Змінити ім’я героя"')}
          </div>
          <button type="button" class="spouse-card" data-spouse hidden>${portraitCard()}<span data-spouse-name></span></button>
          <div class="orders" data-queue aria-label="Черга наказів">
            <div class="current-job"><span data-job-status></span><strong data-job-name></strong><div class="job-track" hidden></div></div>
            <button class="cancel-job" data-cancel="0" aria-label="Скасувати поточну роботу" hidden>×</button>
            <button class="queue-count" data-queue-list aria-label="Переглянути чергу наказів" hidden></button>
          </div>
          <nav class="menus" aria-label="Господарство">${Object.entries(menus).map(([key, [icon, label]]) =>
            button(`<span aria-hidden="true">${icon}</span><small>${label}</small>`, `data-menu="${key}" aria-label="${label}" aria-expanded="false"`)).join('')}</nav>
        </div>
      </section>
      <dialog class="guest-dialog parchment" data-guest aria-labelledby="visitor-title"></dialog>
      <dialog class="name-dialog wood" data-names aria-labelledby="name-title"></dialog>
      <input type="file" accept=".json,application/json" data-import-file hidden>
      <div class="tooltip parchment" data-tooltip role="tooltip" popover="manual"></div>
`
    this.panel = this.get('[data-panel]')
    this.overlay = new WorldOverlay(root, this.panel)
    this.guest = this.get('[data-guest]')
    this.names = new NameDialog(this.get('[data-names]'))
    this.tooltip = this.get('[data-tooltip]')
    this.toast = this.get('[data-toast]')
    this.card = this.get('[data-hero]')
    this.input = this.get('[data-import-file]')
    const placeHero = () => {
      this.collapse()
      const hero = this.get('.hero-card')
      this.get(this.compact.matches ? '.hud-top' : '.hud-bottom').prepend(hero)
    }
    this.compact.addEventListener('change', placeHero)
    placeHero()
    this.field.addEventListener('pointerdown', () => { this.collapse(); this.closeTip() })
    library.paint(root)
    this.input.addEventListener('change', () => {
      const file = this.input.files?.[0]
      this.input.value = ''
      if (file) void this.callbacks.import(file)
    })
    this.guest.addEventListener('cancel', event => {
      event.preventDefault()
      this.closeStory()
    })
    const dialogs = new MutationObserver(() => this.updateSpeed())
    for (const dialog of root.querySelectorAll('dialog')) dialogs.observe(dialog, { attributeFilter: ['open'] })
    root.addEventListener('click', event => this.onClick(event))
    this.panel.addEventListener('input', event => {
      const control = event.target
      if (!(control instanceof HTMLInputElement)) return
      const key = control.dataset.setting
      if (key && (Object.hasOwn(channels, key) || key === 'contrast' || key === 'sharpness'))
        this.callbacks.settings({ [key]: Number(control.value) / 100 })
    })
    this.panel.addEventListener('change', event => {
      const control = event.target
      if (!(control instanceof HTMLSelectElement)) return
      const { value } = control
      if (control.dataset.barter === 'give') this.barterGive = value as MarketGood
      if (control.dataset.barter === 'take') this.barterTake = value as MarketGood
      if (control.dataset.barter === 'amount') this.barterAmount = Number(value)
      if ('debugFeast' in control.dataset && seasonalFeasts.includes(value as SeasonalFeast)) this.debugFeast = value as SeasonalFeast
      if (contractKeys.includes(control.dataset.wage as Contract) && wageGoods.includes(value as WageGood)) {
        this.wage.set(control.dataset.wage as Contract, value as WageGood)
      }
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
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
        (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]'))) return
      if (event.key === 'Escape') {
        // A native dialog owns cancel (including mandatory naming and story choices).
        if (this.dialogOpen && !this.worldTarget && !this.activeTip && !event.repeat) return
        event.preventDefault()
        if (event.repeat) return
        if (this.worldTarget) this.closePanel()
        else if (this.activeTip) this.closeTip()
        else if (this.target || this.menu) this.closePanel()
        else this.toggleMenu('saves')
        return
      }
      if (this.dialogOpen || event.shiftKey) return
      const menu = menuKeys[event.code], speed = speedKeys[event.code]
      if (!menu && !speed && event.code !== 'Space' && event.code !== 'KeyH') return
      event.preventDefault()
      if (event.repeat) return
      const state = this.callbacks.state()
      if (menu) this.toggleMenu(menu)
      else if (speed) this.callbacks.speed(speed)
      else if (event.code === 'Space') this.callbacks.speed(state.speed ? 0 : state.lastSpeed)
      else if (this.indoors || hasInterior(state.plots.cabin.stage)) this.callbacks.interior(!this.indoors)
    })
    window.addEventListener('resize', () => this.closeTip())
  }

  get field() { return this.get<HTMLElement>('[data-field]') }
  get dialogOpen() { return this.guest.open || this.names.open }
  get effectiveSpeed(): Speed {
    const state = this.callbacks.state()
    return this.callbacks.paused() || this.dialogOpen || state.wildlifeEncounter ? 0 : state.speed
  }

  private updateSpeed() {
    const speed = this.effectiveSpeed
    if (speed === this.lastSpeed) return
    this.lastSpeed = speed
    this.set('[data-tempo]', speed ? speed + '×' : 'Ⅱ')
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
      attr(button, 'aria-pressed', String(Number(button.dataset.speed) === speed))
    }
  }
  get eventOpen() {
    return this.marketView === 'fair' && this.menu === 'travel' && openMarket(this.callbacks.state(), 'fair')
      || this.guest.open && ['courtship', 'celebration'].includes(this.guest.dataset.event ?? '')
      || this.names.open && this.weddingNaming
  }

  updated(state: GameState) {
    hide(this.get('[data-swap]'), this.indoors || !yardProps.some(id => state.buildings[id] > 0))
    const date = calendar(state.hours)
    const season = this.callbacks.visualSeason()
    const preview = this.atmospherePreview
    const weather = preview.weather ?? weatherAt(state.hours, season)
    this.set('[data-date]', date.date)
    this.set('[data-season]', season)
    this.set('[data-weather]', weatherNames[weather])
    const until = 8 - state.hours % 8
    const next = weatherAt(state.hours + until)
    const forecast = !preview.weather && !preview.season && until <= 4 && next !== weather && (next === 'rain' || next === 'snow' || next === 'storm')
    const omen = until > 2 ? 'Парно перед грозою' : 'З Чорногори суне грозова хмара'
    this.set('[data-forecast]', forecast && next === 'storm' ? omen : forecast ? '→ ' + weatherNames[next] + ' за ' + Math.ceil(until) + ' год' : '')
    this.set('[data-time]', date.time)
    this.set('[data-hour]', date.time)
    this.set('[data-sky]', season.slice(0, 3) + ' ' + (weather === 'clear' ? date.night ? '☾' : '☀' :
      weather === 'snow' ? '❄' : weather === 'storm' ? 'ϟ' : weather === 'rain' ? '☂' : weather === 'wind' ? '≋' : '☁'))
    this.set('[data-coins]', state.money >= 6000 ? Math.floor(state.money / 60) + 'р' : fmt.format(state.money))
    this.root.classList.toggle('walking', this.callbacks.moving() || !!state.hero.queue.length)
    this.set('[data-sun]', date.night ? '☾' : '☀')
    const florins = Math.floor(state.money / 60)
    this.set('[data-money]', `${florins ? `${florins} р. ` : ''}${fmt.format(state.money % 60)} кр.`)
    this.library.show(this.get('.holding.money .holding-icon'), state.money >= 60 ? 'item_florins'
      : state.money >= 1 ? 'item_kreuzers' : 'item_cut_coins')
    this.set('[data-honor]', String(state.honor))
    this.set('[data-logs]', String(state.stock.logs))
    const fuelTip = this.get('[data-fuel]').closest('button')!
    const fuel = goods.wood + ' · запас тепла з паливом ' + Math.floor(heatingHours(state)) + ' год. ' +
      (hasInterior(state.plots.cabin.stage) ? 'Піч' : 'Вогнище') + ' · без витрат на інші роботи.'
    attr(fuelTip, 'data-tip', fuel)
    attr(fuelTip, 'aria-label', fuel)
    if (this.activeTip === fuelTip && this.tooltip.textContent !== fuel) this.tooltip.textContent = fuel
    this.set('[data-fuel]', String(state.stock.wood))
    for (const key of ['stone','nails','rope','hardwood','water','herbs'] as const)
      this.set('[data-stock="' + key + '"]', String(state.stock[key]))
    hide(this.get('.holding.hardwood'), !state.stock.hardwood)
    const sleep = state.hero.queue[0]
    hide(this.get('[data-sleep]'), !sleep?.sleepStart)
    if (sleep?.sleepStart) this.set('[data-sleep-time]', '☾ Сон · ' + fmt.format(Math.floor(sleep.progress * 10) / 10) + ' / 7 год')
    this.set('[data-food]', String(foodCount(state.stock)))
    attr(this.get('[data-meals]'), 'aria-expanded', String(this.target === 'meals'))
    this.set('[data-goal]', nextGoal(state))
    hide(this.get('[data-goal]'), state.settings.goalCollapsed)
    attr(this.get('[data-goal-toggle]'), 'aria-expanded', String(!state.settings.goalCollapsed))
    const mute = this.get('[data-mute]')
    if (mute.getAttribute('aria-pressed') !== String(state.settings.muted)) {
      mute.setAttribute('aria-pressed', String(state.settings.muted))
      mute.setAttribute('aria-label', state.settings.muted ? 'Увімкнути звук' : 'Вимкнути звук')
      mute.textContent = state.settings.muted ? '♪̸' : '♫'
    }
    this.set('[data-hero-name]', state.hero.name)
    this.set('[data-hero-role]', state.dynasty.generation === 1 ? 'Колишній цісарський вояк' : heiress(state) ? 'Ґаздиня' : 'Ґазда')
    this.library.show(this.get('[data-hero] .slot-art'), heroAsset(state, 'portrait', this.eventOpen, season))
    const spouse = this.get<HTMLButtonElement>('[data-spouse]')
    hide(spouse, !state.family.spouse)
    if (state.family.spouse) {
      this.set('[data-spouse-name]', state.family.spouse)
      attr(spouse, 'aria-label', `Поговорити з ${state.family.spouse}`)
      let image = spouse.querySelector<HTMLImageElement>('.slot-art')
      if (!image) {
        spouse.querySelector('.portrait-card')!.insertAdjacentHTML('beforeend', art(spouseAsset(state, 'portrait', this.eventOpen, season)))
        image = spouse.querySelector<HTMLImageElement>('.slot-art')!
      }
      this.library.show(image, spouseAsset(state, 'portrait', this.eventOpen, season))
    }
    attr(this.card, 'aria-label', `Вибрати героя (${state.hero.name})`)
    this.updateSpeed()
    for (const key of Object.keys(needs) as Need[]) {
      const row = this.get<HTMLElement>(`[data-need="${key}"]`)
      const value = Math.floor(state.hero.needs[key])
      if (row.style.getPropertyValue('--value') === value + '%') continue
      row.dataset.tip = needs[key] + ' · ' + value + '%. ' + explanations[key] +
        (key !== 'health' ? ' Нижче 20% погіршується здоров’я, нижче 10% зупиняється важка робота.' : '')
      if (row === this.activeTip) this.tooltip.textContent = row.dataset.tip
      row.classList.toggle('critical', value < 20)
      row.style.setProperty('--value', `${value}%`)
    }
    const status = away(state, 'hero') ? 'Герой вирушив на ярмарок'
      : state.elder.visit ? 'Дід чекає на подвір’ї'
      : openMarket(state, 'merchant') ? 'Мандрівний купець на подвір’ї'
      : state.community.pending.length ? `Події в календарі · ${state.community.pending.length}`
      : state.guest.phase === 'waiting' ? 'Петро чекає на подвір’ї'
      : !state.speed && !state.hero.queue.length && !this.callbacks.moving() ? ''
      : hasInterior(state.plots.cabin.stage) ? plotStatus(state, 'cabin')
        : this.selected ? 'Торкніться об’єкта на карті, щоб дати наказ' : 'Торкніться смереки, щоб заготовити деревину'
    if (status !== this.lastStatus) {
      this.lastStatus = status
      hide(this.get('[data-status]'), !status)
      this.set('[data-status]', status)
    }
    if (state.settings.musicVolume) this.musicLevel = state.settings.musicVolume
    this.updateQueue(state)
    this.refreshPanel()
    this.updateSettings(state)
  }

  private updateSettings(state: GameState) {
    if (this.menu !== 'settings') return
    const mode = state.settings.muted ? 'silent' : state.settings.musicVolume ? 'all' : 'nature'
    for (const choice of this.panel.querySelectorAll<HTMLElement>('[data-audio]'))
      attr(choice, 'aria-pressed', String(choice.dataset.audio === mode))
    for (const slider of this.panel.querySelectorAll<HTMLInputElement>('input[data-setting]')) {
      const key = slider.dataset.setting as Slider
      const value = Math.round(state.settings[key] * 100)
      if (slider.valueAsNumber !== value) slider.value = String(value)
      this.set(`[data-setting-value="${key}"]`, `${value}%`)
    }
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>('[data-light]')) {
      attr(button, 'aria-pressed', String(button.dataset.light === (this.atmospherePreview.time ?? 'auto')))
    }
  }

  heroDetails() {
    this.toggleMenu('family')
  }

  get conversation() {
    if (this.marketView === 'merchant') return 'merchant'
    if (!this.guest.open) return
    const kind = this.guest.dataset.event
    if (kind === 'visit') return 'guest'
    if (kind === 'elder' || kind === 'spouse') return kind
  }

  get worldTarget() {
    return !this.indoors && this.target !== 'meals' && this.target !== 'queue' && this.target !== 'bag' ? this.target : undefined
  }

  positionOverlay(scene: Scene, state: GameState) {
    if (this.worldTarget && !scene.screenBounds(this.worldTarget)) this.closePanel()
    this.overlay.update(scene, state, this.worldTarget)
  }

  openTarget(id: string) {
    if (this.target !== id) this.callbacks.sound('paper')
    if (this.target !== id) this.panel.scrollTop = 0
    this.collapse()
    this.closeTip()
    this.menu = undefined
    this.target = id
    this.refreshPanel()
  }

  private collapse() {
    hide(this.get('.mini-reserves'), true)
    this.get('.speeds').classList.remove('expanded')
    for (const key of ['tempo','reserves','clock']) attr(this.get('[data-' + key + ']'), 'aria-expanded', 'false')
  }

  closePanel() {
    this.collapse()
    this.closeTip()
    this.target = this.menu = undefined
    this.marketView = undefined
    this.calendarOpen = false
    this.refreshPanel()
  }

  resetSession() {
    delete this.atmospherePreview.time
    delete this.atmospherePreview.weather
    delete this.atmospherePreview.season
    this.lastSpeed = undefined
    this.weddingNaming = false
    attr(this.card, 'aria-pressed', 'false')
    this.debugFeast = 'christmas'
    this.toast.hidden = true
    this.get('[data-feedback]').replaceChildren()
    this.notices++
    this.panelMarkup = this.bookMarkup = ''
    this.panel.replaceChildren()
    this.panel.scrollTop = 0
    this.showEmpty = false
    this.barterGive = this.barterTake = undefined
    this.barterAmount = 1
    this.wage.clear()
    delete this.bookTail
    this.dismissGuest()
    this.guest.replaceChildren()
    delete this.guest.dataset.event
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
      <div class="dialog-character"><p class="subtitle">Сусідній ${help('ґазда', 'Господар дому й землі.')}</p></div>
      <blockquote>Слава Ісусу! Я Петро з-за потічка. То тебе звати ${escapeText(state.hero.name)}? Як маєш чим пригостити подорожнього, сядемо біля вогню. А як ні — то я й слову радий.</blockquote>
      <div class="dialog-choices">
        ${button(`${replies.share}<small>−1 ${goods[food(state)!] ?? 'готова порція'} · +4 дрова · +3 борошна · +3 Честь</small>`, 'data-reply="share"', !food(state))}
        ${button(`${replies.greet}<small>+2 садивні бульби · +1 Честь</small>`, 'data-reply="greet"')}
        ${button(`${replies.turnAway}<small>−2 Честь</small>`, 'data-reply="turnAway"')}
      </div>`
    this.library.paint(this.guest)
    this.guest.showModal()
  }

  dismissGuest() { if (this.guest.open) this.guest.close() }

  private closeStory() {
    if (this.guest.dataset.event === 'wildlife') this.dismissWildlife()
    else if (this.guest.dataset.event === 'elder' && this.callbacks.state().elder.visit === 'intro') this.callbacks.elder('listen')
    else {
      clearPreviews(this.callbacks.state())
      this.dismissGuest()
    }
  }

  showElder(compromise = false) {
    const state = this.callbacks.state()
    if (!elderPresent(state) || this.dialogOpen) return
    const card = elderCard(state, compromise)
    const actions = card.choices.map(choice => button(
      choice.label + (choice.disabled && choice.hint ? `<small>${choice.hint}</small>` : ''),
      choice.id === 'compromise' ? 'data-elder-page="compromise"' : `data-elder-choice="${choice.id}"`, choice.disabled)).join('') +
      (compromise ? button('Назад до розмови', 'data-elder-page="request"') : '')
    this.showStory('elder', 'Старий-наставник', card.text, actions, elderAsset(this.callbacks.visualSeason(), 'portrait'))
  }

  showCommunity(id: CommunityEvent, key: string) {
    const state = this.callbacks.state()
    const invitation = state.community.pending.find(entry => entry.id === id && entry.key === key)
    if (this.dialogOpen || !invitation) return
    this.callbacks.occasion(invitation)
    const card = eventCard(state, id, key)
    const actions = eventOptions(state, id).map(choice => button(
      `${choice.label}<small>${eventEffects(choice)}</small>`, `data-answer-event="${id}" data-event-key="${key}" data-choice="${choice.id}"`,
      choice.disabled)).join('')
    const celebration = seasonalFeasts.some(feast => feast === id) || id === 'wedding' || id === 'christening'
    this.showStory(celebration ? 'celebration' : 'story', card.title, card.text, actions, id === 'memorial' && key === 'elder'
      ? elderAsset(this.callbacks.visualSeason(), 'portrait') : undefined)
  }

  private showStory(kind: string, title: string, description: string, actions: string, image?: SpriteKey) {
    this.callbacks.sound('paper')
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
    this.guest.scrollTop = 0
  }

  showWildlifeEncounter() {
    const encounter = this.callbacks.state().wildlifeEncounter
    if (!encounter || this.guest.open || this.names.open) return false
    this.closeTip()
    const { title, sprite, description } = wildlifeEvents[encounter.kind]
    this.guest.dataset.event = 'wildlife'
    const accent = actorColor(sprite)
    this.guest.style.setProperty('--wildlife-accent', accent ? '#' + accent.toString(16) : 'transparent')
    this.guest.innerHTML = `
      <div class="panel-heading"><h2 id="visitor-title">${title}</h2></div>
      <div class="dialog-character">${portraitCard(sprite)}<div>
        <p>${description}</p>
        ${'lost' in encounter ? `<p class="subtitle">Втрати · ${livestockOffers[encounter.lost].resident.toLowerCase()}.</p>` : ''}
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
          : `Добридень, ${escapeText(state.hero.name)}. ${traits[traitPair(state.dynasty.generation)[0]].line}`}</p><p class="subtitle">${brides[spouseType ?? 'carpathian'].bonus}</p></div></div>
      ${button('Робота й пріоритети', 'data-open-household')}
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
    if (!betroth(state, id)) return
    this.dismissGuest()
    this.callbacks.familyChanged()
    this.notify('Про сватання домовлено.')
  }

  importError() {
    const message = 'Не вдалося відкрити сейв. Перевірте формат, версію гри та розмір файлу (до 8 МБ).'
    const error = this.root.querySelector('[data-import-error]')
    if (error && this.names.open) error.textContent = message
    else this.notify(message)
  }

  startGame(mandatory = false) {
    this.closeTip()
    this.weddingNaming = false
    const saves = mandatory ? `<details><summary>Відновити збереження</summary><div class="panel-actions">
      ${saveIds.map(id => {
        const info = slotInfo(id)
        return info.available ? button(saveTitle(id) + ' · ' + escapeText(info.title || info.hero!), `data-load="${id}"`) : ''
      }).join('')}
      ${button('Імпортувати сейв (.json)', 'data-import')}</div><p role="alert" data-import-error></p></details>`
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
      : !canBirth(state)) return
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
        marry(state, name)
      } else if (event !== 'spouse') {
        birth(state, event, name)
      }
      this.callbacks.sound('feast')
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
    hide(this.get('[data-outside]'), !indoors)
    this.set('[data-location]', indoors ? 'У хаті' : 'Подвір’я біля потічка')
  }

  yardSwap(active: boolean, selected?: YardProp) {
    const swap = this.get<HTMLButtonElement>('[data-swap]')
    swap.textContent = active ? 'Завершити обмін' : 'Поміняти місцями'
    swap.setAttribute('aria-pressed', String(active))
    hide(this.get('[data-reset-yard]'), !active)
    if (active) this.notify(selected ? `${buildings[selected].name} · торкніться іншої точки або предмета.` : 'Торкніться предмета, який хочете пересунути.')
  }

  // A periodic save must not replace a manual title while the player is typing.
  refreshAutosave() {
    if (this.menu !== 'saves') return
    const info = slotInfo('auto')
    const slot = this.get('.save-slots .slot')
    slot.querySelector('strong')!.textContent = saveTitle('auto') + (info.hero ? ' · ' + info.hero : '')
    slot.querySelector('small')!.textContent = info.description
    slot.querySelector('button')!.disabled = !info.available
  }

  refreshPanel(force = false) {
    const state = this.callbacks.state()
    const currentMenu = this.menu
    attr(this.card, 'aria-pressed', String(this.selected))
    for (const control of this.root.querySelectorAll<HTMLButtonElement>('[data-menu]')) {
      attr(control, 'aria-expanded', String(control.dataset.menu === currentMenu))
    }
    this.panel.classList.toggle('world-card', !!this.worldTarget || !!(this.compact.matches && (this.selected || this.indoors && this.target && Object.hasOwn(interiorTargets, this.target))))
    if (!this.worldTarget) {
      this.panel.style.removeProperty('transform')
      this.panel.style.removeProperty('max-height')
    }
    hide(this.panel, !this.target && !currentMenu)
    if (this.panel.hidden) return
    if (currentMenu === 'saves' && !force && this.panelMarkup.includes('class="save-slots"')) return
    const content = this.target ? this.targetMarkup(state, this.target) : this.menuMarkup(state, currentMenu!)
    if (content !== this.panelMarkup || (force && currentMenu !== 'settings')) {
      const active = document.activeElement
      const focusData = active instanceof HTMLElement && this.panel.contains(active) ? JSON.stringify(active.dataset) : undefined
      if (this.activeTip && this.panel.contains(this.activeTip)) this.closeTip()
      const scroll = this.panel.scrollTop
      this.panelMarkup = content
      this.panel.replaceChildren(document.createRange().createContextualFragment(content))
      for (const control of this.panel.querySelectorAll<HTMLSelectElement>('select[data-preview]')) {
        control.value = this.atmospherePreview[control.dataset.preview as keyof AtmospherePreview] ?? ''
      }
      this.library.paint(this.panel)
      this.panel.scrollTop = scroll
      if (focusData) [...this.panel.querySelectorAll('button')].find(control => JSON.stringify(control.dataset) === focusData)?.focus({ preventScroll: true })
    }
  }

  private targetMarkup(state: GameState, id: string) {
    if (id === 'meals') {
      const portions = edibleGoods.filter(key => state.stock[key] > 0)
      return this.heading('Готова їжа') + '<div class="panel-actions">' + (portions.map(key =>
        button(`${goods[key]} × ${state.stock[key]}<small>З’їсти · +${mealValue(state, key)} ситості</small>`, 'data-meal="' + key + '"')
      ).join('') || '<p>Немає готових порцій.</p>') +
        (state.fireRemoved ? '' : button('До вогнища', 'data-site="fire"')) +
        (hasInterior(state.plots.cabin.stage) ? button('До печі', 'data-site="stove"') : '') + '</div>'
    }
    if (id === 'queue') return this.heading('Черга наказів') + `<p class="subtitle">${escapeText(state.hero.name)}</p><div class="panel-actions">${state.hero.queue.map((job, index) =>
      button(`${index + 1}. ${actions[job.action].name}<small>Скасувати завдання</small>`, `data-cancel="${index}"`)).join('') || '<p>Черга порожня.</p>'}</div>`
    if (id === 'spouse' || Object.hasOwn(visitors, id)) {
      const name = id === 'spouse' ? escapeText(state.family.spouse ?? '') : visitors[id as keyof typeof visitors]
      return this.heading(name) + '<p class="subtitle">На подвір’ї</p>' +
        button(id === 'merchant' ? 'Поговорити й торгувати' : 'Поговорити', `data-converse="${id}"`)
    }
    const animal = livestockActions.map(key => livestockOffers[key]).find(offer =>
      offer.sprite === id || 'young' in offer && offer.young === id || offer.sprite === 'cat_walk' && id.startsWith('cat_'))
    if (animal) {
      const young = 'young' in animal && animal.young === id
      return this.heading(animal.resident) + `<p class="subtitle">${young ? 'Молодняк' : 'На подвір’ї'} · ${buildingStatus(state, animal.site)}</p>` +
        button(`Догляд · ${buildingTitle(state, animal.site)}`, `data-site="${animal.site}"`)
    }
    const plot = plots.find(plot => plot.id === id)
    const building = Object.hasOwn(buildings, id) ? id as BuildingId : undefined
    const titles: Record<string, string> = {
      fire: 'Вогнище', tent: state.camp === 'packed' ? 'Намет у коморі' : camps[state.camp].label, bag: 'Запаси й обмін', bridge: 'Кладка біля потічка', orchard: 'Садова яблуня',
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
      ` Дрова: ${state.stock.wood}`
    else if (id === 'stove') summary = `${stoveNames[state.stoveLevel - 1]} · ${state.stoveHours > 0 ? `горить ще ≈ ${Math.ceil(state.stoveHours)} год.` : 'холодна'}`
    else if (id === 'orchard') summary = state.orchardReadyAt === null ? 'Місце для саджанця'
      : seasonAt(state.hours) === 'Зима' ? 'Зимовий спокій' : !blocked(state, id, 'pickApples') ? 'Яблука достигли' : 'Яблука достигнуть восени'
    else if (id.startsWith('bush-')) summary = `Пожива · ${help('афини', 'Карпатська назва чорниць.')}, цілющі трави`
    if (id === 'barrel' && state.buildings.barrel) summary += ` · Чиста вода ${Math.floor(state.barrelWater)}/${barrelCapacity}`
    if (id === 'garden' && state.gardenWatered) summary += ' · Полито зливою'
    if (id === 'cabin' && state.plots.cabin.stage === 'roof') {
      const lock = constructionLock(state, state.houseLevel === 1 ? 'upgradeHouse' : 'fortress')
      if (lock) summary += ' · ' + lock
    }
    if (id === 'stove') summary += state.stoveLevel === 1 ? ' · Побілка включає оплату вапна й глини.'
      : state.stoveLevel < 4 ? ' · Купіть кахлі на ярмарку й оплатіть роботу майстра.' : ''
    if (id === 'bridge' && !state.buildings.bridge) summary = 'Вода й камінь доступні з берега без кладки.'
    if (id === 'tent' && state.camp === 'packed') summary = 'Намет згорнуто й повернуто до комори.'
    const jobs = siteActions(state, id).map(key => {
      const action = actions[key]
      const reason = away(state, 'hero') ? 'Герой у дорозі на ярмарок.' : blocked(state, id, key)
      if (key === 'heal' && state.hero.needs.health === 100) return '<p class="subtitle">Герой здоровий. Трави не потрібні.</p>'
      const cost = key === 'fuel' || key === 'lightStove' ? { wood: 1 } : getCost(key, state)
      const price = actionPrice(key)
      const missing: Good[] = []
      const itemImage = (good: Good) => icon(good) ? art(icon(good)!, 'resource-icon') : ''
      const inputs = (Object.keys(cost) as Good[]).map(good => {
        const need = cost[good]!
        const have = state.stock[good]
        if (have < need) missing.push(good)
        return `<span class="resource ${have >= need ? 'enough' : 'short'}">${itemImage(good)}${goods[good]} ${have} / ${need}</span>`
      })
      if (price) inputs.push(`<span class="resource ${state.money >= price ? 'enough' : 'short'}">${art('item_kreuzers', 'resource-icon')}${fmt.format(state.money)} / ${price} кр.</span>`)
      const output = harvestYield(state, id, key)
      const yields = (Object.keys(output) as Good[]).map(good =>
        `<span class="resource enough">${itemImage(good)}+${output[good]} ${goods[good]}</span>`)
      const info = inputs.length || yields.length ? `<div class="resources">${inputs.length ? '<small>Маєш / Потрібно</small>' : ''}${inputs.join('')}${yields.join('')}</div>` : ''
      const warmth = key === 'fuel' ? ' · +8 год тепла' : ''
      const paused = state.pausedWork.find(job => job.target === id && job.action === key)
      const meal = key === 'eat' && food(state, id)
      let label = key === 'chop' ? 'Рубати' : action.name
      if (meal) label += ' · −1 ' + goods[meal] + ' · залишиться ' + (state.stock[meal] - 1)
      const amount = meal ? mealValue(state, meal) : cookedMeals[key as keyof typeof cookedMeals]
      if (amount) label += ' · Ситість +' + Math.round(Math.min(amount, 100 - state.hero.needs.satiety)) + '%'
      if (key === 'heal' && healAmount(state)) label += ' · Здоров’я +' + Math.round(healAmount(state)) + '%'
      if (key === 'cookKulesha') label += ' · +8 тепла, +3 бадьорості'
      if (key === 'cookBanosh') label += ' · +16 тепла, +8 бадьорості'
      if (key === 'bake') label += ' · +12 бадьорості, довше зберігається'
      if (key === 'sleep') label += ' · +12 бадьорості/год'
      if (paused) label = 'Продовжити · ' + Math.floor(paused.progress / action.hours * 100) + '% · ' + label
      const duration = fmt.format(action.hours - (paused?.progress ?? 0)) + (resumable(key) ? ' баз. год' : ' год') + warmth
      const work = button(label + '<small>' + (reason ?? duration) + '</small>',
        `class="work-action" data-action="${key}"`, !!reason)
      const hints = missing.map(good => {
        const label = good === 'logs' ? 'Підсвітити найближче дерево'
          : good === 'stone' ? 'Знайти камінь' : `Де взяти · ${goods[good]}`
        return button(label, `data-locate="${good}"`)
      }).join('')
      return `<div class="work-choice">${info}${work}${hints}</div>`
    }).join('')
    const gateControl = id === 'gate' && state.buildings.gate
      ? button(gateOpen(state) ? 'Зачинити ворота' : 'Відчинити ворота', 'data-toggle-gate') : ''
    const storeControl = id === 'komora' && state.buildings.komora ? button('Переглянути запаси', 'data-menu="store"') : ''
    if (id === 'cabin' && damageAt(state, id)) summary += ` · Пошкоджено. Ремонтів · ${damageAt(state, id)}.`
    if (id === 'chest') return this.heading(title) + inventory(state, ['wool', 'yarn', 'linen', 'lizhnyk', 'leather'])
    const tableControl = id === 'table'
      ? button(state.tableSet ? 'Прибрати зі столу' : 'Накрити стіл', 'data-table',
        !state.tableSet && !tableFoods.some(food => state.stock[food] > 0)) : ''
    const stock = id === 'bag' ? wallet(state) : id === 'table' && state.tableSet
      ? inventory(state, tableFoods.filter(food => state.stock[food] > 0)) : ''
    const loomControl = id === 'furnish' || id === 'loom' ? this.loomControl(state) : ''
    const furnishingHint = id === 'furnish' && roomLevel(state) === 1 ? '<p>Кросна можна змайструвати після розбудови хати.</p>' : ''
    const enter = id === 'cabin' && hasInterior(state.plots.cabin.stage) ? button('Увійти', 'data-inside') : ''
    const camp = id === 'tent' && state.camp === 'kuren' ? button('До колиби', 'data-site="cabin"') : ''
    const choices = enter + camp + gateControl + storeControl + tableControl + loomControl + jobs
    return this.heading(title) + (summary ? `<p class="subtitle">${summary}</p>` : '') +
      stock + `<div class="panel-actions">${choices || '<p>Усі роботи тут виконано.</p>'}</div>` + furnishingHint
  }

  private loomControl(state: GameState) {
    if (roomLevel(state) !== 2 || !state.furnishings.loom) return ''
    const working = activeWeaving(state) || state.hero.queue.some(job => job.action === 'weave' || job.action === 'weaveRug')
    return button(state.furnishings.loomDeployed ? 'Сховати в комору' : 'Розкласти кросна', 'data-toggle-loom', working)
  }

  private menuMarkup(state: GameState, menu: Menu) {
    if (menu === 'settings') {
      const select = (key: keyof AtmospherePreview, label: string, options: [string, string][]) =>
        `<label for="preview-${key}">${label}</label><select id="preview-${key}" data-preview="${key}">
          <option value="">Авто</option>${options.map(([value, name]) =>
          `<option value="${value}">${name}</option>`).join('')}</select>`
      return this.heading('Налаштування') + `<div class="panel-actions">
        ${button('Вільний хід часу · ' + (state.settings.freeTime ? 'увімкнено' : 'вимкнено'), 'data-free-time role="switch" aria-checked="' + state.settings.freeTime + '"')}
        <small>Тактичний час зупиняється, коли герой виконав усі накази.</small></div><fieldset class="atmosphere-settings">
        <legend>Звук</legend>
        <div class="sound-modes">
          <button data-audio="all">Музика та природа</button>
          <button data-audio="nature">Лише жива природа</button>
          <button data-audio="silent">Без звуку</button>
        </div>
        ${Object.entries(channels).map(([key, label]) => `
          <label for="${key}">${label} <output data-setting-value="${key}"></output></label>
          <input id="${key}" type="range" min="0" max="100" step="1" data-setting="${key}">`).join('')}
      </fieldset><fieldset class="atmosphere-settings">
        <legend>Карта</legend>
        <label for="map-contrast">Контраст <output data-setting-value="contrast"></output></label>
        <input id="map-contrast" type="range" min="0" max="40" step="1" data-setting="contrast">
        <label for="map-sharpness">Різкість фону <output data-setting-value="sharpness"></output></label>
        <input id="map-sharpness" type="range" min="0" max="100" step="1" data-setting="sharpness">
      </fieldset><fieldset class="atmosphere-settings">
        <legend>Тест атмосфери</legend>
        ${select('season', 'Сезон', seasons.map(season => [season, season]))}
        ${select('weather', 'Погода', previewWeather.map(weather => [weather, weatherNames[weather]]))}
        <div class="light-controls" role="group" aria-label="Час доби">
          ${([['auto', 'За календарем'], ['day', dayParts.day], ['evening', dayParts.evening], ['night', dayParts.night]]).map(
            ([id, label]) => button(label, `data-light="${id}" aria-pressed="false"`)).join('')}
        </div>
      </fieldset><fieldset class="atmosphere-settings dev-events"><legend>Тест подій</legend>
        ${button('Візит Діда', 'data-debug="elder"')}${button('Візит Купця', 'data-debug="merchant"')}
        <label for="debug-feast">Свято</label><select id="debug-feast" data-debug-feast>
          ${seasonalFeasts.map(id => `<option value="${id}"${this.debugFeast === id ? ' selected' : ''}>${eventTitle(state, id)}</option>`).join('')}
        </select>
        ${button('Запустити свято', 'data-debug="feast"')}
      </fieldset>`
    }
    if (menu === 'household') return this.householdMarkup(state)
    if (menu === 'chronicle') {
      const last = state.chronicle.at(-1)
      if (last !== this.bookTail || !this.bookMarkup) {
        this.bookTail = last
        this.bookMarkup = this.heading('Літопис роду') + `<div class="chronicle-book"><ol>
          ${state.chronicle.slice().reverse().map(entry => `<li><time>${calendar(entry.at).date}</time>
            <p>${escapeText(entry.text)}</p></li>`).join('')}
          </ol></div>`
      }
      return this.bookMarkup
    }
    const heading = this.heading(menus[menu][1])
    switch (menu) {
      case 'build': {
        const stage = buildingStage(state)
        const gardenReady = stage > 0 || ['tilled', 'sown'].includes(state.plots.garden.stage)
        const { available: allowed, hints } = buildMenu(state)
        const camp = state.camp !== 'packed' ? button(camps[state.camp].label, 'data-site="tent"') : ''
        const hint = stageHints[stage + 1]
        return heading + (hint ? '<p class="subtitle">Далі · ' + hint + '</p>' : '') + `<div class="panel-actions">
          ${camp}
          ${button('Колиба й хата<small>' + plotStatus(state, 'cabin') + '</small>', 'data-site="cabin"')}
          ${gardenReady ? button(`Город<small>${plotStatus(state, 'garden')}</small>`, 'data-site="garden"') : ''}
          ${allowed.map(id => button(`${buildingTitle(state, id)}<small>${buildingStatus(state, id)}</small>`, `data-site="${id}"`)).join('')}
          ${hints.map(({name, hint}) => button(`${name}<small>${hint}</small>`, 'data-build-hint', true)).join('')}</div>
          <details><summary>Де шукати припаси</summary><p>На узліссі є дерева й гаї, кущі афин дають трави. Розчистьте валуни біля городу. Вода є праворуч біля кладки. На вогні 2 борошна й 1 вода дають 2 порції. До холодів запасіть дрова, їжу та сіно для худоби.</p>
          <div class="panel-actions">${(['logs', 'stone', 'water', 'herbs'] as const).map(good => button(goods[good], 'data-locate="' + good + '"')).join('')}
          ${state.fireRemoved ? '' : button('Вогнище', 'data-site="fire"')}</div></details>`
      }
      case 'store': {
        const visible = (Object.keys(goods) as Good[]).filter(good => this.showEmpty || state.stock[good] > 0)
        const warnings = winterWarnings(state)
        const protection = storageProtection(state)
        return heading + `<p class="subtitle">${protection === 3.2 ? 'Припаси захищає льох'
          : protection > 1 ? 'Припаси захищає комора' : 'Свіжі припаси псуються швидше без льоху чи комори'}
          ${warnings.length ? `<strong class="winter-warning">${warnings.join(' · ')}</strong>` : ''}</p><div class="store-controls">${button('До торби', 'data-site="bag"')}
          ${button('Показати порожні', `data-empty-slots aria-pressed="${this.showEmpty}"`)}</div>`
          + wallet(state) + (visible.length ? inventory(state, visible) : '<p>Комора порожня.</p>')
      }
      case 'craft': {
        const stations: [string, string, Good][] = [
          ['fire', 'Вогнище', 'wood'], ['bridge', 'Берег потічка', 'water'], ['chopping', 'Колода для рубання', 'logs'], ['mill', 'Ручні жорна', 'flour'],
          ['apiary', 'Пасіка', 'honey'], ['dairy', 'Сироварня', 'cheese'], ['smokehouse', 'Сушарня', 'driedApples'],
          ['forge', 'Кузня', 'tools'], ['carpentry', 'Столярня', 'boards'],
        ]
        const usable = stations.filter(([id]) => id === 'fire' ? !state.fireRemoved : id === 'bridge' || state.buildings[id as BuildingId] > 0)
        for (const [id, title, good] of [['stove', 'Піч', 'bread'], ['wheel', 'Прядка', 'yarn'], ['loom', 'Верстат', 'lizhnyk']] as const) {
          if (interiorTargetAvailable(state, id)) usable.push([id, title, good])
        }
        return heading + `<p class="subtitle">${toolNames[state.survival.toolQuality]} · ${titles[tier(state.dynasty.skills.axe)]}</p>
          <div class="inventory-grid">${usable.map(([id, title, good]) =>
          button(`${frame()}${icon(good) ? art(icon(good)!) : ''}<span class="slot-label">${title}</span>`, `class="square-slot" data-site="${id}"`)).join('')}</div>`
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
        return heading + `<div class="panel-actions">${state.camp !== 'packed' ? button(camps[state.camp].label, 'data-site="tent"') : ''}
          ${button(plotStatus(state, 'cabin'), 'data-site="cabin"')}
          ${hasInterior(state.plots.cabin.stage) ? button('Зайти до хати', 'data-inside') +
          button('Облаштування хати', 'data-site="furnish"') +
          Object.entries(interiorTargets).filter(([id]) => interiorTargetAvailable(state, id as InteriorTarget))
            .map(([id, title]) => button(title, `data-site="${id}"`)).join('') : ''}</div>`
      case 'family': {
        const { spouse, spouseType, courtship, children } = state.family
        const { dynasty } = state
        const showKids = children.map((child, index) => ({ child, index })).filter(({ index }) => index !== dynasty.currentHeir)
        const card = (name: string, role: string, id: FamilyMember, key?: SpriteKey) =>
          `<div class="family-card">${portraitCard(key)}<div><strong>${escapeText(name)}</strong><small>${role}</small></div>
            ${button('✎', `data-edit-name="${id}" aria-label="Змінити ім’я"`)}</div>${mastery(id === 'hero' ? dynasty.skills : id === 'spouse' ? dynasty.spouse.skills : dynasty.children[id].hand.skills)}`
        const heroSeed = dynasty.currentHeir === undefined ? 0 : dynasty.currentHeir + 9
        return heading + `<p class="subtitle">Покоління ${dynasty.generation} · Настрій родини ${state.community.mood}/100
          ${state.elder.taughtChildren ? ` · Дід передав традиції дітям (${state.elder.taughtChildren})` : ''}
          ${state.elder.heirloom ? ' · Дідова бартка на вішаку' : ''}</p>${dynasty.report ? `<p>Підсумок дня · ${escapeText(dynasty.report)}</p>` : ''}<div class="family-cards">
          ${card(state.hero.name, `${heroAge(state)} р. · ${traitText(heroSeed)}`, 'hero',
            heroAsset(state, 'portrait', false, this.callbacks.visualSeason()))}
          ${spouse ? card(spouse, `${heiress(state) ? 'Чоловік' : 'Дружина'} · ${brides[spouseType ?? 'carpathian'].name} · ${describeHand(dynasty.spouse, dynasty.generation)}`,
            'spouse', spouseAsset(state, 'portrait', false, this.callbacks.visualSeason())) : ''}
          </div><div class="panel-actions">
          ${button('Робота й наймити', 'data-menu="household"')}
          ${button('Літопис роду', 'data-menu="chronicle"')}
          ${spouse
            ? state.furnishings.cradle ? canBirth(state)
              ? button('Народження доньки', 'data-family-event="daughter"') + button('Народження сина', 'data-family-event="son"')
              : '<p>Між народженнями дітей має минути щонайменше рік. Подружжя має бути вдома.</p>'
              : button('Підготувати колиску до народження дитини', 'data-site="furnish"')
            : (courtship && hasInterior(state.plots.cabin.stage) ? button(`Весілля · ${brides[courtship].name}`, 'data-family-event="spouse"') : '')
              + button('Знайомства на ярмарку', 'data-fair')}
          ${button('Родинні обряди й календар', 'data-calendar')}
          ${canSucceed(state) ? button('Передати господарство спадкоємцю', 'data-succession') : ''}</div>
          ${showKids.length ? '<h3>Діти й спадкоємці</h3>' : ''}
          <div class="family-cards">${showKids.map(({ child, index }) => {
            const profile = dynasty.children[index]
            const age = childAge(state, index)
            const role = profile.generation === dynasty.generation ? child.kind === 'daughter' ? 'Донька' : 'Син' : 'Родич'
            return `<section class="descendant">${card(child.name, `${role} · ${age} р. · ${describeHand(profile.hand, index + 9)}`, index)}
              <div class="family-actions">
              ${profile.path ? `<p>Шлях · ${paths[profile.path]}</p>` : age >= 12
                ? Object.entries(paths).map(([path, label]) => button(label, `data-child-path="${path}" data-child="${index}"`)).join('') : ''}
              ${profile.partner ? `<p>У шлюбі · ${escapeText(profile.partner)}</p>` : age >= 18
                ? button('Відзначити шлюб', `data-child-marriage="${index}"`) : ''}
              ${age >= 6 ? button('Поговорити', `data-child-talk="${index}"`) : ''}
              ${heirEligible(state, index) ? dynasty.heir === index ? '<p>Призначений спадкоємець</p>'
                : button('Призначити спадкоємцем', `data-heir="${index}"`) : ''}
              </div></section>`
          }).join('')}</div>`
      }
      case 'saves':
        return heading + `<div class="save-slots">${saveIds.map(id => {
          const info = slotInfo(id)
          const label = saveTitle(id) + (info.hero ? ' · ' + escapeText(info.hero) : '')
          const title = escapeText(info.title ?? '').replaceAll('"', '&quot;')
          return `<div class="slot"><div><strong>${label}</strong>
          ${id === 'auto' ? '' : `<input data-slot-name="${id}" aria-label="Назва слота ${id}" maxlength="${nameLimit}" placeholder="Назва слота" value="${title}">`}
          <small>${escapeText(info.description)}</small></div><div>
          ${id === 'auto' ? '' : button('Записати', `data-save="${id}"`)}
          ${button('Завантажити', `data-load="${id}" aria-label="Завантажити · ${saveTitle(id)}"`, !info.available)}</div></div>`
        }).join('')}</div><p class="subtitle">Експорт містить поточну гру. Імпорт замінить автозбереження, ручні слоти залишаться.</p>
        <div class="panel-actions save-files">${button('Експортувати сейв (.json)', 'data-export')}${button('Імпортувати сейв (.json)', 'data-import')}${button('Нова гра', 'data-new-game')}${button('Налаштування', 'data-menu="settings"')}</div>`
    }
  }

  private householdMarkup(state: GameState) {
    const { dynasty } = state
    const spouse = state.family.spouse
    const help = !spouse ? '<p>Родинні пріоритети доступні після весілля.</p>' :
      `<p><strong>${escapeText(spouse)}</strong> · ${describeHand(dynasty.spouse, dynasty.generation)}</p>
        <p>Головна роль · ${duties[dynasty.priorities[0]]}${dynasty.spouse.job ? `<br>Робота · ${actions[dynasty.spouse.job.action].name}` : ''}</p>
        <ol class="duty-list">${dynasty.priorities.map((duty, index) =>
          `<li><strong>${duties[duty]}</strong>
          ${button('На початок', `data-priority="${duty}" aria-label="${duties[duty]} на початок черги"`, index === 0)}
          ${button(dynasty.urgent === duty ? 'Наказано' : 'Терміново', `data-urgent="${duty}" aria-label="Терміново · ${duties[duty]}"`,
            dynasty.urgent === duty || away(state, 'spouse'))}</li>`).join('')}</ol>`
    const hires = contractKeys.map((contract, index) => {
      const offer = contracts[contract]
      const worker = dynasty.workers.find(worker => worker.contract === contract)
      if (worker) return `<section class="hire-card"><h4>${offer.name} · ${offer.title}</h4>
        <p>${describeHand(worker.hand, index + 5)}</p><p>${traits[traitPair(index + 5)[0]].line}</p>
        <p>${offer.pay} кр. і 1 × ${goods[worker.good]} щотижня · наступна оплата ${calendar(worker.payAt).date}
        ${worker.endsAt ? `<br>Кінець найму · ${calendar(worker.endsAt).date}` : ''}</p>
        ${worker.hand.job ? `<p>${actions[worker.hand.job.action].name}</p>` : ''}
        ${button('Завершити найм', `data-dismiss-worker="${contract}"`)}</section>`
      const kind = this.wage.get(contract) ?? 'flour'
      return `<section class="hire-card"><h4>${offer.title}</h4>
        <p>${offer.days ? `${offer.days} діб` : 'Безстроково'} · ${offer.pay} кр. і 1 товар щотижня</p>
        <label>Товар для оплати <select data-wage="${contract}">${wageGoods.map(good =>
          `<option value="${good}"${kind === good ? ' selected' : ''}>${goods[good]}</option>`).join('')}</select></label>
        ${button('Найняти', `data-hire="${contract}" aria-label="Найняти · ${offer.title}"`)}</section>`
    }).join('')
    return this.heading('Робота й наймити') + button('До родини', 'data-menu="family"') + help + '<h3>Наймити</h3>' +
      (hasInterior(state.plots.cabin.stage) ? hires : '<p>Найм відкриється після завершення хати.</p>')
  }

  private calendarMarkup(state: GameState) {
    const upcoming = nextFeasts(state.hours).map(([id, date]) =>
      `<li><time>${calendar(date).date}</time><span>${eventTitle(state, id)}</span></li>`).join('')
    const ready = state.community.pending.map(({ id, key }) =>
      button(eventTitle(state, id, key), `data-open-event="${id}" data-event-key="${key}"`)).join('')
    const past = communityEvents.flatMap(id => {
      const saved = state.community.decisions[id]
      if (!saved) return []
      const choice = eventOptions(state, id).find(option => option.id === saved.choice)
      return [`<li><strong>${eventTitle(state, id, saved.key)}</strong><span>${choice?.label ?? ''}</span></li>`]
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
        const price = marketPrice(state, good, deal, source)
        if (price === undefined) return ''
        const label = `${deal === 'buy' ? 'Купити' : 'Продати'} · ${fmt.format(price)} кр.`
        return button(label, `data-deal="${deal}" data-good="${good}" aria-label="${goods[good]} · ${label}"`,
          deal === 'buy' ? state.money < price : !state.stock[good] || demand(state) < price)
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
    return title + homeward + candidates + wallet(state) + '<p>На викуп товару · ' + fmt.format(demand(state)) + ' кр. (до +2 кр. на добу). Бартер без обмеження.</p>' + this.barterMarkup(state, offers) +
      `<div class="market-grid">${stalls}</div>` + livestock
  }

  private barterMarkup(state: GameState, offers: MarketGood[]) {
    const wanted = offers.filter(good => marketPrice(state, good, 'buy', this.marketView) !== undefined)
    const available = offers.filter(good => marketPrice(state, good, 'sell', this.marketView) !== undefined && state.stock[good] > 0)
    const give = available.find(good => good === this.barterGive) ?? available[0]
    const take = wanted.find(good => good === this.barterTake && good !== give) ?? wanted.find(good => good !== give)
    const amount = this.barterAmount
    const cost = give && take ? barterCost(state, give, take, amount, this.marketView) : undefined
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
    this.set('[data-job-status]', hero.name + (head ? ' · Наказ · ' + jobStatus : ' · Черга наказів'))
    this.set('[data-job-name]', head ? actions[head.action].name :
      this.callbacks.moving() ? 'У дорозі' : state.speed ? 'Вільний' : 'Пауза · чекає наказу')
    this.get('[data-queue]').classList.toggle('busy', !!head)
    hide(this.get('.cancel-job'), !head)
    hide(this.get('.queue-count'), hero.queue.length < 2)
    if (hero.queue.length > 1) this.set('.queue-count', '+' + (hero.queue.length - 1))
    const track = this.get('.job-track')
    hide(track, !head)
    if (head) {
      const value = Math.floor(head.progress / actions[head.action].hours * 100) + '%'
      if (track.style.getPropertyValue('--progress') !== value) track.style.setProperty('--progress', value)
    }
  }

  private onClick(event: MouseEvent) {
    const need = (event.target as HTMLElement).closest<HTMLElement>('[data-need]')
    if (need) {
      if (need === this.activeTip && this.pinnedTip) this.closeTip()
      else this.showTip(need, true)
      return
    }
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!button) return
    const d = button.dataset
    const state = this.callbacks.state()
    if (d.audio) {
      const { ambienceVolume, sfxVolume } = state.settings
      this.callbacks.settings(d.audio === 'silent' ? { muted: true } : {
        muted: false, musicVolume: d.audio === 'all' ? this.musicLevel : 0,
        ambienceVolume: ambienceVolume || .45, sfxVolume: sfxVolume || .8,
      })
      return
    }
    if ('reserves' in d || 'tempo' in d || 'clock' in d) {
      const opening = button.getAttribute('aria-expanded') !== 'true'
      this.closePanel()
      if (!opening) return
      attr(button, 'aria-expanded', 'true')
      if ('tempo' in d) this.get('.speeds').classList.add('expanded')
      else {
        const tray = this.get('.mini-reserves')
        const stock = (['logs','stone','nails','rope','hardwood','water','herbs'] as const)
          .map(key => goods[key] + ' · ' + state.stock[key])
        tray.textContent = ('clock' in d ? ['date','season','weather','forecast'].map(key => this.get('[data-' + key + ']').textContent).filter(Boolean)
          : [this.get('[data-money]').textContent, ...stock, 'Честь · ' + state.honor]).join('   •   ')
        tray.hidden = false
      }
      return
    }
    if (this.compact.matches) this.collapse()
    if (d.tip) {
      if (button === this.activeTip && this.pinnedTip) this.closeTip()
      else this.showTip(button, true)
    } else if ('freeTime' in d) this.callbacks.settings({ freeTime: !state.settings.freeTime })
    else if ('meals' in d) {
      if (this.target === 'meals') this.closePanel()
      else this.openTarget('meals')
    }
    else if (d.meal) {
      const meal = edibleGoods.find(key => key === d.meal)
      if (meal) this.callbacks.order('bag', 'eat', meal)
    }
    else if ('mute' in d) this.callbacks.settings({ muted: !state.settings.muted })
    else if ('goalToggle' in d) this.callbacks.settings({ goalCollapsed: !state.settings.goalCollapsed })
    else if (d.light) {
      this.atmospherePreview.time = Object.hasOwn(dayParts, d.light) ? d.light as keyof typeof dayParts : undefined
      this.updated(state)
    }
    else if ('openHousehold' in d) {
      this.dismissGuest()
      this.closePanel()
      this.menu = 'household'
      this.refreshPanel()
    }
    else if (d.priority && dutyKeys.includes(d.priority as Duty)) {
      prioritize(state, d.priority as Duty)
      this.callbacks.familyChanged()
    }
    else if (d.urgent && dutyKeys.includes(d.urgent as Duty)) {
      this.notify(requestDuty(state, d.urgent as Duty))
      this.callbacks.familyChanged()
    }
    else if (d.hire && contractKeys.includes(d.hire as Contract)) {
      const contract = d.hire as Contract
      this.notify(hire(state, contract, this.wage.get(contract) ?? 'flour'))
      this.callbacks.familyChanged()
    }
    else if (d.dismissWorker && contractKeys.includes(d.dismissWorker as Contract)) {
      state.dynasty.workers = state.dynasty.workers.filter(worker => worker.contract !== d.dismissWorker)
      this.callbacks.familyChanged()
    }
    else if (d.childPath && Object.hasOwn(paths, d.childPath)) {
      const message = choosePath(state, Number(d.child), d.childPath as ChildPath)
      if (message) { this.notify(message); this.callbacks.familyChanged() }
    }
    else if (d.childMarriage !== undefined) {
      const message = marryChild(state, Number(d.childMarriage))
      if (message) { this.notify(message); this.callbacks.familyChanged(); this.callbacks.sound('feast') }
    }
    else if (d.childTalk !== undefined) {
      const index = Number(d.childTalk)
      const child = state.family.children[index]
      if (child && childAge(state, index) >= 6) this.notify(`${child.name} · ${traits[traitPair(index + 9)[0]].line}`)
    }
    else if (d.heir !== undefined && heirEligible(state, Number(d.heir))) {
      state.dynasty.heir = Number(d.heir)
      this.callbacks.familyChanged()
    }
    else if ('succession' in d) this.callbacks.succession()
    else if (d.speed !== undefined) this.callbacks.speed(Number(d.speed) as Speed)
    else if ('hero' in d) this.heroDetails()
    else if (d.converse) this.callbacks.converse(d.converse)
    else if (d.locate && Object.hasOwn(goods, d.locate)) this.callbacks.locate(d.locate as Good)
    else if ('spouse' in d) this.callbacks.converse('spouse')
    else if ('fair' in d) this.showFair()
    else if ('merchant' in d) this.callbacks.converse('merchant')
    else if ('calendar' in d) this.showCalendar()
    else if ('backTravel' in d) {
      this.closePanel()
      this.menu = 'travel'
      this.refreshPanel()
    }
    else if ('emptySlots' in d) { this.showEmpty = !this.showEmpty; this.refreshPanel() }
    else if ('talkElder' in d) this.callbacks.converse('elder')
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
    else if (d.menu) this.toggleMenu(d.menu as Menu)
    else if (d.site) this.callbacks.target(d.site, true)
    else if ('toggleGate' in d) this.callbacks.toggleGate()
    else if ('toggleLoom' in d) this.callbacks.toggleLoom()
    else if ('swap' in d) this.callbacks.toggleSwap()
    else if ('resetYard' in d) this.callbacks.resetYard()
    else if ('table' in d) this.callbacks.table()
    else if (d.focus) this.callbacks.focus(d.focus)
    else if ('inside' in d) this.callbacks.interior(true)
    else if ('outside' in d) this.callbacks.interior(false)
    else if (d.action && this.target) this.callbacks.order(this.target, d.action as ActionKey)
    else if ('wake' in d && state.hero.queue[0]?.sleepStart) this.callbacks.cancel(0)
    else if (d.cancel !== undefined) this.callbacks.cancel(Number(d.cancel))
    else if ('queueList' in d) this.showQueue()
    else if (d.save) this.callbacks.save(Number(d.save) as SaveId, this.get<HTMLInputElement>(`[data-slot-name="${d.save}"]`).value)
    else if (d.load) this.callbacks.load(d.load === 'auto' ? 'auto' : Number(d.load) as SaveId)
    else if ('export' in d) exportSave(this.callbacks.state())
    else if ('import' in d) this.input.click()
    else if ('newGame' in d) this.startGame()
    else if ('talk' in d) this.callbacks.converse('guest')
    else if (d.reply) this.callbacks.guest(d.reply as Reply)
    else if ('dismissWildlife' in d) this.dismissWildlife()
    else if ('closeGuest' in d) this.closeStory()
  }

  private toggleMenu(next: Menu) {
    const closing = this.menu === next
    this.closePanel()
    if (closing) return
    this.menu = next
    this.panel.scrollTop = 0
    this.refreshPanel(true)
    this.updateSettings(this.callbacks.state())
    this.callbacks.sound('paper')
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
    attr(button, 'aria-expanded', 'true')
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
    const cached = this.fixed.get(selector)
    if (cached) return cached as T
    const node = this.root.querySelector<T>(selector)!
    if (node && !node.closest('[data-panel],dialog')) this.fixed.set(selector, node)
    return node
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
