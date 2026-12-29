import { seasonAt } from './calendar'
import type { GameState } from './state'
import type { Weather } from './weather'
import { type ActionKey } from '../systems/actions'
import { construction } from '../systems/construction'
import { distance, fire, riverX } from '../world/map'

export type Effect = 'axe' | 'fall' | 'step' | 'hammer' | 'paper' | 'coins' | 'feast'
type Layer = 'stream' | 'wind' | 'rain' | 'night'

export class GameAudio {
  private context?: AudioContext
  private output?: GainNode
  private noise?: AudioBuffer
  private layers?: Record<Layer, GainNode>
  private lastVolume = -1
  private windPhase = 0
  private nextCrackle = 0
  private nextChirp = 0
  private nextMove = 0
  private nextWork = 0
  private levels: Record<Layer, number> = { stream: -1, wind: -1, rain: -1, night: -1 }
  private effects = new Set<AudioScheduledSourceNode>()

  reset(settings: GameState['settings']) {
    for (const source of this.effects) source.stop()
    this.effects.clear()
    this.windPhase = this.nextCrackle = this.nextChirp = this.nextMove = this.nextWork = 0
    if (this.context && this.layers) {
      const now = this.context.currentTime
      for (const key of Object.keys(this.layers) as Layer[]) {
        this.layers[key].gain.cancelScheduledValues(now).setValueAtTime(0, now)
        this.levels[key] = -1
      }
    }
    this.setMix(settings)
  }

  unlock() {
    try {
      if (!this.context) this.init()
      if (this.context?.state === 'suspended') void this.context.resume().catch(() => {})
    } catch (error) {
      console.warn('Web Audio недоступний.', error)
    }
  }

  setMix(settings: GameState['settings']) {
    if (!this.context || !this.output) return
    const volume = settings.muted || document.hidden ? 0 : settings.volume
    if (volume === this.lastVolume) return
    this.lastVolume = volume
    this.output.gain.setTargetAtTime(volume * .68, this.context.currentTime, .07)
  }

  private init() {
    const context = new AudioContext()
    const output = context.createGain()
    output.gain.value = 0
    const compressor = context.createDynamicsCompressor()
    output.connect(compressor).connect(context.destination)
    const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    this.context = context
    this.output = output
    this.noise = buffer
    this.layers = {
      stream: this.loop('bandpass', 930, .65, .81), wind: this.loop('lowpass', 335, .24, .69),
      rain: this.loop('highpass', 1460, .38, 1.04), night: this.loop('bandpass', 2400, .52, .92),
    }
  }

  private loop(type: BiquadFilterType, frequency: number, q: number, rate: number) {
    const context = this.context!
    const source = context.createBufferSource()
    source.buffer = this.noise!
    source.loop = true
    source.playbackRate.value = rate
    const filter = this.filter(type, frequency, q)
    const gain = context.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(this.output!)
    source.start(0, Math.random() * 2)
    return gain
  }

  private filter(type: BiquadFilterType, frequency: number, q: number) {
    const filter = this.context!.createBiquadFilter()
    filter.type = type
    filter.frequency.value = frequency
    filter.Q.value = q
    return filter
  }

  update(state: GameState, indoors: boolean, weather: Weather, hour: number,
    walking: boolean, working?: ActionKey, quiet = false) {
    const context = this.context
    const layers = this.layers
    if (!context || context.state !== 'running' || !layers) return
    const now = context.currentTime
    this.setMix(state.settings)
    if (!this.lastVolume) return
    const night = hour < 6 || hour >= 20
    const season = seasonAt(state.hours)
    const winter = season === 'Зима'
    const weatherWind = weather === 'wind' ? .17 : weather === 'snow' ? .115 : .07
    const streamDistance = Math.abs(state.hero.position.x - riverX(state.hero.position.y))
    const gust = .78 + .19 * Math.sin(now * .73)
    const levels = {
      stream: indoors ? .008 : (winter ? .11 : .23) / (1 + streamDistance * .09),
      wind: indoors ? weatherWind * .19 : weatherWind * gust,
      rain: weather === 'rain' ? indoors ? .065 : .17 : 0,
      night: night ? indoors || winter ? .014 : .036 : 0,
    }
    if (now >= this.windPhase) {
      this.windPhase = now + .25
      for (const layer of Object.keys(layers) as Layer[]) {
        if (Math.abs(levels[layer] - this.levels[layer]) < .002) continue
        this.levels[layer] = levels[layer]
        layers[layer].gain.setTargetAtTime(levels[layer], now, .45)
      }
    }
    if ((indoors ? state.stoveHours : state.fireHours) > 0 && now >= this.nextCrackle) {
      this.nextCrackle = now + .16 + Math.random() * .8
      const proximity = indoors ? 1 : Math.max(0, 1 - distance(state.hero.position, fire) / 14)
      if (proximity > .02) this.burst(.037 + Math.random() * .045, 670 + Math.random() * 1700, .07 * proximity)
    }
    if (night && !winter && !indoors && weather !== 'rain' && now >= this.nextChirp) {
      this.nextChirp = now + 2.3 + Math.random() * 7
      for (let chirp = 0; chirp < 3; chirp++) this.tone(2890, .032, .012, chirp * .083, 'sine', 3400)
    }
    if (quiet) return
    if (walking && now >= this.nextMove) {
      this.nextMove = now + .29
      this.play('step')
    }
    if (working && now >= this.nextWork) {
      this.nextWork = now + .55
      if (working === 'chop' || working === 'chopGrove' || working === 'split' || working === 'uproot') this.play('axe')
      else if (Object.hasOwn(construction, working) || working === 'repairSite' || working === 'makeTools' || working === 'forgeAxe') this.play('hammer')
    }
  }

  play(effect: Effect) {
    if (!this.context || this.context.state !== 'running' || this.lastVolume <= 0) return
    switch (effect) {
      case 'axe':
        this.burst(.135, 620, .32)
        this.tone(154, .09, .13, 0, 'triangle', 84)
        break
      case 'fall':
        this.burst(.62, 510, .25)
        this.burst(.31, 225, .38, .37)
        this.tone(112, .3, .19, .38, 'triangle', 48)
        break
      case 'step': this.burst(.11, 415 + Math.random() * 105, .15); break
      case 'hammer':
        this.burst(.11, 1020, .24)
        this.tone(520, .12, .10, 0, 'triangle', 210)
        break
      case 'paper':
        this.burst(.17, 1700, .19)
        this.burst(.14, 860, .12, .09)
        break
      case 'coins':
        this.tone(1380, .18, .12, 0, 'sine', 1210)
        this.tone(2440, .12, .09, .043)
        this.tone(1880, .11, .05, .082)
        break
      case 'feast':
        for (const [index, hz] of [174.61, 261.63, 329.63, 440].entries()) this.tone(hz, .68, .06, index * .033, 'triangle')
        break
    }
  }

  private burst(duration: number, frequency: number, volume: number, delay = 0) {
    const context = this.context!
    const source = context.createBufferSource()
    const filter = this.filter('bandpass', frequency, .54)
    source.buffer = this.noise!
    const gain = this.envelope(duration, volume, delay)
    source.connect(filter).connect(gain)
    this.effects.add(source)
    source.onended = () => { this.effects.delete(source); source.disconnect(); filter.disconnect(); gain.disconnect() }
    source.start(context.currentTime + delay, Math.random() * 2, duration)
  }

  private tone(hz: number, duration: number, volume: number, delay = 0, type: OscillatorType = 'sine', end = hz) {
    const context = this.context!
    const start = context.currentTime + delay
    const oscillator = context.createOscillator()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(hz, start)
    oscillator.frequency.exponentialRampToValueAtTime(end, start + duration)
    const gain = this.envelope(duration, volume, delay)
    oscillator.connect(gain)
    this.effects.add(oscillator)
    oscillator.onended = () => { this.effects.delete(oscillator); oscillator.disconnect(); gain.disconnect() }
    oscillator.start(start)
    oscillator.stop(start + duration)
  }

  private envelope(duration: number, volume: number, delay: number) {
    const context = this.context!
    const time = context.currentTime + delay
    const gain = context.createGain()
    gain.gain.setValueAtTime(.0001, time)
    gain.gain.exponentialRampToValueAtTime(volume, time + .009)
    gain.gain.exponentialRampToValueAtTime(.0001, time + duration)
    gain.connect(this.output!)
    return gain
  }
}
