import type { Good } from '../entities/inventory'
import type { SpriteKey } from './assetPaths'

export const itemArt = {
  logs: 'item_logs', brush: 'item_firewood', wood: 'item_firewood', wetWood: 'item_firewood',
  stone: 'item_stone', flour: 'item_flour', berries: 'item_berries_herbs', herbs: 'item_berries_herbs',
  potato: 'item_vegetables', seed: 'item_vegetables', corn: 'item_vegetables', nails: 'item_iron_nails', salt: 'item_salt_topka',
  axe: 'item_tools', tinderbox: 'item_tools', tools: 'item_tools', mushrooms: 'item_mushrooms',
  driedApples: 'item_apples_dried', hay: 'item_hay', cheese: 'item_cheese_bryndza', honey: 'item_honey',
  eggs: 'item_eggs', milk: 'item_milk', bread: 'item_bread_banosh', smokedMeat: 'item_smoked_meat',
  wool: 'item_wool', yarn: 'item_wool', linen: 'item_linen_cloth', lizhnyk: 'item_lizhnyk', leather: 'item_sheepskin_leather',
} as const satisfies Partial<Record<Good, SpriteKey>>

export const currency = [
  { art: 'item_florins', name: 'Ринські', value: 60 },
  { art: 'item_kreuzers', name: 'Крейцари', value: 1 },
  { art: 'item_cut_coins', name: 'Частки крейцара', value: .25 },
] as const
