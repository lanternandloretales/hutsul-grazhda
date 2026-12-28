import type { GameState } from './state'

export interface ChronicleEntry { at: number; text: string }
export const chronicleLimit = 2000

export function writeChronicle(state: GameState, text: string, at = state.hours) {
  const journal = state.chronicle
  journal.push({ at, text })
  // Keep the founding entry when pruning a long-running dynasty's journal.
  if (journal.length > chronicleLimit) journal.splice(1, 1)
}
