export const secondsPerDay = 300
const epoch = Date.UTC(1841, 3, 1)
const dayMs = 86_400_000
export const monthDay = (hours: number) => new Date(epoch + Math.floor(hours / 24) * dayMs)
export const calendarYear = (hours: number) => monthDay(hours).getUTCFullYear()
export function settlementYear(hours: number) {
  const date = monthDay(hours)
  return date.getUTCFullYear() - 1840 - Number(date.getUTCMonth() < 3)
}

export function dateHours(year: number, month: number, day: number) {
  return (Date.UTC(year, month - 1, day) - epoch) / dayMs * 24
}

export const seasons = ['Весна', 'Літо', 'Осінь', 'Зима'] as const
export type Season = typeof seasons[number]
export function seasonKey(hours: number) {
  const date = monthDay(hours)
  const month = date.getUTCMonth()
  const year = date.getUTCFullYear() - Number(month < 2)
  return year * 4 + (month < 2 || month === 11 ? 3 : Math.floor((month - 2) / 3))
}

export function seasonAt(hours: number): Season {
  const month = monthDay(hours).getUTCMonth()
  return month < 2 || month === 11 ? 'Зима' : month < 5 ? 'Весна' : month < 8 ? 'Літо' : 'Осінь'
}

export function porciniSeasonAt(hours: number) {
  const month = monthDay(hours).getUTCMonth()
  return month >= 4 && month <= 10
}

const holidays: Record<number, string> = {
  1225: 'Різдво', 106: 'Водохреще', 423: 'Юрія', 624: 'Івана Купала', 806: 'Спас', 1001: 'Покрова',
}

export function holidayAt(hours: number) {
  const date = monthDay(hours)
  const year = date.getUTCFullYear() - (date.getUTCMonth() < 2 ? 1 : 0)
  const offset = Math.floor(year / 100) - Math.floor(year / 400) - 2
  const oldStyle = new Date(date.getTime() - offset * dayMs)
  return holidays[(oldStyle.getUTCMonth() + 1) * 100 + oldStyle.getUTCDate()]
}

export function calendar(hours: number) {
  const date = new Date(epoch + Math.round(hours * dayMs / 24))
  const hour = date.getUTCHours()
  const minute = date.getUTCMinutes()
  return {
    day: Math.floor(hours / 24) + 1,
    hour,
    date: date.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
    season: seasonAt(hours),
    time: [hour, minute].map(value => String(value).padStart(2, '0')).join(':'),
    night: hour < 6 || hour >= 20,
  }
}
