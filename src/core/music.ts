import type { Season } from './calendar'
import { random, Synth } from './synth'

export type Mood = 'morning' | 'valley' | 'hearth' | 'winter' | 'dance'
export const hutsul = [0, 2, 3, 6, 7, 9, 10] as const
export const pentatonic = [0, 2, 3, 7, 10] as const
const tonic = 146.8324 // D3
export function pitch(degree: number, scale: readonly number[] = hutsul) {
  const octave = Math.floor(degree / scale.length)
  return tonic * 2 ** (octave + scale[degree - octave * scale.length] / 12)
}

export function moodAt(season: Season, hour: number, indoors: boolean, festive: boolean): Mood {
  if (festive) return 'dance'
  if (season === 'Зима') return 'winter'
  if (season === 'Осінь' || indoors || hour >= 18 || hour < 5) return 'hearth'
  return hour < 11 ? 'morning' : 'valley'
}

// Four open, irregularly spaced arpeggios. The last one resolves on D.
const patterns = [[0, 4, 7], [2, 4, 0], [0, 5, 4], [4, 2, 0]]
export function phrase(mood: Mood, motif: number, variation: number) {
  const morning = mood === 'morning'
  const scale = morning ? pentatonic : hutsul
  const degrees = patterns[(motif + variation) % patterns.length]
  const offsets = [0, .68, 2.16]
  return degrees.slice(0, mood === 'winter' ? 2 : 3).map((degree, i) => ({
    beat: offsets[i], strength: [1, .68, .53][i], length: 2.8,
    hz: pitch(morning ? [0, 1, 2, 2, 3, 4, 4, 5][degree] : degree, scale),
  }))
}

export function trembita(s: Synth, memorial = false) {
  const call = memorial ? [4, 2, 0] : [2, 4, 7, 4]
  call.forEach((degree, i) => {
    const hz = pitch(degree)
    const delay = i * 1.28
    for (const echo of [false, true]) {
      s.tone(s.score, hz * .996, i === call.length - 1 ? 2.9 : 1.85, echo ? .007 : .024, {
        delay: delay + (echo ? .78 : 0), attack: .48, hold: .51, end: hz,
        partials: [.12, .035], pan: echo ? .62 : -.18,
      })
    }
    s.burst(s.score, 710, 1.3, .021, { delay, attack: .38 })
  })
}

export function timing(rng = Math.random) {
  return { duration: 30 + rng() * 15, pause: 65 + rng() * 35 }
}

export class Score {
  private end = 0
  private resume = 0
  private next = 0
  private callAfter = 0
  private variation = 0
  private motif = 0

  call(s: Synth, memorial = false) {
    const now = s.ctx.currentTime
    if (now < this.callAfter || (this.resume && this.end - now < 8)) return
    this.callAfter = now + 180
    trembita(s, memorial)
  }

  update(s: Synth, mood: Mood) {
    const now = s.ctx.currentTime
    if (now >= this.end) {
      if (now < this.resume) return
      const { duration, pause } = timing()
      const start = now + .04
      this.end = start + duration
      this.resume = this.end + pause
      this.next = start + 1.3
      this.motif = Math.floor(random(0, patterns.length))
      this.variation = 0
      s.score.gain.cancelScheduledValues(now).setValueAtTime(0, now)
        .linearRampToValueAtTime(1, start + 5).setValueAtTime(1, this.end - 5)
        .linearRampToValueAtTime(0, this.end)
      for (const degree of [-7, -3]) s.tone(s.score, pitch(degree), duration, degree === -7 ? .021 : .012,
        { attack: 4, hold: .88, delay: .04, partials: [.24, .055] })
    }
    if (now + .35 < this.next) return
    const start = Math.max(now + .04, this.next)
    for (const note of phrase(mood, this.motif, this.variation++)) {
      const at = start + note.beat + random(-.035, .08)
      const duration = Math.min(this.end - at, note.length)
      if (duration < .4) break
      s.pluck(note.hz, duration, note.strength * random(.105,.14), at - now, random(-.28, .28))
    }
    this.next = start + random(6.1, 9.4)
  }
}
