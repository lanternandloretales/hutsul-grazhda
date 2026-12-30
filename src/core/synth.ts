import type { GameState } from './state'

export const random = (low: number, high: number) => low + Math.random() * (high - low)
export const smooth = (param: AudioParam, value: number, now: number, time = .18) =>
  param.setTargetAtTime(value, now, time)

interface Envelope {
  delay?: number
  pan?: number
  attack?: number
  hold?: number // fraction of the note before release
}
interface Tone extends Envelope {
  end?: number
  partials?: number[]
  vibrato?: boolean
}

// A short diffuse wooden room and a much later, wider cluster of mountain reflections.
function impulse(ctx: AudioContext, room: boolean) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(2, Math.floor(rate * (room ? .42 : 3.6)), rate)
  const echoes = room ? [.009, .017, .026, .045] : [.17, .31, .54, .83, 1.25]
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    let warm = 0
    for (let i = Math.floor(rate * echoes[0]); i < data.length; i++) {
      warm += (random(-1, 1) - warm) * (room ? .28 : .46)
      data[i] = warm * Math.exp(-7 * i / data.length)
    }
    echoes.forEach((time, i) => {
      data[Math.floor(rate * time * (1 + .025 * channel))] += (room ? 2 : 6) / (i + 1)
    })
  }
  return buffer
}

export class Synth {
  readonly ctx: AudioContext
  readonly music: GainNode
  readonly score: GainNode
  readonly ambience: GainNode
  readonly sfx: GainNode
  readonly outside: GainNode
  readonly inside: GainNode
  readonly walls: BiquadFilterNode
  private master: GainNode
  private valley: GainNode
  private room: GainNode
  private noise: AudioBuffer
  private waves = new Map<string, PeriodicWave>()
  private sources = new Set<AudioScheduledSourceNode>()
  private indoors?: boolean
  private levels = new Map<GainNode, number>()

  constructor(ctx: AudioContext) {
    this.ctx = ctx
    const sum = ctx.createGain()
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -9
    limiter.knee.value = 9
    limiter.ratio.value = 16
    limiter.attack.value = .003
    limiter.release.value = .22
    // Catch transients during compressor attack. Leave quiet samples virtually linear.
    const ceiling = ctx.createWaveShaper()
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => .96 * Math.tanh((i - 1024) / 983))
    this.master = ctx.createGain()
    this.master.gain.value = 0
    sum.connect(limiter).connect(ceiling).connect(this.master).connect(ctx.destination)

    const send = ctx.createGain()
    const reverb = (room: boolean) => {
      const effect = ctx.createConvolver()
      effect.buffer = impulse(ctx, room)
      const wet = ctx.createGain()
      wet.gain.value = 0
      send.connect(effect).connect(wet).connect(sum)
      return wet
    }
    this.valley = reverb(false)
    this.room = reverb(true)
    const bus = (amount: number) => {
      const node = ctx.createGain()
      const wet = ctx.createGain()
      wet.gain.value = amount
      node.connect(sum)
      node.connect(wet).connect(send)
      return node
    }
    this.music = bus(.52)
    this.score = ctx.createGain()
    const felt = this.filter('lowpass', 1550, -4)
    const body = this.filter('peaking', 285, .8)
    body.gain.value = 2.5
    const presence = this.filter('peaking', 1850, .9)
    presence.gain.value = -5
    this.score.connect(body).connect(presence).connect(felt).connect(this.music)
    this.ambience = bus(.19)
    this.sfx = bus(.23)
    this.outside = ctx.createGain()
    this.inside = ctx.createGain()
    this.walls = this.filter('lowpass', 18000, -3)
    this.outside.connect(this.walls).connect(this.ambience)
    this.inside.connect(this.ambience)
    this.scene(false)

    // Leaky integration gives a brown spectrum without DC drift. Taper the loop seam.
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate)
    const samples = this.noise.getChannelData(0)
    let brown = 0
    for (let i = 0; i < samples.length; i++) {
      brown = .989 * brown + random(-.052, .052)
      samples[i] = brown * Math.min(1, i / 256, (samples.length - 1 - i) / 256)
    }
  }

  scene(indoors: boolean) {
    if (this.indoors === indoors) return
    const now = this.ctx.currentTime
    const adjust = (param: AudioParam, value: number) => {
      if (this.indoors === undefined) param.value = value
      else smooth(param, value, now, .11)
    }
    adjust(this.walls.frequency, indoors ? 390 : 18000)
    adjust(this.outside.gain, indoors ? .4 : 1)
    adjust(this.inside.gain, indoors ? 1 : 0)
    adjust(this.valley.gain, indoors ? 0 : 1)
    adjust(this.room.gain, indoors ? .72 : 0)
    this.indoors = indoors
  }

  mix(settings: GameState['settings'], hidden: boolean) {
    const now = this.ctx.currentTime
    const set = (bus: GainNode, value: number) => {
      if (this.levels.get(bus) === value) return
      smooth(bus.gain, value, now, .024)
      this.levels.set(bus, value)
    }
    set(this.music, settings.musicVolume)
    set(this.ambience, settings.ambienceVolume)
    set(this.sfx, settings.sfxVolume)
    if (hidden) {
      this.master.gain.cancelScheduledValues(now).setValueAtTime(0, now)
      this.levels.delete(this.master)
    } else set(this.master, settings.muted ? 0 : .9)
  }

  filter(type: BiquadFilterType, hz: number, q: number) {
    const filter = this.ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = hz
    filter.Q.value = q
    return filter
  }

  bed(hz: number, q: number, cutoff: number, speed: number) {
    const source = this.ctx.createBufferSource()
    source.buffer = this.noise
    source.loop = true
    source.playbackRate.value = speed
    const band = this.filter('bandpass', hz, q)
    const low = this.filter('lowpass', cutoff, -3)
    const level = this.ctx.createGain()
    level.gain.value = 0
    source.connect(band).connect(low).connect(level).connect(this.outside)
    source.start(0, random(0, 4))
    return { level: level.gain, frequency: band.frequency }
  }

  reset() {
    for (const source of this.sources) source.stop()
    this.sources.clear()
    this.scene(false)
  }

  private track(source: AudioScheduledSourceNode, end: number, ...nodes: AudioNode[]) {
    this.sources.add(source)
    source.onended = () => {
      source.disconnect()
      for (const node of nodes) node.disconnect()
      source.onended = null
      this.sources.delete(source)
    }
    source.stop(end)
  }

  private envelope(bus: AudioNode, at: number, duration: number, volume: number, options: Envelope) {
    const gain = this.ctx.createGain()
    const attack = Math.min(options.attack ?? .006, duration * .45)
    const hold = Math.max(attack, (options.hold ?? 0) * duration)
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(volume, at + attack)
    if (hold > attack) gain.gain.linearRampToValueAtTime(volume * .83, at + hold)
    // Let the body of a plucked string ring, then damp its final tail.
    gain.gain.exponentialRampToValueAtTime(Math.max(.00001, volume * .027), at + hold + (duration - hold) * .74)
    gain.gain.exponentialRampToValueAtTime(.00001, at + duration)
    if (options.pan && this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner()
      panner.pan.value = options.pan
      gain.connect(panner).connect(bus)
      return [gain, panner] as const
    } else gain.connect(bus)
    return [gain] as const
  }

  // A fractional delay compensates for the half-sample phase of the two-tap
  // damping filter. Render a short string at 22 kHz, once per pluck.
  pluck(hz: number, duration: number, volume: number, delay: number, pan: number) {
    const rate = 22050
    const buffer = this.ctx.createBuffer(1, Math.ceil(rate * duration), rate)
    const data = buffer.getChannelData(0)
    const period = rate / hz - .5
    const n = Math.floor(period), fraction = period - n
    let mean = 0
    for (let i = 0; i <= n; i++) {
      data[i] = random(-1, 1) * .4 + .6 * Math.sin(2 * Math.PI * i / period)
      mean += data[i]
    }
    for (let i = 0; i <= n; i++) data[i] -= mean / (n + 1)
    let previous = 0
    const decay = Math.exp(-2.1 / hz)
    for (let i = n + 1; i < data.length; i++) {
      const input = data[i - n] * (1 - fraction) + data[i - n - 1] * fraction
      data[i] = .5 * decay * (input + previous)
      previous = input
    }
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    const at = this.ctx.currentTime + delay
    const env = this.envelope(this.score, at, duration, volume, { attack: .018, hold: .55, pan })
    source.connect(env[0])
    source.start(at)
    this.track(source, at + duration, ...env)
  }

  burst(bus: AudioNode, hz: number, duration: number, volume: number, options: Envelope & { q?: number } = {}) {
    const at = this.ctx.currentTime + (options.delay ?? 0)
    const source = this.ctx.createBufferSource()
    source.buffer = this.noise
    source.loop = true
    const band = this.filter('bandpass', hz, options.q ?? .85)
    const env = this.envelope(bus, at, duration, volume, options)
    source.connect(band).connect(env[0])
    source.start(at, random(0, 4))
    this.track(source, at + duration, band, ...env)
  }

  tone(bus: AudioNode, hz: number, duration: number, volume: number, options: Tone = {}) {
    const at = this.ctx.currentTime + (options.delay ?? 0)
    const osc = this.ctx.createOscillator()
    if (options.partials) {
      const key = options.partials.join(',')
      let wave = this.waves.get(key)
      if (!wave) {
        const harmonics = new Float32Array([0, 1, ...options.partials])
        wave = this.ctx.createPeriodicWave(new Float32Array(harmonics.length), harmonics)
        this.waves.set(key, wave)
      }
      osc.setPeriodicWave(wave)
    }
    osc.frequency.setValueAtTime(hz, at)
    if (options.end) osc.frequency.exponentialRampToValueAtTime(options.end, at + duration)
    if (options.vibrato && duration > .32) {
      const lfo = this.ctx.createOscillator()
      const depth = this.ctx.createGain()
      lfo.frequency.value = random(5, 5.9)
      depth.gain.setValueAtTime(0, at + .13)
      depth.gain.linearRampToValueAtTime(12, at + .3)
      lfo.connect(depth).connect(osc.detune)
      lfo.start(at)
      this.track(lfo, at + duration, depth)
    }
    const env = this.envelope(bus, at, duration, volume, options)
    osc.connect(env[0])
    osc.start(at)
    this.track(osc, at + duration, ...env)
  }
}
