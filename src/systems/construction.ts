import type { Supplies } from '../entities/inventory'
import type { GameState } from '../core/state'
import type { SpriteKey } from '../render/assetPaths'
import type { BuildingId, PlotStage } from '../world/map'

function work(name: string, hours: number, cost: Supplies = {}) {
  return { name, hours, cost }
}

export const construction = {
  kurenFrame: work('Поставити каркас навколо намету', 3, { wood: 2 }),
  kuren: work('Утеплити й укрити курінь', 4, { wood: 2 }),
  hutSite: work('Розмітити колибу', 5, { wood: 2 }),
  hutFooting: work('Підготувати основу колиби', 9, { stone: 2, wood: 2 }),
  foundation: work('Викласти фундамент', 14, { stone: 8 }),
  walls: work('Звести зруб', 22, { wood: 16 }),
  rafters: work('Поставити крокви', 13, { wood: 6, rope: 4 }),
  roof: work('Вкрити дах', 15, { wood: 6, nails: 4 }),
  upgradeHouse: work('Розширити хату й настелити підлогу', 32, { wood: 12, boards: 9, stone: 6, nails: 4 }),
  fortress: work('Замкнути двір ґражди', 84, { wood: 36, boards: 18, stone: 18, nails: 12, tools: 2 }),
  buildBridge: work('Покласти кладку', 2, { wood: 2 }),
  wellStart: work('Поставити криницю-журавель', 3, { stone: 5 }),
  wellFinish: work('Накрити криницю', 3, { wood: 3 }),
  cellarStart: work('Викопати льох', 3, { stone: 4 }),
  cellarFinish: work('Облаштувати льох', 3, { wood: 3 }),
  buildKomora: work('Збудувати комору', 4, { wood: 5 }),
  buildWoodshed: work('Збудувати дровітню', 2, { wood: 3 }),
  buildHaystack: work('Поставити основу стогу', 2, { wood: 2 }),
  apiaryStart: work('Поставити перший вулик', 3, { wood: 2 }),
  apiaryExpand: work('Додати два вулики', 3, { wood: 4 }),
  stableStart: work('Відгородити кошару', 3, { wood: 3 }),
  stablePen: work('Накрити кошару', 3, { wood: 4 }),
  stableBarn: work('Збудувати стайню', 5, { wood: 6, stone: 3 }),
  buildCoop: work('Збудувати курник', 3, { wood: 3 }),
  buildKennel: work('Збудувати будку', 2, { wood: 2 }),
  dryingRack: work('Поставити сушарню', 2, { wood: 2 }),
  smokehouseStart: work('Звести стіни коптильні', 3, { wood: 3, stone: 2 }),
  smokehouseFinish: work('Накрити коптильню', 3, { wood: 3 }),
  buildCarpentry: work('Поставити столярний верстат', 3, { wood: 3 }),
  buildDairy: work('Збудувати сироварню', 4, { wood: 4 }),
  buildForge: work('Збудувати кузню', 5, { stone: 6, wood: 3 }),
  buildBanya: work('Збудувати лазню', 5, { wood: 5, stone: 4 }),
  gateStart: work('Поставити засіку з ворітьми', 3, { wood: 3 }),
  gateUpgrade: work('Сплести тин і зміцнити ворота', 3, { wood: 4 }),
  gateFinish: work('Звести зрубну стіну й різьблену браму', 4, { wood: 5 }),
  buildShrine: work('Поставити різьблений хрест', 3, { wood: 2, stone: 1 }),
  buildMill: work('Облаштувати ручні жорна', 3, { stone: 4, wood: 1 }),
  buildCart: work('Змайструвати дерев’яний віз', 4, { wood: 4, nails: 2 }),
  buildChopping: work('Поставити колоду для рубання', 1, { wood: 1 }),
  buildBench: work('Змайструвати дворову лавку', 1, { wood: 1 }),
  buildBarrel: work('Поставити діжку під ринвою', 2, { wood: 2 }),
} as const

export type BuildAction = keyof typeof construction
export type DwellingPhase = Extract<BuildAction, PlotStage>

export const dwelling: Record<DwellingPhase, { sprite: SpriteKey; label: string; next?: DwellingPhase }> = {
  hutSite: { sprite: 'hut_stage_0a', label: 'Місце під колибу розмічено', next: 'hutFooting' },
  hutFooting: { sprite: 'hut_stage_0b', label: 'Основа колиби готова', next: 'foundation' },
  foundation: { sprite: 'hut_stage_1', label: 'Фундамент закладено', next: 'walls' },
  walls: { sprite: 'hut_stage_2', label: 'Зруб зведено', next: 'rafters' },
  rafters: { sprite: 'hut_stage_3', label: 'Крокви поставлено', next: 'roof' },
  roof: { sprite: 'hut_stage_4', label: 'Колиба під ґонтовим дахом', next: 'fortress' },
  fortress: { sprite: 'grazhda_fortress', label: 'Гуцульська ґражда' },
}

export function dwellingPhase(stage: string): stage is DwellingPhase {
  return Object.hasOwn(dwelling, stage)
}

export const camps = {
  tent: { sprite: 'tent_military', label: 'Військовий намет', next: 'kurenFrame' },
  kurenFrame: { sprite: 'kuren_stage_1', label: 'Каркас куреня', next: 'kuren' },
  kuren: { sprite: 'kuren_stage_2', label: 'Лісовий курінь', next: undefined },
} as const

export function hasInterior(stage: PlotStage) {
  return stage === 'roof' || stage === 'fortress'
}

interface BuildingPhase { action: BuildAction; sprite: SpriteKey; label: string }
const phase = (action: BuildAction, sprite: SpriteKey, label: string): BuildingPhase => ({ action, sprite, label })
export const buildings: Record<BuildingId, { name: string; phases: BuildingPhase[] }> = {
  bridge: { name: 'Кладка біля потічка', phases: [phase('buildBridge', 'stream_bridge', 'Кладку покладено')] },
  well: { name: 'Криниця', phases: [
    phase('wellStart', 'well_lvl1_zhuravel', 'Криниця-журавель'), phase('wellFinish', 'well', 'Крита криниця'),
  ] },
  cellar: { name: 'Льох', phases: [
    phase('cellarStart', 'cellar_stage_1', 'Котлован'), phase('cellarFinish', 'cellar', 'Готовий льох'),
  ] },
  komora: { name: 'Комора', phases: [phase('buildKomora', 'komora', 'Готова комора')] },
  woodshed: { name: 'Дровітня', phases: [phase('buildWoodshed', 'drovitnia_empty', 'Дровітню зведено')] },
  haystack: { name: 'Стіг сіна', phases: [phase('buildHaystack', 'haystack_base', 'Основу встановлено')] },
  apiary: { name: 'Пасіка', phases: [
    phase('apiaryStart', 'apiary_lvl1', 'Один вулик'), phase('apiaryExpand', 'apiary', 'Три вулики'),
  ] },
  stable: { name: 'Кошара та стайня', phases: [
    phase('stableStart', 'koshara_stage_1', 'Загорожа'), phase('stablePen', 'koshara_lvl1', 'Крита кошара'),
    phase('stableBarn', 'barn_stable', 'Стайня'),
  ] },
  coop: { name: 'Курник', phases: [phase('buildCoop', 'chicken_coop', 'Курник зведено')] },
  kennel: { name: 'Будка пса', phases: [phase('buildKennel', 'dog_kennel_empty', 'Будка готова')] },
  smokehouse: { name: 'Сушарня та коптильня', phases: [
    phase('dryingRack', 'drying_rack_lvl1', 'Сушарня'), phase('smokehouseStart', 'smokehouse_stage_1', 'Стіни коптильні'),
    phase('smokehouseFinish', 'smokehouse', 'Готова коптильня'),
  ] },
  carpentry: { name: 'Столярня', phases: [phase('buildCarpentry', 'carpentry_bench', 'Столярня готова')] },
  dairy: { name: 'Сироварня', phases: [phase('buildDairy', 'syrovarnia', 'Сироварню зведено')] },
  forge: { name: 'Кузня', phases: [phase('buildForge', 'forge', 'Кузню зведено')] },
  banya: { name: 'Лазня', phases: [phase('buildBanya', 'banya', 'Лазню зведено')] },
  gate: { name: 'Паркан і ворота', phases: [
    phase('gateStart', 'fence_gate_lvl1_closed', 'Проста засіка'), phase('gateUpgrade', 'fence_gate_lvl1', 'Плетений тин'),
    phase('gateFinish', 'gate_fence', 'Зрубна огорожа з брамою'),
  ] },
  shrine: { name: 'Придорожній хрест', phases: [phase('buildShrine', 'shrine_cross', 'Хрест освячено +3 до Честі')] },
  mill: { name: 'Ручні жорна', phases: [phase('buildMill', 'hand_mill', 'Жорна встановлено')] },
  cart: { name: 'Дерев’яний віз', phases: [phase('buildCart', 'wooden_cart', 'Віз готовий до обміну')] },
  chopping: { name: 'Колода для рубання', phases: [phase('buildChopping', 'chopping_block', 'Тут можна нагострити сокиру')] },
  bench: { name: 'Дворова лавка', phases: [phase('buildBench', 'yard_bench', 'Місце для перепочинку')] },
  barrel: { name: 'Діжка під ринвою', phases: [phase('buildBarrel', 'rain_barrel', 'Діжку встановлено')] },
}

export const buildingStages = [
  ['kurenFrame', 'kuren', 'hutSite', 'hutFooting', 'foundation', 'walls', 'rafters', 'roof', 'buildBridge', 'buildChopping'],
  ['garden', 'buildWoodshed', 'buildBarrel'],
  ['wellStart', 'buildCarpentry', 'cellarStart'],
  ['buildKomora', 'cellarFinish', 'gateStart'],
  ['upgradeHouse', 'stableStart', 'stablePen', 'buildHaystack', 'buildCoop', 'buildKennel', 'buildMill', 'dryingRack', 'buildBench'],
  ['wellFinish', 'gateUpgrade', 'apiaryStart', 'apiaryExpand', 'smokehouseStart', 'smokehouseFinish', 'buildShrine'],
  ['gateFinish', 'stableBarn', 'buildDairy', 'buildForge', 'buildCart', 'buildBanya'],
  ['fortress'],
] as const satisfies readonly (readonly (BuildAction | 'garden')[])[]

export function buildingStage(state: GameState) {
  const stage = state.plots.cabin.stage
  const b = state.buildings
  if (stage === 'fortress') return 7
  if (hasInterior(stage)) {
    if (state.houseLevel === 2) {
      if (b.gate < 2 || b.stable < 2 || !b.komora || !b.carpentry || !b.woodshed) return 5
      return b.gate === 3 && b.stable === 3 && b.well === 2 && b.cellar === 2 && b.forge ? 7 : 6
    }
    return b.komora && b.carpentry && b.woodshed ? 4 : 3
  }
  if (['foundation', 'walls', 'rafters'].includes(stage)) return 2
  return state.camp === 'kuren' || stage === 'hutFooting' ? 1 : 0
}

export const stageHints = [
  '', 'Утепліть курінь або підготуйте основу колиби.',
  'Викладіть фундамент колиби.', 'Завершіть дах колиби.',
  'Збудуйте дровітню, комору й столярний верстат.',
  'Розширте хату до світлиці.',
  'Накрийте кошару, зміцніть ворота тином. Потрібні комора, дровітня й верстат.',
  'Завершіть браму, стайню, криницю, льох і кузню.',
]

export function nextBuildingHint(state: GameState) {
  const stage = buildingStage(state)
  if (stage < 3) {
    const phase = state.plots.cabin.stage
    if (dwellingPhase(phase) && dwelling[phase].next) return construction[dwelling[phase].next!].name + '.'
    if (!stage && state.camp === 'kurenFrame') return 'Укрийте каркас куреня.'
    return stageHints[stage+1]
  }
  if (stage === 4) return stageHints[5]
  if (stage >= 7) return
  const requirements: [BuildingId,number][] = [['woodshed',1],['komora',1],['carpentry',1]]
  if (stage >= 5) requirements.push(['stable',2],['gate',2])
  if (stage === 6) requirements.push(['gate',3],['stable',3],['well',2],['cellar',2],['forge',1])
  for (const [id,min] of requirements) {
    const level = state.buildings[id]
    if (level < min) return construction[buildings[id].phases[level].action].name + '.'
  }
}

export function constructionLock(state: GameState, action: BuildAction | 'garden') {
  const required = buildingStages.findIndex((stage: readonly string[]) => stage.includes(action))
  const current = buildingStage(state)
  if (required > current) return nextBuildingHint(state) ?? stageHints[current + 1]
  if (action === 'buildHaystack' && state.buildings.stable < 2) return 'Спершу накрийте кошару.'
  if (action === 'buildDairy' && state.livestock.buyCow === undefined && state.livestock.buySheep === undefined) {
    return 'Потрібна корова або вівця.'
  }
}

export function buildMenu(state: GameState) {
  const available: BuildingId[] = []
  const hints: { name: string; hint: string; stage: number }[] = []
  const stage = buildingStage(state)
  for (const id of Object.keys(buildings) as BuildingId[]) {
    const building = buildings[id]
    const next = building.phases[state.buildings[id]]
    if (!next) continue
    const lock = constructionLock(state, next.action)
    if (!lock) available.push(id)
    else if (!state.buildings[id]) {
      const required = buildingStages.findIndex((row: readonly string[]) => row.includes(next.action))
      if (required <= stage + 1) hints.push({ name: construction[next.action].name, hint: lock, stage: required })
    }
  }
  return { available, hints: hints.sort((a, b) => a.stage - b.stage).slice(0, 2) }
}

export const gateOpenSprites = ['fence_gate_lvl1_open', 'fence_gate_lvl2_open', 'gate_fence_open'] as const
export const fenceSprites = ['fence_segment_lvl1', 'fence_segment_lvl2', 'fence_segment_lvl3'] as const
export const hayCapacity = 108
export const woodshedThreshold = 4
