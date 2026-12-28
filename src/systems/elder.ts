import { calendarYear, dateHours, seasonAt, settlementYear } from '../core/calendar'
import { writeChronicle } from '../core/chronicle'
import type { GameState } from '../core/state'
import { weatherAt } from '../core/weather'
import { edibleGoods, foodCount, has, transfer } from '../entities/inventory'
import { hasInterior } from './construction'
import { changeMood, queueEvent } from './community'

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
  farewellAt: number
  taughtChildren: number
  heirloom: boolean
}

export const startingElder = (): ElderState => ({
  introduced: false, rainAdvice: false, coldAdvice: false, helped: false, endorsed: false,
  home: 'alone', decisionYear: 0, staysUntil: 0, farewellAt: 0, taughtChildren: 0, heirloom: false,
})

export const elderPresent = (state: GameState) =>
  state.elder.home !== 'deceased' && (!!state.elder.visit || elderLodges(state))
export const elderLodges = (state: GameState) => state.elder.home === 'resident' || state.elder.home === 'winter'

export function availableElderVisit(state: GameState): ElderVisit | undefined {
  const elder = state.elder
  const year = settlementYear(state.hours)
  if (elder.home === 'deceased') return
  if (!elder.introduced && state.hours >= 32) return 'intro'
  if (!elder.introduced) return
  if (year >= 2 && !elder.endorsed) return 'endorse'
  if (year >= 4 && elder.decisionYear < year && ['alone', 'distance'].includes(elder.home)) return 'request'
  if (year !== 1) return
  if (!elder.rainAdvice && weatherAt(state.hours + 9) === 'rain') return 'rain'
  if (!elder.coldAdvice && (seasonAt(state.hours) === 'Осінь' || seasonAt(state.hours + 168) === 'Зима')) return 'cold'
  if (!elder.helped && (state.stock.salt === 0 || foodCount(state.stock) <= 2)) return 'help'
}

export function updateElder(state: GameState, notify: (message: string) => void) {
  const elder = state.elder
  if (elder.home === 'winter' && state.hours >= elder.staysUntil) {
    elder.home = 'distance'
    notify('Дід повернувся до своєї хати. Навідуватиметься до вас.')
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
  if (!elder.visit) {
    const visit = availableElderVisit(state)
    if (visit) {
      elder.visit = visit
      notify('Дід біля вогнища. Торкніться його, щоб поговорити.')
    }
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
    case 'intro': return { text: '«Я тут змалку. Поки хата не зведена, бережи вогонь і тримай запас біля намету. А як щось треба — кажи».',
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
  return { text: home === 'winter' ? '«Дякую, що дав місце біля печі. Як стежки відтануть, піду до своєї хатини».'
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
    case 'intro': elder.introduced = true; state.honor++; break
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
  writeChronicle(state, `${titles[visit]} · ${option.label}.`)
  delete elder.visit
  return true
}
