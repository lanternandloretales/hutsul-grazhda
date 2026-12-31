export const womenNames = ['Марічка', 'Параска', 'Гафія', 'Олена', 'Ганна', 'Ксенія']
export const sonsNames = ['Дмитро', 'Степан', 'Михайло', 'Андрій']
export const childKinds = ['daughter', 'son'] as const
export type ChildKind = typeof childKinds[number]
export type FamilyEvent = 'spouse' | ChildKind
export type FamilyNames = { spouse: string; daughter: string[]; son: string[] }
export const brides = {
  polissia: { name: 'Дівчина з Полісся', greeting: 'Таки знайшлися на цьому гамірному торзі! Ходімо, покажу, яке зілля я привезла.', bonus: 'На одну порцію більше афин, трав і білих грибів за збір.' },
  steppe: { name: 'Дівчина зі степу', greeting: 'А я вже й коней напоїла, і за сіно вторгувала. Ходімо подивимось, що везуть із гір.', bonus: 'На крейцар більше за продаж і на порцію більше сіна та молока.' },
  carpathian: { name: 'Дівчина з Карпат', greeting: 'Придивіться до цього ліжника. Бачите синю смугу? То наш потічок. Сама виткала.', bonus: 'Додатковий ліжник і +1 до Честі за кожне ткання.' },
} as const
export type BrideId = keyof typeof brides

export function isBride(id: string): id is BrideId {
  return Object.hasOwn(brides, id)
}

export interface Family {
  preferred: FamilyNames
  spouse?: string
  spouseType?: BrideId
  courtship?: BrideId
  celebrationUntil: number
  children: { name: string; kind: ChildKind; bornAt: number }[]
}

export function randomName(names: readonly string[], exclude: readonly string[] = []) {
  const available = names.filter(name => !exclude.includes(name))
  const pool = available.length ? available : names
  return pool[Math.floor(Math.random() * pool.length)]
}

export function suggestedName(family: Family, event: FamilyEvent) {
  if (event === 'spouse') return family.preferred.spouse || randomName(womenNames)
  const index = family.children.filter(child => child.kind === event).length
  const taken = family.children.map(child => child.name)
  if (family.spouse) taken.push(family.spouse)
  return family.preferred[event][index] || randomName(event === 'daughter' ? womenNames : sonsNames, taken)
}
