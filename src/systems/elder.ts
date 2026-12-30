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
  if (!elder.coldAdvice && (seasonAt(state.hours) === 'Осінь' || seasonAt(state.hours + 168) === 'Зима')) return 'cold'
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
      writeChronicle(state, 'За вечерею згадали, як Старий пішов від нашого порога. За столом надовго стихли голоси.')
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
  switch (visit) {
    case 'intro': return { text: '«Здоров будь, вояче! А пам’ятаєш, як ми з тобою стрілися дорогою з села? От і та вільна поляна, про яку я тобі казав. Тут, на Верховині, високо над селом, ні панщина, ні податки не дістануть. Добре місце почати життя по службі.\n\nДо вечірнього холоду нарубай дров і колод. Ватру бережи. З двох колод постав каркас навколо намету, на покриття відклади дві одиниці дров, а там і за зруб візьмемося».',
      choices: [{ id: 'listen', label: 'Подякувати за пораду' }] }
    case 'rain': return { text: '«Хмара за Чорногорою важка. До зливи підтягни розтяжки й забери борошно під накриття».',
      choices: [{ id: 'listen', label: 'Запам’ятати пораду про зливу' }] }
    case 'cold': return { text: '«Засніжить, і стежок не стане. Наколи дров завчасно: вночі одних жарин замало».',
      choices: [{ id: 'listen', label: 'Підготуватися до холодів' }] }
    case 'help': return { text: '«Ці гори й мене колись випробували. Маю трохи солі й борошна. Що тобі потрібніше?»',
      choices: [{ id: 'salt', label: 'Узяти сіль · +2', disabled: helped },
        { id: 'flour', label: 'Узяти борошно · +3', disabled: helped }, { id: 'listen', label: 'Подякувати й відмовитись' }] }
    case 'endorse': return { text: '«Я поручився за тебе перед ґаздами. Тепер на ярмарку тебе знають, а на толоці знайдеться місце й тобі».',
      choices: [{ id: 'listen', label: 'Познайомитися з громадою · відкрити ярмарок і толоку' }] }
    case 'request': return compromise ? { text: '«Можу перебути у вас до весни. А якщо місця нема, й гостинець до моєї хати буде розрадою».',
      choices: [
        { id: 'winter', label: 'Дати притулок на зиму · −3 Дрова, −2 Борошно, +3 Честь, +5 настрій',
          disabled: !hasInterior(state.plots.cabin.stage) || !has(state.stock, winterStores),
          hint: 'Потрібні готова хата й запас дров та борошна.' },
        { id: 'distance', label: 'Допомагати здалеку · −1 Їжа, +1 Честь, +2 настрій', disabled: !foodCount(state.stock) },
      ] } : { text: '«Руки вже не ті. У моїй хатині холодно. Чи приймеш мене на свою ґражду?»',
      choices: [
        { id: 'accept', label: 'Прийняти до себе · +6 Честь, +10 настрій', disabled: !warmHouse(state),
          hint: 'Потрібна готова хата з розпаленою піччю.' },
        { id: 'compromise', label: 'Перезимувати в нас / допомагати здалеку' },
        { id: 'decline', label: 'Відмовити · −5 Честь, −4 настрій' },
      ] }
  }
  if (state.hours < state.elder.adviceUntil) return {
    text: '«Торкнися смереки й обери „Рубати“. З двох колод постав каркас куреня на місці намету, а на покрівлю відклади дві одиниці дров. Лишиться колода — постав її для рубання. На ній і наколеш дров. Води набери біля кладки праворуч. Звариш на вогні кулешу із двох мірок борошна та відра води. З молоком чи бринзою вийде банош».',
    choices: [],
  }
  return { text: home === 'winter' ? '«Дякую, що дав місце біля печі. Як стежки відтануть, піду до своєї хати».'
    : taughtChildren ? '«Діти вже знають, як вернутися додому в тумані. Скоро я навчу їх і коляд».'
    : '«Добре тут у вас. Як діти підростуть, покажу їм стежки й навчу наших коляд».', choices: [] }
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
            if (state.stock[key] > 0) { state.stock[key]--; break }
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
    intro: 'Знайомство з Дідом', rain: 'Дідова порада перед зливою', cold: 'Дідова порада перед зимою',
    help: 'Дідова допомога', endorse: 'Дід поручився перед громадою', request: 'Дід попросив прихистку',
  }
  const memory: Record<string,string> = {
    accept: 'Ми посунули лаву до печі. Віднині Старий житиме з нами під одним дахом.',
    winter: 'До весняної відлиги місце біля нашої печі належить Старому.',
    distance: 'Стежкою до Старого понесли гостинець. Він обіцяв навідатися через рік.',
    decline: 'Старий подався своєю стежкою. Двері за ним довго не зачиняли.',
  }
  state.community.lastStoryAt = state.hours
  writeChronicle(state, memory[id] ?? titles[visit] + '.')
  delete elder.visit
  return true
}
