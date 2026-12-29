import type { Supplies } from '../entities/inventory'
import type { GameState } from '../core/state'
import type { SpriteKey } from '../render/assetPaths'
import type { BuildingId, PlotStage } from '../world/map'

function work(name: string, hours: number, cost: Supplies = {}) {
  return { name, hours, cost }
}

export const construction = {
  kurenFrame: work('Поставити каркас куреня', 2, { logs: 2 }),
  kuren: work('Вкрити курінь', 2, { wood: 2 }),
  hutSite: work('Розмітити колибу', 1),
  hutFooting: work('Підготувати основу колиби', 2, { stone: 2 }),
  foundation: work('Викласти фундамент', 4, { stone: 8 }),
  walls: work('Звести зруб', 4, { logs: 8 }),
  rafters: work('Поставити крокви', 4, { logs: 4, rope: 4 }),
  roof: work('Вкрити дах', 4, { logs: 4 }),
  upgradeHouse: work('Розбудувати хату', 5, { logs: 8, stone: 4, nails: 2 }),
  fortress: work('Замкнути двір ґражди', 8, { logs: 16, stone: 10, nails: 4 }),
  buildBridge: work('Покласти кладку', 2, { logs: 2 }),
  wellStart: work('Поставити криницю-журавель', 3, { stone: 5 }),
  wellFinish: work('Накрити криницю', 3, { logs: 3 }),
  cellarStart: work('Викопати льох', 3, { stone: 4 }),
  cellarFinish: work('Облаштувати льох', 3, { logs: 3 }),
  buildKomora: work('Збудувати комору', 4, { logs: 5 }),
  buildWoodshed: work('Збудувати дровітню', 2, { logs: 3 }),
  buildHaystack: work('Поставити основу стогу', 2, { logs: 2 }),
  apiaryStart: work('Поставити перший вулик', 3, { logs: 2 }),
  apiaryExpand: work('Додати два вулики', 3, { logs: 4 }),
  stableStart: work('Відгородити кошару', 3, { logs: 3 }),
  stablePen: work('Накрити кошару', 3, { logs: 4 }),
  stableBarn: work('Збудувати стайню', 5, { logs: 6, stone: 3 }),
  buildCoop: work('Збудувати курник', 3, { logs: 3 }),
  buildKennel: work('Збудувати будку', 2, { logs: 2 }),
  dryingRack: work('Поставити сушарню', 2, { logs: 2 }),
  smokehouseStart: work('Звести стіни коптильні', 3, { logs: 3, stone: 2 }),
  smokehouseFinish: work('Накрити коптильню', 3, { logs: 3 }),
  buildCarpentry: work('Поставити столярний верстат', 3, { logs: 3 }),
  buildDairy: work('Збудувати сироварню', 4, { logs: 4 }),
  buildForge: work('Збудувати кузню', 5, { stone: 6, logs: 3 }),
  buildBanya: work('Збудувати лазню', 5, { logs: 5, stone: 4 }),
  gateStart: work('Поставити засіку з ворітьми', 3, { logs: 3 }),
  gateUpgrade: work('Сплести тин і зміцнити ворота', 3, { logs: 4 }),
  gateFinish: work('Звести зрубну стіну й різьблену браму', 4, { logs: 5 }),
  buildShrine: work('Поставити різьблений хрест', 3, { logs: 2, stone: 1 }),
  buildMill: work('Облаштувати ручні жорна', 3, { stone: 4, logs: 1 }),
  buildCart: work('Змайструвати дерев’яний віз', 4, { logs: 4, nails: 2 }),
  buildChopping: work('Поставити колоду для рубання', 1, { logs: 1 }),
  buildBench: work('Змайструвати дворову лавку', 1, { logs: 1 }),
  buildBarrel: work('Поставити діжку для дощівки', 2, { logs: 2 }),
} as const

export type BuildAction = keyof typeof construction
export type DwellingPhase = Extract<BuildAction, PlotStage>

export const dwelling: Record<DwellingPhase, { sprite: SpriteKey; label: string; next?: DwellingPhase }> = {
  kurenFrame: { sprite: 'kuren_stage_1', label: 'Курінь · каркас (етап 1/2)', next: 'kuren' },
  kuren: { sprite: 'kuren_stage_2', label: 'Лісовий курінь', next: 'hutSite' },
  hutSite: { sprite: 'hut_stage_0a', label: 'Колиба · 1 / 6 · Розмітка', next: 'hutFooting' },
  hutFooting: { sprite: 'hut_stage_0b', label: 'Колиба · 2 / 6 · Основа', next: 'foundation' },
  foundation: { sprite: 'hut_stage_1', label: 'Колиба · 3 / 6 · Фундамент', next: 'walls' },
  walls: { sprite: 'hut_stage_2', label: 'Колиба · 4 / 6 · Зруб', next: 'rafters' },
  rafters: { sprite: 'hut_stage_3', label: 'Колиба · 5 / 6 · Крокви', next: 'roof' },
  roof: { sprite: 'hut_stage_4', label: 'Колиба · 6 / 6 · Ґонтовий дах', next: 'fortress' },
  fortress: { sprite: 'grazhda_fortress', label: 'Гуцульська ґражда' },
}

export function dwellingPhase(stage: string): stage is DwellingPhase {
  return Object.hasOwn(dwelling, stage)
}

export function hasShelter(stage: PlotStage) {
  return dwellingPhase(stage) && stage !== 'kurenFrame'
}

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
  shrine: { name: 'Придорожній хрест', phases: [phase('buildShrine', 'shrine_cross', 'Хрест освячено · +3 до Честі')] },
  mill: { name: 'Ручні жорна', phases: [phase('buildMill', 'hand_mill', 'Жорна встановлено')] },
  cart: { name: 'Дерев’яний віз', phases: [phase('buildCart', 'wooden_cart', 'Віз готовий до обміну')] },
  chopping: { name: 'Колода для рубання', phases: [phase('buildChopping', 'chopping_block', 'Місце для коління дров')] },
  bench: { name: 'Дворова лавка', phases: [phase('buildBench', 'yard_bench', 'Місце для перепочинку')] },
  barrel: { name: 'Діжка для дощівки', phases: [phase('buildBarrel', 'rain_barrel', 'Діжку встановлено')] },
}

export const buildingStages = [
  ['kurenFrame', 'kuren', 'buildBridge', 'buildChopping', 'dryingRack', 'gateStart'],
  ['hutSite', 'hutFooting', 'foundation', 'walls', 'rafters', 'roof', 'garden', 'buildWoodshed',
    'cellarStart', 'cellarFinish', 'wellStart', 'buildBarrel', 'buildBench', 'stableStart', 'stablePen', 'buildHaystack', 'buildKennel'],
  ['upgradeHouse', 'wellFinish', 'buildKomora', 'buildCoop', 'apiaryStart', 'apiaryExpand', 'buildCarpentry',
    'buildMill', 'buildCart', 'smokehouseStart', 'smokehouseFinish', 'gateUpgrade', 'buildShrine'],
  ['fortress', 'gateFinish', 'stableBarn', 'buildDairy', 'buildForge', 'buildBanya'],
] as const satisfies readonly (readonly (BuildAction | 'garden')[])[]

export function buildingStage(state: GameState) {
  const stage = state.plots.cabin.stage
  if (stage === 'fortress' || (hasInterior(stage) && (state.houseLevel === 2 || state.family.spouse))) return 3
  if (stage === 'roof') return 2
  if (hasShelter(stage)) return 1
  return 0
}

export const stageHints = [
  '', 'Відкриється після побудови куреня', 'Відкриється після завершення хати',
  'Відкриється після розбудови хати або весілля',
]

export function constructionLock(state: GameState, action: BuildAction | 'garden') {
  const required = buildingStages.findIndex((stage: readonly string[]) => stage.includes(action))
  if (required > buildingStage(state)) return stageHints[required]
  if (action === 'buildHaystack' && state.buildings.stable < 2) return 'Спершу накрийте кошару.'
  if (action === 'buildDairy' && state.livestock.buyCow === undefined && state.livestock.buySheep === undefined) {
    return 'Потрібна корова або вівця.'
  }
}

export const gateOpenSprites = ['fence_gate_lvl1_open', 'fence_gate_lvl2_open', 'gate_fence_open'] as const
export const fenceSprites = ['fence_segment_lvl1', 'fence_segment_lvl2', 'fence_segment_lvl3'] as const
export const hayCapacity = 12
export const woodshedThreshold = 4
