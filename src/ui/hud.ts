import { reflex, winterPlan, portions, toloka, tolokaJobs, tolokaLock } from '../systems/household'
import { errands, honorRate, type Errand } from '../systems/market'
import { visitorAsset } from '../render/variants'
import { fullscreen, fullscreenSupported, listen, share, toggleFullscreen } from '../platform/telegram'
import { durationText, quantity } from '../core/uk'
import { calendar, calendarYear, holidayAt, seasonAt, seasons, type Season } from '../core/calendar'
import type { Effect } from '../core/audio'
import { chapters, type ChronicleEntry } from '../core/chronicle'
import { opening, showOpening, archive } from './opening'
import { exportSave, freeSlot, saveIds, saveTitle, slotInfo, type SaveId } from '../core/saves'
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
import { mealValue, actionPrice, actions, blocked, healAmount, food, getCost, harvestYield, treeIndex, type ActionKey } from '../systems/actions'
import { berryYield } from '../systems/garden'
import { woodCapacity, stoveBenefits, isFresh, serving, freshMeals, burnHours, cookingPace, fromOven } from '../systems/hearth'
import { answerCat, catAlarm, nameCat, gateOpen, isLivestockAction, livestockActions, livestockOffers, type LivestockAction } from '../systems/animals'
import { buildings, buildingStage, constructionLock, dwelling, dwellingPhase, hasInterior, camps, hayCapacity } from '../systems/construction'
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
import { onTrail, road, travelKit } from '../systems/journey'
import { canBoost } from '../core/game'
import { firstStep, choicesFor, nextGoal, readyBeds } from './day'
import { buildCards, planTab, sourceLink } from './build'
import { plots, type BuildingId, type YardProp } from '../world/map'
import type { Scene } from '../render/scene'
import { visitors, WorldOverlay } from './worldOverlay'
import { NameDialog } from './names'

const debugEnabled = import.meta.env.DEV || new URLSearchParams(location.search).get('debug') === '1'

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
  build: ['⌂', 'Будова', 'Житло, город і господарські споруди'],
  store: ['▤', 'Комора', 'Переглянути запаси'],
  craft: ['⚒', 'Ремесла', 'Хатні й дворові ремесла'],
  travel: ['◇', 'Світ', 'Краєвиди та візити сусідів'],
  home: ['△', 'У хату', 'Знайти намет або зведену колибу'],
  family: ['♧', 'Рід', 'Імена та події родини'],
  saves: ['▣', 'Збереження', 'Автозбереження, три місця та файли JSON'],
}
function plotStatus(state: GameState, id: string) {
  const { stage, readyAt } = state.plots[id]
  if (stage === 'roof' && state.houseLevel === 2) return 'Добротна хата — світлиця'
  if (dwellingPhase(stage)) return dwelling[stage].label
  if (stage === 'sown') return goods[state.plots[id].crop ?? 'potato'] + (readyAt <= state.hours ? '. Час збирати врожай.' : '. До врожаю ще ' + Math.ceil(readyAt - state.hours) + ' год.')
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
  if (damageAt(state, id)) return `Пошкоджено — ремонтів ${damageAt(state, id)}`
  if (id === 'gate') return `${phase.label} — ${gateOpen(state) ? 'Відчинено' : 'Зачинено'}`
  if (id === 'woodshed') return 'Дерево ' + state.stock.wood + ' / ' + woodCapacity(state) + '. Під навісом дерево сухе. На опалення йде на чверть менше.'
  if (id === 'haystack') {
    const daily = hayPerDay(state)
    return 'Сіно — ' + state.stock.hay + ' / ' + hayCapacity + (daily ? ', вистачить на ' + quantity(Math.floor(state.stock.hay / daily),'day') : '')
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
  warmth: 'Ніч, дощ і сніг охолоджують швидше. Зігрійтеся біля вогню або випийте гарячого чаю.',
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
function folkPortrait(role: 'merchant'|'petro_boichuk') {
  const key = visitorAsset(role,'portrait')
  return key ? portraitCard(key) : '<span class="folk-portrait '+role+'" aria-hidden="true"><i></i></span>'
}
function petroLine(s: GameState) {
  const detail = hayPerDay(s) > 0
    ? 'До ясел зазирнув. Сіно, ґаздо, лічи на голови, а не на око.'
    : s.buildings.well ? 'Криницю бачив. Добре, що тепер по воду близько.'
    : hasInterior(s.plots.cabin.stage) ? 'Зруб у вас рівний. Хто так кути припасував?' : 'Потічок під боком. А запас води на ніч відміряли?'
  return detail + (s.family.spouse ? ' Що вдома удвох нагледіли, того й злива не забере.' : '')
}
function forecastCard(s: GameState) {
  const p = winterPlan(s)
  const days = (value: number) => quantity(Math.floor(value*10)/10,'day').replace('.',',')
  return `<section class="winter-plan"><h3>❄ Готовність до зими</h3>
    <p>Тепло <b>${days(p.heat)}</b> · ${hasInterior(s.plots.cabin.stage) ? (s.houseLevel === 2 ? 'світлиця' : 'хата') + ', ' + stoveNames[s.stoveLevel-1] : 'ватра'}${s.buildings.woodshed ? ' · сухе дерево' : ''}</p>
    <p>Харч <b>${days(p.food)}</b> · мешканців — ${p.mouths}. По порції на добу до псування</p>
    <p>Сіно <b>${p.hay === undefined ? 'не потрібне' : days(p.hay)}</b> · ворота ${s.buildings.gate}, ${s.livestock.buyDog !== undefined ? 'є пес' : 'без пса'}. Ризик втрат при появі вовків — ${fmt.format(100*p.risk)}%.</p>
    ${p.fresh.length ? '<small>У спеку псуються ' + p.fresh.map(k=>goods[k].toLowerCase()).join(', ') + '. Льох сповільнює псування. Сушіть плоди або коптіть м’ясо.</small>' : ''}</section>`
}
function tolokaCard(s: GameState) {
  const lock = tolokaLock(s)
  const jobs = lock ? [] : tolokaJobs(s)
  return '<section class="winter-plan"><h3>Толока · честь ' + s.honor + '</h3><p>Раз на сезон. Частування — ' + portions(s) +
    ' порц. Від 10 честі вистачає однієї. Матеріали дає господар.</p>' + (lock || jobs.map(j => {
      const cost = Object.entries(getCost(j.action,s)).map(([k,v])=> goods[k as Good]+' −'+v).join(', ')
      const bed = plots.find(p=>p.id===j.site && p.use==='garden')
      return button('Скликати толоку · ' + actions[j.action].name + (bed ? ' · '+bed.name : '') + '<small>Одразу · Честь +1 ' + cost + '</small>', 'data-toloka="'+j.site+'"')
    }).join('') || 'Потрібні стигла грядка або матеріали для великої будови.') + '</section>'
}
function familyBook(s: GameState) {
  const groups = new Map<string,string[]>()
  for (const entry of [...s.chronicle].sort((a,b)=>a.at-b.at)) {
    const key = calendarYear(entry.at) + ' · ' + seasonAt(entry.at)
    if (!groups.has(key)) groups.set(key,[])
    const title = entry.chapter && chapters[entry.chapter][0]
    groups.get(key)!.push((title ? '<strong class="chapter">❖ ' + title + '</strong>' : '') + escapeText(entry.text))
  }
  const opening: Record<Season,string> = {
    Весна:'Вода підмила береги, і знову можна було чути потічок з самого ранку.',
    Літо:'Довгі дні минали в роботі. З полонин до нас долинав передзвін дзвіночків.',
    Осінь:'Ліс узявся міддю. Увечері ми лічили, чого стане до весни.',
    Зима:'Сніг притишив двір. У тиші добре пам’яталося кожне сказане слово.'
  }
  return '<div class="chronicle-book"><ol>' + [...groups].reverse().map(([title,lines]) => {
    const season = title.split(' · ')[1] as Season
    const paragraphs = []
    for (let i=0;i<lines.length;i+=3) paragraphs.push('<p>'+lines.slice(i,i+3).join(' ')+'</p>')
    return '<li><h3>'+title+'</h3><em>'+opening[season]+'</em>'+paragraphs.join('')+'</li>'
  }).join('')+'</ol></div>'
}
const icon = (good: Good) => itemArt[good]
const traitText = (seed: number) => traitPair(seed).map(trait => traits[trait].name).join(', ')
const describeHand = (hand: Hand, seed: number) =>
  `Здоров’я ${Math.floor(hand.health)}% — ${traitText(seed)}`

function mastery(skills: Skills) {
  return '<section class="mastery"><h3>Майстерність і досвід</h3>' + craftKeys.map(key => {
    const xp = skills[key]
    const level = tier(xp)
    const next = thresholds[level + 1]
    const progress = next ? (xp - thresholds[level]) / (next - thresholds[level]) : 1
    return `<div><strong>${crafts[key]}</strong><span>${xp}${next ? ' / ' + next : ''} XP</span>
      <small>${titles[level]} — Рів. ${level + 1}${next ? ' → ' + titles[level+1] : ''}</small>
      <progress value="${progress}" max="1" aria-label="${crafts[key]}"></progress>
      <small>${level ? '' : 'Від рів. 2 — '}${benefit(key, level)}</small></div>`
  }).join('') + '</section>'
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
    return `<div class="square-slot">${frame()}${art(asset)}${['kulesha','banosh'].includes(key) ? '<b class="hot">♨</b>' : ''}<span class="slot-count">${state.stock[key]}</span><span class="slot-label">${label}</span></div>`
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
  boost: () => void
  boosted: () => boolean
  fastSleep: () => boolean
  resume: () => void
  backup: (slot: SaveId) => void
  locate: (good: Good) => void
  toggleGate: () => void
  table: () => void
  trade: (source: MarketSource, good: MarketGood, deal: Deal, bulk: boolean) => void
  barter: (source: MarketSource, give: MarketGood, take: MarketGood, amount: number) => void
  buyAnimal: (action: LivestockAction) => void
  travel: (traveler: Traveler, errand?: Errand) => void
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
  private bulk = false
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
  private tab = 0
  private pinnedPlan?: BuildingId
  private notices = 0
  private indoors = false
  get selected() { return this.menu === 'family' }
  target?: string

  private readonly compact = matchMedia('(max-width: 920px), (max-height: 520px)')
  private readonly fixed = new Map<string, HTMLElement>()
  private musicLevel = .38
  private effectsLevel = .8

  constructor(private root: HTMLElement, private callbacks: HudCallbacks, private library: SpriteLibrary) {
    root.innerHTML = `
      ${opening}
      <div class="guide" hidden aria-label="Перші кроки на схилі">
        <button data-guide></button>
        <button data-goal-toggle aria-label="Згорнути підказку">−</button>
        <button data-skip aria-label="Пропустити навчання">×</button>
      </div>
      <div class="beacon" hidden></div>
      <header class="hud-top wood">
        <button class="mobile-only mini-speed" data-tempo aria-label="Пауза і швидкість" aria-expanded="false">Ⅱ</button>
        <button class="mobile-only mini-time" data-clock aria-label="Календар і підказка"><strong data-hour></strong><span data-sky></span></button>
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
          ${help(art(itemArt.wood, 'holding-icon') + `<span class="stat-label">${goods.wood}</span><strong data-fuel></strong>`, 'Дерево для будови й вогню.', 'holding timber')}
          ${(['stone','nails','rope','water'] as const).map(key => help(
            (icon(key) ? art(icon(key)!, 'holding-icon') : '▥') + '<strong data-stock="' + key + '"></strong>', goods[key], 'holding ' + key)).join('')}
          ${button('<span aria-hidden="true">♨</span><strong data-food></strong>', 'class="holding dishes" data-meals title="Готова їжа" aria-label="Готова їжа"')}
          ${help(art(itemArt.herbs, 'holding-icon') + '<strong data-stock="herbs"></strong>', goods.herbs, 'holding')}
          <button class="mobile-only mini-more" data-reserves aria-label="Усі запаси" aria-expanded="false">+</button>
        </div>
      </header>
      <aside class="mini-reserves wood" hidden></aside>
      <div class="field" data-field></div>
      <div class="sleep-shade" data-sleep hidden><div class="wood"><strong data-sleep-time></strong>
        ${button('Прокинутися раніше', 'data-wake')}</div></div>
      <aside data-moment class="parchment" role="status" hidden></aside>
      <div class="loot" hidden></div>
      <div class="feedback" data-feedback aria-live="polite"></div>
      <div class="field-tools">
        ${button('Надвір', 'data-outside class="wood" hidden')}
        ${help('?', 'Перетягуйте карту або рухайте її клавішами WASD. Зум коліщатком чи двома пальцями. Торкніться об’єкта для дій або двічі для швидкого наказу. Пробіл — пауза, 1/2/3 — темп, H — хата, B — будівництво, I/K — комора, C — ремесла, F — родина, L — літопис, Esc — закрити або відкрити збереження.', 'wood')}
      </div>
      <div class="yard-tools">
        ${button('Завершити обмін', 'data-end-swap class="wood" aria-pressed="false" hidden')}
        ${button('Скинути місця', 'data-reset-yard class="wood" hidden')}
      </div>
      <aside class="work-panel parchment" data-panel aria-label="Дії й меню" hidden></aside>
      <section class="lower" aria-label="Персонажі й господарство">
        <div class="field-status"><div data-visitors></div><span class="notice" data-toast role="status" hidden></span></div>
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
          <button type="button" class="spouse-card" data-spouse hidden>${portraitCard('bride_carpathian_daily_portrait')}<span data-spouse-name></span></button>
          <div class="orders" data-queue aria-label="Черга наказів">
            <div class="current-job"><span data-job-status></span><strong data-job-name></strong><div class="job-track" hidden></div></div>
            <button data-boost hidden>⏩ Прискорити</button>
            <button class="cancel-job" data-cancel="0" aria-label="Скасувати поточну роботу">×</button>
            <button class="queue-count" data-queue-list aria-label="Переглянути чергу наказів" hidden></button>
          </div>
          <nav class="menus" aria-label="Господарство">${Object.entries(menus).filter(([key]) => key !== "saves").map(([key, [icon, label]]) =>
            button(`<span aria-hidden="true">${icon}</span><small>${label}</small>`, `data-menu="${key}" aria-label="${label}" aria-expanded="false"`)).join('')}</nav>
        </div>
      </section>
      <dialog class="guest-dialog parchment" data-guest aria-labelledby="visitor-title"></dialog>
      <dialog class="name-dialog wood" data-names aria-labelledby="name-title"></dialog>
      <input type="file" accept=".json,application/json" data-import-file hidden>
      <div class="tooltip parchment" data-tooltip role="tooltip" popover="manual"></div>
`
    this.entry.addEventListener('cancel', e => { e.preventDefault(); archive(this.entry, false) })
    listen('fullscreenChanged', () => this.refreshPanel())
    this.panel = this.get('[data-panel]')
    this.overlay = new WorldOverlay(root, this.panel)
    this.guest = this.get('[data-guest]')
    this.names = new NameDialog(this.get('[data-names]'))
    this.tooltip = this.get('[data-tooltip]')
    this.toast = this.get('[data-toast]')
    this.card = this.get('[data-hero]')
    this.input = this.get('[data-import-file]')
    this.compact.addEventListener('change', () => this.collapse())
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
    for (const dialog of root.querySelectorAll('dialog')) {
      dialogs.observe(dialog, { attributeFilter:['open'] })
      dialog.addEventListener('close', () => this.moments(this.callbacks.state()))
    }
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
  private get entry() { return this.get<HTMLDialogElement>('[data-opening]') }
  private saved = false
  get atTitle() { return this.entry.open }
  title(saved: boolean, manualPreview: boolean) {
    this.saved = saved
    showOpening(this.entry, this.callbacks.state(), saved || manualPreview)
  }
  get dialogOpen() { return this.atTitle || this.guest.open || this.names.open }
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
    this.set('[data-hour]', date.time + (date.season === 'Осінь' ? ' ❄' : ''))
    this.set('[data-sky]', date.date.split(' ')[0] + ' ' + date.date.split(' ')[1].slice(0,3) + ' ' + (weather === 'clear' ? date.night ? '☾' : '☀' :
      weather === 'snow' ? '❄' : weather === 'storm' ? 'ϟ' : weather === 'rain' ? '☂' : weather === 'wind' ? '≋' : '☁'))
    this.set('[data-coins]', state.money >= 100 ? Math.floor(state.money / 60) + 'р' : String(Math.floor(state.money)))
    this.get('[data-clock]').classList.toggle('pending', !!state.community.pending.length)
    this.root.classList.toggle('walking', this.callbacks.moving() || !!state.hero.queue.length)
    this.set('[data-sun]', date.night ? '☾' : '☀')
    const florins = Math.floor(state.money / 60)
    this.set('[data-money]', `${florins ? `${florins} р. ` : ''}${fmt.format(state.money % 60)} кр.`)
    this.library.show(this.get('.holding.money .holding-icon'), state.money >= 60 ? 'item_florins'
      : state.money >= 1 ? 'item_kreuzers' : 'item_cut_coins')
    this.set('[data-honor]', String(state.honor))
    const fuelTip = this.get('[data-fuel]').closest('button')!
    const fuel = goods.wood + ' на опалення. Запас тепла на ' + Math.floor(heatingHours(state)) + ' год. ' +
      (hasInterior(state.plots.cabin.stage) ? 'Піч' : 'Вогнище') + ' триматиме тепло, якщо залишити весь запас для вогню.'
    attr(fuelTip, 'data-tip', fuel)
    attr(fuelTip, 'aria-label', fuel)
    if (this.activeTip === fuelTip && this.tooltip.textContent !== fuel) this.tooltip.textContent = fuel
    this.set('[data-fuel]', String(state.stock.wood))
    for (const key of ['stone','nails','rope','water','herbs'] as const)
      this.set('[data-stock="' + key + '"]', String(state.stock[key]))
    const sleep = state.hero.queue[0]
    hide(this.get('[data-sleep]'), !sleep?.sleepStart)
    if (sleep?.sleepStart) this.set('[data-sleep-time]', (this.callbacks.fastSleep() ? '☾ Сон ⏩ ' : '☾ Сон ') + fmt.format(Math.floor(sleep.progress * 10) / 10) + ' / 7 год')
    this.set('[data-food]', String(foodCount(state.stock)))
    attr(this.get('[data-meals]'), 'aria-expanded', String(this.target === 'meals'))
    const mute = this.get('[data-mute]')
    const mode = state.settings.muted ? 'Без звуку' : state.settings.musicVolume ? 'Музика + природа' : 'Лише природа'
    attr(mute, 'aria-label', mode)
    attr(mute, 'title', mode)
    this.set('[data-mute]', state.settings.muted ? '×' : state.settings.musicVolume ? '♫' : '≈')
    this.set('[data-hero-name]', state.hero.name)
    this.set('[data-hero-role]', state.dynasty.generation === 1 ? 'Колишній цісарський вояк' : heiress(state) ? 'Ґаздиня' : 'Ґазда')
    this.library.show(this.get('[data-hero] .slot-art'), heroAsset(state, 'portrait', this.eventOpen, season))
    const spouse = this.get<HTMLButtonElement>('[data-spouse]')
    hide(spouse, !state.family.spouse)
    if (state.family.spouse) {
      this.set('[data-spouse-name]', state.family.spouse)
      attr(spouse, 'aria-label', `Поговорити з ${state.family.spouse}`)
      this.library.show(spouse.querySelector<HTMLImageElement>('.slot-art')!, spouseAsset(state, 'portrait', this.eventOpen, season))
    }
    attr(this.card, 'aria-label', `Вибрати героя (${state.hero.name})`)
    this.updateSpeed()
    for (const key of Object.keys(needs) as Need[]) {
      const row = this.get<HTMLElement>(`[data-need="${key}"]`)
      const value = Math.floor(state.hero.needs[key])
      if (row.style.getPropertyValue('--value') === value + '%') continue
      row.dataset.tip = needs[key] + ' — ' + value + '%. ' + explanations[key] +
        (key !== 'health' ? ' Нижче 20% погіршується здоров’я, нижче 10% зупиняється важка робота.' : '')
      if (row === this.activeTip) this.tooltip.textContent = row.dataset.tip
      row.classList.toggle('critical', value < 20)
      row.style.setProperty('--value', `${value}%`)
    }
    if (state.settings.musicVolume) {
      this.musicLevel = state.settings.musicVolume
      this.effectsLevel = state.settings.sfxVolume
    }
    this.set('[data-quiet]', state.settings.muted ? '× Без звуку' : '♫ Звук')
    const guide = this.hint = firstStep(state)
    const collapsed = state.settings.goalCollapsed
    hide(this.get('.guide'), !guide || this.indoors || !!state.hero.queue.length)
    this.get('.guide').classList.toggle('folded', collapsed)
    if (guide) this.set('[data-guide]', collapsed ? '❖ ' + guide.step + '/5' : guide.step + '/5 · ' + guide.text)
    this.moments(state)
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

  private tail?: ChronicleEntry
  private pending: ChronicleEntry[] = []
  private momentTimer = 0
  private moments(s: GameState) {
    const tail = s.chronicle.at(-1)
    if (tail !== this.tail) {
      if (this.tail) {
        const start = s.chronicle.lastIndexOf(this.tail)
        if (start >= 0) for (let i=start+1;i<s.chronicle.length;i++) {
          if (s.chronicle[i].chapter) this.pending.push(s.chronicle[i])
        }
      }
      this.tail = tail
    }
    if (!this.pending.length || this.momentTimer || this.dialogOpen) return
    const entry = this.pending.shift()!
    const [title,image] = chapters[entry.chapter!]
    const el = this.get('[data-moment]')
    el.innerHTML = art(image,'moment-art') + '<div><small>❖ Віха роду · ' + calendarYear(entry.at) +
      '</small><strong>' + title + '</strong>' + escapeText(entry.text) + '</div>'
    this.library.paint(el)
    el.hidden = false
    this.callbacks.sound('horn')
    this.momentTimer = window.setTimeout(() => {
      this.momentTimer = 0
      el.hidden = true
      this.moments(this.callbacks.state())
    }, 5100)
  }

  private guided?: string
  private hint?: ReturnType<typeof firstStep>
  positionOverlay(scene: Scene, state: GameState) {
    const loot = this.get('.loot')
    if (!loot.hidden) {
      const hero = scene.heroAnchor()
      loot.style.transform = 'translate3d(' + Math.round(hero.x) + 'px,' + Math.round(hero.y - 35) + 'px,0)'
    }
    const guide = !this.get('.guide').hidden && !this.dialogOpen && !state.settings.goalCollapsed &&
      this.panel.hidden && !this.callbacks.moving() ? this.hint : undefined
    const beacon = this.get('.beacon')
    const bounds = guide && scene.screenBounds(guide.id)
    hide(beacon, !bounds)
    if (bounds && guide) {
      if (this.guided !== guide.id && !scene.falling) {
        scene.focusObject(guide.id)
        this.guided = guide.id
      }
      const y = bounds.bottom - (guide.id === 'bridge' && !state.buildings.bridge ? 4 : Math.min(34, (bounds.bottom - bounds.top) * .42))
      const transform = 'translate3d(' + Math.round(bounds.x) + 'px,' + Math.round(y) + 'px,0)'
      if (beacon.style.transform !== transform) beacon.style.transform = transform
      if (beacon.dataset.goal !== guide.id) beacon.dataset.goal = guide.id
    }
    if (this.worldTarget && !scene.changing && !scene.screenBounds(this.worldTarget)) this.closePanel()
    this.overlay.update(scene, state, this.worldTarget)
  }

  openTarget(id: string) {
    if (this.target !== id) this.callbacks.sound('paper')
    if (this.target !== id) this.panel.scrollTop = 0
    this.collapse()
    this.closeTip()
    this.menu = undefined
    this.calendarOpen = false
    this.target = id
    this.refreshPanel()
  }

  private collapse() {
    hide(this.get('.mini-reserves'), true)
    this.get('.speeds').classList.remove('expanded')
    for (const key of ['tempo','reserves','clock']) attr(this.get('[data-' + key + ']'), 'aria-expanded', 'false')
  }

  get canGoBack() { return this.names.open || this.guest.open || this.atTitle && !this.get('[data-archive-list]').hidden || !this.panel.hidden || this.indoors }
  back() {
    if (this.names.open) this.get('[data-names]').dispatchEvent(new Event('cancel', { cancelable: true }))
    else if (this.atTitle) archive(this.entry, false)
    else if (this.guest.open) this.closeStory()
    else if (!this.panel.hidden) this.closePanel()
    else if (this.indoors) this.callbacks.interior(false)
  }

  plan(id: BuildingId) {
    this.closePanel()
    this.menu = 'build'
    this.pinnedPlan = id
    this.tab = planTab(id)
    this.refreshPanel(true)
    this.panel.querySelector('[data-plan="'+id+'"]')?.scrollIntoView({block:'center'})
  }

  closePanel() {
    this.pinnedPlan = undefined
    this.collapse()
    this.closeTip()
    this.target = this.menu = undefined
    this.marketView = undefined
    this.calendarOpen = false
    this.refreshPanel()
  }

  resetSession() {
    this.entry.close()
    archive(this.entry,false)
    this.tail = undefined
    this.pending.length = 0
    clearTimeout(this.momentTimer)
    this.momentTimer = 0
    this.get('[data-moment]').hidden = true
    this.saved = true
    this.guided = undefined
    this.catDeferred = false
    delete this.atmospherePreview.time
    delete this.atmospherePreview.weather
    delete this.atmospherePreview.season
    this.lastSpeed = undefined
    this.weddingNaming = false
    attr(this.card, 'aria-pressed', 'false')
    this.debugFeast = 'christmas'
    this.toast.hidden = true
    this.get('.loot').hidden = true
    this.get('[data-feedback]').replaceChildren()
    this.notices++
    this.panelMarkup = this.bookMarkup = ''
    this.panel.replaceChildren()
    this.panel.scrollTop = 0
    this.showEmpty = false
    this.barterGive = this.barterTake = undefined
    this.barterAmount = 1
    this.bulk = false
    this.wage.clear()
    delete this.bookTail
    this.dismissGuest()
    this.guest.replaceChildren()
    delete this.guest.dataset.event
    this.names.close()
    this.closePanel()
  }

  loot(previous: GameState['stock']) {
    const stock = this.callbacks.state().stock
    const chips = (Object.keys(previous) as Good[]).filter(key => stock[key] > previous[key])
    if (!chips.length) return
    const el = this.get('.loot')
    el.innerHTML = chips.map(key => '<span>' + art(icon(key),'resource-icon') + '+' + (stock[key]-previous[key]) + ' ' + goods[key] + '</span>').join('')
    this.library.paint(el)
    el.hidden = false
    el.lastElementChild!.addEventListener('animationend', () => { el.hidden = true }, { once:true })
  }

  notify(message: string) {
    if (this.atTitle) { this.set('[data-entry-message]', message); return }
    const current = ++this.notices
    const parts = message.split(/(\d+ год(?: \d+ хв)?|[+−]\d+%?)/g)
    this.toast.replaceChildren(...parts.map((part,i) => {
      if (!(i%2)) return part
      const badge = document.createElement('b')
      badge.textContent = part
      badge.className = 'reward'
      return badge
    }))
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
      <div class="dialog-character">${folkPortrait('petro_boichuk')}<p class="subtitle">Сусід, ${help('ґазда', 'Господар дому й землі.')}</p></div>
      <blockquote>— Слава Ісусу Христу! Я Петро з-за потічка. ${petroLine(state)} А я з млина, зранку й крихти в роті не мав.</blockquote>
      <div class="dialog-choices">
        ${button(`${replies.share}<small>−1 ${goods[food(state)!] ?? 'готова порція'} — дерево +4, борошно +3, честь +3</small>`, 'data-reply="share"', !food(state))}
        ${button(`${replies.greet}<small>+2 садивні бульби +1 Честь</small>`, 'data-reply="greet"')}
        ${button(`${replies.turnAway}<small>−2 Честь</small>`, 'data-reply="turnAway"')}
      </div>`
    this.library.paint(this.guest)
    this.guest.showModal()
  }

  dismissGuest() { if (this.guest.open) this.guest.close() }

  private closeStory() {
    if (this.guest.dataset.event === 'cat') this.catDeferred = true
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
      choice.label.replace(/ \((.+)\)$/, '<small>$1</small>') + (choice.disabled && choice.hint ? `<small>${choice.hint}</small>` : ''),
      choice.id === 'compromise' ? 'data-elder-page="compromise"' : `data-elder-choice="${choice.id}"`, choice.disabled)).join('') +
      (compromise ? button('Назад до розмови', 'data-elder-page="request"') : '')
    this.showStory('elder', 'Дід', card.text, actions, elderAsset(this.callbacks.visualSeason(), 'portrait'))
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
        ${art(image ?? heroAsset(this.callbacks.state(),'portrait',kind === 'celebration'), 'event-portrait')}
        <div class="book-role">${kind === 'elder' ? 'Наставник · охоронець переказів' : kind === 'celebration' ? 'Звичаї нашого роду' : 'З оповідей родини'}</div>
        <p>${description}</p><div class="panel-actions">${actions}</div>
      </div></article>`
    this.library.paint(this.guest)
    this.guest.showModal()
    this.guest.scrollTop = 0
  }

  private catDeferred = false
  showCat() {
    const s = this.callbacks.state()
    if (s.livestock.adoptCat === undefined || this.catDeferred || this.dialogOpen) return
    if (!s.cat.name) this.showStory('cat','Гість на порозі','Кіт треться об чобіт і зазирає до комори. Як його гукатимете?',
      ['Мурко','Сивко','Рудько'].map(name => button(name, 'data-cat="'+name+'"')).join('') +
      '<input aria-label="Власне ім’я кота" placeholder="Власне ім’я" maxlength="40" data-kitten>' + button('Дати ім’я','data-cat=""'), 'cat_walk')
    else if (catAlarm(s)) this.showStory('cat','Шурхіт у засіках', escapeText(s.cat.name) + ' уночі збудив мене. Під мішками зашурхотіло, а кіт побіг до каміння й озирнувся.',
      button('Позатуляти шпарини й попередити сусідів','data-cat-story="guard"') + button('Піти за котом','data-cat-story="follow"'), 'cat_ward')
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
        ${'lost' in encounter ? `<p class="subtitle">Втрати — ${livestockOffers[encounter.lost].resident.toLowerCase()}.</p>` : ''}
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
        <div><p>${holiday ? `Нині свято, ${escapeText(state.hero.name)}. Ходімо привітаємо сусідів.`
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
      <div class="panel-heading"><h2 id="visitor-title">Сватання — ${bride.name}</h2>${button('×', 'data-close-guest class="close" aria-label="Закрити сватання"')}</div>
      <div class="dialog-character">${portraitCard(`bride_${id}_festive_portrait`)}<div>
        <p>То ви й є ${escapeText(state.hero.name)}? ${bride.greeting}</p><p class="subtitle">${bride.bonus}</p></div></div>
      <p>Честь ${state.honor} · ${state.honor < 0 ? 'Рідня чекає, поки ви повернете довіру громади. Для сватання потрібно щонайменше 0.' : 'Рідня згодна прийняти сватів.'}</p>
      <p>${hasInterior(state.plots.cabin.stage) ? 'Весілля можна відзначити вдома після повернення.'
        : 'Весілля можна відзначити після зведення колиби.'}</p>
      ${state.family.courtship === id ? '<p>Ви вже домовилися про сватання.</p>'
        : button('Домовитися про сватання', `data-betroth="${id}"`, state.honor < 0)}`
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
    const message = 'Не вдалося відкрити збереження. Перевірте формат, версію гри та розмір файлу (до 8 МБ).'
    const error = this.root.querySelector('[data-import-error]')
    if (error && this.names.open) error.textContent = message
    else this.notify(message)
  }

  startGame() {
    this.closeTip()
    this.weddingNaming = false
    const slot = this.saved ? freeSlot() : undefined
    const note = !this.saved ? '' : slot ? '<p>Перед початком збережемо нинішній рід у вільному місці №' + slot + '.</p>'
      : '<p>Вільних місць немає. Експортуйте нинішній рід, щоб не втратити його.</p>' + button('Експортувати рід', 'data-export')
    this.names.start(false, note, (name, preferred) => {
      if (this.saved) {
        if (!slot) {
          if (!window.confirm('Усі місця зайняті. Замінити автозбереження без резервної копії?')) return
        } else {
          if (slot !== freeSlot()) return this.notify('Місце вже зайняте. Оберіть новий початок ще раз.')
          try { this.callbacks.backup(slot) }
          catch { return this.notify('Не вдалося зберегти нинішній рід. Експортуйте його у файл.') }
        }
      }
      this.callbacks.newGame(name, preferred)
    })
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
    const title = marriage ? `Весілля — ${brides[bride!].name}` : event === 'son' ? 'Народився син' : 'Народилася донька'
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
    attr(this.get('[data-clock]'), 'aria-expanded', 'true')
    this.refreshPanel(true)
  }

  interior(indoors: boolean) {
    this.indoors = indoors
    this.closePanel()
    hide(this.get('[data-outside]'), !indoors)
    this.set('.menus [data-menu="home"] small', indoors ? 'Надвір' : 'У хату')
    attr(this.get('.menus [data-menu="home"]'), 'aria-label', indoors ? 'Надвір' : 'У хату')
  }

  yardSwap(active: boolean, selected?: YardProp) {
    hide(this.get('[data-end-swap]'), !active)
    hide(this.get('[data-reset-yard]'), !active)
    if (active) this.notify(selected ? `${buildings[selected].name} — торкніться іншої точки або предмета.` : 'Торкніться предмета, який хочете пересунути.')
  }

  // A periodic save must not replace a manual title while the player is typing.
  refreshAutosave() {
    if (this.menu !== 'saves') return
    const info = slotInfo('auto')
    const slot = this.get('.save-slots .slot')
    slot.querySelector('strong')!.textContent = saveTitle('auto') + (info.hero ? ' — ' + info.hero : '')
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
        button(`${art(icon(key),'resource-icon')}${['kulesha','banosh','bread'].includes(key)?'<b class="hot">♨</b> ':''}${goods[key]} × ${state.stock[key]}<small>Ситість +${mealValue(state, key)}%</small>`, 'data-meal="' + key + '"')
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
      return this.heading(id.startsWith('cat_') && state.cat.name ? escapeText(state.cat.name) : animal.resident) + `<p class="subtitle">${young ? 'Молодняк' : id === 'cat_sleep' ? 'Дрімає коло печі' : 'На подвір’ї'} — ${buildingStatus(state, animal.site)}</p>` +
        button(`Догляд — ${buildingTitle(state, animal.site)}`, `data-site="${animal.site}"`)
    }
    const plot = plots.find(plot => plot.id === id)
    const building = Object.hasOwn(buildings, id) ? id as BuildingId : undefined
    const titles: Record<string, string> = {
      fire: 'Вогнище', tent: state.camp === 'packed' ? 'Згорнутий намет' : camps[state.camp].label, bag: 'Запаси й обмін', bridge: 'Кладка біля потічка', orchard: 'Садова яблуня',
      ...interiorTargets, furnish: 'Облаштування хати',
    }
    const title = plot?.name ?? (building ? buildingTitle(state, building) : titles[id]
      ?? (id.startsWith('bush-') ? 'Кущ афин' : id.startsWith('boulder-') ? 'Валуни' : id.startsWith('mushroom-') ? 'Білі гриби на узліссі'
        : state.trees[treeIndex(id)] === 'stump' ? 'Пень' : treeName(treeIndex(id))))
    let summary = ''
    if (plot) summary = (id.startsWith('garden') && !['tilled', 'sown'].includes(state.plots[id].stage)
      ? constructionLock(state, 'garden') : undefined) ?? plotStatus(state, id)
    else if (building) {
      const residents = livestockActions.filter(action => livestockOffers[action].site === building && state.livestock[action] !== undefined)
      summary = [buildingStatus(state, building), ...residents.map(action => livestockOffers[action].resident)].join(', ')
    } else if (id === 'fire') summary = (state.fireHours > 0 ? `Ватра горітиме ще близько ${Math.ceil(state.fireHours)} год.` : 'Вогнище згасло.') +
      ` Дерево ${state.stock.wood}`
    else if (id === 'stove') summary = `${stoveNames[state.stoveLevel - 1]} — ${state.stoveHours > 0 ? `горить ще ≈ ${Math.ceil(state.stoveHours)} год.` : 'холодна'}`
    else if (id === 'orchard') summary = state.orchardReadyAt === null ? 'Місце для саджанця'
      : seasonAt(state.hours) === 'Зима' ? 'Зимовий спокій' : !blocked(state, id, 'pickApples') ? 'Яблука достигли' : 'Яблука достигнуть восени'
    else if (id.startsWith('bush-')) summary = berryYield(state.hours) ? 'Під кущем ростуть трави, а на гілочках достигають ' + help('афини','Так у Карпатах називають чорниці.') + '.' : 'Тут можна зібрати трави. Афини достигають улітку.'
    if (id === 'barrel' && state.buildings.barrel) summary += `. Чиста вода ${Math.floor(state.barrelWater)}/${barrelCapacity}`
    if (state.plots[id]?.watered) summary += ' Земля волога.'

    if (id === 'stove') summary += state.stoveLevel === 1 ? ' — Побілка включає оплату вапна й глини.'
      : state.stoveLevel < 4 ? ' — Купіть кахлі на ярмарку й оплатіть роботу майстра.' : ''
    if (id === 'bridge' && !state.buildings.bridge) summary = 'Вода й камінь доступні з берега без кладки.'
    if (id === 'tent' && state.camp === 'packed') summary = 'Намет згорнуто.'
    if (id === 'komora' && state.livestock.adoptCat !== undefined) summary += ' ' + escapeText(state.cat.name ?? 'Кіт') + ' береже запаси від мишей. Біля теплої печі муркотіння додає 2 бадьорості за годину сну.'
    if (id === 'stove') summary += '<details><summary>Як піч тримає тепло</summary>' + stoveBenefits.map((b,i) => '<small class="stove-bonus">' + (state.stoveLevel === i+1 ? '✓ ' : '') + stoveNames[i] + ' — ' + fmt.format(b.hours) + ' год тепла' + (i ? ', готування +' + Math.round((b.pace-1)*100) + '%, ситість і тепло +20%, сон +' + b.rest + '/год, честь +' + b.honor + (i>1 ? ', настрій +' + (i-1) : '') : '') + '</small>').join('') + '</details>'
    const step = !state.settings.goalCollapsed && firstStep(state)
    const ordered = choicesFor(state, id)
    if (step && step.id === id) ordered.sort((a,b) => Number(b === step.action) - Number(a === step.action))
    const jobs = ordered.map(key => {
      const action = actions[key]
      const reason = away(state, 'hero') ? 'Герой у дорозі на ярмарок.' : blocked(state, id, key)
      if (key === 'heal' && state.hero.needs.health === 100) return '<p class="subtitle">Герой здоровий. Трави не потрібні.</p>'
      const cost = key === 'fuel' || key === 'lightStove' || key === 'warm' && !(id === 'stove' ? state.stoveHours : state.fireHours) ? { wood: 1 } : getCost(key, state)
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
        '+' + output[good] + ' ' + goods[good]).join(', ')
      const info = inputs.length ? '<div class="resources"><small>Маю / Треба</small>' + inputs.join('') + '</div>' : ''
      const warmth = key === 'fuel' || key === 'lightStove' ? ' / ' + fmt.format(burnHours(state, id === 'stove')) + ' год тепла' : ''
      const paused = state.pausedWork.find(job => job.target === id && job.action === key)
      const meal = key === 'eat' && food(state, id)
      let label = key === 'chop' ? 'Рубати' : action.name
      if (meal) label = art(icon(meal),'resource-icon') + ' ' + goods[meal] + ' <span class="bonus">' + state.stock[meal] + ' у запасі</span>'
      if (key === 'forage' && !berryYield(state.hours)) label = 'Зібрати трави'
      if (isFresh(key)) {
        label = art(icon(freshMeals[key].main),'resource-icon') + '<b class="hot">♨</b> ' + label + '<small>' + Object.entries(serving(state,id,key)).filter(([,v])=>v).map(([k,v])=>'<span class="bonus">' + needs[k as Need] + ' +' + v + '</span>').join(' ') + '</small>'
      }
      if (meal && fromOven(state,meal)) label += ' (з гарячої печі)'
      const amount = meal ? mealValue(state, meal) : 0
      const badge = (text: string) => ' <span class="bonus">' + text + '</span>'
      if (amount) label += badge('Ситість +' + Math.round(Math.min(amount, 100 - state.hero.needs.satiety)) + '%')
      if (key === 'heal') label += badge('Здоров’я +' + Math.round(healAmount(state)) + '%')
      if (['cookKulesha','cookBanosh','bake'].includes(key) && id === 'stove' && state.stoveLevel > 1) label += badge('З гарячої печі +20%')
      if (key === 'sleep') label += badge('Бадьорість +' + (12 + (id !== 'tent' && state.stoveHours ? stoveBenefits[state.stoveLevel-1].rest : 0)) + '/год')
      if (paused) label = 'Продовжити ' + label.toLowerCase() + badge(Math.floor(paused.progress / action.hours * 100) + '%')
      const duration = durationText((action.hours - (paused?.progress ?? 0)) / cookingPace(state,id,key)) + warmth
      const result = (key === 'drawWater' ? 'Одне черпання — ' : '') + (yields ? yields + ' · ' : '') + duration
      const work = button(label + '<small class="outcome">' + result + '</small>' + (reason ? '<small>' + reason + '</small>' : ''),
        `class="work-action" data-action="${key}"`, !!reason)
      const hints = missing.map(sourceLink).join('')
      return `<div class="work-choice">${info}${work}${hints}</div>`
    }).join('')
    const gateControl = id === 'gate' && state.buildings.gate
      ? button(gateOpen(state) ? 'Зачинити ворота' : 'Відчинити ворота', 'data-toggle-gate') : ''
    const storeControl = id === 'komora' && state.buildings.komora ? button('Переглянути запаси', 'data-menu="store"') : ''
    if (id === 'cabin' && damageAt(state, id)) summary += `. Потрібно ремонтів — ${damageAt(state, id)}.`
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
    const beds = id.startsWith('garden') ? readyBeds(state) : []
    const together = beds.length > 1 && beds.includes(id as typeof beds[number])
      ? button('Зібрати з усіх стиглих грядок ('+beds.length+')','data-harvest-all', state.hero.queue.length + beds.length > 3 || away(state,'hero')) : ''
    const choices = together + enter + camp + gateControl + storeControl + (id === 'komora' && state.livestock.adoptCat !== undefined && (!state.cat.name || catAlarm(state)) ? button('Покликати кота','data-call-cat') : '') + tableControl + loomControl + jobs
    return this.heading(title) + (summary ? `<div class="subtitle">${summary}</div>` : '') +
      stock + `<div class="panel-actions">${choices || '<p>Усі роботи тут виконано.</p>'}</div>` + furnishingHint
  }

  private loomControl(state: GameState) {
    if (roomLevel(state) !== 2 || !state.furnishings.loom) return ''
    const working = activeWeaving(state) || state.hero.queue.some(job => job.action === 'weave' || job.action === 'weaveRug')
    return button(state.furnishings.loomDeployed ? 'Скласти кросна' : 'Розкласти кросна', 'data-toggle-loom', working)
  }

  private menuMarkup(state: GameState, menu: Menu) {
    if (menu === 'settings') {
      const select = (key: keyof AtmospherePreview, label: string, options: [string, string][]) =>
        `<label for="preview-${key}">${label}</label><select id="preview-${key}" data-preview="${key}">
          <option value="">Авто</option>${options.map(([value, name]) =>
          `<option value="${value}">${name}</option>`).join('')}</select>`
      return this.heading('Налаштування') + button('Збереження','data-menu="saves"') +  `<div class="panel-actions">
        ${button('Вібрація ' + (state.settings.vibration ? 'увімкнена' : 'вимкнена'), 'data-vibration role="switch" aria-checked="' + state.settings.vibration + '"')}
        ${fullscreenSupported() ? button(fullscreen() ? 'Вийти з повного екрана' : 'На весь екран', 'data-fullscreen') : ''}
        ${button('Вільний хід часу ' + (state.settings.freeTime ? 'увімкнено' : 'вимкнено'), 'data-free-time role="switch" aria-checked="' + state.settings.freeTime + '"')}
        <small>Вимкніть вільний хід, щоб після останньої справи час зупинявся.</small></div><fieldset class="atmosphere-settings">
        <legend>Звук</legend>
        <div class="sound-modes">
          <button data-audio="all">Музика + природа</button>
          <button data-audio="nature">Лише природа</button>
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
      </fieldset>` + (debugEnabled ? `<fieldset class="atmosphere-settings">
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
      </fieldset>` : '')
    }
    if (menu === 'household') return this.householdMarkup(state)
    if (menu === 'chronicle') {
      const last = state.chronicle.at(-1)
      if (last !== this.bookTail || !this.bookMarkup) {
        this.bookTail = last
        this.bookMarkup = this.heading('Літопис роду') + button('Поділитися літописом садиби','data-share') + familyBook(state)
      }
      return this.bookMarkup
    }
    const heading = this.heading(menus[menu][1])
    switch (menu) {
      case 'build': return this.heading('Будівництво') + buildCards(state,this.tab,this.pinnedPlan) + '<details><summary>Де взяти припаси</summary>' + (['wood','stone','water','herbs'] as const).map(key=>button(goods[key], 'data-locate="'+key+'"')).join('') + '</details>'
      case 'store': {
        const visible = (Object.keys(goods) as Good[]).filter(good => this.showEmpty || state.stock[good] > 0)
        const warnings = winterWarnings(state)
        const protection = storageProtection(state)
        return heading + forecastCard(state) + `<p class="subtitle">${protection === 3.2 ? 'Припаси захищає льох'
          : protection > 1 ? 'Припаси захищає комора' : 'У теплі свіжі припаси швидко псуються'}
          ${warnings.length ? `<strong class="winter-warning">${warnings.join(', ')}</strong>` : ''}</p><div class="store-controls">${button('До торби', 'data-site="bag"')}
          ${button('Показати порожні', `data-empty-slots aria-pressed="${this.showEmpty}"`)}</div>`
          + wallet(state) + (visible.length ? inventory(state, visible) : '<p>Запасів не лишилося.</p>')
      }
      case 'craft': {
        const stations: [string, string, Good][] = [
          ['fire', 'Вогнище', 'wood'], ['bridge', 'Берег потічка', 'water'], ['chopping', 'Колода для рубання', 'wood'], ['mill', 'Ручні жорна', 'flour'],
          ['apiary', 'Пасіка', 'honey'], ['dairy', 'Сироварня', 'cheese'], ['smokehouse', 'Сушарня', 'driedApples'],
          ['cellar','Льох','kraut'], ['forge', 'Кузня', 'tools'], ['carpentry', 'Столярня', 'boards'],
        ]
        const usable = stations.filter(([id]) => id === 'fire' ? !state.fireRemoved : id === 'bridge' || state.buildings[id as BuildingId] > 0)
        for (const [id, title, good] of [['stove', 'Піч', 'bread'], ['wheel', 'Прядка', 'yarn'], ['loom', 'Верстат', 'lizhnyk']] as const) {
          if (interiorTargetAvailable(state, id)) usable.push([id, title, good])
        }
        return heading + (hasInterior(state.plots.cabin.stage) ? button('Облаштування хати','data-site="furnish"') : '') + `<p class="subtitle">${toolNames[state.survival.toolQuality]} — ${titles[tier(state.dynasty.skills.axe)]}</p>
          <div class="inventory-grid">${usable.map(([id, title, good]) =>
          button(`${frame()}${art(id === 'carpentry' ? 'carpentry_bench' : icon(good))}<span class="slot-label">${title}</span>`, `class="square-slot" data-site="${id}"`)).join('')}</div>
          <div class="panel-actions">${stations.filter(([id]) => id !== 'fire' && !state.buildings[id as BuildingId] && id !== 'bridge')
            .map(([id,title]) => button('Потрібно — ' + title + ' · До плану →', 'data-workshop="'+id+'"')).join('')}</div>`
      }
      case 'travel':
        if (this.calendarOpen) return this.calendarMarkup(state)
        if (this.marketView) return this.marketMarkup(state, this.marketView)
        return heading + `<div class="panel-actions">${button('Подвір’я біля потічка', 'data-focus="home"')}
          ${this.journey(state)}
          ${button('Дальній ліс', 'data-focus="forest"')}${this.excursion(state,'forest')}
          ${button('Верхня полонина', 'data-focus="meadow"')}${this.excursion(state,'meadow')}
          ${button('Садова яблуня', 'data-site="orchard"')}
          ${button('Ярмарок і вечорниці', 'data-fair')}
          ${button(`Календар подій${state.community.pending.length ? ` — ${state.community.pending.length}` : ''}`, 'data-calendar')}
          ${openMarket(state, 'merchant') ? button('Мандрівний купець', 'data-merchant') : ''}
          ${elderPresent(state) ? button('Поговорити з Дідом', 'data-talk-elder') : ''}
          ${state.guest.phase === 'waiting' ? button('Поговорити з Петром', 'data-talk') : ''}</div>` + tolokaCard(state)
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
        const stats = (Object.keys(needs) as Need[]).map(k => '<span data-detail="'+k+'">'+needs[k]+' <b>'+Math.round(state.hero.needs[k])+'%</b></span>').join('')
        return heading + '<div class="need-values">' + stats + '</div>' + `<p class="subtitle">Покоління ${dynasty.generation} — Настрій родини ${state.community.mood}/100
          ${state.elder.taughtChildren ? ` — Дід передав традиції дітям (${state.elder.taughtChildren})` : ''}
          ${state.elder.heirloom ? ' — Дідова бартка на вішаку' : ''}</p>${dynasty.report ? `<p>За день. ${escapeText(dynasty.report)}</p>` : ''}<div class="family-cards">
          ${card(state.hero.name, `${heroAge(state)} р. — ${traitText(heroSeed)}`, 'hero',
            heroAsset(state, 'portrait', false, this.callbacks.visualSeason()))}
          ${spouse ? card(spouse, `${heiress(state) ? 'Чоловік' : 'Дружина'} — ${brides[spouseType ?? 'carpathian'].name} — ${describeHand(dynasty.spouse, dynasty.generation)}`,
            'spouse', spouseAsset(state, 'portrait', false, this.callbacks.visualSeason())) : ''}
          </div><div class="panel-actions">
          ${button('Робота й наймити', 'data-menu="household"')}
          ${button('Літопис роду', 'data-menu="chronicle"')}
          ${spouse
            ? state.furnishings.cradle ? canBirth(state)
              ? button('Народження доньки', 'data-family-event="daughter"') + button('Народження сина', 'data-family-event="son"')
              : '<p>Між народженнями дітей має минути щонайменше рік. Подружжя має бути вдома.</p>'
              : button('Підготувати колиску до народження дитини', 'data-site="furnish"')
            : (courtship && hasInterior(state.plots.cabin.stage) ? button(`Весілля — ${brides[courtship].name}`, 'data-family-event="spouse"') : '')
              + button('Знайомства на ярмарку', 'data-fair')}
          ${button('Родинні обряди й календар', 'data-calendar')}
          ${canSucceed(state) ? button('Передати господарство спадкоємцю', 'data-succession') : ''}</div>
          ${showKids.length ? '<h3>Діти й спадкоємці</h3>' : ''}
          <div class="family-cards">${showKids.map(({ child, index }) => {
            const profile = dynasty.children[index]
            const age = childAge(state, index)
            const role = profile.generation === dynasty.generation ? child.kind === 'daughter' ? 'Донька' : 'Син' : 'Родич'
            return `<section class="descendant">${card(child.name, `${role} — ${age} р. — ${describeHand(profile.hand, index + 9)}`, index)}
              <div class="family-actions">
              ${profile.path ? `<p>Шлях — ${paths[profile.path]}</p>` : age >= 12
                ? Object.entries(paths).map(([path, label]) => button(label, `data-child-path="${path}" data-child="${index}"`)).join('') : ''}
              ${profile.partner ? `<p>У шлюбі — ${escapeText(profile.partner)}</p>` : age >= 18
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
          const label = saveTitle(id) + (info.hero ? ' — ' + escapeText(info.hero) : '')
          const title = escapeText(info.title ?? '').replaceAll('"', '&quot;')
          return `<div class="slot"><div><strong>${label}</strong>
          ${id === 'auto' ? '' : `<input data-slot-name="${id}" aria-label="Назва слота ${id}" maxlength="${nameLimit}" placeholder="Назва слота" value="${title}">`}
          <small>${escapeText(info.description)}</small></div><div>
          ${id === 'auto' ? '' : button('Записати', `data-save="${id}"`)}
          ${button('Завантажити', `data-load="${id}" aria-label="Завантажити — ${saveTitle(id)}"`, !info.available)}</div></div>`
        }).join('')}</div><p class="subtitle">Експорт містить поточну гру. Імпорт замінить автозбереження, ручні слоти залишаться.</p>
        <div class="panel-actions save-files">${button('Поділитися літописом садиби','data-share')}${button('Експортувати збереження (.json)', 'data-export')}${button('Імпортувати збереження (.json)', 'data-import')}${button('Нова гра', 'data-new-game')}${button('Налаштування', 'data-menu="settings"')}</div>`
    }
  }

  private householdMarkup(state: GameState) {
    const { dynasty } = state
    const spouse = state.family.spouse
    const help = !spouse ? '<p>Родинні пріоритети доступні після весілля.</p>' :
      `<p><strong>${escapeText(spouse)}</strong> — ${describeHand(dynasty.spouse, dynasty.generation)}</p>
        <p>Головна роль — ${duties[dynasty.priorities[0]]}${dynasty.spouse.job ? `<br>Робота — ${actions[dynasty.spouse.job.action].name}` : ''}</p>
        <ol class="duty-list">${dynasty.priorities.map((duty, index) =>
          `<li><strong>${duties[duty]}</strong>
          ${button('На початок', `data-priority="${duty}" aria-label="${duties[duty]} на початок черги"`, index === 0)}
          ${button(dynasty.urgent === duty ? 'Наказано' : 'Терміново', `data-urgent="${duty}" aria-label="Терміново — ${duties[duty]}"`,
            dynasty.urgent === duty || away(state, 'spouse'))}</li>`).join('')}</ol>`
    const hires = contractKeys.map((contract, index) => {
      const offer = contracts[contract]
      const worker = dynasty.workers.find(worker => worker.contract === contract)
      if (worker) return `<section class="hire-card"><h4>${offer.name} — ${offer.title}</h4>
        <p>${describeHand(worker.hand, index + 5)}</p><p>${traits[traitPair(index + 5)[0]].line}</p>
        <p>${offer.pay} кр. і 1 × ${goods[worker.good]} щотижня — наступна оплата ${calendar(worker.payAt).date}
        ${worker.endsAt ? `<br>Кінець найму — ${calendar(worker.endsAt).date}` : ''}</p>
        ${worker.hand.job ? `<p>${actions[worker.hand.job.action].name}</p>` : ''}
        ${button('Завершити найм', `data-dismiss-worker="${contract}"`)}</section>`
      const kind = this.wage.get(contract) ?? 'flour'
      return `<section class="hire-card"><h4>${offer.title}</h4>
        <p>${offer.days ? `${offer.days} діб` : 'Безстроково'} — ${offer.pay} кр. і 1 товар щотижня</p>
        <label>Товар для оплати <select data-wage="${contract}">${wageGoods.map(good =>
          `<option value="${good}"${kind === good ? ' selected' : ''}>${goods[good]}</option>`).join('')}</select></label>
        ${button('Найняти', `data-hire="${contract}" aria-label="Найняти — ${offer.title}"`)}</section>`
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
    const goal = nextGoal(state)
    return this.heading('Календар подій') + (seasonAt(state.hours) === 'Осінь' ? forecastCard(state) : '') + '<p>' + calendar(state.hours).date + ', ' + weatherNames[weatherAt(state.hours)].toLowerCase() + '. ' + this.get('[data-forecast]').textContent + '</p><p class="hint">' + goal.text + '</p><div class="plan-links">' + button('Перейти',goal.link+' data-next-goal') +
      button('До героя','data-focus="hero"') + button('Подорожі','data-back-travel') + '</div>' +
      `<div class="panel-actions">${ready || '<p>Подій для вибору зараз немає.</p>'}</div>
        <h3>Наступні свята</h3><ul class="calendar-list">${upcoming}</ul>
        ${past ? `<details><summary>Рішення родини</summary><ul class="calendar-list">${past}</ul></details>` : ''}`
  }

  private journey(s:GameState) {
    const kit = travelKit(s)
    const label = kit.horse && kit.cart ? 'Кінь і віз' : kit.horse ? 'Верхи' : kit.cart ? 'З возом' : 'Пішки'
    return '<div class="road"><em>' + road(s) + '</em><br>' +
      (kit.horse ? art('hutsul_horse','resource-icon') : '') + (kit.cart ? art('wooden_cart','resource-icon') : '') +
      label + (kit.load > 1 ? ' · час −' + fmt.format((1-kit.duration)*100) + '% · вантаж ×' + kit.load : ' · кінь і віз скоротять дорогу') + '</div>'
  }

  private excursion(s:GameState, id:'forest'|'meadow') {
    const key = id === 'forest' ? 'forestTrip' : 'meadowTrip'
    const reason = blocked(s,id,key)
    const haul = Object.entries(harvestYield(s,id,key)).filter(([,n]) => n > 0).map(([good,n]) => goods[good as Good] + ' +' + n).join(', ')
    return button(actions[key].name + ' · ' + durationText(actions[key].hours*travelKit(s).duration) +
      '<small>' + (reason || haul) + '</small>', 'data-build="'+id+'" data-action="'+key+'"', !!reason || away(s,'hero'))
  }

  private marketMarkup(state: GameState, source: MarketSource) {
    const fair = source === 'fair'
    const title = this.heading(fair ? 'Ярмарок і вечорниці' : 'Мандрівний купець') + button('До подорожей', 'data-back-travel')
    const trip = state.market.trip
    if (!openMarket(state, source)) {
      if (!fair) return title + '<p>Купець пішов далі. Він повернеться наступного сезону.</p>'
      if (!state.elder.endorsed) return title + '<p>Від другого року Дід може поручитися за вас перед ґаздами й відкрити ярмарок.</p>' +
        (state.elder.visit ? button('Поговорити з Дідом', 'data-talk-elder') : '')
      if (trip) return title + '<p>'+road(state)+'</p>' + `<p>До ярмарку ще ≈ ${Math.ceil(trip.arrivesAt - state.hours)} год.</p>` +
        button('Дочекатися ярмарку', 'data-wait-fair')
      return title + this.journey(state) + `<p>Туди й назад — ${durationText(fairTravelHours(state))}</p>
        ${travelers(state).length > 1 ? '<label>Доручення рідним (14+) <select data-errand>' +
          Object.entries(errands).map(([key,label]) => '<option value="'+key+'">'+label+' · до '+travelKit(state).load+' од.</option>').join('') +
          '</select></label><small>На місці заплатять за ціною ярмарку. Ви можете працювати далі.</small>' : ''}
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
        const label = `${deal === 'buy' ? 'Купити' : 'Продати'} — ${fmt.format(price)} кр.`
        return button(label, `data-deal="${deal}" data-good="${good}" aria-label="${goods[good]} — ${label}"`,
          deal === 'buy' ? state.money < price : !state.stock[good] || demand(state) < price)
      }).join('')
      return `<div class="stall"><div class="square-slot">${frame()}${asset ? art(asset) : ''}
        <span class="slot-count">${state.stock[good]}</span><span class="slot-label">${goods[good]}</span></div>${deals}</div>`
    }).join('')
    const livestock = fair ? `<h3>Худоба</h3><div class="panel-actions">${fairAnimals.map(action => {
      const reason = animalBlock(state, action)
      return button(`${livestockOffers[action].name}<small>${fmt.format(animalPrice(state, action))} кр.${reason ? ` — ${reason}` : ''}</small>`,
        `data-buy-animal="${action}"`, !!reason)
    }).join('')}</div>` : ''
    const lots = fair && trip?.load && trip.load > 1
      ? button(this.bulk ? 'Партіями до ' + trip.load + ' од. · ціни за одиницю' : 'По одній · перейти на партії до ' + trip.load + ' од.', 'data-bulk aria-pressed="' + this.bulk + '"') : ''
    const homeward = fair && trip ? lots + `<p>До повернення ≈ ${Math.ceil(trip.returnsAt - state.hours)} год.</p>
      ${button('Дочекатися повернення', 'data-wait-fair')}` : ''
    const rate = honorRate(state)
    const trust = '<p>Честь ' + state.honor + ' · ' + (rate === 0 ? 'Звичайні ціни' :
      (rate > 0 ? 'Знижка на купівлю, надбавка за товар' : 'Націнка на купівлю, втрата на продажу') +
      ' — ' + fmt.format(Math.abs(rate)*100) + '% базової ціни до округлення') + '</p>'
    const news = !fair ? '<div class="dialog-character">' + folkPortrait('merchant') +
      '<blockquote>— З Коломиї, просто з торгу! ' + ({
        Зима:'По вовну черга стоїть. Маєте ліжник — показуйте!',
        Весна:'По селах розбирають садивну бульбу. А ви що на торг несете?',
        Літо:'Від коломийської спеки й коні в затінок просяться. Чи маєте афини?',
        Осінь:'Сушені яблука пахнуть аж на другий край ринку. Беріть до узвару!'
      })[seasonAt(state.hours)] + '</blockquote></div>' : ''
    return title + news + trust + homeward + candidates + wallet(state) + '<p>На викуп товару — ' + fmt.format(demand(state)) + ' кр. (до +2 кр. на добу). Бартер без обмеження.</p>' + this.barterMarkup(state, offers) +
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
      ${button(cost ? `Виміняти — потрібно ${cost}` : 'Виміняти', `data-barter-submit data-give="${give ?? ''}" data-take="${take ?? ''}"`,
        !give || cost === undefined || state.stock[give] < cost)}
    </fieldset>`
  }

  private heading(title: string) {
    return `<div class="panel-heading"><h2>${title}</h2>${button('×', 'class="close" data-close aria-label="Закрити панель"')}</div>`
  }

  private updateQueue(state: GameState) {
    const { hero } = state
    const head = hero.queue[0]
    hide(this.get('[data-boost]'), !canBoost(state) || this.callbacks.boosted())
    const jobStatus = this.callbacks.boosted() ? '⏩ 4×' : head?.progress ? head.action === 'sleep' ? 'Сон' : 'Робота' : 'У дорозі'
    hide(this.get('[data-queue]'), !head && !this.callbacks.moving())
    const trip = head && onTrail(head.target)
    const progress = head && head.progress/actions[head.action].hours
    const phase = !progress || progress < .42 ? 'Дорога в гори' : progress < .58 ? 'Збираємо припаси' : 'Повертаємось'
    this.set('[data-job-status]', trip ? phase : head ? jobStatus : '')
    this.set('[data-job-name]', head ? actions[head.action].name : 'У дорозі')
    hide(this.get('.queue-count'), hero.queue.length < 2)
    if (hero.queue.length > 1) {
      this.set('.queue-count', hero.queue.length + '/3')
      attr(this.get('.queue-count'),'aria-label',hero.queue.map(job => actions[job.action].name).join(' → '))
    }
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
      this.closeTip()
      const choice = reflex(this.callbacks.state(),need.dataset.need as Need)
      if (choice.action) this.callbacks.order(choice.site,choice.action,choice.meal)
      else this.callbacks.target(choice.site,true)
      return
    }
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!button) return
    const d = button.dataset
    const state = this.callbacks.state()
    if (!debugEnabled && (d.debug || d.light)) return
    if ('bulk' in d) { this.bulk = !this.bulk; this.refreshPanel(); return }
    if ('boost' in d) return this.callbacks.boost()
    if ('begin' in d) return this.startGame()
    if ('continue' in d) {
      this.callbacks.resume()
      this.saved = true
      this.entry.close()
      archive(this.entry,false)
      this.updated(state)
      return
    }
    if ('archive' in d || 'return' in d) return archive(this.entry, 'archive' in d)
    if ('quiet' in d) return this.callbacks.settings({ muted: !state.settings.muted })
    if ('skip' in d) { state.firstSteps = 31; return this.callbacks.familyChanged() }
    if ('guide' in d) {
      this.guided = undefined
      return this.callbacks.settings({ goalCollapsed: false })
    }
    if (d.toloka) {
      this.notify(toloka(state,d.toloka))
      this.callbacks.familyChanged()
      return
    }
    if ('vibration' in d) return this.callbacks.settings({ vibration: !state.settings.vibration })
    if ('fullscreen' in d) { toggleFullscreen(); this.refreshPanel(); return }
    if ('share' in d) {
      const text = '❖ Гуцульська ґражда · ' + calendar(state.hours).date + '\n' + state.hero.name +
        ' веде рід у Карпатах. Покоління ' + state.dynasty.generation + ', честь ' + state.honor +
        '. У дворі споруд — ' + Object.values(state.buildings).filter(Boolean).length + '.\n' + (state.chronicle.at(-1)?.text.slice(0,180) ?? '')
      void share(text).then(message => { if (message) this.notify(message) }).catch(() => window.prompt('Скопіюйте літопис', text))
      return
    }
    if ('cat' in d || d.catStory || 'callCat' in d) {
      if ('callCat' in d) { this.catDeferred = false; this.showCat(); return }
      if ('cat' in d && !nameCat(state, d.cat || this.guest.querySelector<HTMLInputElement>('[data-kitten]')!.value)) return
      if (d.catStory === 'guard' || d.catStory === 'follow') this.notify(answerCat(state, d.catStory) ?? '')
      this.dismissGuest()
      this.callbacks.familyChanged()
      return
    }
    if ('mute' in d) {
      const { muted, musicVolume, ambienceVolume } = state.settings
      const next = muted ? 'Музика + природа' : musicVolume ? 'Лише природа' : 'Без звуку'
      this.callbacks.settings({ muted: !muted && !musicVolume, musicVolume: muted ? this.musicLevel : 0, sfxVolume: muted ? this.effectsLevel : 0, ambienceVolume: ambienceVolume || .45 })
      this.notify(next)
      return
    }
    if (d.audio) {
      const { ambienceVolume } = state.settings
      this.callbacks.settings(d.audio === 'silent' ? { muted: true } : {
        muted: false, musicVolume: d.audio === 'all' ? this.musicLevel : 0,
        ambienceVolume: ambienceVolume || .45, sfxVolume: d.audio === 'all' ? this.effectsLevel : 0,
      })
      return
    }
    if (d.workshop && Object.hasOwn(buildings,d.workshop)) return this.plan(d.workshop as BuildingId)
    if ('tab' in d) { this.pinnedPlan = undefined; this.tab = Number(d.tab); this.refreshPanel(); this.panel.scrollTop = 0; return }
    if ('clock' in d) { if (this.calendarOpen) this.closePanel(); else this.showCalendar(); return }
    if ('reserves' in d || 'tempo' in d) {
      const opening = button.getAttribute('aria-expanded') !== 'true'
      this.closePanel()
      if (!opening) return
      attr(button, 'aria-expanded', 'true')
      if ('tempo' in d) this.get('.speeds').classList.add('expanded')
      else {
        const tray = this.get('.mini-reserves')
        const stock = (['wood','stone','nails','rope','water','herbs'] as const)
          .map(key => goods[key] + ' ' + state.stock[key])
        tray.textContent = [this.get('[data-money]').textContent, ...stock, 'Честь — ' + state.honor].join('   •   ')
        tray.hidden = false
      }
      return
    }
    this.collapse()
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
      if (child && childAge(state, index) >= 6) this.notify(`${child.name} — ${traits[traitPair(index + 9)[0]].line}`)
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
    else if (d.traveler !== undefined) {
      const errand = this.panel.querySelector<HTMLSelectElement>('[data-errand]')?.value as Errand
      this.callbacks.travel(d.traveler === 'hero' || d.traveler === 'spouse' ? d.traveler : Number(d.traveler),errand)
    }
    else if ('waitFair' in d) this.callbacks.waitForFair()
    else if (d.buyAnimal && isLivestockAction(d.buyAnimal)) this.callbacks.buyAnimal(d.buyAnimal)
    else if (d.bride && isBride(d.bride)) this.courtship(d.bride)
    else if (d.betroth && isBride(d.betroth)) this.betroth(d.betroth)
    else if (this.marketView && (d.deal === 'buy' || d.deal === 'sell') && marketGoods.includes(d.good as MarketGood)) {
      this.callbacks.trade(this.marketView, d.good as MarketGood, d.deal, this.bulk)
    }
    else if (this.marketView && 'barterSubmit' in d && marketGoods.includes(d.give as MarketGood) && marketGoods.includes(d.take as MarketGood)) {
      this.callbacks.barter(this.marketView, d.give as MarketGood, d.take as MarketGood, this.barterAmount)
    }
    else if (d.editName !== undefined) this.editName(d.editName === 'hero' || d.editName === 'spouse' ? d.editName : Number(d.editName))
    else if (d.familyEvent === 'spouse' || d.familyEvent === 'daughter' || d.familyEvent === 'son') this.familyEvent(d.familyEvent)
    else if ('close' in d) this.closePanel()
    else if (d.menu === 'home' && hasInterior(state.plots.cabin.stage)) this.callbacks.interior(!this.indoors)
    else if (d.menu) this.toggleMenu(d.menu as Menu)
    else if (d.site) this.callbacks.target(d.site, true)
    else if ('toggleGate' in d) { this.closePanel(); this.callbacks.toggleGate() }
    else if ('toggleLoom' in d) { this.closePanel(); this.callbacks.toggleLoom() }
    else if ('swap' in d || 'endSwap' in d) this.callbacks.toggleSwap()
    else if ('resetYard' in d) this.callbacks.resetYard()
    else if ('table' in d) { this.closePanel(); this.callbacks.table() }
    else if (d.focus) { this.closePanel(); this.callbacks.focus(d.focus) }
    else if ('harvestAll' in d) {
      const beds = readyBeds(state)
      if (state.hero.queue.length + beds.length > 3 || away(state,'hero')) return
      const first = this.target
      for (const id of beds.sort((a,b)=>Number(b===first)-Number(a===first))) this.callbacks.order(id,'harvest')
    }
    else if ('inside' in d) this.callbacks.interior(true)
    else if ('outside' in d) this.callbacks.interior(false)
    else if (d.action && (this.target || d.build)) this.callbacks.order(d.build ?? this.target!, d.action as ActionKey)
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
    this.refreshPanel(true)
    this.panel.scrollTop = 0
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
    if (node && (selector === '[data-opening]' || !node.closest('[data-panel],dialog'))) this.fixed.set(selector, node)
    return node
  }

  private set(selector: string, value: string) {
    const node = this.get(selector)
    if (node.textContent !== value) {
      node.textContent = value
      const tip = node.closest<HTMLButtonElement>('button[data-tip]')
      if (tip) tip.setAttribute('aria-label', `${value} — ${tip.dataset.tip}`)
    }
  }
}
