import { seasonAt, type Season } from './calendar'

export const weatherNames = { clear: 'Ясно', rain: 'Дощ', snow: 'Сніг', fog: 'Туман', wind: 'Вітер' }
export type Weather = keyof typeof weatherNames

const cycle: Weather[] = ['clear', 'clear', 'clear', 'fog', 'clear', 'rain', 'rain', 'clear', 'fog', 'clear', 'rain']

export function weatherAt(hours: number, season: Season = seasonAt(hours)): Weather {
  const period = Math.floor(hours / 8)
  const weather = cycle[period % cycle.length]
  if (weather === 'rain' && season === 'Зима') return 'snow'
  if (weather === 'clear' && (season === 'Осінь' || season === 'Зима') && period % 3 === 0) return 'wind'
  return weather
}

export const previewWeather = ['clear', 'rain', 'snow', 'wind', 'fog'] as const
export const dayParts = { morning: 'Ранок', day: 'Ясний день', evening: 'Золота година', night: 'Глибока ніч' }
export const dayPartHours: Record<keyof typeof dayParts, number> = { morning: 7, day: 12, evening: 19, night: 0 }

export interface AtmospherePreview {
  season?: Season
  weather?: typeof previewWeather[number]
  time?: keyof typeof dayParts
}
