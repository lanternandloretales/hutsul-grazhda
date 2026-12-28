import { Application, Container, Graphics, Sprite, type Texture } from 'pixi.js'
import { porciniSeasonAt, seasonAt } from '../core/calendar'
import type { GameState } from '../core/state'
import { weatherAt } from '../core/weather'
import { boulderId, bushId, mushroomId, sitePosition, treeId } from '../systems/actions'
import { animalViews, gateOpen, visibleAnimals } from '../systems/animals'
import { buildings, dwelling, dwellingPhase, fenceSprites, gateOpenSprites, hasShelter, hayCapacity, woodshedThreshold } from '../systems/construction'
import { Camera } from '../world/camera'
import { boulders, buildingIds, buildingSites, bushes, fenceSites, fire, heroStart, home, isYardProp, mapSize, mushrooms, orchard, plots, project, tent, trees, unproject, yardPropSlots, type BuildingId, type Point, type YardProp } from '../world/map'
import { flame, plotArt, portrait, shadow } from './art'
import type { SpriteLibrary } from './sprites'
import type { SpriteKey } from './assetPaths'
import { generator, loadSlope, makeTerrain, zoneLabels } from './terrain'
import { InteriorView } from './interior'
import { appleAsset, heroAsset, isFestive, spouseAsset, treeAsset } from './variants'

type Draw = (g: Graphics) => void
const emptyArt: Draw = () => undefined
const clearPlot: Draw = g => plotArt(g, 'empty', false)
const springNatureTint = 0xf3eddf
const porciniTint = 0xe6dfd0

class ObjectView {
  readonly root = new Container()
  readonly offset = new Container()
  private art = new Graphics()
  private contact = new Graphics()
  private sprite = new Sprite()
  private previous = ''
  private image?: Texture
  private tint = 0xffffff
  height = 30
  width = 30
  matureTree = false
  clickable = true

  constructor(parent: Container, readonly id: string, readonly worldScale: number) {
    this.root.scale.set(worldScale)
    this.root.addChild(this.contact, this.offset)
    this.offset.addChild(this.art, this.sprite)
    this.sprite.anchor.set(.5, 1)
    parent.addChild(this.root)
  }

  place(p: Point) {
    this.root.position.set(p.x, p.y)
    this.root.zIndex = p.y
  }

  get hitWidth() {
    return Math.max(22, this.width, this.matureTree && this.sprite.visible ? this.sprite.width * .42 : 0)
  }

  draw(key: string, draw: Draw, image?: Texture, tint = 0xffffff) {
    if (key === this.previous && image === this.image && tint === this.tint) return
    this.previous = key
    this.image = image
    this.tint = tint
    this.art.visible = !image
    this.sprite.visible = !!image
    this.contact.clear()
    if (image) {
      this.sprite.texture = image
      this.sprite.tint = tint
      const heightScale = this.height / image.height
      this.sprite.scale.set(this.matureTree ? heightScale : Math.min(heightScale, this.width * 2 / image.width))
      const radius = Math.min(this.sprite.width * .47, this.matureTree ? this.height * .20 : Infinity)
      shadow(this.contact, radius, radius * .31, 0, 2)
    } else draw(this.art.clear())
  }
}

const random = generator(1839)
const rain = Array.from({ length: 88 }, () => ({ x: random(), y: random(), speed: .62 + random() * .65 }))
const sparks = Array.from({ length: 18 }, () => ({ offset: random(), drift: random() - .5 }))

export class Scene {
  private world = new Container()
  private props = new Container({ sortableChildren: true })
  private markers = new Graphics()
  private swapMarkers = new Graphics()
  private tint = new Graphics()
  private air = new Graphics()
  private glow = new Graphics()
  private flames = new Graphics()
  private tool = new Graphics()
  private room: InteriorView
  private water?: Graphics
  private toWorld: (point: Point) => Point
  private objectScale: number
  private nodes = new Map<string, ObjectView>()
  private hero: ObjectView
  private visitor: ObjectView
  private spouse: ObjectView
  private time = 0
  private animalTime = 0
  private displayHero?: Point
  private displayGuest?: Point
  private displaySpouse?: Point
  private moveMarker?: { point: Point; until: number }
  private indoors = false
  private swapping = false
  private selectedProp?: YardProp
  readonly camera: Camera

  private constructor(readonly app: Application, container: HTMLElement, onTarget: (id: string) => void,
    onMove: (point: Point, painted: boolean) => Point | undefined, private readonly library: SpriteLibrary, slope?: Texture) {
    this.room = new InteriorView(library)
    const ground = new Container()
    this.objectScale = slope ? 1.4 : 1
    this.toWorld = slope
      ? ({ x, y }) => ({ x: x / mapSize * slope.width, y: y / mapSize * slope.height })
      : project
    if (slope) ground.addChild(new Sprite(slope))
    else {
      this.water = makeTerrain(ground, this.props)
      zoneLabels(ground)
    }
    this.world.addChild(ground, this.glow, this.markers, this.props, this.swapMarkers)
    app.stage.addChild(this.world, this.tint, this.air, this.room.root)
    this.add('tent', tent, 80, 58)
    const hearth = this.add('fire', fire, 37, 28)
    hearth.root.addChild(this.flames)
    for (const [index, point] of trees.entries()) this.add(treeId(index), point, 100, 30)
    for (const [index, point] of bushes.entries()) this.add(bushId(index), point, 26, 27)
    for (const [index, point] of boulders.entries()) this.add(boulderId(index), point, 31, 29)
    for (const [index, point] of mushrooms.entries()) this.add(mushroomId(index), point, 17, 10)
    this.add('orchard', orchard, 81, 43)
    for (const id of buildingIds) {
      const height = id === 'shrine' ? 68 : id === 'cart' ? 56 : isYardProp(id) ? 45 : 81
      this.add(id, buildingSites[id], height, isYardProp(id) ? 31 : 55)
    }
    for (const [index, site] of fenceSites.entries()) this.add(`fence-${index}`, site, 38, 39).clickable = false
    for (const plot of plots) this.add(plot.id, plot, 100, 30)
    for (const animal of animalViews) {
      this.add(animal.sprite, animal.center, animal.size, animal.size * .66).clickable = false
    }
    this.hero = this.add('hero', heroStart, 58, 19)
    this.hero.offset.addChild(this.tool)
    this.visitor = this.add('guest', home, 46, 18)
    this.spouse = this.add('spouse', home, 56, 19)
    container.append(app.canvas)
    app.canvas.setAttribute('aria-label', 'Ізометрична карта околиць ґражди')
    this.camera = new Camera(app.canvas, this.toWorld, slope)
    app.stage.eventMode = 'static'
    app.stage.hitArea = app.screen
    this.tint.eventMode = this.air.eventMode = this.room.root.eventMode = 'none'
    this.world.eventMode = 'static'
    this.world.interactiveChildren = false
    // The stage clips input to the screen. Empty space on the edge can still be clamped to land.
    this.world.hitArea = { contains: () => true }
    this.world.on('pointertap', event => {
      if (!this.camera.isTap(event.nativeEvent)) return
      const local = this.world.toLocal(event.global)
      const slot = this.selectedProp === undefined ? undefined : this.pickYardSlot(local)
      const hit = slot === undefined ? this.pick(local) : `yard-slot-${slot}`
      if (hit) {
        event.stopPropagation()
        onTarget(hit)
      } else if (!this.swapping) {
        const requested = slope ? { x: local.x * mapSize / slope.width, y: local.y * mapSize / slope.height } : unproject(local)
        const destination = onMove(requested, !!slope)
        if (destination) this.moveMarker = { point: this.toWorld(destination), until: this.time + .7 }
      }
    })
    app.stage.on('pointertap', event => {
      if (!this.indoors || !this.camera.isTap(event.nativeEvent)) return
      const furniture = this.room.pick(event.global)
      if (furniture) {
        event.stopPropagation()
        onTarget(furniture)
      }
    })
  }

  static async create(container: HTMLElement, onTarget: (id: string) => void,
    onMove: (point: Point, painted: boolean) => Point | undefined, library: SpriteLibrary) {
    const slope = await loadSlope()
    const app = new Application()
    await app.init({
      resizeTo: container, ...(slope ? { backgroundAlpha: 0 } : { backgroundColor: 0x273c32 }), antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true,
      preference: 'webgl', preferWebGLVersion: 2, powerPreference: 'low-power',
    })
    return new Scene(app, container, onTarget, onMove, library, slope)
  }

  reset(point: Point) {
    this.displayHero = this.displayGuest = this.displaySpouse = undefined
    this.moveMarker = undefined
    this.animalTime = 0
    this.camera.focus(point)
  }

  interior(indoors: boolean) {
    this.indoors = indoors
    this.room.root.visible = indoors
    this.world.visible = this.tint.visible = this.air.visible = !indoors
  }

  yardSwap(active: boolean, selected?: YardProp) {
    this.swapping = active
    this.selectedProp = selected
  }

  render(state: GameState, dt: number, selected: boolean, target: string | undefined, eventOpen: boolean, moving: boolean) {
    this.time += dt
    const screen = this.app.screen
    this.camera.resize(screen.width, screen.height)
    this.camera.update(dt)
    if (this.indoors) {
      this.room.render(state, screen.width, screen.height, target, eventOpen)
      return
    }
    const { center, scale } = this.camera
    this.world.scale.set(scale)
    this.world.position.set(screen.width / 2 - center.x * scale, screen.height / 2 - center.y * scale)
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
    const heroSprite = heroAsset(state, 'full', eventOpen)
    this.library.get(heroSprite, true)
    this.renderProps(state, target)
    if (this.swapping) this.renderSwap(state)
    this.renderAnimals(state, dt)
    const job = state.hero.queue[0]
    if (job) this.preloadJob(state, job.target, job.action)
    const chopping = !moving && !!job && job.progress > 0 && (job.action === 'chop' || job.action === 'split' || job.action === 'uproot')
    this.displayHero = this.animatePerson(this.hero, this.displayHero, state.hero.position, dt,
      heroSprite, chopping && state.speed > 0)
    this.spouse.root.visible = !!state.family.spouse
    if (this.spouse.root.visible) {
      const hours = state.hours % 24
      const working = hours >= 8 && hours < 17 && !isFestive(state, eventOpen)
      const spot = working && state.family.spouseType === 'polissia' ? bushes[0]
        : working && state.family.spouseType === 'steppe' && state.buildings.komora ? buildingSites.komora : plots[0]
      this.displaySpouse = this.animatePerson(this.spouse, this.displaySpouse, { x: spot.x + .95, y: spot.y + .8 }, dt,
        spouseAsset(state, 'full', eventOpen))
    }
    const guest = state.guest
    this.visitor.root.visible = guest.phase !== 'pending' && guest.phase !== 'done'
    this.visitor.clickable = guest.phase === 'waiting'
    if (this.visitor.root.visible) {
      this.displayGuest = this.animatePerson(this.visitor, this.displayGuest, guest.position, dt)
      if (guest.phase === 'waiting') this.ring(this.visitor, 0xe9be75, .68 + Math.sin(this.time * 4) * .24)
    }
    if (selected) this.ring(this.hero, 0xf4d7a3, .95)
    const highlighted = target ? this.nodes.get(target) : undefined
    if (highlighted?.root.visible && !plots.some(plot => plot.id === target)) this.ring(highlighted, 0xfae2a6, .94)
    this.effects(state, chopping && state.speed > 0)
  }

  private renderProps(state: GameState, target: string | undefined) {
    const natureTint = seasonAt(state.hours) === 'Весна' ? springNatureTint : 0xffffff
    this.nodes.get('tent')!.root.visible = !hasShelter(state.plots.cabin.stage)
    if (this.nodes.get('tent')!.root.visible) this.drawSprite('tent', 'tent_military', undefined, true)
    this.drawSprite('fire', 'campfire', undefined, true)
    for (const [index, stage] of state.trees.entries()) {
      const node = this.nodes.get(treeId(index))!
      node.root.visible = stage !== 'cleared'
      if (!node.root.visible) continue
      node.matureTree = stage === 'tree'
      node.height = node.matureTree ? 236 + index % 5 * 11 : 25
      node.width = node.matureTree ? 39 : 19
      this.drawSprite(node.id, node.matureTree ? treeAsset(index, state.hours) : 'stump', natureTint)
    }
    for (const [index, readyAt] of state.bushes.entries()) {
      this.drawSprite(bushId(index), readyAt <= state.hours ? 'berries_herbs' : 'berries_herbs_empty', natureTint)
    }
    for (const [index, cleared] of state.boulders.entries()) {
      const id = boulderId(index)
      this.nodes.get(id)!.root.visible = !cleared
      if (!cleared) this.drawSprite(id, 'boulder', natureTint)
    }
    const porciniSeason = porciniSeasonAt(state.hours)
    for (const [index, readyAt] of state.mushrooms.entries()) {
      const id = mushroomId(index)
      const visible = porciniSeason && readyAt <= state.hours
      this.nodes.get(id)!.root.visible = visible
      if (visible) this.drawSprite(id, 'porcini_mushrooms', porciniTint)
    }
    const orchardNode = this.nodes.get('orchard')!
    orchardNode.root.visible = state.orchardReadyAt !== null || target === 'orchard'
    if (state.orchardReadyAt !== null) this.drawSprite('orchard', appleAsset(state), natureTint)
    else if (orchardNode.root.visible) orchardNode.draw('empty', clearPlot)
    for (const plot of plots) {
      const node = this.nodes.get(plot.id)!
      const { stage, readyAt } = state.plots[plot.id]
      const marked = target === plot.id
      node.matureTree = stage === 'tree'
      node.height = node.matureTree ? 248 : stage === 'fortress' ? 128 : dwellingPhase(stage) ? 94 : stage === 'stump' ? 24 : 54
      node.width = stage === 'tree' ? 38 : stage === 'fortress' ? 95 : stage === 'stump' ? 19 : stage === 'rocks' ? 29 : 56
      if (dwellingPhase(stage)) this.drawSprite(plot.id, dwelling[stage].sprite)
      else if (stage === 'tree') this.drawSprite(plot.id, plot.use === 'cabin' ? 'spruce_1' : 'spruce_2', natureTint)
      else if (stage === 'stump') this.drawSprite(plot.id, 'stump', natureTint)
      else if (stage === 'rocks') this.drawSprite(plot.id, 'boulder', natureTint)
      else if (stage === 'tilled') this.drawSprite(plot.id, 'garden_empty')
      else if (stage === 'sown') this.drawSprite(plot.id, readyAt <= state.hours ? 'garden_ripe' : 'garden_plot')
      else if (marked || plot.use === 'garden') node.draw(stage, clearPlot)
      else {
        node.height = 18
        node.width = 22
        node.draw('unmarked', emptyArt)
      }
      if (marked) this.ring(node, 0xf0d29e, .95)
    }
    for (const id of buildingIds) {
      const level = state.buildings[id]
      const node = this.nodes.get(id)!
      if (isYardProp(id)) node.place(this.toWorld(sitePosition(state, id)))
      node.root.visible = level > 0 || target === id
      const phase = buildings[id].phases[level - 1]
      if (!phase) {
        node.draw('empty', clearPlot)
        continue
      }
      let sprite = phase.sprite
      if (id === 'gate' && gateOpen(state)) sprite = gateOpenSprites[level - 1]
      if (id === 'woodshed' && state.stock.wood + state.stock.wetWood >= woodshedThreshold) sprite = 'drovitnia'
      if (id === 'haystack' && state.stock.hay > 0) sprite = state.stock.hay > hayCapacity / 2 ? 'haystack' : 'haystack_half'
      this.drawSprite(id, sprite)
    }
    const gateLevel = state.buildings.gate
    for (const index of fenceSites.keys()) {
      const id = `fence-${index}`
      this.nodes.get(id)!.root.visible = gateLevel > 0
      if (gateLevel) this.drawSprite(id, fenceSprites[gateLevel - 1])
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
    else if (action === 'chop') this.library.get('stump')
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

  private renderAnimals(state: GameState, dt: number) {
    this.animalTime += dt * Math.sqrt(state.speed)
    const visible = visibleAnimals(state)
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
      node.place(position)
      node.offset.scale.x = move(stride + .01).x >= position.x ? 1 : -1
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
      const width = node.hitWidth
      if (dx > width || dy < -node.height || dy > 13) continue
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
    const radius = (['hero', 'guest', 'spouse'].includes(view.id) ? 15 : Math.min(view.width + 6, 43)) * scale
    this.markers.ellipse(x, y + 2 * scale, radius, radius * .38).stroke({ color, width: 1.7 * scale, alpha })
  }

  private animatePerson(view: ObjectView, previous: Point | undefined, goal: Point, dt: number, asset?: SpriteKey, chopping = false) {
    const point = previous ?? { ...goal }
    const dx = goal.x - point.x
    const dy = goal.y - point.y
    const walking = Math.hypot(dx, dy) > .045
    const lerp = 1 - Math.exp(-dt * 17)
    point.x += dx * lerp
    point.y += dy * lerp
    view.place(this.toWorld(point))
    const time = this.time
    if (asset) this.drawSprite(view.id, asset)
    else view.draw('guest', g => {
      shadow(g, 12, 5)
      g.roundRect(-7, -16, 5.7, 15, 2).fill(0x514138)
      g.roundRect(1, -16, 5.7, 15, 2).fill(0x614a39)
      portrait(g, true)
    })
    const horizontal = this.toWorld(goal).x - view.root.x
    const direction = walking && Math.abs(horizontal) > .01 ? Math.sign(horizontal) : Math.sign(view.offset.scale.x)
    view.offset.y = walking ? -Math.abs(Math.sin(time * 18)) * 3.5 : 0
    view.offset.rotation = walking ? Math.sin(time * 18) * .067 : chopping ? Math.sin(time * 8) * .16 : 0
    view.offset.scale.set(direction, walking ? 1 : 1 + .018 * Math.sin(time * 3))
    if (view.id === 'hero') {
      this.tool.clear()
      if (chopping) {
        const angle = time * 8
        const x = 9 + Math.sin(angle) * 12
        const y = -32 - Math.cos(angle) * 14
        this.tool.moveTo(7, -23).lineTo(x, y).stroke({ color: 0x815439, width: 2.8, cap: 'round' })
        this.tool.roundRect(x - 3.5, y - 3, 8, 5.5, 1).fill(0xb8b7a7)
      }
    }
    return point
  }

  private effects(state: GameState, chopping: boolean) {
    const { width, height } = this.app.screen
    const weather = weatherAt(state.hours)
    const hours = state.hours % 24
    const daylight = Math.max(0, Math.min(1, (hours - 5) / 2, (21 - hours) / 2))
    const darkness = (1 - daylight) * .65
    const haze = weather === 'fog' ? .20 : weather === 'rain' ? .14 : 0
    this.tint.clear().rect(0, 0, width, height).fill({ color: 0x192940, alpha: darkness })
    if (haze) this.tint.rect(0, 0, width, height).fill({ color: weather === 'fog' ? 0xc3c7b6 : 0x47616a, alpha: haze })
    this.glow.clear()
    this.air.clear()
    this.flames.clear()
    const time = this.time
    const cameraScale = this.camera.scale
    const heroX = this.hero.root.x * cameraScale + this.world.x
    const heroY = this.hero.root.y * cameraScale + this.world.y
    const heroScale = this.hero.worldScale * cameraScale
    if (state.torchHours > 0 && darkness > 0) {
      const x = heroX + 10 * heroScale
      const y = heroY - 22 * heroScale
      for (let i = 5; i >= 1; i--) {
        this.air.ellipse(x, y, i * 7 * heroScale, i * 5 * heroScale).fill({ color: 0xf9ad60, alpha: darkness * .054 })
      }
      this.air.circle(x, y, (2.4 + Math.sin(time * 10) * .6) * heroScale).fill(0xfbd389)
    }
    if (state.fireHours > 0) {
      const p = this.toWorld(fire)
      this.flames.y = -16
      flame(this.flames, time)
      for (let i = 7; i >= 1; i--) {
        this.glow.ellipse(p.x, p.y, i * 13 * this.objectScale, i * 7 * this.objectScale)
          .fill({ color: 0xf5ad53, alpha: .021 + darkness * .045 })
      }
      for (const [index, item] of sparks.entries()) {
        const phase = (time * (index < 8 ? .63 : .27) + item.offset) % 1
        const sx = Math.sin(phase * 6 + item.offset) * phase * 12 + item.drift * phase * 32
        const sy = -13 - phase * (index < 8 ? 51 : 85)
        this.flames.circle(sx, sy, index < 8 ? 1.4 - phase : 2 + phase * 7)
          .fill({ color: index < 8 ? 0xffc17b : 0xd0d1bc, alpha: (1 - phase) * (index < 8 ? .88 : .17) })
      }
    }
    if (chopping) {
      for (let i = 0; i < 7; i++) {
        const phase = (time * 2.8 + i * .14) % 1
        const x = heroX + (i - 3) * phase * 10 * heroScale
        const y = heroY - (15 + Math.sin(phase * Math.PI) * (12 + i)) * heroScale
        this.air.rect(x, y, 2.8 * heroScale, 1.6 * heroScale).fill({ color: 0xe1ba80, alpha: 1 - phase })
      }
    }
    if (weather === 'rain') {
      for (const drop of rain) {
        const x = ((drop.x + time * .1) % 1) * width
        const y = ((drop.y + time * drop.speed) % 1) * height
        this.air.moveTo(x, y).lineTo(x - 6, y - 18).stroke({ color: 0xb8d4d8, width: 1, alpha: .39 })
      }
    }
  }
}
