import { catActivity } from '../systems/animals'
import { distance, fire, riverX, type Point } from '../world/map'
import type { Season } from './calendar'
import type { GameState } from './state'
import { random, smooth, Synth } from './synth'
import type { Weather } from './weather'
import type { Storm } from './storm'

export function streamLevel(camera: Point, winter: boolean) {
  const bank = riverX(camera.y)
  return (winter ? .066 : .29) / (1 + Math.max(0, bank - camera.x) * .092)
}

type Cue = 'drop' | 'roof' | 'stream' | 'fire' | 'cat' | 'birds' | 'cricket' | 'bell' | 'bark'

const rolls = [78, 54, 103, 65, 47]

// Queue the entire roll on the audio clock. The live walls bus also filters
// already scheduled voices if the player steps through the door during a delay.
export function queueThunder(s: Synth, storm: Storm, indoors: boolean) {
  const delay = indoors ? random(1, 3) : storm.close ? random(.6, 1.5) : random(2.2, 4.2)
  storm.thunderDelay = delay
  const pan = storm.origin * 2 - 1
  if (storm.close && !indoors) {
    s.burst(s.outside, 1260, .19, .96, { attack: .002, delay, pan })
    s.burst(s.outside, 275, .68, .92, { attack: .009, delay: delay + .024, pan })
  }
  const volume = storm.remote ? .21 : storm.close ? .85 : .54
  for (let i = 0; i < rolls.length; i++) {
    s.burst(s.outside, rolls[i], 4.2 + i * .23, volume / (1 + i * .38), {
      q: 1.55, attack: storm.close && !indoors ? .065 : .39, hold: .21,
      delay: delay + i * .47, pan: pan * (1 - i * .42),
    })
  }
}

export class Ambience {
  private s: Synth
  private wind: ReturnType<Synth['bed']>
  private rain: ReturnType<Synth['bed']>
  private stream: ReturnType<Synth['bed']>
  private next: Partial<Record<Cue, number>> = {}
  private nextMix = 0
  private roosterDay = -1
  private alert = false

  constructor(s: Synth) {
    this.s = s
    this.wind = s.bed(210, .68, 1300, .73)
    this.rain = s.bed(750, .6, 2200, 1.07)
    this.stream = s.bed(640, .86, 1700, .92)
  }

  reset() {
    this.next = {}
    this.nextMix = 0
    this.alert = false
    this.roosterDay = -1
    const now = this.s.ctx.currentTime
    for (const bed of [this.wind, this.rain, this.stream]) bed.level.cancelScheduledValues(now).setValueAtTime(0, now)
  }

  private due(key: Cue, min: number, max: number) {
    const now = this.s.ctx.currentTime
    if (now < (this.next[key] ?? 0)) return false
    this.next[key] = now + random(min, max)
    return true
  }

  update(state: GameState, indoors: boolean, weather: Weather, hour: number, season: Season, camera: Point, storm?: Storm) {
    const s = this.s
    const now = s.ctx.currentTime
    const winter = season === 'Зима'
    const summer = season === 'Літо'
    const dawn = hour >= 5 && hour < 9
    const squall = weather === 'wind' || weather === 'snow'
    const stormRain = storm ? storm.rain * (.76 + storm.gust * .45) : 0
    const rain = weather === 'rain' ? .66 + .23 * Math.sin(now * .19) + .1 * Math.sin(now * .49) : stormRain
    const water = streamLevel(camera, winter) * (1 + stormRain * .65)
    if (now >= this.nextMix) {
      this.nextMix = now + .22
      const gust = .67 + .23 * Math.sin(now * .73) + .1 * Math.sin(now * .31)
      const wind = storm?.wind ?? 0
      const calm = 1 - .85 * (storm?.haze ?? 0)
      smooth(this.wind.level, (squall ? .23 : winter ? .014 : season === 'Осінь' ? .145 : .065) * gust * calm + wind * .31, now, .38)
      smooth(this.wind.frequency, (season === 'Осінь' ? 480 : 145) + (squall ? 325 : 135) * gust + wind * 190, now, .36)
      smooth(this.stream.level, water, now, .42)
      smooth(this.stream.frequency, winter ? 270 : 690 + 175 * Math.sin(now * 2.2) + random(-70, 70), now)
      smooth(this.rain.level, rain * .35 + stormRain * .14, now, .4)
      smooth(this.rain.frequency, 590 + rain * 300, now, .35)
    }
    if (!state.settings.ambienceVolume) return
    if (storm?.strike) queueThunder(s, storm, indoors)
    if (rain > .08 && this.due('drop', .042 / rain, .17 / rain)) {
      const pan = random(-.78, .78)
      const hz = Math.random() < .4 ? random(365, 625) : random(840, 1520)
      s.burst(s.outside, hz, .093, random(.085, .19), { q: 2, pan })
      s.tone(s.outside, hz, random(.045, .105), random(.006, .017), { pan, end: hz * .78, attack: .003 })
    }
    if (indoors && stormRain > .05 && this.due('roof', .046, .15)) {
      const pan = random(-.68, .68)
      s.burst(s.inside, random(380, 690), .106, random(.045, .16) * stormRain, { pan, q: 1.7 })
      s.tone(s.inside, random(215, 325), .069, .009 * stormRain, { pan, attack: .004 })
    }
    if (!winter && this.due('stream', .27, 1.16)) {
      const hz = random(380, 780)
      s.tone(s.outside, hz, .16, water * .079, { end: hz * 1.53, pan: .48, attack: .022 })
    }
    const heat = indoors ? Number(state.stoveHours > 0)
      : state.fireHours > 0 && !state.fireRemoved ? Math.max(0, 1 - distance(state.hero.position, fire) / 14) : 0
    if (heat && this.due('fire', .13, .78)) {
      const bus = indoors ? s.inside : s.outside
      const pan = random(-.35, .35)
      s.burst(bus, random(330, 640), .17, .32 * heat, { pan })
      s.burst(bus, random(850, 1800), .048, .26 * heat, { pan, delay: .029, attack: .002 })
    }
    if (indoors && heat && catActivity(state, hour, winter, weather === 'storm') === 'cat_sleep' && this.due('cat', 4, 8)) {
      // A low pulse train with audible upper harmonics, in two breathing phases.
      for (const delay of [0, 1.25]) {
        s.tone(s.inside, random(24, 27), 1.38, .043, {
          partials: [.6, .8, .9, .54, .33, .22, .15], attack: .26, hold: .73, delay, pan: .18,
        })
        s.burst(s.inside, 138, 1.35, .092, { attack: .22, hold: .68, delay })
      }
    }
    const birds = 1 - (storm?.peak ?? 0) - (storm?.haze ?? 0)
    const washed = storm && storm.progress > .87 && hour >= 5 && hour < 20
    if ((washed || dawn && (summer || season === 'Весна')) && birds > .12 && rain < .2 && this.due('birds', 4, 11)) {
      const pan = random(-.82, .2)
      if (Math.random() < .29) {
        s.tone(s.outside, 780, .27, .026 * birds, { attack: .05, hold: .55, pan })
        s.tone(s.outside, 632, .41, .022 * birds, { attack: .046, hold: .48, delay: .31, pan })
      } else {
        for (let i = 0; i < 5; i++) {
          const hz = random(1420, 2120)
          s.tone(s.outside, hz, random(.1, .21), .014 * birds, {
            pan: i < 3 ? pan : -pan, delay: i * .17 + (i >= 3 ? .55 : 0), end: hz * (i % 2 ? .72 : 1.24), hold: .51,
          })
        }
      }
    }
    if (summer && weather === 'clear' && (hour < 5 || hour >= 20) && this.due('cricket', 1.7, 5)) {
      const pan = random(-.62, .62)
      for (let i = 0; i < 4; i++)
        s.tone(s.outside, 2870, .052, .008, { end: 3070, hold: .45, pan, delay: i * .081 })
    }
    const animals = state.livestock
    if ((animals.buySheep !== undefined || animals.buyCow !== undefined) && this.due('bell', 16, 45)) {
      const hz = random(510, 620)
      for (const ratio of [1, 1.48, 2.63])
        s.tone(s.outside, hz * ratio, 1.3 / ratio, .032 / ratio, { pan: -.38 })
    }
    const day = Math.floor(state.hours / 24)
    if (weather !== 'storm' && dawn && animals.buyRooster !== undefined && this.roosterDay !== day) {
      this.roosterDay = day
      for (const [i, hz] of [420, 560, 485, 625].entries())
        s.tone(s.outside, hz, i === 3 ? .86 : .19, .027, {
          end: i === 3 ? 422 : hz * 1.13, delay: .18 * i, hold: .68, partials: [.48, .26, .14], pan: .39,
        })
    }
    const alert = !!state.wildlifeEncounter || state.guest.phase === 'arriving'
    if (alert && !this.alert && animals.buyDog !== undefined && this.due('bark', 8, 14)) {
      for (const delay of [0, .31]) {
        s.tone(s.outside, 236, .23, .056, { end: 95, delay, partials: [.62, .41, .26, .19], hold: .33 })
        s.burst(s.outside, 465, .26, .24, { delay, hold: .28 })
      }
    }
    this.alert = alert
  }
}
