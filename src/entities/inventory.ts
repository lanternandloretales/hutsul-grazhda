export const goods = {
  wood: 'Дерево',
  stone: 'Камінь', rope: 'Мотузка', flour: 'Кукурудзяне борошно', berries: 'Афини',
  herbs: 'Трави', potato: 'Бульба', seed: 'Садивна бульба', nails: 'Цвяхи', salt: 'Сіль',
  axe: 'Сокира', tinderbox: 'Кресало', tent: 'Військовий намет',
  mushrooms: 'Білі гриби', apples: 'Яблука (свіжі)', hay: 'Сіно', water: 'Вода',
  cheese: 'Бринза', honey: 'Мед', eggs: 'Яйця', milk: 'Молоко', driedApples: 'Сушені яблука',
  bread: 'Домашній хліб', kulesha: 'Кулеша', banosh: 'Банош', smokedMeat: 'Копчене м’ясо', wool: 'Вовна', yarn: 'Вовняна пряжа', corn: 'Кукурудза', linen: 'Лляне полотно',
  lizhnyk: 'Ліжник', leather: 'Овеча шкіра', tools: 'Інструменти', tiles: 'Косівські кахлі',
  meat: 'Свіже м’ясо', boards: 'Дошки', budz: 'Будз', vegetables: 'Капуста й коренеплоди', driedMushrooms: 'Сушені гриби', kraut: 'Квашена капуста',
} as const
export type Good = keyof typeof goods
export type Inventory = Record<Good, number>
export type Supplies = Partial<Inventory>

export const dialect: Partial<Record<Good, string>> = { berries: 'Чорниці', potato: 'Картопля', seed: 'Картопля для садіння' }
export const newGoods = ['driedMushrooms', 'kraut', 'kulesha', 'banosh', 'cheese', 'honey', 'eggs', 'milk', 'driedApples', 'bread', 'smokedMeat', 'wool', 'yarn', 'corn', 'linen', 'lizhnyk', 'leather', 'tools', 'tiles', 'meat', 'boards', 'budz', 'vegetables'] as const
export const startingGoods: Inventory = {
  wood: 2, stone: 0, rope: 4,
  flour: 8, berries: 0, herbs: 0, potato: 0, seed: 3, nails: 8, salt: 1,
  axe: 1, tinderbox: 1, tent: 0,
  mushrooms: 0, apples: 0, hay: 0, water: 0,
  cheese: 0, honey: 0, eggs: 0, milk: 0, driedApples: 0, bread: 0, kulesha: 0, banosh: 0, smokedMeat: 0,
  wool: 0, yarn: 0, corn: 0, linen: 0, lizhnyk: 0, leather: 0, tools: 0, tiles: 0,
  meat: 0, boards: 0, budz: 0, vegetables: 0, driedMushrooms: 0, kraut: 0,
}
export const tableFoods = ['kulesha', 'banosh', 'bread', 'milk', 'cheese', 'honey', 'smokedMeat'] as const
export const edibleGoods = [...tableFoods, 'berries', 'apples', 'vegetables', 'driedApples', 'budz', 'kraut'] as const
export type Meal = typeof edibleGoods[number]
export const nutrition: Record<Meal, number> = {
  kulesha: 30, banosh: 38, bread: 44, milk: 16, cheese: 27, honey: 18, smokedMeat: 32, berries: 13,
  apples: 14, vegetables: 9, kraut: 22, driedApples: 19, budz: 25,
}
export const foodCount = (stock: Inventory) => edibleGoods.reduce((sum, key) => sum + stock[key], 0)
export const has = (stock: Inventory, cost: Supplies) => (Object.keys(cost) as Good[]).every(key => stock[key] >= cost[key]!)
export function transfer(stock: Inventory, amount: Supplies, sign = 1) {
  for (const key of Object.keys(amount) as Good[]) stock[key] += sign * amount[key]!
}
