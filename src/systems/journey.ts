import { seasonAt } from '../core/calendar'
import type { GameState } from '../core/state'
import { weatherAt } from '../core/weather'

export const onTrail = (target:string) => target === 'meadow' || target === 'forest'

export function travelKit(s: GameState) {
  const horse = s.livestock.buyHorse !== undefined
  const cart = !!s.buildings.cart
  return { horse, cart, duration: 1 - (horse ? .25 : 0) - (cart ? .125 : 0), load: 1 + Number(horse) + Number(cart)*2 }
}

export function road(s: GameState) {
  const season = {
    Весна:'Між латками снігу дзвенять струмки.', Літо:'Понад стежкою пахне суницями.',
    Осінь:'Під ногами шарудить букове листя.', Зима:'Сніг порипує аж до перевалу.',
  }[seasonAt(s.hours)]
  const sky = {
    clear:'Видно кожну складку Чорногори.', rain:'Краплі б’ють по крисах капелюха.',
    wind:'Вітер гне траву до землі.', storm:'Грім котиться ущелиною.',
    fog:'За поворотом стежка губиться в молоці.', snow:'Хурделиця замітає слід.',
  }[weatherAt(s.hours)]
  return season + ' ' + sky
}
