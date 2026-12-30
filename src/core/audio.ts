import type { ActionKey } from '../systems/actions'
import { seasonalFeasts, type EventEntry } from '../systems/community'
import { openMarket } from '../systems/market'
import type { Point, PlotStage } from '../world/map'
import { Ambience } from './ambience'
import { seasonAt, type Season } from './calendar'
import { sound, workEffect, type Effect } from './effects'
import { moodAt, Score, trembita } from './music'
import type { GameState } from './state'
import { random, Synth } from './synth'
import type { Storm } from './storm'
import type { Weather } from './weather'

export type { Effect }

interface AudioFrame {
  indoors: boolean
  weather: Weather
  storm?: Storm
  hour: number
  season: Season
  camera: Point
  walking: boolean
  working?: ActionKey
  quiet: boolean
}

export class GameAudio {
  private synth?: Synth
  private ambience?: Ambience
  private score = new Score()
  private settings?: GameState['settings']
  private hidden = false
  private nextMove = 0
  private nextWork = 0
  private stroke = 0
  private season?: Season
  private stage?: PlotStage
  private invitations = new WeakSet<EventEntry>()
  private announced = new WeakSet<EventEntry>()
  private danceUntil = 0
  private solemnUntil = 0

  reset(settings: GameState['settings']) {
    this.synth?.reset()
    this.ambience?.reset()
    this.score = new Score()
    this.nextMove = this.nextWork = this.stroke = 0
    this.danceUntil = this.solemnUntil = 0
    this.stage = this.season = undefined
    this.invitations = new WeakSet()
    this.announced = new WeakSet()
    this.setMix(settings)
  }

  unlock() {
    if (this.hidden) return
    try {
      if (!this.synth) {
        const Context = globalThis.AudioContext ??
          (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Context) return
        const ctx = new Context()
        // Prime the output synchronously within the trusted touch/key event on WebKit.
        const pulse = ctx.createBufferSource()
        pulse.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
        pulse.connect(ctx.destination)
        pulse.start()
        try {
          const synth = new Synth(ctx)
          this.ambience = new Ambience(synth)
          this.synth = synth
          if (this.settings) synth.mix(this.settings, false)
        } catch (error) {
          void ctx.close().catch(() => {})
          throw error
        }
      }
      const ctx = this.synth.ctx
      if (ctx.state !== 'running') void ctx.resume().catch(() => {})
    } catch (error) {
      console.warn('Web Audio недоступний.', error)
    }
  }

  visibility(hidden: boolean) {
    this.hidden = hidden
    const s = this.synth
    if (!s) return
    if (this.settings) s.mix(this.settings, hidden)
    // Queue resume even if a just-requested suspend has not resolved yet.
    void (hidden ? s.ctx.suspend() : s.ctx.resume()).catch(() => {})
  }

  setMix(settings: GameState['settings']) {
    this.settings = settings
    this.synth?.mix(settings, this.hidden)
  }

  occasion(entry: EventEntry) {
    const s = this.synth
    if (!s || this.hidden || s.ctx.state !== 'running') return
    const { id } = entry
    const now = s.ctx.currentTime
    if (id === 'memorial') this.solemnUntil = now + 24
    else if (seasonalFeasts.some(feast => feast === id) || id === 'wedding' || id === 'christening' || id.startsWith('boundary'))
      this.danceUntil = now + 30
    if (this.announced.has(entry) || !['polonyna', 'christmas', 'easter', 'wedding', 'memorial'].includes(id)) return
    if (this.settings?.musicVolume && !this.settings.muted) {
      this.announced.add(entry)
      trembita(s, id === 'memorial')
    }
  }

  update(state: GameState, frame: AudioFrame) {
    const s = this.synth
    if (!s || this.hidden || s.ctx.state !== 'running') return
    const { indoors, hour, weather, season, camera, walking, working, quiet } = frame
    const now = s.ctx.currentTime
    this.setMix(state.settings)
    s.scene(indoors)
    // Use actual simulation transitions for fanfares. Previewing a season or loading
    // a completed house must not count as a new milestone.
    const actual = seasonAt(state.hours)
    const stage = state.plots.cabin.stage
    const spring = this.season === 'Зима' && actual === 'Весна'
    const built = this.stage && this.stage !== stage && (stage === 'roof' || stage === 'fortress')
    // Loaded invitations stay silent until opened. New feasts and family events
    // sound on arrival, even when the player leaves the calendar closed.
    for (const entry of state.community.pending) {
      if (this.invitations.has(entry)) continue
      this.invitations.add(entry)
      if (this.stage && !entry.key.startsWith('preview-') && !entry.id.startsWith('boundary')) this.occasion(entry)
    }
    this.stage = stage
    this.season = actual
    if (state.settings.muted) return
    this.ambience?.update(state, indoors, weather, hour, season, camera, frame.storm)
    if (state.settings.musicVolume) {
      if (spring || built) trembita(s)
      const festive = now < this.danceUntil || openMarket(state, 'fair') || state.family.celebrationUntil > state.hours
      this.score.update(s, now < this.solemnUntil ? 'winter' : moodAt(season, hour, indoors, festive))
    }
    if (quiet || !state.settings.sfxVolume) return
    if (walking && now >= this.nextMove) {
      this.nextMove = now + .31
      sound(s, 'step')
    }
    if (working && now >= this.nextWork) {
      const effect = workEffect(working, this.stroke++)
      this.nextWork = now + (effect === 'water' ? 1.35 : random(.61, .79))
      if (effect) sound(s, effect)
    }
  }

  quench() {
    const s = this.synth
    if (!s || this.hidden || s.ctx.state !== 'running' || this.settings?.muted || !this.settings?.ambienceVolume) return
    s.burst(s.outside, 1870, .86, .55, { attack: .036, hold: .22, q: .65 })
    s.burst(s.outside, 820, .55, .32, { delay: .17 })
  }

  play(effect: Effect) {
    const s = this.synth
    if (!s || this.hidden || s.ctx.state !== 'running' || this.settings?.muted || !this.settings?.sfxVolume) return
    sound(s, effect)
  }
}
