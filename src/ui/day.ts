import type { GameState } from '../core/state'
import { seasonAt } from '../core/calendar'
import { gardenIds, groveIndices } from '../world/map'
import { blocked, food, siteActions, type ActionKey } from '../systems/actions'
import { isFresh, serving } from '../systems/hearth'
import { hasInterior, nextBuildingHint, dwellingPhase, dwelling } from '../systems/construction'
import { elderPresent } from '../systems/elder'
import { damageAt, heatingHours, winterWarnings } from '../systems/survival'
import { berryYield } from '../systems/garden'

export function firstStep(s: GameState) {
  if (s.firstSteps === 31 || s.camp === 'kuren' || s.camp === 'packed' || hasInterior(s.plots.cabin.stage)) return
  const tree = s.trees.findIndex((stage, i) => stage === 'tree' && !groveIndices.includes(i))
  if (!(s.firstSteps & 1) && s.stock.wood) return { step:1, id:'fire', action:'fuel', text:'Підкиньте поліно у ватру' }
  if (!(s.firstSteps & 2)) return { step:2, id:'bridge', action:'drawWater', text:'Наберіть води з потічка' }
  if (tree >= 0 && (!(s.firstSteps & 4) || s.stock.wood < (s.camp === 'tent' ? 4 : 2)))
    return { step:3, id:'tree-' + tree, action:'chop', text:'Зрубайте дерево на курінь' }
  if (!(s.firstSteps & 8)) {
    if (!s.fireHours) return { step:4, id:'fire', action:'fuel', text:'Розпаліть ватру для обіду' }
    if (!s.stock.water) return { step:4, id:'bridge', action:'drawWater', text:'Долийте води до казанка' }
    if (s.stock.flour < 2 && !s.stock.herbs) return { step:4, id:'bush-' + Math.max(0,s.bushes.findIndex(t => t <= s.hours)), action:'forage', text:'Зберіть трави для чаю' }
    return { step:4, id:'fire', action:s.stock.flour >= 2 ? 'cookKulesha' : 'cookTea', text:'Зваріть кулешу або чай' }
  }
  return s.camp === 'tent' ? { step:5, id:'tent', action:'kurenFrame', text:'Поставте каркас куреня' }
    : { step:5, id:'tent', action:'kuren', text:'Укрийте курінь до ночі' }
}

export function readyBeds(s: GameState) {
  return gardenIds.filter(id => s.plots[id].stage === 'sown' && s.plots[id].readyAt <= s.hours &&
    !s.hero.queue.some(job => job.target === id && job.action === 'harvest'))
}

// This order belongs to the menu. Keyboard shortcuts and workers keep their own priorities.
export function choicesFor(s: GameState, id: string) {
  const choices = siteActions(s,id)
  if (id !== 'fire' && id !== 'stove') return choices
  const n = s.hero.needs
  const cold = id === 'fire' ? !s.fireHours : !s.stoveHours
  function priority(key: ActionKey) {
    if (key === 'fuel' || key === 'lightStove') return cold ? 0 : 4
    if (key === 'warm' && n.warmth < 30) return 1
    if (key.startsWith('cook') || key === 'bake') {
      if (blocked(s,id,key)) return 5
      if (isFresh(key)) {
        const gains = serving(s,id,key)
        if (gains.health && (s.damp || n.health < 70)) return 1
        if (gains.satiety >= 25 && n.satiety < 40) return 2
      }
      return 3
    }
    return key === 'removeFire' ? 6 : 4
  }
  return choices.map(key => ({ key, rank:priority(key) })).sort((a,b) => a.rank-b.rank).map(o => o.key)
}

export function nextGoal(s: GameState) {
  const n = s.hero.needs
  const stage = s.plots.cabin.stage
  const roof = hasInterior(stage)
  const shelter = roof ? 'cabin' : 'tent'
  const kitchen = roof && (s.stoveHours || s.fireRemoved || !s.fireHours) ? 'stove' : 'fire'
  const site = (text: string, id: string) => ({ text, link:'data-site="' + id + '"' })
  const find = (text: string, good: string) => ({ text, link:'data-locate="' + good + '"' })
  const menu = (text: string, name: string) => ({ text, link:'data-menu="' + name + '"' })
  const timber = () => s.buildings.woodshed ? site('Назбирайте хмизу. Під навісом дерево швидко висохне.','woodshed')
    : find(s.camp === 'tent' && !roof ? 'Виберіть дерево на узліссі. Одного вистачить на курінь і першу ватру.' : 'Поповніть запас дерева на узліссі.','wood')
  if (n.rest < 20) return site('Час перепочити. Після сну робота піде легше.',shelter)
  if (n.warmth < 20) return site(roof ? 'Зайдіть до хати й зігрійтеся біля печі.' : 'Зігрійте руки біля ватри.',roof?'stove':'fire')
  if (n.satiety < 40 && food(s)) return {text:'Підкріпіться перед наступною роботою.',link:'data-meals'}
  if (damageAt(s,'cabin')) return site('Полагодьте житло, поки не задощило.','cabin')
  const warnings = winterWarnings(s,seasonAt(s.hours)==='Осінь')
  if (!s.stock.wood || (warnings.length && heatingHours(s)<12)) return timber()
  if (warnings.length) return s.buildings.haystack ? site(warnings[0],'haystack') : menu(warnings[0],'build')
  if (elderPresent(s) && s.elder.visit) return {text:'Старий хоче з вами поговорити.',link:'data-talk-elder'}
  const ready = readyBeds(s)
  if (ready.length) return site('На грядці вже достиг урожай. Час збирати.',ready[0])
  if (n.satiety < 40 || (s.camp !== 'tent' && !food(s))) {
    if (s.stock.potato >= 2 || s.stock.mushrooms >= 2) return site('На гарячому вугіллі можна спекти обід.',kitchen)
    if (s.stock.flour >= 2 || s.stock.corn >= 2) {
      if (!s.stock.water) return find('Наберіть води до казанка. Двох відер вистачить на дві страви.','water')
      return site(s.stock.flour >= 2 ? 'Зваріть кулешу. Одну порцію можна лишити на потім.' : 'Зваріть молоді качани.',kitchen)
    }
    if (berryYield(s.hours)) return find('Пошукайте стиглі афини на узліссі.','berries')
  }
  if (['tree','stump','rocks'].includes(stage)) return site('Розчистьте ділянку під житло.','cabin')
  if (s.camp === 'tent' && stage === 'empty') return s.stock.wood < 4 ? timber() : site('Поставте каркас куреня навколо намету.','tent')
  if (!roof && s.camp === 'kurenFrame') return s.stock.wood<2 ? timber() : site('Укрийте курінь. Тепер уночі буде тепліше.','tent')
  if (!roof) {
    if (s.survival.toolQuality===0 && s.buildings.chopping) return site('Нагостріть сокиру на колоді.','chopping')
    if (['hutSite','hutFooting'].includes(stage) && s.stock.stone < (stage==='hutSite'?2:8)) return find('Зберіть камінь для основи колиби.','stone')
    if (dwellingPhase(stage) && dwelling[stage].next) return site('Продовжуйте будувати колибу.','cabin')
    return site('Придивіться до місця, де стоятиме колиба.','cabin')
  }
  if (s.buildings.komora && s.livestock.adoptCat===undefined) return site('Коло комори нявчить кіт. Може, пустити його до себе?','komora')
  const goal = nextBuildingHint(s)
  if (goal) return menu(goal,'build')
  if (stage !== 'fortress') return site('Замкніть подвір’я ґражди.','cabin')
  if (!s.family.spouse && s.family.courtship) return menu('Свати вже дали слово. Порадьтеся про весілля.','family')
  if (!s.family.spouse && s.elder.endorsed && !s.market.trip) return { text:'Довідайтеся, як вирушити на ярмарок.', link:'data-fair' }
  return menu('Зазирніть до літопису роду.','chronicle')
}
