const plurals = new Intl.PluralRules('uk')
const forms = {
  tree: ['дерево', 'дерева', 'дерев'],
  coin: ['крейцар', 'крейцари', 'крейцарів'],
  hour: ['година', 'години', 'годин'],
  day: ['доба', 'доби', 'діб'],
  meal: ['порція', 'порції', 'порцій'],
  year: ['рік', 'роки', 'років'],
} as const
export function quantity(n: number, unit: keyof typeof forms) {
  const rule = plurals.select(n)
  return n + ' ' + forms[unit][rule === 'one' ? 0 : rule === 'few' ? 1 : 2]
}
export function durationText(hours: number) {
  const minutes = Math.round(hours * 60)
  const whole = Math.floor(minutes / 60)
  return [whole ? whole + ' год' : '', minutes % 60 || !whole ? minutes % 60 + ' хв' : ''].filter(Boolean).join(' ')
}
export const signed = (n: number) => (n < 0 ? '−' : '+') + Math.abs(Math.round(n))
