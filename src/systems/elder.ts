import { grazingStock } from './survival'
import { reconcileMeals } from './hearth'
import { calendarYear, dateHours, seasonAt, settlementYear } from '../core/calendar'
import { writeChronicle } from '../core/chronicle'
import type { GameState } from '../core/state'
import { weatherAt } from '../core/weather'
import { edibleGoods, foodCount, has, transfer } from '../entities/inventory'
import { hasInterior } from './construction'
import { changeMood, queueEvent } from './community'
import { elderPlace, elderTrail } from '../world/map'

export const elderVisits = ['intro', 'rain', 'cold', 'help', 'endorse', 'request'] as const
export type ElderVisit = typeof elderVisits[number]
export const elderHomes = ['alone', 'distance', 'winter', 'resident', 'declined', 'deceased'] as const
export type ElderHome = typeof elderHomes[number]
export interface ElderState {
  introduced: boolean
  rainAdvice: boolean
  coldAdvice: boolean
  helped: boolean
  endorsed: boolean
  visit?: ElderVisit
  home: ElderHome
  decisionYear: number
  staysUntil: number
  adviceUntil: number
  farewellAt: number
  rememberAt?: number
  taughtChildren: number
  heirloom: boolean
}

export const startingElder = (): ElderState => ({
  introduced: false, rainAdvice: false, coldAdvice: false, helped: false, endorsed: false,
  home: 'alone', decisionYear: 0, staysUntil: 0, adviceUntil: 0, farewellAt: 0, taughtChildren: 0, heirloom: false,
})

// Fifteen game minutes take 3.125 seconds at 1×. The clock also saves the walk's progress.
const arrival = 8.25
export function elderApproach(state: GameState) {
  if (state.elder.introduced || state.elder.visit || state.hours < 8 || state.hours >= arrival) return
  const t = (state.hours - 8) / (arrival - 8)
  return {
    x: elderTrail.x + (elderPlace.x - elderTrail.x) * t,
    y: elderTrail.y + (elderPlace.y - elderTrail.y) * t,
  }
}

export const elderPresent = (state: GameState) =>
  state.elder.home !== 'deceased' && (!!state.elder.visit || elderLodges(state) || state.hours < state.elder.adviceUntil)
export const elderLodges = (state: GameState) => state.elder.home === 'resident' || state.elder.home === 'winter'

export function availableElderVisit(state: GameState): ElderVisit | undefined {
  const elder = state.elder
  const year = settlementYear(state.hours)
  if (elder.home === 'deceased') return
  if (!elder.introduced && state.hours >= arrival) return 'intro'
  if (!elder.introduced) return
  if (year >= 2 && !elder.endorsed) return 'endorse'
  if (year >= 4 && elder.decisionYear < year && ['alone', 'distance'].includes(elder.home)) return 'request'
  if (year !== 1) return
  if (!elder.coldAdvice && ['Осінь','Зима'].includes(seasonAt(state.hours))) return 'cold'
  if (!elder.helped && (state.stock.salt === 0 || foodCount(state.stock) + state.stock.flour <= 2)) return 'help'
  if (!elder.rainAdvice && ['rain', 'storm'].includes(weatherAt(state.hours + 9))) return 'rain'
}

export function updateElder(state: GameState, notify: (message: string) => void) {
  const elder = state.elder
  if (elder.home === 'winter' && state.hours >= elder.staysUntil) {
    elder.home = 'distance'
    writeChronicle(state, 'Коли скресла крига, Старий подякував за теплу зиму й рушив до своєї хати.')
    notify('Дід повернувся до своєї хати. Навідуватиметься до вас.')
  }
  if (elder.rememberAt && state.hours >= elder.rememberAt) {
    delete elder.rememberAt
    if (elder.home === 'resident' || elder.home === 'winter') {
      state.stock.herbs += 3
      writeChronicle(state, 'За ці місяці Старий висушив три в’язки зілля. Тепер над піччю пахне чебрецем.')
    } else if (elder.home === 'distance') {
      state.honor++
      writeChronicle(state, 'На сході громади Старий згадав, як ми носили йому гостинці. Сусіди схвально закивали.')
    } else if (elder.home === 'declined') {
      changeMood(state, -2)
      writeChronicle(state, 'Досі бачу, як Старий спускається з гори. Чом я тоді не гукнув навздогін?')
    }
  }
  if (elderLodges(state)) {
    const taught = state.family.children.filter(child => state.hours - child.bornAt >= 2 * 365 * 24).length
    if (taught > elder.taughtChildren) {
      changeMood(state, 5 * (taught - elder.taughtChildren))
      state.honor += taught - elder.taughtChildren
      elder.taughtChildren = taught
      writeChronicle(state, 'Дід передав дітям знання про гірські стежки й трави.')
      notify('Дід навчив дітей розпізнавати гірські стежки й трави.')
    }
  }
  if (elder.home === 'resident' && state.hours >= elder.farewellAt) {
    elder.home = 'deceased'
    delete elder.visit
    queueEvent(state, 'memorial', 'elder')
    writeChronicle(state, 'Дід відійшов у колі родини.')
    notify('Дід тихо відійшов у колі родини. У календарі з’явилися поминки.')
  }
  // Re-evaluate seasonal advice so an old warning cannot block the next visit.
  if (elder.visit && ['rain', 'cold', 'help'].includes(elder.visit) && elder.visit !== availableElderVisit(state)) delete elder.visit
  if (!elder.visit) {
    const visit = availableElderVisit(state)
    if (visit) elder.visit = visit
  }
}

export function debugElderVisit(state: GameState) {
  if (state.elder.home === 'deceased') return false
  state.elder.visit ??= availableElderVisit(state) ?? (state.elder.introduced ? 'rain' : 'intro')
  return true
}

const warmHouse = (state: GameState) =>
  hasInterior(state.plots.cabin.stage) && state.stoveHours > 0
const winterStores = { wood: 3, flour: 2 }

export function elderCard(state: GameState, compromise = false): { text: string; choices: { id: string; label: string; disabled?: boolean; hint?: string }[] } {
  const { visit, helped, home, taughtChildren } = state.elder
  const house = hasInterior(state.plots.cabin.stage)
  const winter = seasonAt(state.hours) === 'Зима'
  const family = state.family.spouse ? 'Удвох і люта зима коротша. ' : ''
  const hearth = house ? state.stoveHours ? 'у теплій хаті' : 'при печі' : 'біля ватри'
  const cattle = grazingStock(state) > 0
  const sheltered = state.buildings.woodshed ? 'Під дровітнею сухо, буде чим грітися.' : 'Склади дерево під накриття.'
  switch (visit) {
    case 'intro': return { text: state.camp === 'tent' && !house && state.plots.cabin.stage === 'empty' && !state.family.spouse && !winter ? '«Здоров будь, вояче! Пізнаєш поляну, про яку я казав дорогою з села? Чуєш, як шумить потічок? Вода тут близько, а від вітру заступають смереки.\n\nДо вечора постав курінь. Зрубай одну смереку — вистачить і на каркас, і на покрівлю. Ще й до ватри буде що підкласти».' : '«От і зустрілися знову! ' + family + 'Посидьмо ' + hearth + '. Добрий сусід ближчий за далеку рідню».',
      choices: [{ id: 'listen', label: 'Подякувати за пораду' }] }
    case 'rain': return { text: '«Хмара за Чорногорою важка. ' + (state.buildings.komora ? 'Добре, що мішки в коморі.' : 'Сховай борошно, поки сухо.') + (house ? ' Перечекаймо при печі».' : ' Злива й добру ватру загасить».'),
      choices: [{ id: 'listen', label: 'Запам’ятати пораду про зливу' }] }
    case 'cold': return { text: '«' + family + (winter ? 'Замело вже стежки. ' : 'Засніжить, і стежок не стане. ') + sheltered + (cattle ? ' А сіно в яслах перевір до ночі».' : ' Бо на самих жаринах до ранку не перебудеш».'),
      choices: [{ id: 'listen', label: 'Підготуватися до холодів' }] }
    case 'help': return { text: '«Ці гори й мене колись випробували. Маю трохи солі й борошна. Що тобі потрібніше?»',
      choices: [{ id: 'salt', label: 'Узяти сіль +2', disabled: helped },
        { id: 'flour', label: 'Узяти борошно +3', disabled: helped }, { id: 'listen', label: 'Подякувати й відмовитись' }] }
    case 'endorse': return { text: '«Я поручився за тебе перед ґаздами. Тепер на ярмарку тебе знають, а на толоці знайдеться місце й тобі».',
      choices: [{ id: 'listen', label: 'Познайомитися з громадою — відкрити ярмарок і толоку' }] }
    case 'request': return compromise ? { text: '«Можу перебути у вас до весни. А якщо місця нема, й гостинець до моєї хати буде розрадою».',
      choices: [
        { id: 'winter', label: 'Прихистити до весни (дерево −3, борошно −2, честь +3, настрій +5)',
          disabled: !hasInterior(state.plots.cabin.stage) || !has(state.stock, winterStores),
          hint: 'Потрібні готова хата й запас дерева та борошна.' },
        { id: 'distance', label: 'Занести гостинець (їжа −1, честь +1, настрій +2)', disabled: !foodCount(state.stock) },
      ] } : { text: '«Руки вже не ті. У моїй хатині холодно. Чи приймеш мене до себе?»',
      choices: [
        { id: 'accept', label: 'Запросити жити разом (честь +6, настрій +10)', disabled: !warmHouse(state),
          hint: 'Потрібна готова хата з розпаленою піччю.' },
        { id: 'compromise', label: 'Порадитися, як іще допомогти' },
        { id: 'decline', label: 'Відмовити (честь −5, настрій −4)' },
      ] }
  }
  if (state.hours < state.elder.adviceUntil) return {
    text: '«' + (state.buildings.well ? 'Вода з твоєї криниці добра.' : 'По воду йди праворуч, до потічка.') + ' На відро води візьми дві мірки борошна — вийде кулеші на два рази. А як промокнеш, завари собі чаю. Зілля знайдеш під кущами афин».',
    choices: [],
  }
  return { text: home === 'winter' ? '«Дякую, що дав місце біля печі. Як стежки відтануть, піду до своєї хати».'
    : taughtChildren && state.family.children.length ? '«Діти вже знають, як вернутися додому в тумані. Скоро я навчу їх і коляд».'
    : '«Люблю оцю пору, коли можна сісти при вікні й послухати потічок».', choices: [] }
}

export function answerElder(state: GameState, id: string) {
  const elder = state.elder
  const option = elderCard(state, id === 'winter' || id === 'distance').choices.find(choice => choice.id === id)
  if (id === 'compromise') return false
  if (!elder.visit || !option || option.disabled) return false
  const visit = elder.visit
  switch (visit) {
    case 'intro':
      elder.introduced = true
      elder.adviceUntil = state.hours + 6
      state.honor++
      break
    case 'rain': elder.rainAdvice = true; break
    case 'cold': elder.coldAdvice = true; break
    case 'help':
      if (id === 'salt') state.stock.salt += 2
      if (id === 'flour') state.stock.flour += 3
      elder.helped = true
      break
    case 'endorse':
      elder.endorsed = true
      state.honor += 2
      queueEvent(state, 'boundary1', 'saga')
      break
    case 'request':
      elder.decisionYear = settlementYear(state.hours)
      elder.rememberAt = state.hours + 90 * 24
      switch (id) {
        case 'accept':
          elder.home = 'resident'
          elder.farewellAt = state.hours + 2 * 365 * 24
          state.honor += 6
          changeMood(state, 10)
          break
        case 'winter':
          elder.home = 'winter'
          elder.staysUntil = dateHours(calendarYear(state.hours), 3, 1)
          if (elder.staysUntil <= state.hours) elder.staysUntil = dateHours(calendarYear(state.hours) + 1, 3, 1)
          transfer(state.stock, winterStores, -1)
          state.honor += 3
          changeMood(state, 5)
          break
        case 'distance':
          elder.home = 'distance'
          // Use the same foods as the hero's normal meal.
          for (const key of edibleGoods) {
            if (state.stock[key] > 0) { state.stock[key]--; reconcileMeals(state); break }
          }
          state.honor++
          changeMood(state, 2)
          break
        case 'decline':
          elder.home = 'declined'
          state.honor = Math.max(-100, state.honor - 5)
          changeMood(state, -4)
          break
      }
      break
  }
  const titles: Record<ElderVisit, string> = {
    intro: 'Дід навідався до нас і поділився першою наукою', rain: 'Дід угледів зливу раніше, ніж потемніло небо', cold: 'Досі чую, як Дід велів берегти сухе дерево',
    help: 'Дідова допомога', endorse: 'Дід поручився перед громадою', request: 'Дід попросив прихистку',
  }
  const memory: Record<string,string> = {
    accept: 'Ми посунули лаву до печі. Віднині Старий житиме з нами під одним дахом.',
    winter: 'До весняної відлиги місце біля нашої печі належить Старому.',
    distance: 'Стежкою до Старого понесли гостинець. Він обіцяв навідатися через рік.',
    decline: 'Старий пішов сам. На повороті ще раз озирнувся.',
  }
  state.community.lastStoryAt = state.hours
  writeChronicle(state, memory[id] ?? titles[visit] + '.')
  delete elder.visit
  return true
}
