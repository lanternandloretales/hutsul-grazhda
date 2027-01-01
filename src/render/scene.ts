import { Application, Container, Graphics, Sprite, Texture, type WebGLRenderer } from 'pixi.js'
import type { WalkingRoute } from '../core/game'
import { Steam, Traces } from './traces'
import { colors, MovementFeedback } from './feedback'
import { actorColor, objectColor, outline, SelectionLayer } from './selection'
import { spray } from './downpour'
import { renderQuality } from './particleBudget'
import { berryYield } from '../systems/garden'
import { porciniSeasonAt, seasonAt, type Season } from '../core/calendar'
import type { GameState } from '../core/state'
import { Storm } from '../core/storm'
import type { AtmospherePreview } from '../core/weather'
import type { Order } from '../entities/person'
import { onTrail } from '../systems/journey'
import { walkPath } from '../world/navigation'
import { actions, boulderId, bushId, mushroomId, sitePosition, treeId } from '../systems/actions'
import { animalViews, gateOpen, visibleAnimals } from '../systems/animals'
import { buildings, construction, dwelling, dwellingPhase, fenceSprites, gateOpenSprites, camps, hayCapacity, woodshedThreshold } from '../systems/construction'
import { elderApproach, elderLodges, elderPresent } from '../systems/elder'
import { away, openMarket } from '../systems/market'
import { damageAt } from '../systems/survival'
import { Camera } from '../world/camera'
import { gardenIds, boulders, buildingIds, buildingSites, bushes, elderPlace, entrance, fenceSites, fire, heroStart, home, isYardProp, mapSize, merchantPlace, mushrooms, orchard, plots, project, tent, trees, unproject, yardPropSlots, type BuildingId, type Point, type YardProp } from '../world/map'
import { flame, plotArt, shadow } from './art'
import { facing, groundCenter, nativeFacing, siteRadius, slopeScale } from './geometry'
import type { SpriteLibrary, SpriteTexture } from './sprites'
import type { SpriteKey } from './assetPaths'
import { checkSlopeSize, generator, loadSlope, makeTerrain, SeasonalSlope, zoneLabels } from './terrain'
import { SlopeTexture } from './slopeTexture'
import { SlopeClutter, SlopeWater, slopeFootprints } from './slopeClutter'
import { presence, type Presence } from './presence'
import { InteriorView } from './interior'
import { Atmosphere, campfireLit, type Lamp } from './atmosphere'
import { Walkers } from './walker'
import { folk } from './folk'
import { appleAsset, visitorAsset, elderAsset, heroAsset, seasonalTreeAssets, spouseAsset, treeAsset, usesWorkSprite } from './variants'

type Draw = (g: Graphics) => void
type WorkMotion = { toward: number; lean: number; push: number }
const emptyArt: Draw = () => undefined
const waterSource: Draw = g => {
  for (let i=0; i<3; i++)
    g.ellipse(0,-5,12+i*9,4+i*3).stroke({color:0xffefbf,width:2,alpha:.95-i*.24})
}
const clearPlot: Draw = g => plotArt(g, 'empty', false)
const fireScale = .6
const stations = ['forge', 'smokehouse'] as const
const stationLight = [.51, .63] as const
const yardHeight: Partial<Record<YardProp, number>> = { shrine: 68, cart: 56, chopping: 23, barrel: 32, bench: 25, mill: 28 }
const seasonalTint: Record<Season, number> = { Весна: 0xf5eee1, Літо: 0xfcf4e5, Осінь: 0xffdfb5, Зима: 0xd7e3ef }
const houseLights = {
  roof: { windows: [[.18, .65]], chimney: [.44, .21] },
  fortress: { windows: [[.48, .44], [.65, .48]], chimney: [.65, .11] },
} as const

class ObjectView {
  readonly root = new Container()
  readonly offset = new Container()
  private art = new Graphics()
  private contact = new Graphics()
  private sprite = new Sprite()
  private cast?: Sprite
  private splashes?: Graphics[]
  private flexibility = 0

  prepareStorm(shadows: Container | undefined, sprayLayer: Container, bend: number, splashes: number) {
    this.flexibility = bend
    if (shadows) this.cast = shadows.addChild(new Sprite({ visible: false, tint: 0x091329 }))
    if (splashes) this.splashes = Array.from({ length: splashes }, () => spray(sprayLayer))
  }

  stormEffects(storm: Storm, sourceX: number, density: number, inView: boolean) {
    if (!inView) {
      if (this.cast) this.cast.visible = false
      if (this.splashes) for (const splash of this.splashes) splash.visible = false
      return
    }
    const { x, y } = this.root
    const active = this.root.visible && !!this.image
    const wave = storm.time * 3.8 - x * .012 - y * .006
    if (this.flexibility) {
      const bend = this.previous === 'stump' ? 0 : this.flexibility
      this.offset.skew.x = -bend * storm.wind * (1 + .19 * Math.sin(wave) + .09 * Math.sin(2.3 * wave))
    }
    if (this.cast) {
      const shadow = this.cast
      shadow.visible = active && storm.close && storm.flash > 0 && this.height > 36
      if (shadow.visible) {
        shadow.position.set(x, y)
        shadow.texture = this.sprite.texture
        shadow.anchor.copyFrom(this.sprite.anchor)
        const size = this.sprite.scale.y * this.worldScale
        shadow.scale.set(size * .84, -size * 1.38)
        shadow.skew.x = Math.atan2(x - sourceX, 320)
        shadow.alpha = .74 * storm.flash
      }
    }
    if (!this.splashes) return
    for (let i = 0; i < this.splashes.length; i++) {
      const view = this.splashes[i]
      const cycle = storm.time * 3.5 + i * .37 + x
      const age = cycle % 1
      view.visible = active && !this.matureTree && storm.rain > 0 && i < density && age < .6
      if (!view.visible) continue
      const u = Math.sin(Math.floor(cycle) * 31.17 + i * 1.31 + y) * .33
      const roof = this.splashes.length === 1 || this.height < 30 ? .83 : .77 - .55 * Math.abs(u)
      view.position.set(x + u * this.groundWidth * this.worldScale, y + roof * this.top * this.worldScale)
      view.scale.set((.5 + age * 1.35) * this.worldScale)
      view.alpha = storm.rain * (.8 - age)
    }
  }
  private outgoing?: Sprite
  private previous = ''
  glow(halo: Sprite[] | undefined, color: number | undefined, zoom: number) {
    return outline(halo, this.sprite, color, zoom * this.worldScale)
  }

  blend(dt: number) {
    if (!this.outgoing?.visible) return
    this.outgoing.alpha = Math.max(0, this.outgoing.alpha - dt / .38)
    this.sprite.alpha = 1 - this.outgoing.alpha
    if (!this.outgoing.alpha) this.outgoing.visible = false
  }
  private image?: SpriteTexture
  private anchorY = 0
  direction = 0
  native = 1
  private tint = 0xffffff
  height = 30
  width = 30
  matureTree = false
  clickable = true

  constructor(parent: Container, readonly id: string, readonly worldScale: number) {
    this.root.scale.set(worldScale)
    this.root.addChild(this.contact, this.offset)
    this.offset.addChild(this.art, this.sprite)
    parent.addChild(this.root)
  }

  place(p: Point) {
    this.root.position.set(p.x, p.y)
    this.root.zIndex = p.y
  }

  painted(x: number, y: number) {
    if (!this.image) return false
    const p = this.offset.localTransform.applyInverse({x,y})
    return this.image.opaque(p.x / this.sprite.scale.x + this.sprite.anchor.x * this.image.width,
      p.y / this.sprite.scale.y + this.anchorY)
  }

  get hitWidth() {
    return Math.max(22, this.width, this.matureTree && this.sprite.visible ? this.sprite.width * .42 : 0)
  }
  get top() { return this.image ? (this.image.bounds.minY - this.anchorY) * this.sprite.scale.y : -this.height }
  get bottom() { return this.image ? (this.image.bounds.maxY - this.anchorY) * this.sprite.scale.y : 0 }
  get groundWidth() {
    return this.image ? (this.image.bounds.maxX - this.image.bounds.minX) * this.sprite.scale.x : this.width * 2
  }

  placeLight(lamp: Lamp, [x, y]: readonly [number, number], strength = 1) {
    lamp.place(this.root.x + (x - this.sprite.anchor.x) * this.sprite.width * this.worldScale,
      this.root.y + (y - this.sprite.anchor.y) * this.sprite.height * this.worldScale, this.worldScale, strength)
  }

  get hasImage() { return !!this.image }

  draw(key: string, draw: Draw, image?: SpriteTexture, tint = 0xffffff) {
    if (key === this.previous && image === this.image && tint === this.tint) return
    if (this.image && image && key !== this.previous && ['woodshed','haystack',...gardenIds,'orchard'].includes(this.id)) {
      const old = this.outgoing ??= this.offset.addChild(new Sprite())
      old.texture = this.sprite.texture
      old.anchor.copyFrom(this.sprite.anchor)
      old.scale.copyFrom(this.sprite.scale)
      old.tint = this.sprite.tint
      old.visible = true
      old.alpha = 1
      this.sprite.alpha = 0
    } else if (!image) {
      if (this.outgoing) this.outgoing.visible = false
      this.sprite.alpha = 1
    }
    this.previous = key
    this.image = image
    this.tint = tint
    this.art.visible = !image
    this.sprite.visible = !!image
    this.contact.clear()
    if (image) {
      this.sprite.texture = image
      const structure = this.id === 'tent' || (this.id === 'cabin' && !this.matureTree && key !== 'stump' && key !== 'boulder')
        || (Object.hasOwn(buildings, this.id) && (!isYardProp(this.id) || this.id === 'kennel'))
      const ground = groundCenter(image.bounds, structure)
      this.anchorY = ground.y
      this.sprite.anchor.set(ground.x / image.width, ground.y / image.height)
      this.native = nativeFacing[key as keyof typeof nativeFacing] ?? 1
      this.sprite.tint = tint
      const heightScale = this.height / image.height
      this.sprite.scale.set(this.matureTree ? heightScale : Math.min(heightScale, this.width * 2 / image.width))
      const radius = this.groundWidth * (this.matureTree ? .24 : .47)
      shadow(this.contact, radius, radius * .31, 0, 0)
    } else draw(this.art.clear())
  }
}

const random = generator(1839)
const sparks = Array.from({ length: 18 }, () => ({ offset: random(), drift: random() - .5 }))

export class Scene {
  private world = new Container()
  private swapKey = ""
  private casts = new Container({ eventMode: 'none' })
  private sprayLayer = new Container({ eventMode: 'none' })
  private stormNodes: ObjectView[] = []
  private props = new Container({ sortableChildren: true })
  private eveningShadows = new Container()
  private markers: SelectionLayer
  private traces: Traces
  private steam: Steam
  private dip = new Sprite({ texture:Texture.WHITE, tint:0x2e1a12, visible:false })
  private transition?: { indoors:boolean; time:number }
  private fall?: { tree:ObjectView; direction:number; time:number }
  private settling?: { node:ObjectView; time:number }
  get changing() { return !!this.transition }
  get falling() { return !!this.fall }
  workImpact = false
  private feedback: MovementFeedback
  private swapMarkers = new Graphics()
  private atmosphere: Atmosphere
  private flames = new Graphics()
  private sparks = new Container()
  private embers: Sprite[] = []
  private room: InteriorView
  private slope?: SeasonalSlope
  private water?: Graphics
  private slopeWater?: SlopeWater
  private toWorld: (point: Point) => Point
  private objectScale: number
  private nodes = new Map<string, ObjectView>()
  private hero: ObjectView
  private visitor: ObjectView
  private elder: ObjectView
  private walkers = new Walkers()
  private merchant: ObjectView
  private spouse: ObjectView
  readonly storm = new Storm()
  private time = 0
  private halo?: Sprite[]
  private animalTime = 0
  private displayHero?: Point
  private displayMerchant?: Point
  private displayGuest?: Point
  private displayElder?: Point
  private displaySpouse?: Point
  private trip?: { job: Order; path: Point[]; lengths:number[]; total:number }
  private workJob?: Order
  axeImpact = false
  private workTime = 0
  private hovered?: string
  private shaking?: ObjectView
  private indoors = false
  private people?: Presence

  residentInside(id: 'elder' | 'spouse') {
    return id === 'elder' ? this.people?.elderInside : this.people?.spouse === 'room'
  }

  workerPosition(state: GameState, index: number) {
    const hand = state.dynasty.workers[index]?.hand
    if (!this.people || !hand || this.people.inside(hand) !== this.indoors) return
    if (this.indoors) {
      const room = this.room.root
      const anchor = hand.job?.target === 'loom' ? 313 : hand.job?.target === 'wheel' ? 518 : 401
      return { x: room.x + anchor * room.scale.x, y: room.y + (294 + index * 39) * room.scale.y }
    }
    const p = this.nodes.get('worker-' + index)?.root
    if (p?.visible) return { x: this.world.x + p.x*this.camera.scale, y: this.world.y + p.y*this.camera.scale }
  }
  private swapping = false
  private selectedProp?: YardProp
  readonly camera: Camera
  season: Season

  private constructor(readonly app: Application, container: HTMLElement, onTarget: (id: string) => boolean | void,
    onMove: (point: Point, painted: boolean) => Point | undefined, private readonly library: SpriteLibrary, season: Season,
    slope?: Texture, textureLimit = Infinity) {
    const ground = new Container()
    this.season = season
    this.objectScale = slope ? slopeScale : 1
    this.toWorld = slope
      ? ({ x, y }) => ({ x: x / mapSize * slope.width, y: y / mapSize * slope.height })
      : project
    this.atmosphere = new Atmosphere(this.toWorld)
    // Reuse one shade per potential caster, including after crossing dusk during sleep.
    for (let i = 0; i < trees.length + plots.length + buildingIds.length + 3; i++)
      this.eveningShadows.addChild(new Sprite({
        texture: this.atmosphere.softLight, tint: 0x171229, anchor: .5, rotation: .3, visible: false,
      }))
    this.feedback = new MovementFeedback(this.atmosphere.softLight)
    this.markers = new SelectionLayer()
    this.room = new InteriorView(library, this.atmosphere.softLight)
    if (slope) {
      const bakedDetail = new Container({ eventMode: 'none' })
      const detail = new SlopeTexture(bakedDetail, slope.width, slope.height)
      const cover = new Container({ eventMode: 'none' })
      const clutter = new SlopeClutter(cover, slope.width, slope.height)
      this.slope = new SeasonalSlope(ground, { width: slope.width, height: slope.height }, season, slope,
        app.renderer as WebGLRenderer, textureLimit, season => this.library.preload(seasonalTreeAssets(season)),
        (season, state, footprints) => {
          detail.update(season)
          clutter.update(state, season, footprints)
        })
      this.slope.bakeRoot.addChild(bakedDetail)
      ground.addChild(cover)
      this.slopeWater = new SlopeWater(ground, slope.width, slope.height)
    } else {
      this.water = makeTerrain(ground, this.props)
      zoneLabels(ground)
    }
    this.traces = new Traces(this.atmosphere.softLight)
    this.world.addChild(ground, this.eveningShadows, this.casts, this.atmosphere.back, this.traces.ground, this.props, this.traces.air, this.swapMarkers)
    this.steam = new Steam(this.traces.air, this.atmosphere.softLight)
    this.atmosphere.root.addChild(this.sprayLayer)
    // Keep the feet rings and tap waves out of the night multiply and lightning passes.
    app.stage.addChild(this.world, this.atmosphere.root, this.markers.root, this.room.root, this.feedback.root, this.dip)
    this.add('tent', tent, 105, siteRadius('tent'))
    const hearth = this.add('fire', fire, 37 * fireScale, 28 * fireScale)
    this.atmosphere.hearth.place(hearth.root.x, hearth.root.y - 9 * this.objectScale * fireScale, this.objectScale * fireScale)
    this.flames.scale.set(fireScale)
    this.flames.y = -16 * fireScale
    flame(this.flames, 0)
    this.sparks.y = this.flames.y
    this.sparks.scale.set(fireScale)
    this.embers = sparks.map((_,i) => this.sparks.addChild(new Sprite({
      texture:this.atmosphere.softLight, tint:i < 8 ? 0xffc17b : 0xd0d1bc, anchor:.5,
    })))
    hearth.root.addChild(this.flames, this.sparks)
    for (const [index, point] of trees.entries()) this.add(treeId(index), point, 100, 30)
    for (const [index, point] of bushes.entries()) this.add(bushId(index), point, 24, 25)
    for (const [index, point] of boulders.entries()) this.add(boulderId(index), point, 27, 23)
    for (const [index, point] of mushrooms.entries()) this.add(mushroomId(index), point, 33, 22)
    this.add('orchard', orchard, 81, 43)
    for (const id of buildingIds) {
      const height = isYardProp(id) ? yardHeight[id] ?? 45 : id === 'gate' ? 111 : id === 'bridge' ? 88 : 137
      this.add(id, buildingSites[id], height, siteRadius(id))
    }
    for (const [index, site] of fenceSites.entries()) this.add(`fence-${index}`, site, 53, 38).clickable = false
    for (const plot of plots) this.add(plot.id, plot, 100, 30)
    const prepare = (id: string, bend: number, drops: number, castsShadow = true) => {
      const node = this.nodes.get(id)!
      node.prepareStorm(castsShadow ? this.casts : undefined, this.sprayLayer, bend, drops)
      this.stormNodes.push(node)
    }
    for (const index of trees.keys()) {
      const key = treeAsset(index, 'Літо')
      prepare(treeId(index), key.startsWith('birch') ? .095 : key.startsWith('spruce') ? .032 : .061, 0)
    }
    for (const index of bushes.keys()) prepare(bushId(index), .13, 0, false)
    for (const index of boulders.keys()) prepare(boulderId(index), 0, 1, false)
    prepare('orchard', .086, 0)
    prepare('cabin', 0, 6)
    prepare('tent', 0, 3)
    for (const id of buildingIds) if (!isYardProp(id) || id === 'kennel') prepare(id, 0, 3)
    for (const animal of animalViews) {
      this.add(animal.sprite, animal.center, animal.size, animal.size * .66)
    }
    this.hero = this.add('hero', heroStart, 36, 15)
    this.visitor = this.add('guest', home, 46, 18)
    this.elder = this.add('elder', elderPlace, 35, 16)
    this.merchant = this.add('merchant', merchantPlace, 55, 19)
    this.spouse = this.add('spouse', home, 36, 16)
    container.append(app.canvas)
    app.canvas.setAttribute('aria-label', 'Ізометрична карта околиць ґражди')
    this.camera = new Camera(app.canvas, this.toWorld, slope)
    app.stage.eventMode = 'static'
    app.stage.hitArea = app.screen
    this.room.root.eventMode = 'none'
    this.world.eventMode = 'static'
    this.world.interactiveChildren = false
    this.world.hitArea = { contains: () => true }
    app.stage.on('pointermove', event => {
      this.hovered = event.pointerType !== 'mouse' || event.buttons ? undefined
        : this.indoors ? this.room.pick(event.global, true) : this.pick(this.world.toLocal(event.global))
    })
    app.canvas.addEventListener('pointerleave', () => { this.hovered = undefined })
    this.camera.onTap = point => {
      if (this.changing || document.querySelector('dialog[open]')) return
      if (this.indoors) {
        const furniture = this.room.pick(point)
        const local = this.room.local(point)
        const accepted = furniture ? onTarget(furniture) !== false : !!onMove(local, false)
        if (this.indoors) this.feedback.tap(local, !accepted ? 'blocked' : furniture ? 'work' : 'walk')
        return
      }
      const local = this.world.toLocal(point)
      const slot = this.selectedProp === undefined ? undefined : this.pickYardSlot(local)
      const hit = slot === undefined ? this.pick(local) : `yard-slot-${slot}`
      if (hit) {
        const accepted = onTarget(hit) !== false
        if (!this.swapping) this.feedback.tap(local, accepted ? 'work' : 'blocked')
      } else if (!this.swapping) {
        const requested = slope ? { x: local.x * mapSize / slope.width, y: local.y * mapSize / slope.height } : unproject(local)
        const destination = onMove(requested, !!slope)
        this.feedback.tap(local, destination ? 'walk' : 'blocked')
      }
    }
  }

  static async create(container: HTMLElement, onTarget: (id: string) => boolean | void,
    onMove: (point: Point, painted: boolean) => Point | undefined, library: SpriteLibrary, initialSeason: Season) {
    let season = initialSeason
    let slope = await loadSlope(season)
    if (!slope && season !== 'Весна') {
      season = 'Весна'
      slope = await loadSlope(season)
    }
    const app = new Application()
    const quality = () => renderQuality(window.innerWidth, window.innerHeight, window.devicePixelRatio,
      window.matchMedia('(pointer: coarse)').matches)
    await app.init({
      resizeTo: container, backgroundColor: 0x273c32, autoStart: false,
      // The painted map and sprite assets already use filtered textures.
      antialias: false,
      resolution: quality().resolution, autoDensity: true,
      preference: 'webgl', preferWebGLVersion: 2, powerPreference: 'low-power',
    })
    const gl = (app.renderer as WebGLRenderer).gl
    const textureLimit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
    if (slope) checkSlopeSize(slope, textureLimit)
    const scene = new Scene(app, container, onTarget, onMove, library, season, slope, textureLimit)
    let cap = Infinity
    let sampleSeconds = 0, frames = 0, goodSeconds = 0
    const updateQuality = () => {
      const { resolution, particles, maxFPS } = quality()
      const next = Math.min(resolution,cap)
      if (app.renderer.resolution !== next) app.renderer.resize(container.clientWidth, container.clientHeight, next)
      app.ticker.maxFPS = maxFPS
      scene.atmosphere.budget.limit = particles
    }
    updateQuality()
    window.addEventListener('resize', updateQuality)
    // Adapt only after sustained pressure. Never change the CSS viewport or
    // input coordinates, and wait for stable recovery before restoring HiDPI.
    app.ticker.add(ticker => {
      if (ticker.elapsedMS > 500 || document.hidden) return
      sampleSeconds += ticker.elapsedMS / 1000
      frames++
      if (sampleSeconds < 2) return
      const fps = frames / sampleSeconds
      goodSeconds = fps > 55 ? goodSeconds + sampleSeconds : 0
      sampleSeconds = frames = 0
      if (fps < 32 && cap > 1 && app.renderer.resolution > 1) {
        cap = 1
        updateQuality()
      } else if (cap === 1 && goodSeconds >= 10) {
        cap = Infinity
        goodSeconds = 0
        updateQuality()
      }
    })
    return scene
  }

  reset(state: GameState) {
    this.traces.reset()
    this.fall = this.settling = this.transition = undefined
    this.dip.visible = false
    this.walkers.reset()
    this.room.walkers.reset()
    this.displayHero = this.displayMerchant = this.displayGuest = this.displaySpouse = this.displayElder = undefined
    this.feedback.reset()
    this.hovered = undefined
    this.storm.reset()
    this.time = this.animalTime = this.workTime = 0
    this.trip = undefined
    this.workJob = undefined
    this.workMotion(undefined, 0)
    for (const node of this.nodes.values()) {
      node.offset.position.set(0)
      node.direction = 0
      node.offset.scale.set(1)
      node.offset.rotation = 0
      node.draw('reset', emptyArt)
    }
    this.season = seasonAt(state.hours)
    this.slope?.reset(this.season)
    this.camera.reset(state.hero.position)
  }

  interior(indoors: boolean) {
    if (indoors === (this.transition?.indoors ?? this.indoors)) return
    this.transition = { indoors, time:0 }
    this.camera.cancelGesture()
  }

  private fade(dt:number) {
    const change = this.transition
    if (!change) return
    change.time += dt
    this.dip.visible = change.time < .2
    this.dip.setSize(this.app.screen.width, this.app.screen.height)
    this.dip.alpha = Math.sin(Math.PI*Math.min(1,change.time/.2))
    if (change.time < .1) return
    if (change.time >= .2) this.transition = undefined
    const { indoors } = change
    if (this.indoors !== indoors) {
      this.camera.cancelGesture()
      this.feedback.reset()
      this.hovered = undefined
    }
    this.camera.indoors = indoors
    this.indoors = indoors
    this.room.root.visible = indoors
    this.world.visible = this.atmosphere.root.visible = this.markers.root.visible = !indoors
  }

  finish(job:Order) {
    const node = this.nodes.get(job.target)
    if (!node || this.indoors) return
    const { x,y } = node.root
    if (job.action === 'chop' || job.action === 'chopGrove') {
      const reach = node.height * node.worldScale
      let left = 0, right = 0
      for (const other of this.nodes.values()) {
        if (other === node || !other.root.visible || Math.abs(other.root.y-y) > 65) continue
        const dx = other.root.x-x
        if (Math.abs(dx) > reach) continue
        const weight = other === this.hero ? 10 : 1
        if (dx < 0) left += weight
        else right += weight
      }
      this.fall = { tree:node, direction:left > right ? 1 : -1, time:0 }
    } else if (Object.hasOwn(construction, job.action)) {
      this.settling = {node,time:0}
      this.traces.burst(x,y)
    }
  }

  private animateFinish(dt:number) {
    const fall = this.fall
    if (fall) {
      const { tree, direction } = fall
      const t = (fall.time += dt) / .42
      tree.offset.rotation = t < 1 ? direction * 1.52 * t*t : 0
      if (t >= 1) {
        this.traces.burst(tree.root.x + direction*tree.height*tree.worldScale*.58,tree.root.y)
        this.fall = undefined
      }
    }
    const settle = this.settling
    if (settle) {
      const t = (settle.time += dt) / .46
      const compression = t < 1 ? .14 * Math.sin(t*11) * (1-t)**2 : 0
      settle.node.offset.scale.set(1 + compression*.5, 1 - compression)
      if (t >= 1) this.settling = undefined
    }
  }

  focusObject(id: string) {
    const node = this.nodes.get(id)
    if (node) this.camera.glideTo(node.root.position)
  }

  heroAnchor() {
    const room = this.room.root
    if (this.indoors && this.room.feet) return { x:room.x + this.room.feet.x*room.scale.x, y:room.y + (this.room.feet.y-80)*room.scale.y }
    const hero = this.screenBounds('hero')
    return hero ? {x:hero.x,y:hero.top} : {x:this.app.screen.width/2,y:140}
  }

  screenBounds(id: string) {
    const node = this.nodes.get(id)
    if (this.indoors || !node?.root.visible || !node.clickable) return
    const scale = this.camera.scale * node.worldScale
    const x = this.world.x + node.root.x * this.camera.scale + node.offset.x * scale
    const y = this.world.y + node.root.y * this.camera.scale + node.offset.y * scale
    const half = node.groundWidth * scale / 2
    return { x, left: x - half, right: x + half, top: y + node.top * scale, bottom: y + node.bottom * scale }
  }

  yardSwap(active: boolean, selected?: YardProp) {
    this.swapping = active
    this.selectedProp = selected
  }

  render(state: GameState, dt: number, selected: boolean, target: string | undefined, eventOpen: boolean, moving: boolean,
    preview: AtmospherePreview, speed: GameState['speed'], route?: WalkingRoute, conversation?: string) {
    const wasInside = this.indoors
    this.fade(dt)
    if (wasInside !== this.indoors) route = undefined
    this.workImpact = this.axeImpact = false
    this.time += dt
    const screen = this.app.screen
    const requested = preview.season ?? seasonAt(state.hours)
    if (requested !== this.season) {
      this.library.get(heroAsset(state, 'full', eventOpen, requested), true)
      if (state.family.spouse) this.library.get(spouseAsset(state, 'full', eventOpen, requested), true)
    }
    this.camera.resize(screen.width, screen.height)
    this.camera.update(dt)
    this.slope?.update(requested, state, slopeFootprints(state))
    this.season = this.slope?.season ?? requested
    const people = this.people = presence(state, preview, this.season)
    this.storm.update(dt, state.hours, people.storm, preview.weather === 'storm')
    this.traces.snow = this.season === 'Зима'
    this.traces.wet = people.weather === 'storm' || people.weather === 'rain'
    this.animateFinish(dt)
    this.traces.update(dt)
    if (this.indoors) {
      this.room.render(state, screen.width, screen.height, target, eventOpen, speed ? dt : 0, moving || !!route, people, this.storm,
        this.time, this.hovered, selected, route?.target, conversation)
      this.camera.positionRoom(this.room.root, dt, !!target)
      this.feedback.update(dt, this.time, this.room.root, this.room.feet ?? state.room.position, route)
      return people
    }
    const focus = selected ? this.hero : target && this.nodes.get(target)
    if (focus && (screen.width <= 920 || screen.height <= 520)) {
      const half = Math.abs(focus.groundWidth) * focus.worldScale / 2
      const hero = this.hero.root.visible ? this.hero : focus
      const x = focus.root.x, y = focus.root.y
      this.camera.frame(screen.width, screen.height, dt,
        Math.min(x - half, hero.root.x - 26), Math.max(x + half, hero.root.x + 26),
        Math.min(y + focus.top * focus.worldScale, hero.root.y - 80),
        Math.max(y + focus.bottom * focus.worldScale, hero.root.y + 10))
    }
    const { center, scale } = this.camera
    this.atmosphere.budget.sample(dt)
    this.world.scale.set(scale)
    this.world.position.set(screen.width / 2 - center.x * scale, screen.height / 2 - center.y * scale)
    this.markers.root.position.copyFrom(this.world.position)
    this.markers.root.scale.set(scale)
    this.slopeWater?.update(this.time, this.season, this.storm.rain)
    if (this.water) this.water.alpha = .72 + Math.sin(this.time * 1.25) * .22
    this.markers.clear()
    this.swapMarkers.visible = this.swapping
    this.renderProps(state, target)
    for (const id of ['woodshed','haystack',...gardenIds,'orchard']) this.nodes.get(id)!.blend(dt)
    if (this.swapping) this.renderSwap(state)
    this.walkers.update(state)
    for (let i = 0; i < 3; i++) {
      const id = 'worker-' + i, worker = state.dynasty.workers[i]
      const node = this.nodes.get(id) ?? this.add(id,home,40,18)
      node.clickable = false
      node.root.visible = !!worker && !people.inside(worker.hand)
      if (!node.root.visible) continue
      const target = worker.hand.job?.target ?? (worker.contract === 'shepherd' ? 'stable' : 'garden')
      const p = sitePosition(state,target)
      const feet = this.walkers.step(state,id,{ x:p.x + i*.54, y:p.y + 1.34 },dt*4)
      const pose = worker.hand.job ? { lean: Math.sin(this.time*4)*.12, push:0, toward:-1 } : undefined
      this.animatePerson(node, undefined, feet, dt, visitorAsset('worker',pose ? 'work' : 'idle'),pose)
    }
    this.renderAnimals(state, dt * Math.sqrt(speed), people)
    this.hero.root.visible = !away(state, 'hero')
    const job = this.hero.root.visible ? state.hero.queue[0] : undefined
    if (job) {
      this.preloadJob(state, job.target, job.action)
      if (usesWorkSprite(job.action)) this.library.get(this.season === 'Зима' ? 'hero_winter_full' : 'hero_work_full', true)
    }
    const work = !moving && !route && !!job && job.progress > 0 && usesWorkSprite(job.action) ? job : undefined
    const motion = this.workMotion(work, speed ? dt : 0)
    const heroSprite = heroAsset(state, 'full', eventOpen && !work, this.season)
    const position = job && onTrail(job.target) ? this.tripPosition(state,job) : state.hero.position
    if (this.trip && this.trip.job !== job) this.trip = undefined
    if (this.hero.root.visible) this.displayHero = this.animatePerson(this.hero, this.displayHero, position, dt,
      heroSprite, motion, route?.path[0])
    this.spouse.root.visible = people.spouse === 'yard'
    if (this.spouse.root.visible) {
      const duty = state.dynasty.spouse.job?.target
      const spot = duty ? sitePosition(state, duty) : state.family.spouseType === 'polissia' ? bushes[0] : plots[1]
      this.displaySpouse = this.animatePerson(this.spouse, this.displaySpouse, this.walkers.step(state,'spouse',{ x: spot.x + .95, y: spot.y + .95 }, dt*4), dt,
        spouseAsset(state, 'full', eventOpen, this.season))
    }
    const guest = state.guest
    this.visitor.root.visible = guest.phase !== 'pending' && guest.phase !== 'done'
    this.visitor.clickable = guest.phase === 'waiting'
    if (this.visitor.root.visible) {
      this.displayGuest = this.animatePerson(this.visitor, this.displayGuest, guest.position, dt, visitorAsset('petro_boichuk','idle'))
      if (guest.phase === 'waiting') this.faceCamp(this.visitor)
    }
    const approach = elderApproach(state)
    this.elder.clickable = elderPresent(state) && !people.elderInside
    this.elder.root.visible = !!approach || this.elder.clickable
    if (this.elder.root.visible) {
      const bench = sitePosition(state, 'bench')
      const seated = elderLodges(state) && !state.elder.visit && state.buildings.bench
      const spot = seated ? { x: bench.x - .55, y: bench.y + .35 } : elderLodges(state) ? {x: plots[0].x + 2, y: plots[0].y + 1} : elderPlace
      this.displayElder = this.animatePerson(this.elder, this.displayElder,
        this.walkers.step(state,'elder',spot,dt*1.5,approach ?? spot), dt, elderAsset(this.season, 'idle'))
      if (!approach) this.faceCamp(this.elder)
    }
    this.merchant.root.visible = openMarket(state, 'merchant')
    if (!this.merchant.root.visible) this.displayMerchant = undefined
    else {
      const elapsed = state.hours - (state.market.merchantUntil - 72)
      const t = Math.min(1, Math.max(0, elapsed * 4))
      const spot = this.walkers.step(state,'merchant',merchantPlace,dt*2.4,t < 1 ? entrance : merchantPlace)
      this.displayMerchant = this.animatePerson(this.merchant, this.displayMerchant, spot, dt, visitorAsset('merchant','idle'))
      if (t === 1) this.faceCamp(this.merchant)
    }
    if (this.halo) for (const copy of this.halo) copy.visible = false
    const outlined = target ?? this.selectedProp ?? job?.target ?? route?.target ?? this.hovered
    for (const [id, node] of this.nodes) {
      if (!node.root.visible || !node.clickable) continue
      const active = target === id || conversation === id || this.selectedProp === id ||
        job?.target === id || route?.target === id || (id === 'hero' && (selected || !!job || !!route))
      const hover = this.hovered === id
      const actor = actorColor(id)
      if (actor) {
        if (active || hover) this.markers.mark(node.root, Math.max(12 / scale, node.groundWidth * .59 * node.worldScale), actor, this.time, true, scale)
      } else {
        const color = active ? objectColor(id, state.plots[id]?.stage) : hover ? colors.hover : undefined
        if (id === outlined) this.halo = node.glow(this.halo, color, scale)
        if (active && color) {
          const radius = node.groundWidth * (node.matureTree ? .29 : .53) * node.worldScale
          this.markers.mark(node.root, radius, color, this.time, false, scale)
        }
      }
    }
    this.feedback.update(dt, this.time, this.world, this.hero.root, route, this.toWorld)
    this.effects(state, people)
    return people
  }

  // A round trip uses the existing path finder once. Job progress determines the
  // position on both legs, including when resuming a save on the return journey.
  private tripPosition(state:GameState, job:Order): Point {
    if (job !== this.trip?.job) {
      const origin = state.hero.position
      const path = [origin,...walkPath(state,sitePosition(state,job.target),true,'approach')]
      const lengths = [0]
      for (let i=1; i<path.length; i++)
        lengths.push(lengths[i-1]+Math.hypot(path[i].x-path[i-1].x,path[i].y-path[i-1].y))
      this.trip = { job,path,lengths,total:lengths[lengths.length-1] }
    }
    const {path,lengths,total} = this.trip
    const t = job.progress/actions[job.action].hours
    const distance = total*Math.min(1,t/.42,(1-t)/.42)
    for (let i=1; i<lengths.length; i++) {
      if (lengths[i] < distance) continue
      const fraction = (distance-lengths[i-1]) / (lengths[i]-lengths[i-1] || 1)
      const a = path[i-1], b = path[i]
      return { x:a.x+(b.x-a.x)*fraction, y:a.y+(b.y-a.y)*fraction }
    }
    return path[path.length-1]
  }

  private faceCamp(view: ObjectView) {
    view.direction = facing(view.direction, this.toWorld(fire).x - view.root.x)
    view.offset.scale.x = view.native * view.direction * Math.abs(view.offset.scale.x)
  }

  private renderProps(state: GameState, target: string | undefined) {
    const natureTint = seasonalTint[this.season]
    this.nodes.get('tent')!.root.visible = state.camp !== 'packed'
    if (state.camp !== 'packed') this.drawSprite('tent', camps[state.camp].sprite, natureTint, true)
    this.nodes.get('fire')!.root.visible = !state.fireRemoved
    if (!state.fireRemoved) this.drawSprite('fire', 'campfire', campfireLit(state) ? undefined : 0x777883, true)
    for (const [index, stage] of state.trees.entries()) {
      const node = this.nodes.get(treeId(index))!
      node.root.visible = stage !== 'cleared'
      if (!node.root.visible || node === this.fall?.tree) continue
      node.matureTree = stage === 'tree'
      node.height = node.matureTree ? 236 + index % 5 * 11 : 18
      node.width = node.matureTree ? 39 : 15
      this.drawSprite(node.id, node.matureTree ? treeAsset(index, this.season) : 'stump', natureTint)
    }
    for (const [index, readyAt] of state.bushes.entries()) {
      this.drawSprite(bushId(index), berryYield(state.hours) && readyAt <= state.hours ? 'berries_herbs' : 'berries_herbs_empty', natureTint)
    }
    for (const [index, cleared] of state.boulders.entries()) {
      const id = boulderId(index)
      this.nodes.get(id)!.root.visible = !cleared
      if (!cleared) this.drawSprite(id, 'boulder', natureTint)
    }
    const porciniSeason = (this.season === 'Літо' || this.season === 'Осінь') && porciniSeasonAt(state.hours)
    for (const [index, readyAt] of state.mushrooms.entries()) {
      const id = mushroomId(index)
      const visible = porciniSeason && readyAt <= state.hours
      this.nodes.get(id)!.root.visible = visible
      if (visible) this.drawSprite(id, 'porcini_mushrooms', natureTint)
    }
    const orchardNode = this.nodes.get('orchard')!
    orchardNode.root.visible = state.orchardReadyAt !== null || target === 'orchard' || state.hero.queue[0]?.target === 'orchard'
    if (state.orchardReadyAt !== null) this.drawSprite('orchard', appleAsset(state, this.season), natureTint)
    else if (orchardNode.root.visible) orchardNode.draw('empty', clearPlot)
    for (const plot of plots) {
      const node = this.nodes.get(plot.id)!
      if (node === this.fall?.tree) continue
      const { stage, readyAt } = state.plots[plot.id]
      node.matureTree = stage === 'tree'
      node.height = node.matureTree ? 248 : stage === 'fortress' ? 225 : dwellingPhase(stage) ? 236 : stage === 'stump' ? 18 : stage === 'rocks' ? 27 : 54
      node.width = stage === 'tree' ? 38 : stage === 'stump' ? 15 : stage === 'rocks' ? 23
        : siteRadius(plot.use, stage === 'fortress')
      if (dwellingPhase(stage)) this.drawSprite(plot.id, dwelling[stage].sprite, natureTint)
      else if (stage === 'tree') this.drawSprite(plot.id, treeAsset(plot.use === 'cabin' ? 0 : 3, this.season), natureTint)
      else if (stage === 'stump') this.drawSprite(plot.id, 'stump', natureTint)
      else if (stage === 'rocks') this.drawSprite(plot.id, 'boulder', natureTint)
      else if (stage === 'tilled') this.drawSprite(plot.id, 'garden_empty', natureTint)
      else if (stage === 'sown') this.drawSprite(plot.id, readyAt <= state.hours ? 'garden_ripe' : 'garden_plot', natureTint)
      else node.draw(stage, clearPlot)
    }
    for (const id of buildingIds) {
      const level = state.buildings[id]
      const node = this.nodes.get(id)!
      if (isYardProp(id)) node.place(this.toWorld(sitePosition(state, id)))
      node.root.visible = level > 0 || id === 'bridge' || target === id || state.pausedWork.some(job => job.target === id) || state.hero.queue[0]?.target === id
      const phase = buildings[id].phases[level - 1]
      if (!phase) {
        if (id === 'bridge') node.draw('water',waterSource)
        else node.draw('empty', clearPlot)
        continue
      }
      let sprite = phase.sprite
      if (id === 'gate' && gateOpen(state)) sprite = gateOpenSprites[level - 1]
      if (id === 'woodshed' && state.stock.wood >= woodshedThreshold) sprite = 'drovitnia'
      if (id === 'haystack' && state.stock.hay > 0) sprite = state.stock.hay > hayCapacity / 2 ? 'haystack' : 'haystack_half'
      this.drawSprite(id, sprite, natureTint)
    }
    const gateLevel = state.buildings.gate
    for (const index of fenceSites.keys()) {
      const id = `fence-${index}`
      this.nodes.get(id)!.root.visible = gateLevel > 0
      if (gateLevel) this.drawSprite(id, fenceSprites[gateLevel - 1], natureTint)
    }
    // These states can change without a construction order.
    this.library.get('berries_herbs_empty')
    if (gardenIds.some(id => state.plots[id].stage === 'sown')) this.library.get('garden_ripe')
    if (gateLevel) {
      this.library.get(gateOpenSprites[gateLevel - 1])
      this.library.get(buildings.gate.phases[gateLevel - 1].sprite)
    }
    if (state.buildings.woodshed) {
      this.library.get('drovitnia')
      this.library.get('drovitnia_empty')
    }
    if (state.buildings.haystack) {
      this.library.get('haystack_base')
      this.library.get('haystack_half')
      this.library.get('haystack')
    }
  }

  private renderSwap(state: GameState) {
    const key = [this.camera.scale, this.selectedProp, ...state.yardPropSlots.map(p => p && p + state.buildings[p])].join(',')
    if (this.swapKey === key) return
    this.swapKey = key
    this.swapMarkers.clear()
    const radius = 12 / this.camera.scale
    for (const [index, slot] of yardPropSlots.entries()) {
      const prop = state.yardPropSlots[index]
      const occupied = prop !== null && state.buildings[prop] > 0
      if (!occupied && !this.selectedProp) continue
      const { x, y } = this.toWorld(slot)
      const selected = prop !== null && this.selectedProp === prop
      this.swapMarkers.circle(x, y, selected ? radius * 1.22 : radius)
        .fill({ color: selected ? 0x9d5f27 : 0x273c32, alpha: .86 })
        .stroke({ color: selected ? 0xffe3a6 : 0xf1cb83, width: 2 / this.camera.scale })
      if (occupied) this.swapMarkers.circle(x, y, radius * .28).fill(0xf1cb83)
    }
  }

  private pickYardSlot(point: Point) {
    let best = 22 / this.camera.scale
    let winner: number | undefined
    for (const [index, slot] of yardPropSlots.entries()) {
      const { x, y } = this.toWorld(slot)
      const distance = Math.hypot(x - point.x, y - point.y)
      if (distance <= best) {
        winner = index
        best = distance
      }
    }
    return winner
  }

  private preloadJob(state: GameState, target: string, action: string) {
    if (dwellingPhase(action)) this.library.get(dwelling[action].sprite)
    else if (action === 'kurenFrame' || action === 'kuren') this.library.get(camps[action].sprite)
    else if (action === 'chop' || action === 'chopGrove') this.library.get('stump')
    else if (action === 'plantApple') {
      this.library.get('apple_tree_blossom')
      this.library.get('apple_tree_empty')
      this.library.get('apple_tree')
    }
    else if (action === 'till') this.library.get('garden_empty')
    else if (action.startsWith('sow')) this.library.get('garden_plot')
    else if (Object.hasOwn(buildings, target)) {
      const id = target as BuildingId
      const next = buildings[id].phases[state.buildings[id]]
      if (next?.action === action) this.library.get(next.sprite)
    }
  }

  private drawSprite(id: string, key: SpriteKey, tint?: number, priority = false) {
    const texture = this.library.get(key, priority)
    if (texture) this.nodes.get(id)!.draw(key, emptyArt, texture, tint)
  }

  private renderAnimals(state: GameState, dt: number, people: Presence) {
    this.animalTime += dt
    const visible = visibleAnimals(state, people.hour, this.season === 'Зима', people.storm)
    for (const [index, animal] of animalViews.entries()) {
      const node = this.nodes.get(animal.sprite)!
      node.root.visible = visible.includes(animal)
      if (!node.root.visible) continue
      this.drawSprite(node.id, animal.sprite)
      const stride = this.animalTime * (.34 + index % 4 * .055) + index * 2.4
      const stationary = animal.sprite === 'cat_ward'
      const kennel = animal.sprite === 'shepherd_dog' || animal.sprite === 'puppy' ? sitePosition(state, 'kennel') : buildingSites.kennel
      const move = (phase: number) => ({
        x: animal.center.x + kennel.x - buildingSites.kennel.x + Math.sin(phase) * animal.roam.x,
        y: animal.center.y + kennel.y - buildingSites.kennel.y + Math.sin(phase * .76 + index) * animal.roam.y,
      })
      const goal = move(stride)
      if (animal.shelter && people.storm) {
        const base = sitePosition(state,animal.shelter)
        goal.x += (base.x - goal.x)*.62*this.storm.peak
        goal.y += (base.y - goal.y)*.49*this.storm.peak
      }
      const position = this.toWorld(this.walkers.step(state,node.id,goal,stationary ? 0 : dt*1.5))
      const direction = position.x >= node.root.x ? 1 : -1
      node.place(position)
      node.offset.scale.x = direction
      node.offset.scale.y = stationary ? 1 : 1 + Math.sin(this.animalTime * 3 + index) * .025
      node.offset.y = stationary ? 0 : -Math.abs(Math.sin(this.animalTime * 4 + index)) * .95
    }
  }

  private add(id: string, position: Point, height: number, width: number) {
    const object = new ObjectView(this.props, id, this.objectScale)
    object.height = height
    object.width = width
    object.place(this.toWorld(position))
    this.nodes.set(id, object)
    return object
  }

  private pick({ x, y }: Point) {
    let winner: ObjectView | undefined
    let best = Infinity
    let painted: ObjectView | undefined
    for (const node of this.nodes.values()) {
      if (!node.root.visible || !node.clickable) continue
      if (this.swapping && !isYardProp(node.id)) continue
      const localX = (x - node.root.x) / node.worldScale
      const dx = Math.abs(localX)
      const dy = (y - node.root.y) / node.worldScale
      if (node.painted(localX,dy) && (!painted || painted.root.zIndex <= node.root.zIndex)) painted = node
      const width = Math.max(node.hitWidth, 22 / this.camera.scale / node.worldScale)
      const pad = Math.max(0, (44 / this.camera.scale / node.worldScale - (node.bottom - node.top)) / 2)
      if (dx > width || dy < node.top - Math.max(6, pad) || dy > node.bottom + Math.max(13, pad)) continue
      const score = dx / width + .36 * Math.abs(dy) / node.height - node.root.y * .00004
      if (score < best) {
        winner = node
        best = score
      }
    }
    return (painted ?? winner)?.id
  }

  private animatePerson(view: ObjectView, previous: Point | undefined, goal: Point, dt: number, asset?: SpriteKey, work?: WorkMotion, waypoint?: Point) {
    const point = previous ?? { ...goal }
    const startX = this.toWorld(point).x
    const dx = goal.x - point.x
    const dy = goal.y - point.y
    const walking = Math.hypot(dx, dy) > .045
    const lerp = this.walkers.clear(point,goal) ? 1 - Math.exp(-dt * 17) : 1
    point.x += dx * lerp
    point.y += dy * lerp
    view.place(this.toWorld(point))
    const time = this.time
    if (asset) this.drawSprite(view.id, asset)
    else {
      const role = view === this.merchant ? 'merchant' : view === this.visitor ? 'petro_boichuk' : 'worker'
      view.draw(role, g => folk(g,role))
    }
    const horizontal = this.toWorld(waypoint ?? goal).x - startX
    const walkCycle = walking && !work
    this.traces.step(view.id,view.root,walkCycle)
    view.direction = work ? work.toward : facing(view.direction || view.native, horizontal)
    const direction = view.direction * view.native
    view.offset.x = work ? work.push * work.toward / (this.camera.scale * view.worldScale) : 0
    view.offset.y = walkCycle ? -Math.abs(Math.sin(time * 18)) * 3.5 : 0
    view.offset.rotation = work ? work.lean * work.toward : walkCycle ? Math.sin(time * 18) * .067 : 0
    const size = asset ? 1 : .78
    view.offset.scale.set(direction * size, size * (walking || work ? 1 : 1 + .018 * Math.sin(time * 3)))
    return point
  }

  private workMotion(job: Order | undefined, dt: number): WorkMotion | undefined {
    this.atmosphere.impact(-1)
    if (this.shaking && this.shaking !== this.fall?.tree) this.shaking.offset.rotation = 0
    this.shaking = undefined
    if (this.workJob !== job) this.workTime = 0
    this.workJob = job
    const target = job && this.nodes.get(job.target)
    if (!job || !target) return
    const toward = Math.sign(target.root.x - this.hero.root.x) || 1
    if (!dt) return { toward, lean: 0, push: 0 }
    this.workTime += dt
    const phase = (this.workTime / .62) % 1
    const strike = Math.sin(phase * Math.PI * 2)
    const chopping = job.action === 'chop' || job.action === 'chopGrove'
    const woodwork = chopping || job.action === 'uproot' || job.action === 'sawBoards'
    const masonry = job.action === 'till' || job.action === 'clear' || job.action === 'gatherStone' || job.action === 'repairSite' ||
      job.action === 'makeTools' || job.action === 'honeAxe' || job.action === 'forgeAxe' || Object.hasOwn(construction, job.action)
    const impact = (phase - .25) * .62
    this.workImpact = (woodwork || masonry) && impact >= 0 && impact < dt
    this.axeImpact = (chopping || job.action === 'uproot') && this.workImpact
    if (chopping && this.workImpact) this.traces.burst(target.root.x, target.root.y + target.top * target.worldScale * .58, true)
    if ((woodwork || masonry) && impact >= 0 && impact < .32) {
      if (chopping && impact < .15) {
        target.offset.rotation = toward * Math.cos(impact * 52) * (1 - impact / .15) * .021
        this.shaking = target
      }
      const height = chopping ? 19 : woodwork || job.action === 'clear' || job.action === 'gatherStone' ? 10 : 22
      this.atmosphere.impact(impact / .32, target.root.x, target.root.y - height * target.worldScale, toward, woodwork)
    }
    return { toward, lean: strike * .06, push: Math.max(0, strike) * 3.6 }
  }

  private effects(state: GameState, { weather, hour: hours }: Presence) {
    const { width, height } = this.app.screen
    const storm = this.storm
    const sourceX = (width * storm.origin - this.world.x) / this.camera.scale
    this.sprayLayer.position.copyFrom(this.world.position)
    this.sprayLayer.scale.set(this.camera.scale)
    const density = this.atmosphere.budget.count(6)
    for (const node of this.stormNodes) {
      const x = this.world.x + node.root.x * this.camera.scale
      const y = this.world.y + node.root.y * this.camera.scale
      const margin = (node.height + node.width + 80) * node.worldScale * this.camera.scale
      node.stormEffects(storm, sourceX, density, x > -margin && x < width + margin && y > -margin && y < height + margin)
    }
    this.eveningShadows.visible = false
    const evening = Math.max(0, 1 - Math.abs(hours - 18.8) / 2.4) * (weather === 'clear' ? 1 : .3)
    if (evening > .02) {
      this.eveningShadows.visible = true
      let index = 0
      for (const node of this.nodes.values()) {
        if (!node.root.visible || !node.hasImage || (node.height < 52 && !node.matureTree)) continue
        const shade = this.eveningShadows.children[index++] as Sprite
        const reach = node.height * node.worldScale * (.42 + evening * .4)
        shade.visible = true
        shade.position.set(node.root.x + reach * .42, node.root.y + reach * .13)
        shade.setSize(reach * 2.3, node.groundWidth * node.worldScale)
        shade.alpha = evening * .42
      }
      for (;index < this.eveningShadows.children.length;index++) this.eveningShadows.children[index].visible = false
    }
    const time = this.time
    const burning = campfireLit(state)
    const hearth = this.nodes.get('fire')!.root
    const job = state.hero.queue[0]
    this.steam.draw(!!job?.progress && job.target === 'fire' && job.action.startsWith('cook'), time, hearth.x, hearth.y - 23)
    const fx = this.world.x + hearth.x * this.camera.scale, fy = this.world.y + hearth.y * this.camera.scale
    this.sparks.visible = this.flames.visible = burning && fx > -100 && fx < width + 100 && fy > -100 && fy < height + 200
    if (this.flames.visible) {
      this.flames.skew.x = Math.sin(time * 11) * .1
      this.flames.scale.y = fireScale * (1 + Math.sin(time * 9) * .15)
      const count = this.atmosphere.budget.count(sparks.length)
      for (let index = 0; index < sparks.length; index++) {
        const sprite = this.embers[index]
        sprite.visible = index < count
        if (!sprite.visible) continue
        const item = sparks[index]
        const phase = (time * (index < 8 ? .63 : .27) + item.offset) % 1
        const sx = Math.sin(phase * 6 + item.offset) * phase * 12 + item.drift * phase * 32
        const sy = -13 - phase * (index < 8 ? 51 : 85)
        sprite.position.set(sx,sy)
        sprite.setSize(index < 8 ? 5 - phase * 3 : 5 + phase * 20)
        sprite.alpha = (1 - phase) * (index < 8 ? .88 : .17)
      }
    }
    const stage = state.plots.cabin.stage
    const cabin = this.nodes.get('cabin')!
    const fixtures = stage === 'roof' || stage === 'fortress' ? houseLights[stage] : undefined
    const lamps = this.atmosphere
    lamps.windows[0].strength = lamps.windows[1].strength = lamps.chimney.strength = 0
    if (fixtures && cabin.hasImage) {
      for (let i = 0; i < fixtures.windows.length; i++) {
        cabin.placeLight(lamps.windows[i], fixtures.windows[i], state.stoveHours > 0 ? 1 : .42)
      }
      if (state.stoveHours > 0 || this.season === 'Зима') cabin.placeLight(lamps.chimney, fixtures.chimney)
    }
    lamps.hearth.strength = Number(burning)
    for (let i = 0; i < stations.length; i++) {
      const id = stations[i]
      const node = this.nodes.get(id)!
      const active = state.hero.queue[0]?.target === id && state.hero.queue[0].progress > 0
        || (id === 'forge' ? state.survival.forgeHours : state.survival.smokeHours) > 0
      const lit = active && state.buildings[id] >= (id === 'forge' ? 1 : 3) && !damageAt(state, id)
      node.placeLight(lamps.stations[i], stationLight, Number(lit))
    }
    lamps.render(this.app.renderer, time, hours, weather, width, height, this.world.position, this.camera.scale, cabin.root.y, storm)
    this.atmosphere.seasonal(time, this.season, hours, weather, state.trees)
  }
}
