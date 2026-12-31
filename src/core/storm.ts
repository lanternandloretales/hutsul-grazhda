import { peakStorm, stormAt, stormProgress } from './weather'

const ease = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)

export function pulse(age: number) {
  if (age < .045) return ease(age / .045)
  if (age < .100) return 1 - .69 * ease((age - .045) / .055)
  if (age < .195) return .31 + .45 * ease((age - .100) / .095)
  return .76 * (1 - ease((age - .195) / .380))
}

// One clock across the two cameras. Weather follows game time, discharges and
// gusts follow real time. 'strike' is true for just the frame that queues audio.
export class Storm {
  time = 0
  progress = -1
  haze = 0
  peak = 0
  rain = 0
  fog = 0
  mist = 0
  gust = 0
  wind = 0
  thunderDelay = Infinity
  strike = false
  close = false
  remote = false
  origin = .5
  age = Infinity
  duration = 0
  flash = 0
  steam = 0
  displacement = 0
  private next = 0
  private announced = false

  reset() {
    this.time = this.steam = this.next = this.displacement = 0
    this.age = Infinity
    this.announced = false
  }

  update(dt: number, hours: number, active: boolean, preview = false) {
    this.time += dt
    this.steam = Math.max(0, this.steam - dt)
    const p = this.progress = active ? preview ? .5 : stormProgress(hours) : -1
    const approach = ease(p / .09)
    const build = ease((p - .11) / .15)
    const retreat = ease((p - .78) / .22)
    this.haze = approach * (1 - build)
    this.peak = build * (1 - retreat)
    this.fog = active && !preview && stormAt(hours)?.clearing === 'fog' ? retreat : 0
    this.mist = ease((p - .78) / .12) * (1 - ease((p - .90) / .10))
    this.gust = .5 + .33 * Math.sin(this.time * 1.19) + .17 * Math.sin(this.time * 2.47)
    this.wind = (.21 * this.haze + this.peak) * (.24 + .76 * this.gust)
    this.rain = ease((p - .145) / .10) * (1 - ease((p - .78) / .15))
    if (active) this.displacement += dt * Math.tan((14 + 12 * this.gust) * Math.PI / 180)
    this.strike = false
    this.age += dt
    if (p < 0) {
      this.next = 0
      this.announced = false
      this.age = Infinity
    } else if (dt > 0 && this.time >= this.next && (peakStorm(p) || (!this.announced && p >= .075 && p < .18))) {
      this.remote = p < .18
      this.close = !this.remote && Math.random() < .35
      this.strike = this.announced = true
      this.thunderDelay = this.close ? 1 : 3
      this.origin = .16 + Math.random() * .68
      this.duration = .11 + Math.random() * .05
      this.age = 0
      this.next = this.time + 12 + Math.random() * (this.remote ? 11 : 23)
    }
    this.flash = pulse(this.age) * (this.remote ? .24 : 1)
  }
}
