import { reconcileMeals } from './hearth'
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
  christmas: (): Card => ({ title: 'Святвечір, Різдво й Коляда', text: '«Чи дозволите заколядувати?» — озвалося над потічком. Поки гурт підіймається стежкою, ще можна приготувати гостину.', choices: [
    decision('table', 'Накрити стіл і прийняти коляду', 3, 8, { flour: 2, honey: 1, potato: 4 }, { salt: 1 }),
    decision('sing', 'Піти назустріч із колядою', 1, 3),
  ] }),
  easter: (): Card => ({ title: 'Великдень', text: 'На світанку несуть кошики до церкви. На стежці зупинилася сусідка. «Сам рушник несу», — зізналася вона, відгорнувши порожній кошик.', choices: [
    decision('basket', 'Поділитися великоднім кошиком', 3, 6, { eggs: 2, flour: 1 }, { cheese: 1 }),
    decision('greet', 'Піти на ранкову службу', 1, 3),
  ] }),
  polonyna: (): Card => ({ title: 'Полонинський хід', text: 'Ватаг збирає людей перед виходом отари. «Хто підсобить із ватрою? До вечора мусимо вийти на хребет».', choices: [
    decision('hike', 'Донести дерево до ватри', 3, 5, { wood: 2 }, { cheese: 2, wool: 1 }),
    decision('farewell', 'Провести отару до узлісся', 1, 2),
  ] }),
  kupala: (): Card => ({ title: 'Івана Купала', text: '«Не пусти за водою свого вінка!» Біля потічка сміються дівчата. Увечері зійдуться біля ватри, а старші розкажуть, які трави збирають удосвіта.', choices: [
    decision('bonfire', 'Принести зілля й дерево для ватри', 2, 7, { wood: 2, herbs: 1 }, { honey: 1 }),
    decision('wreath', 'Приєднатися до плетіння вінків', 0, 4),
  ] }),
  harvestFeast: (): Card => ({ title: 'Обжинки й осінній ярмарок', text: '«Оце й діждалися!» Останній сніп внесли до села. Сусіди збирають частування для тих, хто прийде на осінній торг.', choices: [
    decision('share', 'Дати бульбу й борошно до спільного столу', 4, 7, { potato: 3, flour: 1 }, { nails: 2, seed: 2 }),
    decision('sheaf', 'Піднести обжинковий вінок', 1, 3),
  ] }),
  wedding: (): Card => ({ title: 'Весілля', text: 'На подвір’ї вже грають музики. Кого запросимо до весільного столу?', choices: [
    decision('feast', 'Накрити стіл на все село', 4, 10, { flour: 3, honey: 2, cheese: 2, eggs: 4 }, { lizhnyk: 1 }),
    decision('home', 'Зібратися з найближчими', 1, 5),
  ] }),
  christening: (): Card => ({ title: 'Хрестини', text: 'Хресні прийшли привітати родину. Можна почастувати гостей або провести тихі хрестини в колі близьких.', choices: [
    decision('guests', 'Почастувати хресних баношем і медом', 3, 8, { banosh: 2, honey: 1 }, { linen: 1 }),
    decision('home', 'Відзначити в родинному колі', 1, 4),
  ] }),
  memorial: (): Card => ({ title: 'Поминки Діда', text: 'Біля столу лишили дідове місце. Він заповів стару бартку й просив згадати його за спільною трапезою.', choices: [
    decision('meal', 'Запросити сусідів на поминальну трапезу', 5, 7, { flour: 2, cheese: 1, honey: 1 }),
    decision('candle', 'Запалити свічку', 2, 3),
  ] }),
  boundary1: (): Card => ({ title: 'Межа й толока. Межовий камінь', text: '«Ось тут ішла межа, присягаюся!» Зі схилу зсунулася земля. Межовий камінь лежить у потоці, а двоє сусідів ніяк не пригадають, де він стояв.', choices: [
    decision('agree', 'Скликати толоку й поставити камінь разом', 4, 4, { stone: 2, flour: 1 }),
    decision('insist', 'Лишити межу як є', -2, -2),
  ] }),
  boundary2: (state: GameState): Card => {
    const helped = picked(state, 'boundary1', 'agree')
    return { title: 'Межа й толока. Міст після повені', text: helped
      ? 'Повінь знесла сільський місток нижче за течією. Першими прийшли ті двоє, з ким ви ставили межовий камінь. Дерево вже привезли, бракує тільки однієї балки.'
      : 'Повінь забрала сільський місток нижче за течією. Після суперечки за межу ґазди погодяться допомогти, якщо ви заготуєте дерево.', choices: [
      decision('rebuild', 'Полагодити місток разом', 5, 5, { wood: helped ? 1 : 4 }, { nails: 3 }),
      decision('pass', 'Дати ґаздам упоратися самим', -2, -2),
    ] }
  },
  boundary3: (state: GameState): Card => {
    const rebuilt = picked(state, 'boundary2', 'rebuild')
    return { title: 'Межа й толока. Рука громади', text: rebuilt
      ? 'На відбудованому мосту знову гуркочуть вози. Ґазди завернули до вас із гостинцем.'
      : 'Ґазди пригадують повінь і просять допомогти їм на новій толоці.', choices: [
      rebuilt ? decision('gift', 'Прийняти дари від ґаздів', 4, 7, undefined, { wood: 5, nails: 4 })
        : decision('reconcile', 'Принести інструменти й залагодити суперечку', 4, 5, { tools: 1 }, { seed: 3 }),
      decision('leave', 'Залишити межу старим ґаздам', 0, 1),
    ] }
  },
  forest1: (): Card => ({ title: 'Тіні в Чорногорі. Сліди на стежці', text: '«Тихше. Дайте жменю борошна, поки вони не близько». Молодий опришок стискає порожню торбу. З лісу долинає свист. Ще один, уже над самою стежкою.', choices: [
    decision('feed', 'Поділитися їжею', 2, 3, { flour: 2 }),
    decision('warn', 'Попередити сусідів про незнайомця', 1, -2),
  ] }),
  forest2: (state: GameState): Card => {
    const fed = picked(state, 'forest1', 'feed')
    return { title: 'Тіні в Чорногорі. Згублена отара', text: fed
      ? '«До ночі їх не знайдемо — вовки знайдуть». Опришок передав звістку, де зупинилася загублена отара. Вівчар просить допомогти повернути її.'
      : 'Вівчар загубив отару в тумані. Сусіди пам’ятають вашу пересторогу й кличуть пошукати разом.', choices: [
      decision('guide', 'Провести вівчарів по горах', 4, 4, fed ? undefined : { rope: 1 }, { wool: 2, cheese: 2 }),
      decision('wait', 'Дочекатися звістки вдома', 0, 2),
    ] }
  },
  forest3: (state: GameState): Card => {
    const guided = picked(state, 'forest2', 'guide')
    return { title: 'Тіні в Чорногорі. Повернення з полонини', text: guided
      ? 'Вівчар приніс вовну й теплий ліжник. Просить показати новим пастухам стежку, якою ви вивели отару з туману.'
      : 'Знову туман на полонині. Сусіди просять поставити дороговкази, поки ще видно стежку.', choices: [
      guided ? decision('thanks', 'Прийняти дар і провести пастухів стежкою', 3, 7, undefined, { lizhnyk: 1, wool: 3 })
        : decision('markers', 'Поставити дороговкази на узліссі', 3, 4, { wood: 2 }, { mushrooms: 2 }),
      decision('leave', 'Послухати вівчаря', 1, 2),
    ] }
  },
  whisper1: (): Card => ({ title: 'Шепіт гір. Трави й молитва', text: 'Знахарка кладе на долоню три стеблини. «Не кажи, звідки зілля. Вода пам’ятає». За потоком священник кличе до джерела згадати давню обітницю.', choices: [
    decision('healer', 'Допомогти знахарці розібрати трави', 2, 5, { herbs: 1 }, { honey: 1 }),
    decision('priest', 'Піти зі священником до джерела', 3, 3, undefined, { water: 1 }),
  ] }),
  whisper2: (state: GameState): Card => {
    const healer = picked(state, 'whisper1', 'healer')
    return { title: 'Шепіт гір. Стежка до джерела', text: healer
      ? '«Тут вода пішла під землю». Знахарка зупинилася над промоїною. До джерела тепер хіба з мотузкою спустишся.'
      : 'Священник зібрав сусідів відновити підступ до джерела, де ви колись дали обітницю.', choices: [
      decision('both', 'Зібрати всіх і відновити стежку', 4, 6, healer ? { rope: 1 } : { stone: 2 }, { herbs: 2, water: 2 }),
      decision('listen', 'Послухати обох і запам’ятати обидві оповіді', 1, 3),
    ] }
  },
  whisper3: (state: GameState): Card => {
    const united = picked(state, 'whisper2', 'both')
    return { title: 'Шепіт гір. Пам’ять джерела', text: united
      ? 'До відновленого джерела прийшли і священник, і знахарка. Обидвоє принесли по кухлику, і тепер кожен дає іншому напитися першим.'
      : 'Знахарка пам’ятає, як тут лікували недужих, а священник — давню обітницю. Котру з оповідей залишити громаді?', choices: [
      decision('teach', 'Зберегти для села обидві оповіді', united ? 5 : 3, united ? 10 : 6,
        united ? undefined : { linen: 1 }, united ? { honey: 2, herbs: 3 } : undefined),
      decision('listen', 'Переповісти почуте сусідам', 1, 4),
    ] }
  },
} satisfies Record<string, (state: GameState) => Card>

export type CommunityEvent = keyof typeof cards
export const communityEvents = Object.keys(cards) as CommunityEvent[]
export const seasonalFeasts = ['christmas', 'easter', 'polonyna', 'kupala', 'harvestFeast'] as const
export type SeasonalFeast = typeof seasonalFeasts[number]
export interface EventEntry { id: CommunityEvent; key: string; expiresAt?: number }
export interface CommunityState {
  tolokaSeason?: number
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
    return { ...card, title: 'Поминки в родині', text: 'Сьогодні згадуємо, у чиїх руках було господарство до нас.' }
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
  if (state.elder.visit) invitations.push(['elder-' + state.elder.visit + '-' + state.elder.decisionYear, 'Старий хоче з вами поговорити.'])
  if (state.market.merchantUntil > state.hours) invitations.push(['merchant-' + state.market.merchantSeason, 'Мандрівний купець на подвір’ї.'])
  for (const e of c.pending) {
    if (e.key.startsWith('preview-') || (e.expiresAt ?? Infinity) <= state.hours) continue
    invitations.push([e.id + '-' + e.key, 'Календар — ' + eventTitle(state, e.id, e.key)])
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
    ...delta(option.mood, 'настрій')].join(', ')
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
  reconcileMeals(state)
  transfer(state.stock, option.reward ?? {})
  state.honor = Math.max(-100, state.honor + option.honor)
  changeMood(state, option.mood)
  decisions[id] = { key, choice: answer, at: state.hours }
  state.community.lastStoryAt = state.hours
  writeChronicle(state, key === 'saga' ? sagaMemory(state, id, answer)
    : eventTitle(state,id,key) + '. ' + (memories[id]?.[answer] ?? option.label + '.'))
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

const memories: Partial<Record<CommunityEvent, Record<string,string>>> = {
  christmas: { table:'Коляда зайшла до нас у двір. Ми поділилися медом, а гості лишили сіль.', sing:'Назустріч колядникам ми вийшли з піснею.' },
  easter: { basket:'Під сусідчин рушник ми поклали яйця й борошно. Назад вона вже йшла усміхнена.', greet:'На службу ми йшли ще вдосвіта.' },
  kupala: { bonfire:'Наша в’язка зілля пахла над спільною ватрою.', wreath:'До сутінків плели вінки коло води.' },
  polonyna: { hike:'Разом з ватагою ми несли дерево на полонину.', farewell:'Ще довго чули ми дзвіночки, хоч отара вже сховалася за лісом.' },
  harvestFeast: { share:'До спільної гостини ми принесли бульбу й борошно.', sheaf:'Обжинковий вінок несли понад головами.' },
  wedding: { feast:'На весіллі гуляло все село.', home:'За весільним столом зібралися тільки найближчі.' },
  christening: { guests:'Хресних частували баношем і медом.', home:'Хрестини справили тихо, родинним колом.' },
  memorial: { meal:'Зійшлися сусіди. За столом кожен пригадав щось своє.', candle:'Свічка на покуті горіла до ночі.' },
}

function sagaMemory(state: GameState, id: CommunityEvent, answer: string) {
  const memory: Record<string, string> = {
    boundary1: answer === 'agree' ? 'На толоці ми разом поставили межовий камінь. Відтоді й земля між нами перестала бути чужою.' : 'Межу лишили, як була. Сусіди розійшлися мовчки.',
    boundary2: answer === 'pass' ? 'Вода забрала кладку. Цього разу ґазди дали собі раду без нас.'
      : picked(state,'boundary1','agree') ? 'За давню толоку ґазди привезли дерево. До вечора ми звели місток.' : 'Довелося звезти чотири балки, та над потоком знову є дорога.',
    boundary3: answer === 'gift' ? 'Ті, з ким ми клали міст, привезли на подвір’я дерево й цвяхи.' : answer === 'reconcile' ? 'На толоку ми принесли знаряддя, а додому вернулися з насінням і миром.' : 'Віднині межу доглядатимуть старі ґазди.',
    forest1: answer === 'feed' ? 'На узліссі ми поділилися борошном з голодним опришком. На прощання він уклонився.' : 'Ми застерегли сусідів, що на стежці бачили незнайомця.',
    forest2: answer === 'wait' ? 'Туман ліг на полонину. Ми лишилися вдома й до ночі слухали, чи не озветься дзвінок отари.'
      : picked(state,'forest1','feed') ? 'Опришок пам’ятав наш хліб. За його звісткою ми вивели отару з туману.' : 'З мотузкою в руках ми провели вівчарів крізь туман до отари.',
    forest3: answer === 'thanks' ? 'Вівчар приніс вовну й ліжник, а ми повели пастухів знайомою стежкою.' : answer === 'markers' ? 'На узліссі поставили дороговкази, щоб ніхто не заблукав у млі.' : 'При ватрі до ночі слухали вівчаря.',
    whisper1: answer === 'healer' ? 'Ми перебирали зілля зі знахаркою. Ще довго долоні пахли чебрецем.' : 'Біля джерела ми разом зі священником згадали давню обітницю.',
    whisper2: answer === 'listen' ? 'Обидві оповіді про джерело ми принесли додому.'
      : picked(state,'whisper1','healer') ? 'Знахарка впізнала нас. Разом ми протягли мотузку над розмитою стежкою.' : 'Ми додержали обітниці й вимостили каменем дорогу до води.',
    whisper3: answer === 'listen' ? 'Ми переказали сусідам обидві історії.' : picked(state,'whisper2','both') ? 'Відновленою стежкою до джерела прийшли знахарка й священник. Тепер обидві оповіді житимуть разом.' : 'На полотні ми зберегли для села обидві оповіді про джерело.',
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
