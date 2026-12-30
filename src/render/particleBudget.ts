export function renderQuality(width: number, height: number, dpr: number, coarse: boolean) {
  const mobile = coarse || Math.min(width, height) <= 550
  return {
    resolution: Math.min(dpr || 1, mobile ? 1.5 : 2),
    particles: mobile && dpr >= 1.5 ? .6 : 1,
    maxFPS: mobile ? 60 : 0,
  }
}

// Average over a second so one slow texture upload doesn't cause visible flicker.
export class ParticleBudget {
  limit = 1
  private seconds = 0
  private frames = 0
  private density = 1

  sample(dt: number) {
    if (dt <= 0) return
    this.frames++
    this.seconds += dt
    if (this.seconds < 1) return
    const fps = this.frames / this.seconds
    if (fps < 25) this.density = 0
    else if (fps < 45 && this.density === 1) this.density = .5
    else if (fps > 54) this.density = 1
    else if (fps > 33 && !this.density) this.density = .5
    this.seconds = this.frames = 0
  }

  count(max: number) { return Math.ceil(max * this.limit * this.density) }
}
