export const weatherNames = { clear: 'Ясно', rain: 'Дощ', fog: 'Туман' }
export type Weather = keyof typeof weatherNames

export function weatherAt(hours: number): Weather {
  const period = Math.floor(hours / 8)
  const cycle: Weather[] = ['clear', 'clear', 'clear', 'fog', 'clear', 'rain', 'rain', 'clear', 'fog', 'clear', 'rain']
  return cycle[period % cycle.length]
}
