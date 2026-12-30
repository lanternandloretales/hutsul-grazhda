import { Application, ColorMatrixFilter, Container, Graphics, Sprite, Texture, CanvasSource, type WebGLRenderer } from 'pixi.js'
import { spray } from './downpour'
import { porciniSeasonAt, seasonAt, type Season } from '../core/calendar'
import type { GameState } from '../core/state'
import { Storm } from '../core/storm'
import { dayPartHours, weatherAt, type AtmospherePreview } from '../core/weather'
import type { Order } from '../entities/person'
import { boulderId, bushId, mushroomId, sitePosition, treeId } from '../systems/actions'
import { animalViews, gateOpen, visibleAnimals } from '../systems/animals'
import { buildings, construction, dwelling, dwellingPhase, fenceSprites, gateOpenSprites, camps, hayCapacity, woodshedThreshold } from '../systems/construction'
import { elderApproach, elderLodges, elderPresent } from '../systems/elder'
import { away, openMarket } from '../systems/market'
import { damageAt } from '../systems/survival'
import { Camera } from '../world/camera'
import { boulders, buildingIds, buildingSites, bushes, elderPlace, entrance, fenceSites, fire, heroStart, home, isYardProp, mapSize, merchantPlace, mushrooms, orchard, plots, project, tent, trees, unproject, yardPropSlots, type BuildingId, type Point, type YardProp } from '../world/map'
import { flame, plotArt, portrait, shadow } from './art'
import { facing, groundCenter, nativeFacing, siteRadius, slopeScale } from './geometry'
import type { SpriteLibrary, SpriteTexture } from './sprites'
import type { SpriteKey } from './assetPaths'
import { checkSlopeSize, generator, loadSlope, makeTerrain, SeasonalSlope, zoneLabels } from './terrain'
import { SlopeTexture } from './slopeTexture'
import { SlopeClutter, SlopeWater, slopeFootprints } from './slopeClutter'
import { presence, type Presence } from './presence'
import { InteriorView } from './interior'
import { Atmosphere, type Lamp } from './atmosphere'
import { appleAsset, elderAsset, heroAsset, seasonalTreeAssets, spouseAsset, treeAsset, usesWorkSprite } from './variants'

type Draw = (g: Graphics) => void
type WorkMotion = { toward: number; lean: number; push: number }
const emptyArt: Draw = () => undefined
const masks = new WeakMap<SpriteTexture, Texture>()
function silhouette(image: SpriteTexture) {
  const cached = masks.get(image)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image.source.resource as HTMLCanvasElement, 0, 0)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, image.width, image.height)
  const texture = new Texture({ source: new CanvasSource({ resource: canvas, autoGenerateMipmaps: true }) })
  masks.set(image, texture)
  return texture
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

  stormEffects(storm: Storm, sourceX: number, density: number) {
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
  private halo?: Sprite[]
  glow(active: boolean, zoom: number) {
    if (active && this.image && !this.halo) {
      this.halo = Array.from({ length: 12 }, () => this.offset.addChildAt(new Sprite(), 0))
    }
    this.halo?.forEach((copy, i) => {
      copy.visible = active && !!this.image
      if (!copy.visible) return
      copy.texture = silhouette(this.image!)
      copy.anchor.copyFrom(this.sprite.anchor)
      copy.scale.copyFrom(this.sprite.scale)
      copy.tint = 0xf2d399
      copy.alpha = .42
      const angle = Math.PI * i / 6
      const radius = (i % 2 ? 3 : 1.6) / (zoom * this.worldScale)
      copy.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius)
    })
  }
  private outgoing?: Sprite
  private previous = ''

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
    if (this.image && image && key !== this.previous && ['woodshed','haystack','garden','orchard'].includes(this.id)) {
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
  private grade = new ColorMatrixFilter()
  private casts = new Container({ eventMode: 'none' })
  private sprayLayer = new Container({ eventMode: 'none' })
  private stormNodes: ObjectView[] = []
  private props = new Container({ sortableChildren: true })
  private eveningShadows = new Graphics()
  private markers = new Graphics()
  private swapMarkers = new Graphics()
  private atmosphere: Atmosphere
  private flames = new Graphics()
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
  private merchant: ObjectView
  private spouse: ObjectView
  readonly storm = new Storm()
  private time = 0
  private animalTime = 0
  private displayHero?: Point
  private displayMerchant?: Point
  private displayGuest?: Point
  private displayElder?: Point
  private displaySpouse?: Point
  private workJob?: Order
  private workTime = 0
  private hovered?: string
  private shaking?: ObjectView
  private moveMarker?: { point: Point; until: number }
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
    const target = hand.job?.target ?? (state.dynasty.workers[index].contract === 'shepherd' ? 'stable' : 'garden')
    const p = this.toWorld(sitePosition(state, target))
    return { x: this.world.x + p.x * this.camera.scale, y: this.world.y + p.y * this.camera.scale + 10 + index * 23 }
  }
  private swapping = false
  private selectedProp?: YardProp
  readonly camera: Camera
  season: Season

  private constructor(readonly app: Application, container: HTMLElement, onTarget: (id: string) => void,
    onMove: (point: Point, painted: boolean) => Point | undefined, private readonly library: SpriteLibrary, season: Season,
    slope?: Texture, textureLimit = Infinity) {
    const ground = new Container()
    this.season = season
    this.objectScale = slope ? slopeScale : 1
    this.toWorld = slope
      ? ({ x, y }) => ({ x: x / mapSize * slope.width, y: y / mapSize * slope.height })
      : project
    this.atmosphere = new Atmosphere(this.toWorld)
    this.room = new InteriorView(library, this.atmosphere.softLight)
    this.grade.matrix = [
      .970, .100, .010, 0, -.04,
      .030, 1.04, .010, 0, -.04,
      .030, .100, .950, 0, -.04,
      0, 0, 0, 1, 0,
    ]
    this.grade.enabled = false
    this.world.filters = [this.grade]
    if (slope) {
      const bakedDetail = new Container({ eventMode: 'none' })
      const detail = new SlopeTexture(bakedDetail, slope.width, slope.height)
      const clutter = new SlopeClutter(bakedDetail, slope.width, slope.height)
      this.slope = new SeasonalSlope(ground, { width: slope.width, height: slope.height }, season, slope,
        app.renderer as WebGLRenderer, textureLimit, season => this.library.preload(seasonalTreeAssets(season)),
        (season, state, footprints) => {
          detail.update(season)
          clutter.update(state, season, footprints)
        })
      this.slope.bakeRoot.addChild(bakedDetail)
      this.slopeWater = new SlopeWater(ground, slope.width, slope.height)
    } else {
      this.water = makeTerrain(ground, this.props)
      zoneLabels(ground)
    }
    this.world.addChild(ground, this.eveningShadows, this.casts, this.atmosphere.back, this.markers, this.props, this.swapMarkers)
    this.atmosphere.root.addChild(this.sprayLayer)
    app.stage.addChild(this.world, this.atmosphere.root, this.room.root)
    this.add('tent', tent, 105, siteRadius('tent'))
    const hearth = this.add('fire', fire, 37 * fireScale, 28 * fireScale)
    this.atmosphere.hearth.place(hearth.root.x, hearth.root.y - 9 * this.objectScale * fireScale, this.objectScale * fireScale)
    this.flames.scale.set(fireScale)
    this.flames.y = -16 * fireScale
    hearth.root.addChild(this.flames)
    for (const [index, point] of trees.entries()) this.add(treeId(index), point, 100, 30)
    for (const [index, point] of bushes.entries()) this.add(bushId(index), point, 24, 25)
    for (const [index, point] of boulders.entries()) this.add(boulderId(index), point, 27, 23)
    for (const [index, point] of mushrooms.entries()) this.add(mushroomId(index), point, 17, 10)
    this.add('orchard', orchard, 81, 43)
    for (const id of buildingIds) {
      const height = isYardProp(id) ? yardHeight[id] ?? 45 : id === 'gate' || id === 'bridge' ? 88 : 137
      this.add(id, buildingSites[id], height, siteRadius(id))
    }
    for (const [index, site] of fenceSites.entries()) this.add(`fence-${index}`, site, 38, 39).clickable = false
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
    // The stage clips input to the screen. Empty space on the edge can still be clamped to land.
    this.world.hitArea = { contains: () => true }
    this.world.on('pointermove', event => {
      this.hovered = event.pointerType === 'mouse' && !event.buttons ? this.pick(this.world.toLocal(event.global)) : undefined
    })
    app.canvas.addEventListener('pointerleave', () => { this.hovered = undefined })
    this.camera.onTap = point => {
      if (document.querySelector('dialog[open]')) return
      if (this.indoors) {
        const furniture = this.room.pick(point)
        if (furniture) onTarget(furniture)
        else onMove(this.room.local(point), false)
        return
      }
      const local = this.world.toLocal(point)
      const slot = this.selectedProp === undefined ? undefined : this.pickYardSlot(local)
      const hit = slot === undefined ? this.pick(local) : `yard-slot-${slot}`
      if (hit) {
        onTarget(hit)
      } else if (!this.swapping) {
        const requested = slope ? { x: local.x * mapSize / slope.width, y: local.y * mapSize / slope.height } : unproject(local)
        const destination = onMove(requested, !!slope)
        if (destination) this.moveMarker = { point: this.toWorld(destination), until: this.time + .7 }
      }
    }
  }

  static async create(container: HTMLElement, onTarget: (id: string) => void,
    onMove: (point: Point, painted: boolean) => Point | undefined, library: SpriteLibrary, initialSeason: Season) {
    let season = initialSeason
    let slope = await loadSlope(season)
    if (!slope && season !== 'Весна') {
      season = 'Весна'
      slope = await loadSlope(season)
    }
    const app = new Application()
    await app.init({
      resizeTo: container, backgroundColor: 0x273c32,
      // The painted map and sprite assets already use filtered textures.
      antialias: !slope,
      resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true,
      preference: 'webgl', preferWebGLVersion: 2, powerPreference: 'low-power',
    })
    const gl = (app.renderer as WebGLRenderer).gl
    const textureLimit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
    if (slope) checkSlopeSize(slope, textureLimit)
    return new Scene(app, container, onTarget, onMove, library, season, slope, textureLimit)
  }

  reset(state: GameState) {
    this.displayHero = this.displayMerchant = this.displayGuest = this.displaySpouse = this.displayElder = undefined
    this.moveMarker = undefined
    this.storm.reset()
    this.time = this.animalTime = this.workTime = 0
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
    if (this.indoors !== indoors) this.camera.cancelGesture()
    this.camera.indoors = indoors
    this.indoors = indoors
    this.room.root.visible = indoors
    this.world.visible = this.atmosphere.root.visible = !indoors
  }

  focusObject(id: string) {
    const node = this.nodes.get(id)
    if (node) this.camera.glideTo(node.root.position)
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
    preview: AtmospherePreview, speed: GameState['speed'], waypoint?: Point) {
    this.time += dt
    const screen = this.app.screen
    const requested = preview.season ?? seasonAt(state.hours)
    if (requested !== this.season) {
      this.library.get(heroAsset(state, 'full', eventOpen, requested), true)
      if (state.family.spouse) this.library.get(spouseAsset(state, 'full', eventOpen, requested), true)
    }
    this.camera.resize(screen.width, screen.height)
    this.camera.update(dt)
    this.slope?.update(requested, dt, state, slopeFootprints(state))
    this.season = this.slope?.season ?? requested
    const people = this.people = presence(state, preview, this.season)
    this.storm.update(dt, state.hours, people.storm, preview.weather === 'storm')
    if (this.indoors) {
      this.room.render(state, screen.width, screen.height, target, eventOpen, speed ? dt : 0, moving, people, this.storm)
      return
    }
    const { center, scale } = this.camera
    this.atmosphere.budget.sample(dt)
    this.world.scale.set(scale)
    this.world.position.set(screen.width / 2 - center.x * scale, screen.height / 2 - center.y * scale)
    this.slopeWater?.update(this.time, this.season, this.storm.rain)
    if (this.water) this.water.alpha = .72 + Math.sin(this.time * 1.25) * .22
    this.markers.clear()
    const marker = this.moveMarker
    if (marker && marker.until > this.time && !this.swapping) {
      const life = (marker.until - this.time) / .7
      const radius = (16 - life * 6) / scale
      this.markers.ellipse(marker.point.x, marker.point.y, radius, radius * .58)
        .stroke({ color: 0xffe2a5, width: 2 / scale, alpha: life })
    }
    this.swapMarkers.clear()
    this.renderProps(state, target)
    for (const id of ['woodshed','haystack','garden','orchard']) this.nodes.get(id)!.blend(dt)
    if (this.swapping) this.renderSwap(state)
    this.renderAnimals(state, dt * Math.sqrt(speed), people)
    this.hero.root.visible = !away(state, 'hero')
    const job = this.hero.root.visible ? state.hero.queue[0] : undefined
    if (job) {
      this.preloadJob(state, job.target, job.action)
      if (usesWorkSprite(job.action)) this.library.get(this.season === 'Зима' ? 'hero_winter_full' : 'hero_work_full', true)
    }
    const work = !moving && !!job && job.progress > 0 && usesWorkSprite(job.action) ? job : undefined
    const motion = this.workMotion(work, speed ? dt : 0)
    const heroSprite = heroAsset(state, 'full', eventOpen && !work, this.season)
    if (this.hero.root.visible) this.displayHero = this.animatePerson(this.hero, this.displayHero, state.hero.position, dt,
      heroSprite, motion, waypoint)
    this.spouse.root.visible = people.spouse === 'yard'
    if (this.spouse.root.visible) {
      const duty = state.dynasty.spouse.job?.target
      const spot = duty ? sitePosition(state, duty) : state.family.spouseType === 'polissia' ? bushes[0] : plots[1]
      this.displaySpouse = this.animatePerson(this.spouse, this.displaySpouse, { x: spot.x + .95, y: spot.y + .8 }, dt,
        spouseAsset(state, 'full', eventOpen, this.season))
    }
    const guest = state.guest
    this.visitor.root.visible = guest.phase !== 'pending' && guest.phase !== 'done'
    this.visitor.clickable = guest.phase === 'waiting'
    if (this.visitor.root.visible) {
      this.displayGuest = this.animatePerson(this.visitor, this.displayGuest, guest.position, dt)
      if (guest.phase === 'waiting') {
        this.faceCamp(this.visitor)
        this.ring(this.visitor, 0xe9be75, .68 + Math.sin(this.time * 4) * .24)
      }
    }
    const approach = elderApproach(state)
    this.elder.clickable = elderPresent(state) && !people.elderInside
    this.elder.root.visible = !!approach || this.elder.clickable
    if (this.elder.root.visible) {
      const bench = sitePosition(state, 'bench')
      const seated = elderLodges(state) && !state.elder.visit && state.buildings.bench
      const spot = seated ? { x: bench.x - .55, y: bench.y + .35 } : elderLodges(state) ? {x: plots[0].x + 2, y: plots[0].y + 1} : elderPlace
      this.displayElder = this.animatePerson(this.elder, approach ? this.displayElder : undefined,
        approach ?? spot, dt, elderAsset(this.season, 'idle'))
      if (!approach) this.faceCamp(this.elder)
      if (state.elder.visit) this.ring(this.elder, 0xe9be75, .75)
    }
    this.merchant.root.visible = openMarket(state, 'merchant')
    if (!this.merchant.root.visible) this.displayMerchant = undefined
    else {
      const elapsed = state.hours - (state.market.merchantUntil - 72)
      const t = Math.min(1, Math.max(0, elapsed * 4))
      const spot = {
        x: entrance.x + (merchantPlace.x - entrance.x) * t,
        y: entrance.y + (merchantPlace.y - entrance.y) * t,
      }
      this.displayMerchant = this.animatePerson(this.merchant, this.displayMerchant, spot, dt)
      if (t === 1) this.faceCamp(this.merchant)
      this.ring(this.merchant, 0xe9be75, .75)
    }
    if (selected && this.hero.root.visible) this.ring(this.hero, 0xf4d7a3, .95)
    for (const id of ['cabin', 'tent', ...buildingIds]) {
      const node = this.nodes.get(id)!
      node.glow(node.root.visible && (target === id || this.hovered === id || this.selectedProp === id), scale)
    }
    const highlighted = target ? this.nodes.get(target) : undefined
    if (highlighted?.root.visible && !plots.some(plot => plot.id === target)) this.ring(highlighted, 0xfae2a6, .94)
    this.effects(state, preview)
  }

  private faceCamp(view: ObjectView) {
    view.direction = facing(view.direction, this.toWorld(fire).x - view.root.x)
    view.offset.scale.x = view.native * view.direction * Math.abs(view.offset.scale.x)
  }

  private drawMerchant() {
    this.merchant.draw('merchant', g => {
      shadow(g, 17, 5)
      g.roundRect(10, -34, 15, 24, 5).fill(0x7b5736).stroke({ color: 0x3e302a, width: 2 })
      g.roundRect(-8, -17, 6, 17, 2).fill(0x322b29)
      g.roundRect(2, -17, 6, 17, 2).fill(0x322b29)
      portrait(g, true)
      g.ellipse(0, -39, 14, 3).fill(0x49302a)
      g.roundRect(-8, -46, 16, 8, 3).fill(0x664735)
    })
  }

  private renderProps(state: GameState, target: string | undefined) {
    const natureTint = seasonalTint[this.season]
    this.nodes.get('tent')!.root.visible = state.camp !== 'packed'
    if (state.camp !== 'packed') this.drawSprite('tent', camps[state.camp].sprite, natureTint, true)
    this.nodes.get('fire')!.root.visible = !state.fireRemoved
    if (!state.fireRemoved) this.drawSprite('fire', 'campfire', state.fireHours ? undefined : 0x777883, true)
    for (const [index, stage] of state.trees.entries()) {
      const node = this.nodes.get(treeId(index))!
      node.root.visible = stage !== 'cleared'
      if (!node.root.visible) continue
      node.matureTree = stage === 'tree'
      node.height = node.matureTree ? 236 + index % 5 * 11 : 18
      node.width = node.matureTree ? 39 : 15
      this.drawSprite(node.id, node.matureTree ? treeAsset(index, this.season) : 'stump', natureTint)
    }
    for (const [index, readyAt] of state.bushes.entries()) {
      this.drawSprite(bushId(index), readyAt <= state.hours ? 'berries_herbs' : 'berries_herbs_empty', natureTint)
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
    orchardNode.root.visible = state.orchardReadyAt !== null || target === 'orchard'
    if (state.orchardReadyAt !== null) this.drawSprite('orchard', appleAsset(state, this.season), natureTint)
    else if (orchardNode.root.visible) orchardNode.draw('empty', clearPlot)
    for (const plot of plots) {
      const node = this.nodes.get(plot.id)!
      const { stage, readyAt } = state.plots[plot.id]
      const marked = target === plot.id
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
      if (marked) this.ring(node, 0xf0d29e, .95)
    }
    for (const id of buildingIds) {
      const level = state.buildings[id]
      const node = this.nodes.get(id)!
      if (isYardProp(id)) node.place(this.toWorld(sitePosition(state, id)))
      node.root.visible = level > 0 || target === id || state.pausedWork.some(job => job.target === id) || state.hero.queue[0]?.target === id
      const phase = buildings[id].phases[level - 1]
      if (!phase) {
        node.draw('empty', clearPlot)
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
    if (state.plots.garden.stage === 'sown') this.library.get('garden_ripe')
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
    else if (action === 'sow') this.library.get('garden_plot')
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
      const move = (phase: number) => this.toWorld({
        x: animal.center.x + kennel.x - buildingSites.kennel.x + Math.sin(phase) * animal.roam.x,
        y: animal.center.y + kennel.y - buildingSites.kennel.y + Math.sin(phase * .76 + index) * animal.roam.y,
      })
      const position = move(stride)
      let direction = move(stride + .01).x >= position.x ? 1 : -1
      if (animal.shelter && people.storm) {
        const base = this.nodes.get(animal.shelter)!.root
        position.x += (base.x - position.x) * .62 * this.storm.peak
        position.y += (base.y - position.y) * .49 * this.storm.peak
        direction = Math.sign(base.x - position.x) || 1
      }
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
    for (const node of this.nodes.values()) {
      if (!node.root.visible || !node.clickable) continue
      if (this.swapping && !isYardProp(node.id)) continue
      const dx = Math.abs(x - node.root.x) / node.worldScale
      const dy = (y - node.root.y) / node.worldScale
      const width = Math.max(node.hitWidth, 22 / this.camera.scale / node.worldScale)
      const pad = Math.max(0, (44 / this.camera.scale / node.worldScale - (node.bottom - node.top)) / 2)
      if (dx > width || dy < node.top - Math.max(6, pad) || dy > node.bottom + Math.max(13, pad)) continue
      const score = dx / width + .36 * Math.abs(dy) / node.height - node.root.y * .00004
      if (score < best) {
        winner = node
        best = score
      }
    }
    return winner?.id
  }

  private ring(view: ObjectView, color: number, alpha: number) {
    const { x, y } = view.root
    const scale = view.worldScale
    const radius = view.groundWidth * (view.matureTree ? .28 : .54) * scale
    if (view.id === 'cabin' || view.id === 'tent' || Object.hasOwn(buildings, view.id)) return
    this.markers.ellipse(x, y, radius, radius * .38).stroke({ color, width: 1.7 * scale, alpha })
  }

  private animatePerson(view: ObjectView, previous: Point | undefined, goal: Point, dt: number, asset?: SpriteKey, work?: WorkMotion, waypoint?: Point) {
    const point = previous ?? { ...goal }
    const startX = this.toWorld(point).x
    const dx = goal.x - point.x
    const dy = goal.y - point.y
    const walking = Math.hypot(dx, dy) > .045
    const lerp = 1 - Math.exp(-dt * 17)
    point.x += dx * lerp
    point.y += dy * lerp
    view.place(this.toWorld(point))
    const time = this.time
    if (asset) this.drawSprite(view.id, asset)
    else if (view === this.merchant) this.drawMerchant()
    else view.draw('guest', g => {
      shadow(g, 12, 5)
      g.roundRect(-7, -16, 5.7, 15, 2).fill(0x514138)
      g.roundRect(1, -16, 5.7, 15, 2).fill(0x614a39)
      portrait(g, true)
    })
    const horizontal = this.toWorld(waypoint ?? goal).x - startX
    const walkCycle = walking && !work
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
    if (this.shaking) this.shaking.offset.rotation = 0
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
    const woodwork = chopping || job.action === 'split' || job.action === 'uproot' || job.action === 'sawBoards'
    const masonry = job.action === 'clear' || job.action === 'gatherStone' || job.action === 'repairSite' ||
      job.action === 'makeTools' || job.action === 'honeAxe' || job.action === 'forgeAxe' || Object.hasOwn(construction, job.action)
    const impact = (phase - .25) * .62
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

  private effects(state: GameState, preview: AtmospherePreview) {
    const { width, height } = this.app.screen
    const weather = preview.weather ?? weatherAt(state.hours, this.season)
    const storm = this.storm
    this.grade.enabled = storm.peak > 0
    this.grade.alpha = storm.peak
    const sourceX = (width * storm.origin - this.world.x) / this.camera.scale
    this.sprayLayer.position.copyFrom(this.world.position)
    this.sprayLayer.scale.set(this.camera.scale)
    const density = this.atmosphere.budget.count(6)
    for (const node of this.stormNodes) node.stormEffects(storm, sourceX, density)
    const hours = preview.time ? dayPartHours[preview.time] : state.hours % 24
    this.eveningShadows.clear()
    const evening = Math.max(0, 1 - Math.abs(hours - 18.8) / 2.4) * (weather === 'clear' ? 1 : .3)
    if (evening > .02) {
      for (const node of this.nodes.values()) {
        if (!node.root.visible || !node.hasImage || (node.height < 52 && !node.matureTree)) continue
        const { x, y } = node.root
        const reach = node.height * node.worldScale * (.42 + evening * .4)
        const radius = Math.min(node.groundWidth * .32, reach * .35) * node.worldScale
        for (let layer = 1; layer <= 3; layer++) {
          const spread = radius * (1 + layer * .15)
          this.eveningShadows.poly([x - spread, y, x, y + spread * .45,
            x + reach, y + reach * .31 + spread * .28, x + reach + spread * .35, y + reach * .31])
            .fill({ color: 0x252442, alpha: evening * .072 })
        }
      }
    }
    this.flames.clear()
    const time = this.time
    if (state.fireHours > 0) {
      flame(this.flames, time)
      const count = this.atmosphere.budget.count(sparks.length)
      for (let index = 0; index < count; index++) {
        const item = sparks[index]
        const phase = (time * (index < 8 ? .63 : .27) + item.offset) % 1
        const sx = Math.sin(phase * 6 + item.offset) * phase * 12 + item.drift * phase * 32
        const sy = -13 - phase * (index < 8 ? 51 : 85)
        this.flames.circle(sx, sy, index < 8 ? 1.4 - phase : 2 + phase * 7)
          .fill({ color: index < 8 ? 0xffc17b : 0xd0d1bc, alpha: (1 - phase) * (index < 8 ? .88 : .17) })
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
    lamps.hearth.strength = Number(state.fireHours > 0)
    lamps.torch.place(this.hero.root.x + this.hero.offset.scale.x * 10 * this.objectScale,
      this.hero.root.y - 22 * this.objectScale, this.objectScale, Number(this.hero.root.visible && state.torchHours > 0))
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
