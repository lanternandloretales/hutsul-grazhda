import { afterEach, describe, expect, it, vi } from 'vitest'
import { Ambience, streamLevel } from '../src/core/ambience'
import { Storm } from '../src/core/storm'
import { GameAudio } from '../src/core/audio'
import { pageClock } from '../src/core/pageClock'
import { dateHours } from '../src/core/calendar'
import { createLoop } from '../src/core/game'
import { decode, load, save } from '../src/core/saves'
import { hutsul, moodAt, pentatonic, phrase, pitch, Score, timing } from '../src/core/music'
import { workEffect } from '../src/core/effects'
import { newGame } from '../src/core/state'
import { Synth } from '../src/core/synth'
import { home } from '../src/world/map'

afterEach(() => vi.unstubAllGlobals())

describe('Hutsul score', () => {
  it('keeps the raised fourth, major sixth and correct pitches across octave boundaries', () => {
    expect(hutsul).toEqual([0, 2, 3, 6, 7, 9, 10])
    expect(pitch(3)).toBeCloseTo(207.65)
    expect(pitch(5)).toBeCloseTo(246.94)
    expect(pitch(-1)).toBeCloseTo(130.81)
    expect(pitch(7)).toBeCloseTo(293.66)
    expect(pitch(5, pentatonic)).toBeCloseTo(pitch(7))
  })

  it('varies the melody, ornaments the flute and keeps four bars in the selected mode', () => {
    for (const mood of ['morning', 'valley', 'winter', 'hearth', 'dance'] as const) {
      const notes = phrase(mood, 1, 2)
      expect(notes).not.toEqual(phrase(mood, 0, 0))
      const scale = mood === 'morning' ? pentatonic : hutsul
      const degrees = new Set(notes.map(note => Math.round(12 * Math.log2(note.hz / pitch(0)) + 24) % 12))
      expect([...degrees].every(d => (scale as readonly number[]).includes(d))).toBe(true)
      expect(notes.every(n => n.beat >= 0 && n.beat < (mood === 'dance' ? 8 : 16) && n.length > 0)).toBe(true)
    }
    const dance = phrase('dance', 0, 0)
    expect(dance.some(n => n.voice === 'flute' && n.length < .12)).toBe(true)
    expect(dance.filter(n => n.voice === 'strings' && n.strength > .8).map(n => n.beat)).toEqual([0, 2, 4, 6])
    expect(moodAt('Зима', 8, false, true)).toBe('dance')
    expect(moodAt('Весна', 8, false, false)).toBe('morning')
    expect(moodAt('Літо', 19, true, false)).toBe('hearth')
    expect(moodAt('Зима', 14, true, false)).toBe('winter')
  })

  it('leaves a full pause on the audio clock and resumes without replaying missed bars', () => {
    expect(timing(() => 0)).toEqual({ duration: 55, pause: 35 })
    expect(timing(() => 1)).toEqual({ duration: 85, pause: 55 })
    const score = new Score()
    const ctx = new TestContext()
    const synth = new Synth(ctx as unknown as AudioContext)
    const voice = vi.spyOn(synth, 'tone')
    const rng = vi.spyOn(Math, 'random').mockReturnValue(.5)
    try {
      score.update(synth, 'morning')
      expect(voice).toHaveBeenCalled()
      voice.mockClear()
      for (ctx.currentTime = 71; ctx.currentTime < 115; ctx.currentTime++) score.update(synth, 'valley')
      expect(voice).not.toHaveBeenCalled()
      ctx.currentTime = 116
      score.update(synth, 'hearth')
      expect(voice.mock.calls.length).toBeGreaterThan(0)
      expect(voice.mock.calls.length).toBeLessThan(30)
    } finally { rng.mockRestore() }
  })
})

class Param {
  value = 0
  setValueAtTime(value: number) {
    if (!Number.isFinite(value)) throw Error('Invalid AudioParam')
    this.value = value
    return this
  }
  setTargetAtTime = this.setValueAtTime
  linearRampToValueAtTime = this.setValueAtTime
  exponentialRampToValueAtTime = this.setValueAtTime
  cancelScheduledValues() { return this }
}
class Node {
  gain = new Param()
  frequency = new Param()
  Q = new Param()
  playbackRate = new Param()
  pan = new Param()
  detune = new Param()
  threshold = new Param()
  ratio = new Param()
  knee = new Param()
  attack = new Param()
  release = new Param()
  outputs: Node[] = []
  connect(node: Node) { this.outputs.push(node); return node }
  start() {}
  stop() {}
  setPeriodicWave() {}
}
class TestContext {
  static last: TestContext
  constructor() { TestContext.last = this }
  destination = new Node()
  state = 'running'
  sampleRate = 8000
  currentTime = 0
  oscillators: Node[] = []
  createGain = () => new Node()
  createBiquadFilter = this.createGain
  createConvolver = this.createGain
  createBufferSource = this.createGain
  createDynamicsCompressor = this.createGain
  createStereoPanner = this.createGain
  createWaveShaper = this.createGain
  createPeriodicWave = this.createGain
  createOscillator() {
    const osc = new Node()
    this.oscillators.push(osc)
    return osc
  }
  createBuffer(_: number, length: number) { return { getChannelData: () => new Float32Array(length) } }
  async suspend() { this.state = 'suspended' }
  async resume() { this.state = 'running' }
}

const frame = { indoors: false, weather: 'rain', hour: 7, season: 'Літо', camera: home, walking: true, quiet: false } as const

describe('Web Audio and game state', () => {
  it('pauses on blur or pagehide and drops the first elapsed interval after a full return', () => {
    let focused = true
    const page = Object.assign(new EventTarget(), { hidden: false, hasFocus: () => focused })
    const win = new EventTarget()
    vi.stubGlobal('document', page)
    vi.stubGlobal('window', win)
    vi.stubGlobal('AudioContext', TestContext)
    const audio = new GameAudio()
    audio.setMix(newGame().settings)
    audio.unlock()
    const ctx = TestContext.last
    const suspend = vi.spyOn(ctx, 'suspend')
    const resume = vi.spyOn(ctx, 'resume')
    const clock = pageClock(paused => audio.visibility(paused))
    expect(clock.elapsed(9000)).toBe(0)
    expect(clock.elapsed(16)).toBe(.016)
    focused = false
    win.dispatchEvent(new Event('blur'))
    expect(ctx.state).toBe('suspended')
    expect(clock.elapsed(500)).toBe(0)
    page.hidden = true
    page.dispatchEvent(new Event('visibilitychange'))
    focused = true
    win.dispatchEvent(new Event('focus'))
    audio.unlock()
    expect(resume).not.toHaveBeenCalled()
    page.hidden = false
    page.dispatchEvent(new Event('visibilitychange'))
    expect(ctx.state).toBe('running')
    expect(suspend).toHaveBeenCalledTimes(1)
    expect(resume).toHaveBeenCalledTimes(1)
    expect(clock.elapsed(120000)).toBe(0)
    expect(clock.elapsed(17)).toBe(.017)
    win.dispatchEvent(new Event('pagehide'))
    win.dispatchEvent(new Event('focus'))
    expect(ctx.state).toBe('suspended')
    win.dispatchEvent(new Event('pageshow'))
    expect(ctx.state).toBe('running')
    expect(clock.elapsed(60000)).toBe(0)
    expect(clock.elapsed(500)).toBe(.25)
  })

  it.each([
    [false, false, 2.2, 4.2],
    [true, false, .6, 1.5],
    [false, true, 1, 3],
    [true, true, 1, 3],
  ] as const)('queues thunder only on a discharge (close=%s, indoors=%s)', (close, indoors, min, max) => {
    const ctx = new TestContext()
    const s = new Synth(ctx as unknown as AudioContext)
    s.scene(indoors)
    const ambience = new Ambience(s)
    const state = newGame()
    const storm = new Storm()
    const burst = vi.spyOn(s, 'burst')
    const update = () => ambience.update(state, indoors, 'storm', 12, 'Літо', home, storm)
    storm.update(.016, 0, true, true)
    storm.close = close
    update()
    const rolls = burst.mock.calls.filter(([,hz]) => hz >= 45 && hz <= 120)
    expect(rolls).toHaveLength(5)
    expect(rolls[0][0]).toBe(s.outside)
    const delay = rolls[0][4]!.delay!
    expect(delay).toBeGreaterThanOrEqual(min)
    expect(delay).toBeLessThanOrEqual(max)
    expect(rolls[4][4]!.delay).toBeGreaterThan(delay + 1.5)
    expect(burst.mock.calls.some(([,hz,,,env]) => hz === 1260 && env?.delay === delay)).toBe(close && !indoors)
    expect(s.walls.frequency.value).toBe(indoors ? 390 : 18000)
    expect(s.outside.gain.value).toBe(indoors ? .4 : 1)
    expect(burst.mock.calls.some(([bus]) => bus === s.inside)).toBe(indoors)
    burst.mockClear()
    storm.update(.05, 0, true, true)
    update()
    expect(burst).not.toHaveBeenCalled()
  })

  it('stores all three channels in localStorage, including zero, and restores legacy saves', () => {
    const store = new Map()
    vi.stubGlobal('localStorage', { setItem: store.set.bind(store), getItem: store.get.bind(store) })
    const state = newGame()
    expect(state.settings).toMatchObject({ musicVolume: .75, ambienceVolume: .45, sfxVolume: .8 })
    Object.assign(state.settings, { musicVolume: 0, ambienceVolume: .29, sfxVolume: .99, muted: true })
    save('auto', state)
    expect(load('auto')?.settings).toEqual(state.settings)
    const legacy = (volume: number) => decode(JSON.stringify({ ...state, settings: { volume } })).settings
    expect(legacy(.55)).toEqual(newGame().settings)
    expect(legacy(0)).toMatchObject({ musicVolume: 0, ambienceVolume: 0, sfxVolume: 0 })
    state.settings.ambienceVolume = 1.01
    expect(() => decode(JSON.stringify(state))).toThrow()
  })

  it('routes outdoor sound through the walls, leaving indoor sources and the other buses separate', () => {
    const s = new Synth(new TestContext() as unknown as AudioContext)
    s.mix(newGame().settings, false)
    expect([s.music, s.ambience, s.sfx].map(bus => bus.gain.value)).toEqual([.75, .45, .8])
    expect(s.outside).toMatchObject({ outputs: [s.walls] })
    expect(s.walls).toMatchObject({ outputs: [s.ambience] })
    expect(s.inside).toMatchObject({ outputs: [s.ambience] })
    s.scene(true)
    expect([s.outside.gain.value, s.walls.frequency.value, s.inside.gain.value]).toEqual([.4, 390, 1])
    s.scene(false)
    expect([s.outside.gain.value, s.walls.frequency.value, s.inside.gain.value]).toEqual([1, 18000, 0])
    expect(streamLevel({ ...home, x: 34 }, false)).toBeGreaterThan(streamLevel(home, false))
    expect(streamLevel(home, true)).toBeLessThan(streamLevel(home, false))
  })

  it('handles missing AudioContext and a running simulation without a document', () => {
    vi.stubGlobal('AudioContext', undefined)
    const audio = new GameAudio()
    const state = newGame()
    const loop = createLoop(() => {})
    audio.unlock()
    audio.reset(state.settings)
    for (let i = 0; i < 60; i++) {
      loop.advance(state, .25)
      audio.update(state, frame)
    }
    audio.play('hammer')
    audio.visibility(true)
    expect(state.hours).toBeGreaterThan(8)
  })

  it('announces new milestones once, without playing through the backlog on load', () => {
    vi.stubGlobal('AudioContext', TestContext)
    const audio = new GameAudio()
    const state = newGame()
    state.settings.ambienceVolume = state.settings.sfxVolume = 0
    state.hours = dateHours(1842, 2, 28)
    state.community.pending.push({ id: 'memorial', key: 'elder' })
    audio.unlock()
    const ctx = TestContext.last
    const schedule = vi.spyOn(Score.prototype, 'update').mockImplementation(() => {})
    try {
      audio.update(state, frame)
      expect(ctx.oscillators).toHaveLength(0)
      state.hours += 24
      audio.update(state, frame)
      expect(ctx.oscillators).toHaveLength(6)
      state.plots.cabin.stage = 'roof'
      audio.update(state, frame)
      state.plots.cabin.stage = 'fortress'
      audio.update(state, frame)
      expect(ctx.oscillators).toHaveLength(18)
      const wedding = { id: 'wedding', key: 'wedding-1' } as const
      state.community.pending.push(wedding)
      audio.update(state, frame)
      audio.occasion(wedding)
      audio.update(state, frame)
      expect(ctx.oscillators).toHaveLength(24)
      expect(schedule).toHaveBeenLastCalledWith(expect.any(Synth), 'dance')
    } finally { schedule.mockRestore() }
  })

  it('unlocks via WebKit, pauses background playback and deduplicates ceremonial calls', () => {
    vi.stubGlobal('AudioContext', undefined)
    vi.stubGlobal('webkitAudioContext', TestContext)
    const audio = new GameAudio()
    const state = newGame()
    audio.setMix(state.settings)
    audio.unlock()
    const ctx = TestContext.last
    audio.visibility(true)
    expect(ctx.state).toBe('suspended')
    audio.update(state, frame)
    audio.play('axe')
    expect(ctx.oscillators).toHaveLength(0)
    audio.visibility(false)
    expect(ctx.state).toBe('running')
    const christmas = { id: 'christmas', key: '1842' } as const
    audio.occasion(christmas)
    audio.occasion(christmas)
    audio.occasion({ id: 'boundary1', key: 'saga' })
    expect(ctx.oscillators).toHaveLength(6)
    state.livestock = { adoptCat: 0, buyCow: 0, buyDog: 0, buyRooster: 0 }
    state.guest.phase = 'arriving'
    state.stoveHours = 5
    state.plots.cabin.stage = 'roof'
    for (let i = 0; i < 480; i++) {
      ctx.currentTime = i * .5
      audio.update(state, { ...frame, indoors: i % 4 < 2, hour: i % 24, working: 'walls' })
    }
    audio.reset(state.settings)
    expect(ctx.oscillators.length).toBeGreaterThan(100)
    expect(workEffect('drawWater', 0)).toBe('water')
    expect(workEffect('clear', 0)).toBe('stone')
    expect(workEffect('walls', 3)).toBe('saw')
  })
})
