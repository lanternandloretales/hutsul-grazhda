import { berryYield } from '../systems/garden'
import type { ActionKey } from '../systems/actions'
import type { GameState } from '../core/state'
import { woodCapacity } from '../systems/hearth'
import type { Inventory } from './inventory'

export const crafts = {
  axe: 'Сокира й Будова', land: 'Земля й Ліс', hearth: 'Піч і Ремесло', trade: 'Худоба й Торг',
}
export type Craft = keyof typeof crafts
export const craftKeys = Object.keys(crafts) as Craft[]
export const newSkills = () => ({ axe: 0, land: 0, hearth: 0, trade: 0 })
export type Skills = ReturnType<typeof newSkills>
export const titles = ['Учень', 'Челядник', 'Майстер', 'Славний Ґазда']
export const thresholds = [0, 40, 150, 400]
export function tier(xp: number) {
  for (let i = thresholds.length - 1; i > 0; i--) if (xp >= thresholds[i]) return i
  return 0
}
// The family shares one pantry. Use the best cook's skill for shared food and wares.
export function kitchenTier({ dynasty, family }: GameState) {
  let xp = dynasty.skills.hearth
  if (family.spouse) xp = Math.max(xp, dynasty.spouse.skills.hearth)
  for (const child of dynasty.children) {
    if (child.path === 'craft') xp = Math.max(xp, child.hand.skills.hearth)
  }
  return tier(xp)
}
export function benefit(skill: Craft, level: number) {
  const n = level || 1
  return {
    axe: 'Праця +' + 6 * n + '%, втома −' + 7 * n + '%, шанс отримати більше дерева ' + 8 * n + '%',
    land: 'Збір +' + 8 * n + '%, шанс на додаткові лісові дари ' + 12 * n + '%',
    hearth: 'Страви +' + 2 * n + ' ситості, ціна ремесел +' + 5 * n + '%',
    trade: 'Вигода в торзі ' + 5 * n + '%, запас корму на ' + 2 * n + ' год',
  }[skill]
}
export function craftFor(key: ActionKey): Craft | undefined {
  if (['forestTrip','meadowTrip','sleep','restBench','eat','heal','warm','fuel','drawWater'].includes(key)) return
  if (['till','sow','sowCorn','sowVegetables','waterPlot','harvest','forage','gatherHay','pickMushrooms','pickApples','plantApple','collectHoney'].includes(key)) return 'land'
  if (['buyHen','buyGoat','buySheep','buyPig','buyCow','buyHorse','buyDog','buyRooster','buyGoose',
    'adoptCat','feedHay','milkAnimals','shearSheep','collectEggs','butcherPig'].includes(key)) return 'trade'
  if (/^(cook|stove|weave|make|craft|buy)/.test(key) ||
    ['bake','lightStove','millFlour','spin','saltBudz','smokeMeat','dryApples','dryMushrooms','ferment','forgeAxe','honeAxe',
      'upgradeBed','upgradeTable','upgradeChest','upgradeMysnyk'].includes(key)) return 'hearth'
  return 'axe'
}
export function skillPace(skills: Skills, key: ActionKey) {
  const craft = craftFor(key)
  return 1 + (craft === 'axe' ? .06 * tier(skills.axe) : craft === 'land' ? .08 * tier(skills.land) : 0)
}

export function gain(skills: Skills, craft: Craft, amount: number, notify?: (text: string) => void, name = '') {
  const before = tier(skills[craft])
  skills[craft] += amount
  const level = tier(skills[craft])
  if (level > before) notify?.(`Вітаємо! ${name} здобуває звання «${titles[level]}» у вмінні «${crafts[craft]}». ${benefit(craft, level)}`)
  else notify?.(`+${amount} XP — ${crafts[craft]}`)
}

const yields: Partial<Record<ActionKey, keyof Inventory>> = {
  chop: 'wood', chopGrove: 'wood', forage: 'berries',
  pickMushrooms: 'mushrooms', pickApples: 'apples', collectHoney: 'honey',
}
export function practice(state: GameState, skills: Skills, key: ActionKey, hours: number, notify: (text: string) => void, name: string) {
  const craft = craftFor(key)
  if (!craft) return
  const level = tier(skills[craft])
  const good = key === 'forage' && !berryYield(state.hours) ? 'herbs' : yields[key]
  if (good && (good !== 'wood' || state.stock.wood < woodCapacity(state)) && level && Math.random() < level * (craft === 'axe' ? .08 : .12)) state.stock[good]++
  gain(skills, craft, Math.min(24, Math.ceil(hours * 8)), text => {
    if (skills === state.dynasty.skills || text.startsWith('Вітаємо')) notify(text)
  }, name)
  if (craft === 'trade') state.survival.care = Math.max(state.survival.care, tier(skills.trade))
}
