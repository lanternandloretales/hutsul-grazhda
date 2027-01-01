import type { GameState } from './state'

export const chapters = {
  roof:['Перша власна колиба', 'hut_stage_4'],
  winter:['Перша зима позаду', 'hero_winter_portrait'],
  wedding:['Весілля', 'hero_festive_portrait'],
  child:['Первісток', 'cradle'],
  room:['Добротна світлиця', 'interior_shell_lvl2'],
  fortress:['Гуцульська ґражда', 'grazhda_fortress'],
} as const
export type Chapter = keyof typeof chapters
export interface ChronicleEntry { at: number; text: string; chapter?: Chapter }
export const chronicleLimit = 2000

export function writeChronicle(state: GameState, text: string, at = state.hours, chapter?: Chapter) {
  const journal = state.chronicle
  if (chapter && journal.some(e => e.chapter === chapter)) chapter = undefined
  journal.push(chapter ? { at, text, chapter } : { at, text })
  // Keep the founding entry when pruning a long-running dynasty's journal.
  if (journal.length > chronicleLimit) journal.splice(journal.findIndex((e,i) => i > 0 && !e.chapter), 1)
}
