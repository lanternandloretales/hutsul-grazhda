import { monthDay, seasonAt, type Season } from './calendar'

export const weatherNames = { clear: 'Ясно', rain: 'Дощ', storm: 'Гроза', snow: 'Сніг', fog: 'Туман', wind: 'Вітер' }
export type Weather = keyof typeof weatherNames

const cycle: Weather[] = ['clear', 'clear', 'clear', 'fog', 'clear', 'rain', 'rain', 'clear', 'fog', 'clear', 'rain']

// Replace selected rain fronts. The calendar, forecast and restored saves use the
// same seed. Reserve the following slot for clearing, even for an eight-hour storm.
function front(period: number) {
  const slot = period % cycle.length
  if (slot !== 5 && slot !== 10) return
  const start = period * 8
  const date = monthDay(start)
  const month = date.getUTCMonth() + 1
  const seed = Math.imul(period ^ 1841, 0x9e3779b1) >>> 0
  const roll = (seed >>> 16) / 65536
  const chance = month === 9 && date.getUTCDate() <= 10 ? .08
    : month === 5 ? .27 : month >= 6 && month <= 8 ? .46 : 0
  if (roll >= chance) return
  const duration = 3 + (seed & 0xffff) % 6
  const clearing: Weather = seed & 256 ? 'clear' : 'fog'
  return { start, duration, clearing }
}

let cachedPeriod = -1
let current: ReturnType<typeof front>
function frontAt(period: number) {
  if (period !== cachedPeriod) {
    cachedPeriod = period
    current = front(period) ?? front(period - 1)
  }
  return current
}

export function stormAt(hours: number) {
  const storm = frontAt(Math.floor(hours / 8))
  return storm && hours < storm.start + storm.duration ? storm : undefined
}

export function stormProgress(hours: number) {
  const storm = stormAt(hours)
  return storm ? (hours - storm.start) / storm.duration : -1
}

export const peakStorm = (progress: number) => progress >= .18 && progress < .78
export const barrelCapacity = 12

export function weatherAt(hours: number, season: Season = seasonAt(hours)): Weather {
  const period = Math.floor(hours / 8)
  if (season !== 'Зима') {
    const storm = frontAt(period)
    if (storm) return hours < storm.start + storm.duration ? 'storm' : storm.clearing
  }
  const weather = cycle[period % cycle.length]
  if (weather === 'rain' && season === 'Зима') return 'snow'
  if (weather === 'clear' && (season === 'Осінь' || season === 'Зима') && period % 3 === 0) return 'wind'
  return weather
}

export const previewWeather = ['clear', 'rain', 'storm', 'snow', 'wind', 'fog'] as const
export const dayParts = { morning: 'Ранок', day: 'Ясний день', evening: 'Золота година', night: 'Глибока ніч' }
export const dayPartHours: Record<keyof typeof dayParts, number> = { morning: 7, day: 12, evening: 19, night: 0 }

export interface AtmospherePreview {
  season?: Season
  weather?: typeof previewWeather[number]
  time?: keyof typeof dayParts
}
