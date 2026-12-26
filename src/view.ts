import * as T from 'three'
import { box, cylinder, group, mesh, pebble, seeded } from './models'
import { buildWorld, groundHeight, locations, makeApiary, riverX } from './world'
import { dayLength, gardenGrowth, type Action, type GameState, type Place } from './game'

const states = Object.keys(locations) as Place[]
const angle = Math.PI * 0.196
const offset = new T.Vector3(Math.sin(angle) * 37, 29, Math.cos(angle) * 37)
const right = new T.Vector3(Math.cos(angle), 0, -Math.sin(angle))
const forward = new T.Vector3(Math.sin(angle), 0, Math.cos(angle))
const random = seeded(517)

const jobs: Record<Action, [number, number, number]> = {
  chop: [-5.06, 2.03, Math.PI], shear: [4.27, -0.89, Math.PI], cheese: [6.11, -0.94, Math.PI],
  plant: [-2.4, 2.61, 0], harvest: [-4.41, 2.62, 0], draw: [2.30, 1.94, 0],
}

const routes: [number, number][][] = [
  [[-3.9, 0.25], [-3.5, 1.47], [-1.46, 1.3], [0.72, 3.52], [0.92, 5.1], [-0.34, 3.17]],
  [[1.64, 0.22], [2.56, 1.0], [4.34, 1.44], [5.2, 0.21], [3.4, 0.71], [1.79, 2.26]],
]

function person(parent: T.Object3D, index: number) {
  const woman = index === 1
  const model = group(parent)
  const cream = '#e8d7a7'
  const red = '#a34d37'
  const accent = woman ? '#597049' : red
  const boots = '#554331'
  const skin = '#c99970'
  const legs = [-1, 1].map((side) => {
    const leg = group(model, side * 0.105, 0.37, 0)
    box(leg, woman ? '#7e5c45' : '#6a5550', 0, -0.095, 0, 0.15, 0.21, 0.17)
    box(leg, boots, 0, -0.257, 0.035, 0.165, 0.19, 0.23)
    return leg
  })
  if (woman) {
    cylinder(model, '#815146', 0, 0.395, 0, 0.197, 0.285, 0.38, 7)
    box(model, '#bd7150', 0, 0.39, 0.205, 0.26, 0.34, 0.062)
    box(model, '#e5b97c', 0, 0.28, 0.239, 0.23, 0.039, 0.021)
  }
  box(model, cream, 0, 0.679, 0, 0.37, 0.397, 0.245)
  for (const side of [-1, 1]) box(model, accent, side * 0.13, 0.686, 0.137, 0.12, 0.37, 0.058)
  box(model, '#674333', 0, 0.503, 0.012, 0.393, 0.09, 0.285)
  box(model, woman ? '#d4a55f' : '#b2593d', 0, 0.506, 0.164, 0.32, 0.043, 0.042)
  for (let i = 0; i < 4; i++) box(model, i % 2 ? '#b2694b' : '#dea56a', 0, 0.635 + i * 0.057, 0.144, 0.06, 0.037, 0.024)
  const arms = [-1, 1].map((side) => {
    const arm = group(model, side * 0.235, 0.83, 0)
    arm.rotation.z = side * 0.14
    box(arm, cream, 0, -0.123, 0, 0.13, 0.265, 0.139)
    box(arm, red, 0, -0.224, 0.006, 0.131, 0.055, 0.145)
    box(arm, skin, 0, -0.294, 0.011, 0.108, 0.107, 0.105)
    return arm
  })
  pebble(model, skin, 0, 0.999, 0.012, 0.178, 0.196, 0.156, true)
  for (const side of [-1, 1]) box(model, '#624737', side * 0.061, 1.014, 0.152, 0.027, 0.026, 0.016)
  if (woman) {
    pebble(model, '#c27e50', 0, 1.116, -0.031, 0.194, 0.143, 0.181, true)
    pebble(model, '#b36f47', 0.087, 0.983, -0.145, 0.114, 0.155, 0.098)
  } else {
    cylinder(model, '#564837', 0, 1.128, 0.012, 0.242, 0.25, 0.036, 8)
    cylinder(model, '#655640', 0, 1.207, 0.012, 0.139, 0.183, 0.143, 8)
    cylinder(model, '#ac593e', 0, 1.153, 0.012, 0.179, 0.184, 0.038, 8)
    pebble(model, '#75513c', 0, 0.949, 0.076, 0.142, 0.099, 0.095)
  }
  const [x, z] = routes[index][0]
  model.position.set(x, groundHeight(x, z), z)
  return { model, legs, arms, waypoint: 1, wait: 1 + index * 1.1, phase: index, atWork: false }
}

function sheep(parent: T.Object3D, index: number) {
  const model = group(parent)
  const fluff = ['#e6dabd', '#e2d2b3', '#d8c6a6', '#efe1c5']
  const gray = '#696053'
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4
    pebble(model, fluff[i % fluff.length], Math.sin(angle) * 0.215, 0.5 + Math.cos(angle) * 0.11,
      (i - 3) * 0.12, 0.28, 0.29, 0.30, true)
  }
  pebble(model, fluff[index % fluff.length], 0, 0.48, 0, 0.356, 0.29, 0.58, true)
  const head = group(model, 0, 0.58, 0.43)
  pebble(head, '#a39680', 0, 0, 0.093, 0.19, 0.23, 0.205, true)
  pebble(head, '#e4d6b9', 0, 0.13, 0.06, 0.18, 0.13, 0.18, true)
  for (const side of [-1, 1]) {
    pebble(head, '#968571', side * 0.17, 0.078, 0.08, 0.15, 0.068, 0.079).rotation.z = side * 0.29
    pebble(head, '#51483e', side * 0.116, 0.03, 0.229, 0.032, 0.034, 0.025)
  }
  pebble(head, '#766b5e', 0, -0.084, 0.239, 0.1, 0.075, 0.068)
  pebble(model, '#dbcaac', 0, 0.46, -0.56, 0.111, 0.125, 0.115)
  const legs = [-1, 1].flatMap((side) => [-1, 1].map((end) => {
    const leg = group(model, side * 0.22, 0.34, end * 0.28)
    cylinder(leg, gray, 0, -0.145, 0, 0.059, 0.043, 0.3, 6)
    box(leg, '#5d5448', 0, -0.282, 0.013, 0.107, 0.075, 0.11)
    return leg
  }))
  const homes = [[3.52, -3.01], [5.38, -2.32], [6.57, -3.38], [4.2, -4.64], [7.16, -2.23]]
  const [x, z] = homes[index]
  model.position.set(x, -0.015, z)
  model.rotation.y = 0.84 - index * 1.3
  return { model, head, legs, x, z, phase: index * 1.81 }
}

export class FarmView {
  private readonly scene = new T.Scene()
  private readonly camera = new T.OrthographicCamera(0, 0, 0, 0, 0.1, 160)
  private readonly renderer: T.WebGLRenderer
  private readonly target = new T.Vector3(-0.86, 0.17, 0.84)
  private readonly destination = this.target.clone()
  private readonly center = this.target.clone()
  private readonly raycaster = new T.Raycaster()
  private readonly pointer = new T.Vector2()
  private readonly projected = new T.Vector3()
  private readonly interaction: T.Mesh[] = []
  private readonly people: ReturnType<typeof person>[]
  private readonly sheep: ReturnType<typeof sheep>[]
  private readonly crops: T.Group[]
  private readonly apiary: T.Group
  private readonly smoke: T.Mesh[] = []
  private readonly ripples: { object: T.Mesh; x: number; z: number; phase: number }[] = []
  private readonly chimney: T.Vector3
  private readonly sky: T.HemisphereLight
  private readonly sun: T.DirectionalLight
  private elapsed = 0
  private width = 1
  private height = 1
  private span = 22
  private zoom = 1

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7))
    this.renderer.outputColorSpace = T.SRGBColorSpace
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.34
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.scene.background = new T.Color('#b4b8a0')
    this.scene.fog = new T.FogExp2('#b4b8a0', 0.012)
    this.sky = new T.HemisphereLight('#f9ecd1', '#8a916f', 1.83)
    this.sun = new T.DirectionalLight('#ffe1ad', 2.45)
    this.sun.position.set(-16, 25, 13)
    this.sun.castShadow = true
    Object.assign(this.sun.shadow.camera, { left: -23, right: 23, top: 22, bottom: -22, near: 2, far: 69 })
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.radius = 2
    this.sun.shadow.normalBias = 0.047
    this.sun.shadow.bias = -0.00032
    this.scene.add(this.sky, this.sun)

    const { chimney, crops } = buildWorld(this.scene)
    this.chimney = chimney
    this.crops = crops
    this.apiary = makeApiary(this.scene)
    this.people = [person(this.scene, 0), person(this.scene, 1)]
    this.sheep = Array.from({ length: 5 }, (_, i) => sheep(this.scene, i))

    const transparent = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    for (const place of states) {
      const { x, z, width, height, depth } = locations[place]
      const object = new T.Mesh(new T.BoxGeometry(width, height, depth), transparent)
      object.position.set(x, height / 2, z)
      object.userData.place = place
      this.interaction.push(object)
      this.scene.add(object)
    }

    const puff = new T.IcosahedronGeometry(1, 1)
    for (let i = 0; i < 10; i++) {
      const smoke = mesh(this.scene, puff, new T.MeshBasicMaterial({ color: i % 2 ? '#e5dfcf' : '#d8d6c5', transparent: true, depthWrite: false }), 0, 0, 0)
      smoke.castShadow = false
      this.smoke.push(smoke)
    }
    for (let i = 0; i < 37; i++) {
      const z = (random() - 0.5) * 55
      const x = (random() - 0.5) * 2.25
      const object = box(this.scene, i % 3 === 0 ? '#a1c2aa' : '#82b5a6', 0, 0, 0, 0.027 + random() * 0.05, 0.011, 0.22 + random() * 0.55)
      object.castShadow = false
      this.ripples.push({ object, x, z, phase: random() * 6.28 })
    }
    this.resize()
  }

  resize() {
    this.width = this.canvas.clientWidth || 1
    this.height = this.canvas.clientHeight || 1
    const aspect = this.width / this.height
    this.span = Math.max(22.6, 26.5 / aspect)
    this.camera.left = -this.span * aspect / 2
    this.camera.right = this.span * aspect / 2
    this.camera.top = this.span / 2
    this.camera.bottom = -this.span / 2
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(this.width, this.height, false)
  }

  pan(dx: number, dy: number) {
    const unit = this.span / (this.height * this.camera.zoom)
    this.destination.addScaledVector(right, -dx * unit)
    this.destination.addScaledVector(forward, -dy * unit / 0.615)
    this.destination.x = T.MathUtils.clamp(this.destination.x, -14, 14)
    this.destination.z = T.MathUtils.clamp(this.destination.z, -13, 14)
  }

  changeZoom(factor: number) {
    this.zoom = T.MathUtils.clamp(this.zoom * factor, 0.59, 2.55)
  }

  reset() {
    this.destination.copy(this.center)
    this.zoom = 1
  }

  pick(x: number, y: number): Place | undefined {
    const rect = this.canvas.getBoundingClientRect()
    this.pointer.set((x - rect.left) / this.width * 2 - 1, -(y - rect.top) / this.height * 2 + 1)
    this.raycaster.setFromCamera(this.pointer, this.camera)
    return this.raycaster.intersectObjects(this.interaction, false)[0]?.object.userData.place
  }

  project(place: Place) {
    const { x, marker, z } = locations[place]
    this.projected.set(x, marker, z).project(this.camera)
    return { x: (this.projected.x + 1) * this.width / 2, y: (1 - this.projected.y) * this.height / 2 }
  }

  atWork(index: number) {
    return this.people[index].atWork
  }

  private movePerson(index: number, state: GameState, dt: number) {
    const person = this.people[index]
    const job = state.jobs[index]
    const route = routes[index]
    const [x, z, facing] = job ? jobs[job.action] : [...route[person.waypoint], 0]
    const dx = x - person.model.position.x
    const dz = z - person.model.position.z
    const distance = Math.hypot(dx, dz)
    person.atWork = Boolean(job && distance < 0.1)
    let moving = false
    if (distance > 0.08 && (job || person.wait <= 0)) {
      const step = Math.min(distance, dt * (job ? 2.42 : 1.13))
      person.model.position.x += step * dx / distance
      person.model.position.z += step * dz / distance
      this.turn(person.model, Math.atan2(dx, dz), dt)
      moving = true
    } else if (job) {
      this.turn(person.model, facing, dt)
    } else if (person.wait > 0) {
      person.wait -= dt
    } else {
      person.waypoint = (person.waypoint + 1) % route.length
      person.wait = 1.2 + index * 0.7
    }
    person.phase += dt * (moving ? (job ? 12.2 : 8.2) : 5)
    person.model.position.y = groundHeight(person.model.position.x, person.model.position.z) + 0.067 + (moving ? Math.abs(Math.sin(person.phase)) * 0.036 : 0)
    person.legs.forEach((leg, side) => { leg.rotation.x = moving ? Math.sin(person.phase) * (side ? 0.72 : -0.72) : 0 })
    person.arms.forEach((arm, side) => {
      arm.rotation.x = moving ? Math.sin(person.phase) * (side ? -0.47 : 0.47) : person.atWork ? -0.68 + Math.sin(person.phase + side) * 0.43 : 0
    })
  }

  private turn(model: T.Object3D, direction: number, dt: number) {
    const angleDistance = direction - model.rotation.y
    model.rotation.y += Math.atan2(Math.sin(angleDistance), Math.cos(angleDistance)) * (1 - Math.exp(-13 * dt))
  }

  render(state: GameState, dt: number) {
    const ease = 1 - Math.exp(-13 * dt)
    const simulationDt = dt * state.speed
    this.elapsed += simulationDt
    this.target.lerp(this.destination, ease)
    this.camera.zoom = T.MathUtils.lerp(this.camera.zoom, this.zoom, ease)
    this.camera.updateProjectionMatrix()
    this.camera.position.copy(this.target).add(offset)
    this.camera.lookAt(this.target)
    this.camera.updateMatrixWorld()

    if (simulationDt > 0) this.people.forEach((_, index) => this.movePerson(index, state, simulationDt))
    this.sheep.forEach((animal, index) => {
      animal.model.visible = index < 3 || state.upgrades.flock
      const phase = this.elapsed * (0.39 + index * 0.023) + animal.phase
      const walk = 0.83 + 0.17 * Math.sin(phase * 1.3)
      const dx = Math.sin(phase) * 0.45 * walk
      const dz = Math.cos(phase * 1.13) * 0.36 * walk
      animal.model.position.set(animal.x + dx, 0.015 + Math.abs(Math.sin(phase * 12)) * 0.025, animal.z + dz)
      if (simulationDt > 0) this.turn(animal.model, Math.atan2(Math.cos(phase) * 0.45, -Math.sin(phase * 1.13) * 0.4), simulationDt)
      animal.head.rotation.x = Math.sin(phase * 1.9) * 0.29
      animal.legs.forEach((leg, n) => { leg.rotation.x = Math.sin(phase * 12 + n * Math.PI * 0.93) * 0.24 })
    })
    this.apiary.visible = state.upgrades.apiary
    const growth = gardenGrowth(state)
    this.crops.forEach((crop) => {
      crop.visible = state.plantedAt !== null
      crop.scale.setScalar(0.25 + 0.92 * growth)
    })
    this.smoke.forEach((smoke, index) => {
      const life = (this.elapsed / 6.9 + index / this.smoke.length) % 1
      const scale = 0.15 + life * 0.50
      smoke.position.copy(this.chimney).add(this.projected.set(-life * 1.9, life * 2.85, -life * 0.73 + Math.sin(life * 8 + index) * 0.095))
      smoke.scale.set(scale * 1.13, scale * 0.75, scale)
      smoke.rotation.y = life * 1.9 + index
      const surface = smoke.material as T.MeshBasicMaterial
      surface.opacity = (1 - life) * Math.min(1, life * 13) * 0.55
    })
    this.ripples.forEach(({ object, x, z, phase }) => {
      const stream = z + Math.sin(this.elapsed * 0.87 + phase) * 0.64
      object.position.set(riverX(stream) + x, -0.65 + 0.14 * Math.sin(stream * 0.11), stream)
      object.rotation.y = Math.atan2(riverX(stream + 0.1) - riverX(stream), 0.1)
    })
    const evening = 0.5 - 0.5 * Math.cos(state.time / dayLength * Math.PI * 2)
    this.sun.intensity = 2.45 - evening * 0.48
    this.sky.intensity = 1.83 - evening * 0.18
    this.renderer.render(this.scene, this.camera)
  }
}

export const placeList = states
