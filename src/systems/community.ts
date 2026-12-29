import { calendarYear, dateHours, seasonAt, settlementYear } from '../core/calendar'
import type { GameState } from '../core/state'
import { writeChronicle } from '../core/chronicle'
import { goods, has, transfer, type Good, type Supplies } from '../entities/inventory'

interface Choice {
  id: string
  label: string
  honor: number
  mood: number
  cost?: Supplies
  reward?: Supplies
}
interface Card {
  title: string
  text: string
  choices: Choice[]
}

const decision = (id: string, label: string, honor: number, mood: number, cost?: Supplies, reward?: Supplies): Choice =>
  ({ id, label, honor, mood, cost, reward })

const cards = {
  christmas: (): Card => ({ title: 'Святвечір, Різдво й Коляда', text: 'Біля брами чути колядників. До вечері можна запросити сусідів і поділитися тим, що зберегла комора.', choices: [
    decision('table', 'Накрити стіл і прийняти коляду', 3, 8, { flour: 2, honey: 1, potato: 4 }, { salt: 1 }),
    decision('sing', 'Заспівати коляду біля порога', 1, 3),
  ] }),
  easter: (): Card => ({ title: 'Великдень', text: 'На світанку несуть кошики до церкви. Сусідська вдова просить покласти їй яйце до порожнього кошика.', choices: [
    decision('basket', 'Поділитися великоднім кошиком', 3, 6, { eggs: 2, flour: 1 }, { cheese: 1 }),
    decision('greet', 'Піти на ранкову службу', 1, 3),
  ] }),
  polonyna: (): Card => ({ title: 'Полонинський хід', text: 'Ватаг збирає людей перед виходом отари. Треба донести провізію й розпалити спільну ватру.', choices: [
    decision('hike', 'Піти з вівчарями й поділитися дровами', 3, 5, { wood: 2 }, { cheese: 2, wool: 1 }),
    decision('farewell', 'Провести отару до узлісся', 1, 2),
  ] }),
  kupala: (): Card => ({ title: 'Івана Купала', text: 'Біля потічка плетуть вінки. Увечері зійдуться біля ватри, а старші розкажуть, які трави збирають удосвіта.', choices: [
    decision('bonfire', 'Принести дрова і трави на свято', 2, 7, { wood: 2, herbs: 1 }, { honey: 1 }),
    decision('wreath', 'Приєднатися до плетіння вінків', 0, 4),
  ] }),
  harvestFeast: (): Card => ({ title: 'Обжинки й осінній ярмарок', text: 'Останній сніп внесли до села. Сусіди збирають частування для тих, хто прийде на осінній торг.', choices: [
    decision('share', 'Дати бульбу й борошно до спільного столу', 4, 7, { potato: 3, flour: 1 }, { nails: 2, seed: 2 }),
    decision('sheaf', 'Піднести обжинковий вінок', 1, 3),
  ] }),
  wedding: (): Card => ({ title: 'Весілля', text: 'Гості чекають молодих біля воріт. Родина вирішує, яким буде перше застілля в новій хаті.', choices: [
    decision('feast', 'Накрити стіл на все село', 4, 10, { flour: 3, honey: 2, cheese: 2, eggs: 4 }, { lizhnyk: 1 }),
    decision('home', 'Зібратися з найближчими', 1, 5),
  ] }),
  christening: (): Card => ({ title: 'Хрестини', text: 'Хресні прийшли привітати родину. Можна почастувати гостей або провести тихі хрестини в колі близьких.', choices: [
    decision('guests', 'Почастувати хресних баношем і медом', 3, 8, { banosh: 2, honey: 1 }, { linen: 1 }),
    decision('home', 'Відзначити в родинному колі', 1, 4),
  ] }),
  memorial: (): Card => ({ title: 'Поминки Діда', text: 'Біля столу лишили дідове місце. Він заповів стару бартку й просив згадати його за спільною трапезою.', choices: [
    decision('meal', 'Запросити сусідів на поминальну трапезу', 5, 7, { flour: 2, cheese: 1, honey: 1 }),
    decision('candle', 'Зібратися з родиною й запалити свічку', 2, 3),
  ] }),
  boundary1: (): Card => ({ title: 'Межа й Толока · Межовий камінь', text: 'Сусіди сперечаються, де давня межа. Один кличе відновити межовий камінь спільною роботою.', choices: [
    decision('agree', 'Скликати толоку й поставити камінь разом', 4, 4, { stone: 2, flour: 1 }),
    decision('insist', 'Лишити межу як є', -2, -2),
  ] }),
  boundary2: (state: GameState): Card => {
    const helped = picked(state, 'boundary1', 'agree')
    return { title: 'Межа й Толока · Міст після повені', text: helped
      ? 'Ті самі ґазди вже чекають із колодами. Після вашої толоки вони обіцяли допомогти першими.'
      : 'Повінь забрала місток. Після суперечки за межу ґазди погодяться допомогти, якщо ви принесете більше колод.', choices: [
      decision('rebuild', 'Полагодити місток разом', 5, 5, { logs: helped ? 1 : 4 }, { nails: 3 }),
      decision('pass', 'Дати ґаздам упоратися самим', -2, -2),
    ] }
  },
  boundary3: (state: GameState): Card => {
    const rebuilt = picked(state, 'boundary2', 'rebuild')
    return { title: 'Межа й Толока · Рука громади', text: rebuilt
      ? 'За відновлений міст громада принесла дари до вашої брами.'
      : 'Ґазди пригадують повінь і просять допомогти їм на новій толоці.', choices: [
      rebuilt ? decision('gift', 'Прийняти дари від ґаздів', 4, 7, undefined, { logs: 5, nails: 4 })
        : decision('reconcile', 'Принести інструменти й залагодити суперечку', 4, 5, { tools: 1 }, { seed: 3 }),
      decision('leave', 'Залишити межу старим ґаздам', 0, 1),
    ] }
  },
  forest1: (): Card => ({ title: 'Тіні в Чорногорі · Сліди на стежці', text: 'На узліссі ви зустріли голодного чоловіка з опришків. Він просить їжі й обіцяє не вести інших до вашого двору.', choices: [
    decision('feed', 'Поділитися їжею', 2, 3, { flour: 2 }),
    decision('warn', 'Попередити сусідів про незнайомця', 1, -2),
  ] }),
  forest2: (state: GameState): Card => {
    const fed = picked(state, 'forest1', 'feed')
    return { title: 'Тіні в Чорногорі · Згублена отара', text: fed
      ? 'Той чоловік передав звістку, де зупинилася загублена отара. Вівчар просить допомогти повернути її.'
      : 'Вівчар загубив отару в тумані. Сусіди пам’ятають вашу пересторогу й кличуть пошукати разом.', choices: [
      decision('guide', 'Провести вівчарів по горах', 4, 4, fed ? undefined : { rope: 1 }, { wool: 2, cheese: 2 }),
      decision('wait', 'Лишитися вдома з родиною', 0, 2),
    ] }
  },
  forest3: (state: GameState): Card => {
    const guided = picked(state, 'forest2', 'guide')
    return { title: 'Тіні в Чорногорі · Повернення з полонини', text: guided
      ? 'Вівчар приніс обіцяну частку вовни. На стежці, яку ви разом проклали, тепер ходять і діти.'
      : 'Знову туман на полонині. Сусіди просять спорядити дороговкази, поки ще видно стежку.', choices: [
      guided ? decision('thanks', 'Прийняти дар і провести дітей стежкою', 3, 7, undefined, { lizhnyk: 1, wool: 3 })
        : decision('markers', 'Поставити дороговкази на узліссі', 3, 4, { logs: 2 }, { mushrooms: 2 }),
      decision('leave', 'Пригостити вівчаря розмовою біля вогню', 1, 2),
    ] }
  },
  whisper1: (): Card => ({ title: 'Шепіт гір · Трави й молитва', text: 'Знахарка принесла трави для недужих, а священник кличе вшанувати давню обітницю біля джерела.', choices: [
    decision('healer', 'Допомогти знахарці розібрати трави', 2, 5, { herbs: 1 }, { honey: 1 }),
    decision('priest', 'Піти зі священником до джерела', 3, 3, undefined, { water: 1 }),
  ] }),
  whisper2: (state: GameState): Card => {
    const healer = picked(state, 'whisper1', 'healer')
    return { title: 'Шепіт гір · Стежка до джерела', text: healer
      ? 'Знахарка показала дітям трави на стежці, але весняна вода розмила підступ до джерела.'
      : 'Священник зібрав сусідів відновити підступ до джерела, де ви колись дали обітницю.', choices: [
      decision('both', 'Зібрати всіх і відновити стежку', 4, 6, healer ? { rope: 1 } : { stone: 2 }, { herbs: 2, water: 2 }),
      decision('listen', 'Послухати обох і переказати історію родині', 1, 3),
    ] }
  },
  whisper3: (state: GameState): Card => {
    const united = picked(state, 'whisper2', 'both')
    return { title: 'Шепіт гір · Пам’ять джерела', text: united
      ? 'До відновленого джерела прийшли і священник, і знахарка. Діти готують розповідь для громади.'
      : 'Сусіди знову сперечаються про те, чию історію слід зберегти. Діти пропонують записати їх обидві.', choices: [
      decision('teach', 'Передати дітям обидві традиції', united ? 5 : 3, united ? 10 : 6,
        united ? undefined : { linen: 1 }, united ? { honey: 2, herbs: 3 } : undefined),
      decision('listen', 'Розповісти історію біля печі', 1, 4),
    ] }
  },
} satisfies Record<string, (state: GameState) => Card>

export type CommunityEvent = keyof typeof cards
export const communityEvents = Object.keys(cards) as CommunityEvent[]
export const seasonalFeasts = ['christmas', 'easter', 'polonyna', 'kupala', 'harvestFeast'] as const
export type SeasonalFeast = typeof seasonalFeasts[number]
export interface EventEntry { id: CommunityEvent; key: string; expiresAt?: number }
export interface CommunityState {
  mood: number
  pending: EventEntry[]
  decisions: Partial<Record<CommunityEvent, { key: string; choice: string; at: number }>>
  wildlifeSeason?: number
  lastStoryAt?: number
  announced?: string[]
  previewCount: number
}

export const startingCommunity = (): CommunityState => ({ mood: 50, pending: [], decisions: {}, previewCount: 0 })
export function eventCard(state: GameState, id: CommunityEvent, key?: string) {
  const card = cards[id](state)
  if (id === 'memorial' && key?.startsWith('generation-')) {
    return { ...card, title: 'Поминки в родині', text: 'Родина збирається за столом, щоб згадати того, хто тримав господарство.' }
  }
  return card
}
export const eventTitle = (state: GameState, id: CommunityEvent, key?: string) => eventCard(state, id, key).title
const picked = (state: GameState, id: CommunityEvent, value: string) => state.community.decisions[id]?.choice === value
export const changeMood = (state: GameState, amount: number) =>
  state.community.mood = Math.max(0, Math.min(100, state.community.mood + amount))

const priority = (entry: EventEntry) => entry.id === 'memorial' ? 0 : entry.expiresAt !== undefined ? 1 : entry.key === 'saga' ? 3 : 2

export function storyDue(state: GameState) {
  const last = state.community.lastStoryAt
  return last === undefined || state.hours - last >= 30
}

// Invitations remain in the calendar even when a more urgent event takes the slot.
export function announceNext(state: GameState, notify: (text: string) => void) {
  const c = state.community
  if (!storyDue(state) || state.wildlifeEncounter || state.elder.visit === 'intro') return
  const invitations: [string,string][] = []
  if (state.elder.visit) invitations.push(['elder-' + state.elder.visit + '-' + state.elder.decisionYear, 'Старий чекає на розмову біля вогнища.'])
  if (state.market.merchantUntil > state.hours) invitations.push(['merchant-' + state.market.merchantSeason, 'Мандрівний купець на подвір’ї.'])
  for (const e of c.pending) {
    if (e.key.startsWith('preview-') || (e.expiresAt ?? Infinity) <= state.hours) continue
    invitations.push([e.id + '-' + e.key, 'Календар · ' + eventTitle(state, e.id, e.key)])
  }
  const invitation = invitations.find(([id]) => !c.announced?.includes(id))
  if (!invitation) return
  c.announced = [...(c.announced ?? []).slice(-63), invitation[0]]
  c.lastStoryAt = state.hours
  notify(invitation[1])
}

export function queueEvent(state: GameState, id: CommunityEvent, key: string, expiresAt?: number) {
  const { pending, decisions } = state.community
  if (pending.some(entry => entry.id === id && entry.key === key) || decisions[id]?.key === key) return false
  pending.push({ id, key, expiresAt })
  pending.sort((a,b) => priority(a) - priority(b))
  return true
}

export function eventOptions(state: GameState, id: CommunityEvent) {
  return eventCard(state, id).choices.map(option => ({ ...option, disabled: !!option.cost && !has(state.stock, option.cost) }))
}

export function eventEffects(option: Choice) {
  const supplies = (amount: Supplies = {}, sign: string) => Object.entries(amount).map(([key, value]) => `${sign}${value} ${goods[key as Good]}`)
  const delta = (value: number, label: string) => value ? [`${value > 0 ? '+' : '−'}${Math.abs(value)} ${label}`] : []
  return [...supplies(option.cost, '−'), ...supplies(option.reward, '+'), ...delta(option.honor, 'Честь'),
    ...delta(option.mood, 'настрій')].join(' · ')
}

export function answerEvent(state: GameState, id: CommunityEvent, key: string, answer: string) {
  const { pending, decisions } = state.community
  const index = pending.findIndex(entry => entry.id === id && entry.key === key)
  const option = eventOptions(state, id).find(choice => choice.id === answer)
  if (index < 0 || (pending[index].expiresAt ?? Infinity) <= state.hours || !option || option.disabled) return false
  if (key.startsWith('preview-')) {
    pending.splice(index, 1)
    return true
  }
  transfer(state.stock, option.cost ?? {}, -1)
  transfer(state.stock, option.reward ?? {})
  state.honor = Math.max(-100, state.honor + option.honor)
  changeMood(state, option.mood)
  decisions[id] = { key, choice: answer, at: state.hours }
  state.community.lastStoryAt = state.hours
  writeChronicle(state, key === 'saga' ? sagaMemory(state, id, answer) : eventTitle(state, id, key) + ' · ' + option.label + '.')
  pending.splice(index, 1)
  if (seasonalFeasts.some(feast => feast === id) || id === 'wedding' || id === 'christening') {
    state.family.celebrationUntil = Math.max(state.family.celebrationUntil, state.hours + 24)
  }
  if (id === 'memorial' && key === 'elder') {
    state.elder.heirloom = true
    state.furnishings.gear = 1
  }
  return true
}

function sagaMemory(state: GameState, id: CommunityEvent, answer: string) {
  const memory: Record<string, string> = {
    boundary1: answer === 'agree' ? 'На толоці ми разом поставили межовий камінь. Відтоді й земля між нами перестала бути чужою.' : 'Межу лишили, як була. Сусіди розійшлися мовчки.',
    boundary2: answer === 'pass' ? 'Вода забрала кладку. Цього разу ґазди дали собі раду без нас.'
      : picked(state,'boundary1','agree') ? 'За давню толоку ґазди віддячили колодами. До вечора ми звели місток.' : 'Довелося звезти чотири колоди, та над потоком знову є дорога.',
    boundary3: answer === 'gift' ? 'Ті, з ким ми клали міст, привезли до брами колоди й цвяхи.' : answer === 'reconcile' ? 'На толоку ми принесли знаряддя, а додому вернулися з насінням і миром.' : 'Віднині межу доглядатимуть старі ґазди.',
    forest1: answer === 'feed' ? 'На узліссі ми поділилися борошном з голодним опришком. На прощання він уклонився.' : 'Ми застерегли сусідів, що на стежці бачили незнайомця.',
    forest2: answer === 'wait' ? 'Туман ліг на полонину. Ми лишилися вдома й до ночі слухали, чи не озветься дзвінок отари.'
      : picked(state,'forest1','feed') ? 'Опришок пам’ятав наш хліб. За його звісткою ми вивели отару з туману.' : 'З мотузкою в руках ми провели вівчарів крізь туман до отари.',
    forest3: answer === 'thanks' ? 'Вівчар приніс вовну й ліжник, а ми повели дітей знайомою стежкою.' : answer === 'markers' ? 'На узліссі поставили дороговкази, щоб ніхто не заблукав у млі.' : 'При ватрі до ночі слухали вівчаря.',
    whisper1: answer === 'healer' ? 'Ми перебирали зілля зі знахаркою. Ще довго в хаті пахло полониною.' : 'Біля джерела ми разом зі священником згадали давню обітницю.',
    whisper2: answer === 'listen' ? 'Обидві оповіді про джерело ми принесли додому.'
      : picked(state,'whisper1','healer') ? 'Знахарка впізнала нас. Разом ми протягли мотузку над розмитою стежкою.' : 'Ми додержали обітниці й вимостили каменем дорогу до води.',
    whisper3: answer === 'listen' ? 'Біля печі ми переповіли дітям обидві історії.' : picked(state,'whisper2','both') ? 'Відновленою стежкою діти привели до джерела й знахарку, і священника. Тепер обидві оповіді житимуть разом.' : 'На полотні ми зберегли для дітей обидві оповіді про джерело.',
  }
  return memory[id] ?? eventTitle(state,id)
}

const sagaChapters: { id: CommunityEvent; year: number; follow?: CommunityEvent }[] = [
  { id: 'boundary1', year: 2 }, { id: 'boundary2', year: 3, follow: 'boundary1' }, { id: 'boundary3', year: 5, follow: 'boundary2' },
  { id: 'forest1', year: 1 }, { id: 'forest2', year: 3, follow: 'forest1' }, { id: 'forest3', year: 5, follow: 'forest2' },
  { id: 'whisper1', year: 2 }, { id: 'whisper2', year: 4, follow: 'whisper1' }, { id: 'whisper3', year: 5, follow: 'whisper2' },
]

const oldStyleOffset = (year: number) => Math.floor(year / 100) - Math.floor(year / 400) - 2
function easterHours(year: number) {
  const lunar = (19 * (year % 19) + 15) % 30
  const weekday = (2 * (year % 4) + 4 * (year % 7) - lunar + 34) % 7
  const date = lunar + weekday + 114
  return dateHours(year, Math.floor(date / 31), date % 31 + 1 + oldStyleOffset(year))
}

function feasts(year: number): [SeasonalFeast, number][] {
  return [
    ['christmas', dateHours(year - 1, 12, 24 + oldStyleOffset(year - 1))],
    ['easter', easterHours(year)], ['polonyna', dateHours(year, 5, 24)],
    ['kupala', dateHours(year, 6, 24 + oldStyleOffset(year))], ['harvestFeast', dateHours(year, 9, 15)],
  ]
}

export function nextFeasts(hours: number) {
  const year = calendarYear(hours)
  return [...feasts(year), ...feasts(year + 1)].filter(([, date]) => date > hours).slice(0, seasonalFeasts.length)
}

export function updateCommunity(state: GameState, _notify: (message: string) => void) {
  const { pending, decisions } = state.community
  state.community.pending = pending.filter(entry => entry.expiresAt === undefined || entry.expiresAt > state.hours)
  const year = calendarYear(state.hours)
  for (const [id, date] of feasts(year)) {
    if (state.hours >= date && state.hours < date + 168) queueEvent(state, id, String(year), date + 168)
  }
  const settlement = settlementYear(state.hours)
  for (const { id, year: firstYear, follow } of sagaChapters) {
    if (settlement < firstYear || id === 'boundary1' && !state.elder.endorsed) continue
    if (follow) {
      const previous = decisions[follow]
      if (!previous || state.hours - previous.at < 365 * 24) continue
    }
    if (id === 'forest1' && seasonAt(state.hours) !== 'Літо') continue
    queueEvent(state, id, 'saga')
  }
}

export function previewFeast(state: GameState, id: SeasonalFeast) {
  const key = `preview-${++state.community.previewCount}`
  queueEvent(state, id, key)
  return key
}

export function clearPreviews(state: GameState) {
  state.community.pending = state.community.pending.filter(event => !event.key.startsWith('preview-'))
}
