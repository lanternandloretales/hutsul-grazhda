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

const tempos = { morning: 78, valley: 84, hearth: 72, winter: 62, dance: 132 }
const beats = (mood: Mood) => mood === 'dance' ? 2 : 4
type Voice = 'flute' | 'strings' | 'bass' | 'harp'
interface Note { voice: Voice; beat: number; hz: number; length: number; strength: number }

// Each cell is a contour in scale degrees. Keep a recognisable question and answer
// across four bars, lifting the middle section before returning to the tonic.
const contours = [
  [0, 2, 1, 0, 1, 2, 4, 3, 2, 1, 2, 0],
  [2, 1, 0, 2, 3, 4, 5, 4, 2, 3, 1, 0],
  [4, 2, 3, 4, 5, 4, 3, 2, 1, 2, 1, 0],
]
export function phrase(mood: Mood, motif: number, variation: number, cadence = false): Note[] {
  const scale = mood === 'morning' ? pentatonic : hutsul
  const fifth = scale.indexOf(7)
  const dance = mood === 'dance'
  const quiet = mood === 'hearth' || mood === 'winter'
  const count = beats(mood)
  const theme = contours[motif % contours.length]
  const notes: Note[] = []
  const add = (voice: Voice, beat: number, degree: number, length: number, strength: number) =>
    notes.push({ voice, beat, hz: pitch(degree, scale), length, strength })
  for (let bar = 0; bar < 4; bar++) {
    const start = bar * count
    const closing = cadence && bar === 3
    const lift = variation === 2 && bar < 3 ? 2 : 0
    const [a, b, c] = theme.slice(bar * 3, bar * 3 + 3)
    const lead = closing ? [0] : dance ? [a, b, c, bar === 3 ? 0 : b] : [a, b, c]
    const support = [0, fifth, scale.length, fifth + scale.length]
    for (let i = 0; i < (closing ? 1 : 4); i++) {
      if (mood === 'winter' && i % 2) continue
      const degree = support[(i + (bar % 2 && !closing ? 1 : 0)) % 4]
      add('strings', start + i * count / 4, degree, dance ? 1.6 : 2.1, i === 0 ? .82 : .48)
    }
    if (!dance && !(bar % 2)) {
      add('bass', start, -scale.length, 7.9, .78)
      add('bass', start, fifth - scale.length, 7.9, .45)
    }
    if (variation === 2 && bar === 1 && !quiet) add('harp', start + count * .75, 0, .65, .5)
    const rhythm = dance ? [0, .5, 1, 1.5] : variation === 1 ? [0, 1.5, 2] : [0, 1, 2.5]
    const voice = quiet && (variation !== 2 || bar % 2 === 1) ? 'strings' : 'flute'
    lead.forEach((degree, i) => {
      if (mood === 'winter' && i === 1) return
      const pos = start + rhythm[i]
      const note = degree + scale.length + lift
      const length = closing ? count * .85 : (rhythm[i + 1] ?? count - (bar % 2 ? .38 : .08)) - rhythm[i]
      if (voice === 'flute' && i === 1 && (dance || bar % 2 === 0))
        add('flute', pos - .115, note - 1, .11, .43)
      add(voice, pos, note, voice === 'strings' ? length + .85 : length, i ? .77 : 1)
    })
  }
  return notes.sort((a, b) => a.beat - b.beat)
}

function perform(s: Synth, note: Note, delay: number, duration: number, level: number) {
  const { voice, hz } = note
  const bus = s.music
  const volume = level * note.strength
  if (voice === 'flute') {
    s.tone(bus, hz, duration, .083 * volume, {
      partials: [.17, .084], attack: .045, hold: .72, vibrato: true, pan: -.15, delay,
    })
    s.burst(bus, 1650, Math.min(duration, .19), .17 * volume, { delay, attack: .021, pan: -.15 })
  } else if (voice === 'strings') {
    for (const cents of [-3.5, 3.5]) {
      s.tone(bus, hz * 2 ** (cents / 1200), duration, .054 * volume, {
        delay, partials: [.43, .19, .08, .038], attack: .004, pan: cents < 0 ? -.13 : .36,
      })
    }
    s.burst(bus, 890, .06, .24 * volume, { delay, pan: .18 })
  } else if (voice === 'bass') {
    s.tone(bus, hz, duration, .064 * volume, { partials: [.33, .12], attack: .52, hold: .77, delay })
  } else {
    s.tone(bus, hz, duration, .076 * volume, { delay, partials: [.2, .12, .4, .63, .24], end: hz * 1.09 })
    s.tone(bus, hz * 6, duration, .024 * volume, { delay, end: hz * 3 })
  }
}

export function trembita(s: Synth, memorial = false) {
  const call = memorial ? [4, 3, 2] : [3, 4, 6]
  call.forEach((harmonic, i) => {
    const hz = tonic * harmonic / 2
    const delay = i * .94
    for (const echo of [false, true]) {
      s.tone(s.music, hz * .99, i === 2 ? 2.65 : 1.12, echo ? .026 : .095, {
        delay: delay + (echo ? .48 : 0), attack: .17, hold: .58, end: hz * 1.005,
        partials: echo ? [.4, .14] : [.62, .4, .23, .1, .06], pan: echo ? .58 : -.23,
      })
    }
  })
}

export function timing(rng = Math.random) {
  return { duration: 55 + rng() * 30, pause: 35 + rng() * 20 }
}

export class Score {
  private start = 0
  private end = 0
  private resume = 0
  private nextBar = 0
  private bar = 0
  private motif = 0

  update(s: Synth, mood: Mood) {
    const now = s.ctx.currentTime
    if (now >= this.end) {
      if (now < this.resume) return
      const { duration, pause } = timing()
      this.start = this.nextBar = now + .04
      this.end = this.start + duration
      this.resume = this.end + pause
      this.bar = 0
      this.motif = Math.floor(random(0, contours.length))
    }
    // Use the audio clock, scheduling only one bar ahead. Drop missed time after a long frame.
    if (this.nextBar > now + .3 || this.nextBar >= this.end) return
    const start = Math.max(this.nextBar, now)
    const beat = 60 / tempos[mood]
    const count = beats(mood)
    const variation = [0, 1, 2, 0][Math.floor(this.bar / 4) % 4]
    const closing = this.end - start <= count * beat * 1.25
    const offset = (closing ? 3 : this.bar % 4) * count
    const notes = phrase(mood, this.motif + (variation === 2 ? 1 : 0), variation, closing)
    for (const note of notes) {
      if (note.beat < offset || note.beat >= offset + count) continue
      const at = start + (note.beat - offset) * beat + random(0, .012)
      const length = Math.min(note.length * beat, this.end - at)
      if (length < .035) continue
      const fade = Math.min(1, .08 + (at - this.start) / 5, (this.end - at) / 7)
      const level = fade * (mood === 'winter' ? .58 : 1) * random(.87, 1)
      perform(s, note, at - now, length, level)
    }
    this.nextBar = closing ? this.end : start + count * beat
    this.bar++
  }
}
