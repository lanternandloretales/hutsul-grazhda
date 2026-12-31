import type { Good } from '../entities/inventory'
import type { SpriteKey } from './assetPaths'

export const itemArt = {
  wood: 'item_logs',
  stone: 'item_stone', flour: 'item_flour', berries: 'item_bilberries', herbs: 'item_herbs',
  potato: 'item_potatoes', seed: 'item_seed_potatoes', corn: 'item_corn', nails: 'item_iron_nails', salt: 'item_salt_topka',
  axe: 'item_axe', tinderbox: 'item_flint_steel', tools: 'item_tools', mushrooms: 'item_mushrooms',
  rope: 'item_rope', apples: 'item_apples_fresh', water: 'item_water_bucket', tent: 'item_tent_rolled',
  driedApples: 'item_apples_dried', hay: 'item_hay', cheese: 'item_cheese_bryndza', honey: 'item_honey',
  eggs: 'item_eggs', milk: 'item_milk', bread: 'item_bread_banosh', smokedMeat: 'item_smoked_meat',
  wool: 'item_wool', yarn: 'item_wool_yarn', linen: 'item_linen_cloth', lizhnyk: 'item_lizhnyk', leather: 'item_sheepskin_leather',
  kulesha: 'item_flour', banosh: 'item_corn', driedMushrooms: 'hanging_provisions', kraut: 'item_vegetables',
  tiles: 'stove_lvl4_off', meat: 'item_smoked_meat', boards: 'carpentry_bench', budz: 'item_cheese_bryndza', vegetables: 'item_vegetables',
} as const satisfies Record<Good, SpriteKey>

export const currency = [
  { art: 'item_florins', name: 'Ринські', value: 60 },
  { art: 'item_kreuzers', name: 'Крейцари', value: 1 },
  { art: 'item_cut_coins', name: 'Частки крейцара', value: .25 },
] as const
