import * as T from 'three'
import { batch, beam, box, cylinder, group, material, mesh, pebble, pine, roof, seeded, stone, timber } from './models'
import type { Place } from './game'

const random = seeded(691)
const pick = (palette: string[]) => palette[Math.floor(random() * palette.length)]
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const earth = ['#74854b', '#839452', '#7c8d4c', '#899657', '#73874d', '#879650', '#7a8d50']
const rawWood = '#c99965'
const darkWood = '#573d29'
const bridgeZ = 6.45

export const locations: Record<Place, { x: number; z: number; marker: number; width: number; height: number; depth: number }> = {
  wood: { x: -6.45, z: 0.75, marker: 1.72, width: 2.9, height: 1.2, depth: 1.8 },
  sheep: { x: 5.35, z: -3.55, marker: 1.94, width: 5.5, height: 1.05, depth: 4.35 },
  garden: { x: -3.4, z: 4.35, marker: 1.08, width: 4.8, height: 0.56, depth: 3.15 },
  well: { x: 2.28, z: 3.22, marker: 2.86, width: 2.36, height: 2.48, depth: 2.0 },
}

export function riverX(z: number) {
  return -12.1 - 1.9 * Math.sin(z * 0.15) - 0.058 * z
}

function riverWidth(z: number) {
  return 1.5 + 0.29 * Math.sin(z * 0.23 + 1.6)
}

function bankHeight(z: number) {
  return -0.69 + 0.14 * Math.sin(z * 0.11)
}

export function groundHeight(x: number, z: number) {
  const range = Math.hypot(x * 0.8, z)
  const slope = Math.min(1, Math.max(0, (range - 7.7) / 12))
  const valley = Math.min(1, Math.max(0, (Math.abs(x - riverX(z)) - 1.6) / 4.5))
  const hills = 0.28 + Math.sin(x * 0.16 + z * 0.13) * 0.9 + Math.cos(z * 0.11 - x * 0.23) * 0.78
  return (1 - valley) * bankHeight(z) + valley * (slope * hills - 0.055)
}

function coloredSurface(parent: T.Object3D, positions: number[], colors: number[], color = '#ffffff') {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const surface = new T.MeshStandardMaterial({ color, vertexColors: true, flatShading: true, roughness: 0.93, side: T.DoubleSide })
  const object = mesh(parent, geometry, surface, 0, 0, 0)
  object.castShadow = false
  return object
}

function triangle(positions: number[], colors: number[], a: T.Vector3, b: T.Vector3, c: T.Vector3, shade: string) {
  positions.push(...a, ...b, ...c)
  const color = new T.Color(shade)
  for (let index = 0; index < 3; index++) colors.push(color.r, color.g, color.b)
}

function landscape(scene: T.Object3D) {
  const soil: number[] = []
  const greens: number[] = []
  const water: number[] = []
  const blues: number[] = []
  const slopes = [0, 0.44, 1.05, 1.9, 3.05, 4.35, 5.8, 7.3, 8.8, 10.3, 11.8, 13.3, 15.4, 17.6, 20, 23, 27, 32, 39, 49, 64, 90]
  const streamColors = ['#50878b', '#579396', '#4e8b8d', '#639da0', '#5b9597', '#568e91', '#6ba3a0']
  const banks = (z: number, direction: number) => slopes.map((offset) => {
    const x = riverX(z) + direction * (riverWidth(z) + offset)
    return v(x, groundHeight(x, z), z)
  })
  const stream = (z: number) => Array.from({ length: 6 }, (_, i) => {
    const offset = i / 5 * 2 - 1
    return v(riverX(z) + offset * (riverWidth(z) + 0.11), bankHeight(z) + 0.018, z)
  })

  for (let z = -75; z < 75; z += 1.5) {
    for (const direction of [-1, 1]) {
      const near = banks(z, direction)
      const far = banks(z + 1.5, direction)
      for (let i = 0; i < slopes.length - 1; i++) {
        const palette = i === 0 ? ['#898a64', '#9a986b', '#8b8e65'] : earth
        triangle(soil, greens, near[i], far[i], near[i + 1], pick(palette))
        triangle(soil, greens, near[i + 1], far[i], far[i + 1], pick(palette))
      }
    }
    const near = stream(z)
    const far = stream(z + 1.5)
    for (let i = 0; i < near.length - 1; i++) {
      triangle(water, blues, near[i], far[i], near[i + 1], pick(streamColors))
      triangle(water, blues, near[i + 1], far[i], far[i + 1], pick(streamColors))
    }
  }
  coloredSurface(scene, soil, greens)
  coloredSurface(scene, water, blues)
}

function path(scene: T.Object3D, points: [number, number, number][], colors: string[]) {
  const positions: number[] = []
  const shades: number[] = []
  const edges = points.map(([x, z, width], index) => {
    const previous = points[Math.max(0, index - 1)]
    const next = points[Math.min(points.length - 1, index + 1)]
    const tangent = new T.Vector2(next[0] - previous[0], next[1] - previous[1]).normalize()
    return [-1, 0, 1].map((side) => {
      const px = x + tangent.y * width * side
      const pz = z - tangent.x * width * side
      return v(px, groundHeight(px, pz) + 0.038, pz)
    })
  })
  for (let i = 0; i < edges.length - 1; i++) {
    for (let j = 0; j < 2; j++) {
      triangle(positions, shades, edges[i][j], edges[i + 1][j], edges[i][j + 1], pick(colors))
      triangle(positions, shades, edges[i][j + 1], edges[i + 1][j], edges[i + 1][j + 1], pick(colors))
    }
  }
  coloredSurface(scene, positions, shades)
}

function tree(parent: T.Object3D, x: number, z: number, size: number, golden = false) {
  const trunk = group(parent, x, groundHeight(x, z), z)
  cylinder(trunk, '#655136', 0, size * 0.23, 0, size * 0.047, size * 0.073, size * 0.47, 6)
  if (golden) {
    const leaves = ['#b2964e', '#baa159', '#a98c45', '#c1a365', '#9a8b46']
    for (let i = 0; i < 6; i++) {
      const angle = i * 2.4
      const offset = i === 0 ? 0 : size * (0.12 + random() * 0.11)
      pebble(trunk, pick(leaves), Math.cos(angle) * offset, size * (0.57 + random() * 0.27), Math.sin(angle) * offset,
        size * (0.2 + random() * 0.08), size * (0.24 + random() * 0.09), size * 0.24, true).rotation.y = angle
    }
    return
  }
  for (let i = 0; i < 3; i++) {
    cylinder(trunk, pick(pine), 0, size * (0.43 + i * 0.19), 0, 0, size * (0.31 - i * 0.055), size * (0.40 - i * 0.015), 6).rotation.y = i * 0.25 + x
  }
}

function gable(parent: T.Object3D, width: number, depth: number, eave: number, rise: number, shingled = true) {
  const half = depth / 2
  const pitch = Math.atan2(rise, half)
  const slope = Math.hypot(half, rise)
  for (const side of [-1, 1]) {
    const panel = group(parent, 0, eave + rise / 2, side * half / 2)
    panel.rotation.x = side * pitch
    box(panel, '#6b452f', 0, 0, 0, width, 0.115, slope + 0.055)
    const rows = shingled ? 8 : 5
    const columns = shingled ? Math.ceil(width / 0.47) : Math.ceil(width / 0.35)
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const tileWidth = width / columns
        const x = (col + 0.5) * tileWidth - width / 2
        const z = side * ((row + 0.5) / rows - 0.5) * slope
        const tile = box(panel, pick(roof), x + (random() - 0.5) * 0.035, 0.084 + (rows - row) * 0.003, z,
          tileWidth * 0.97, 0.067 + random() * 0.018, slope / rows + 0.061)
        tile.rotation.y = (random() - 0.5) * 0.035
      }
    }
    box(panel, '#b58857', 0, 0.024, side * (slope / 2 + 0.095), width + 0.07, 0.15, 0.13)
    for (const end of [-1, 1]) {
      box(panel, '#b28556', end * (width / 2 + 0.02), 0.031, 0, 0.14, 0.15, slope + 0.26)
    }
  }
  beam(parent, '#704733', v(-width / 2 - 0.13, eave + rise + 0.08, 0), v(width / 2 + 0.13, eave + rise + 0.08, 0), 0.19, true)
  for (const end of [-1, 1]) {
    const x = end * (width / 2 - 0.31)
    const triangleGeometry = new T.BufferGeometry()
    triangleGeometry.setAttribute('position', new T.Float32BufferAttribute([
      x, eave - 0.26, -half * 0.86, x, eave - 0.26, half * 0.86, x, eave + rise - 0.13, 0,
    ], 3))
    triangleGeometry.computeVertexNormals()
    const siding = material('#93643e')
    siding.side = T.DoubleSide
    mesh(parent, triangleGeometry, siding, 0, 0, 0)
    for (let i = -5; i <= 5; i++) {
      const z = i * half * 0.15
      const height = (rise + 0.02) * (1 - Math.abs(z) / half)
      box(parent, pick(timber), x + end * 0.015, eave - 0.20 + height / 2, z, 0.048, height, half * 0.13)
    }
  }
}

function windowFrame(parent: T.Object3D, x: number, y: number, z: number, angle = 0) {
  const frame = group(parent, x, y, z)
  frame.rotation.y = angle
  box(frame, '#503723', 0, 0, 0, 0.86, 0.91, 0.12)
  const glass = material('#f6b85a')
  glass.emissive.set('#e99429')
  glass.emissiveIntensity = 0.64
  const pane = box(frame, '#f6b85a', 0, 0, 0.075, 0.65, 0.68, 0.035)
  pane.castShadow = false
  for (const sign of [-1, 1]) {
    box(frame, '#bf935e', sign * 0.365, 0, 0.11, 0.1, 0.91, 0.13)
    box(frame, rawWood, 0, sign * 0.395, 0.11, 0.84, 0.095, 0.13)
    box(frame, '#6c573c', sign * 0.56, 0.02, -0.015, 0.22, 0.73, 0.11)
  }
  box(frame, '#6e4730', 0, 0, 0.105, 0.066, 0.7, 0.055)
  box(frame, '#6e4730', 0, 0, 0.105, 0.67, 0.055, 0.055)
  box(frame, '#d1a775', 0, -0.47, 0.13, 0.92, 0.095, 0.26)
}

function cabin(parent: T.Object3D) {
  const house = group(parent, -3.3, 0, -3.85)
  const halfW = 3.4
  const halfD = 2.08
  box(house, '#807d68', 0, 0.13, 0, halfW * 2 + 0.27, 0.38, halfD * 2 + 0.24)
  box(house, '#795333', 0, 1.41, 0, halfW * 2, 2.33, halfD * 2)
  for (let i = 0; i < 10; i++) {
    const y = 0.39 + i * 0.24
    for (const sign of [-1, 1]) {
      beam(house, pick(timber), v(-halfW - 0.19, y, sign * halfD), v(halfW + 0.19, y, sign * halfD), 0.245, true)
      beam(house, pick(timber), v(sign * halfW, y + 0.09, -halfD - 0.14), v(sign * halfW, y + 0.09, halfD + 0.16), 0.245, true)
    }
  }
  for (let i = 0; i < 20; i++) {
    const x = (i / 19 - 0.5) * 6.85
    box(house, pick(stone), x, 0.11, halfD + 0.16, 0.29, 0.17 + random() * 0.13, 0.16)
  }
  windowFrame(house, -2.04, 1.48, halfD + 0.12)
  windowFrame(house, 1.98, 1.48, halfD + 0.12)
  windowFrame(house, halfW + 0.12, 1.48, 0.27, Math.PI / 2)
  const door = group(house, 0, 0, halfD + 0.2)
  box(door, darkWood, 0, 1.07, 0, 1.17, 1.65, 0.13)
  for (let i = 0; i < 6; i++) box(door, pick(timber), (i - 2.5) * 0.15, 1.08, 0.09, 0.139, 1.53, 0.08)
  for (const sign of [-1, 1]) box(door, '#bc905d', sign * 0.55, 1.08, 0.13, 0.13, 1.7, 0.16)
  box(door, rawWood, 0, 1.96, 0.14, 1.33, 0.14, 0.15)
  box(door, darkWood, 0.28, 1.03, 0.17, 0.17, 0.073, 0.06)
  box(door, '#8b6240', 0, 0.16, 0.38, 1.4, 0.3, 0.62)
  box(door, '#a17a53', 0, 0.075, 0.74, 1.55, 0.15, 0.4)
  const awning = group(house, 0, 2.30, 2.70)
  awning.rotation.x = 0.23
  for (let i = 0; i < 7; i++) box(awning, pick(roof), (i - 3) * 0.29, 0, 0, 0.28, 0.105, 1.15)
  for (const sign of [-1, 1]) {
    box(house, darkWood, sign * 0.92, 1.26, 3.12, 0.13, 2.04, 0.14)
    box(house, rawWood, sign * 0.92, 0.28, 3.12, 0.17, 0.11, 0.17)
  }
  gable(house, 7.72, 5.5, 2.59, 2.04)
  box(house, '#76564a', 1.57, 4.29, -1.0, 0.68, 1.52, 0.65)
  for (let i = 0; i < 5; i++) {
    const y = 3.94 + i * 0.218
    for (const sign of [-1, 1]) box(house, pick(['#9d7e6b', '#a48a79', '#876859']), 1.57 + sign * 0.17, y, -0.661, 0.33, 0.19, 0.07)
  }
  box(house, '#988271', 1.57, 5.07, -1.0, 0.86, 0.17, 0.83)
  box(house, '#4a423b', 1.57, 5.17, -1.0, 0.5, 0.035, 0.48)
  return v(-1.73, 5.23, -4.85)
}

function fence(parent: T.Object3D, from: [number, number], to: [number, number], height: number, filled = false) {
  const distance = Math.hypot(to[0] - from[0], to[1] - from[1])
  const count = Math.max(1, Math.round(distance / 1.65))
  const point = (ratio: number, level: number) => {
    const x = T.MathUtils.lerp(from[0], to[0], ratio)
    const z = T.MathUtils.lerp(from[1], to[1], ratio)
    return v(x, groundHeight(x, z) + level, z)
  }
  for (let i = 0; i <= count; i++) {
    const post = point(i / count, height * 0.52)
    box(parent, pick(timber), post.x, post.y, post.z, 0.19, height * 1.06, 0.19).rotation.y = random() * 0.18
    const tip = point(i / count, height * 1.08)
    cylinder(parent, '#ac8358', tip.x, tip.y, tip.z, 0, 0.14, 0.12, 4).rotation.y = Math.PI / 4
    if (i === count) continue
    for (const level of [0.31, 0.69]) {
      beam(parent, pick(timber), point(i / count, height * level), point((i + 1) / count, height * level), 0.104)
    }
  }
  if (filled) {
    const slats = Math.floor(distance / 0.35)
    for (let i = 0; i < slats; i++) {
      const slat = point((i + 0.5) / slats, height * 0.43)
      const length = height * (0.76 + random() * 0.22)
      const board = box(parent, pick(timber), slat.x, slat.y, slat.z, 0.22, length, 0.11)
      board.rotation.set((random() - 0.5) * 0.12, -Math.atan2(to[1] - from[1], to[0] - from[0]), (random() - 0.5) * 0.08)
    }
  }
}

function farmFence(parent: T.Object3D) {
  fence(parent, [-8.8, 7.15], [-8.8, -7.38], 1.43, true)
  fence(parent, [-8.8, -7.38], [8.6, -7.38], 1.64, true)
  fence(parent, [8.6, -7.38], [8.6, 7.15], 1.14, true)
  fence(parent, [-8.8, 7.15], [-0.5, 7.15], 0.94, true)
  fence(parent, [2.21, 7.15], [8.6, 7.15], 0.94, true)
  for (const x of [-0.56, 2.26]) {
    box(parent, darkWood, x, 0.82, 7.15, 0.28, 1.78, 0.27)
    cylinder(parent, rawWood, x, 1.76, 7.15, 0, 0.21, 0.21, 4).rotation.y = Math.PI / 4
  }
  for (const [x, sign] of [[-0.51, 1], [2.21, -1]]) {
    const door = group(parent, x, 0, 7.15)
    door.rotation.y = sign * 1.19
    box(door, '#825a39', sign * 0.64, 0.45, 0, 1.27, 0.09, 0.13)
    box(door, '#a4794e', sign * 0.64, 1.05, 0, 1.27, 0.12, 0.12)
    for (let i = 0; i < 5; i++) box(door, pick(timber), sign * (0.16 + i * 0.24), 0.73, 0.015, 0.16, 0.85 + random() * 0.1, 0.08)
  }
}

function woodpile(parent: T.Object3D) {
  const { x, z } = locations.wood
  const pile = group(parent, x, 0, z)
  box(pile, darkWood, 0, 0.11, -0.16, 2.2, 0.19, 1.05)
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 7 - row; col++) {
      const px = (col - (6 - row) / 2) * 0.29
      const py = 0.3 + row * 0.24
      const pz = -0.12 + (random() - 0.5) * 0.17
      cylinder(pile, pick(timber), px, py, pz, 0.15, 0.15, 0.89, 6).rotation.x = Math.PI / 2
      cylinder(pile, pick(['#c7955c', '#d4a972', '#b88756']), px, py, pz + 0.452, 0.119, 0.119, 0.02, 6).rotation.x = Math.PI / 2
    }
  }
  for (const sign of [-1, 1]) box(pile, darkWood, sign * 1.13, 0.52, -0.05, 0.13, 0.98, 0.13)
  cylinder(pile, '#775435', 1.3, 0.23, 0.76, 0.34, 0.38, 0.48)
  cylinder(pile, '#b58b59', 1.3, 0.48, 0.76, 0.32, 0.34, 0.04)
  beam(pile, '#9f774d', v(1.26, 0.56, 0.75), v(1.58, 0.97, 0.88), 0.054, true)
  box(pile, '#646964', 1.2, 0.56, 0.75, 0.2, 0.12, 0.069).rotation.z = -0.22
}

function sheepfold(parent: T.Object3D) {
  const { x, z } = locations.sheep
  const lo = x - 2.7
  const hi = x + 2.7
  const back = z - 2
  const front = z + 2
  fence(parent, [lo, back], [hi, back], 0.95)
  fence(parent, [hi, back], [hi, front], 0.89)
  fence(parent, [lo, back], [lo, front], 0.89)
  fence(parent, [lo, front], [hi, front], 0.84)
  const hut = group(parent, x + 1.19, 0, z - 1.35)
  box(hut, '#825f3b', 0, 0.61, 0, 2.05, 1.21, 1.23)
  for (let i = 0; i < 11; i++) box(hut, pick(timber), (i - 5) * 0.182, 0.65, 0.64, 0.16, 1.24, 0.09)
  box(hut, '#4b3b29', 0.04, 0.49, 0.7, 0.68, 0.94, 0.12)
  box(hut, '#a77c4a', -0.36, 0.50, 0.77, 0.13, 1.03, 0.13)
  box(hut, '#a77c4a', 0.44, 0.50, 0.77, 0.13, 1.03, 0.13)
  gable(hut, 2.36, 1.66, 1.27, 0.73, false)
  box(parent, '#8b693f', x - 1.9, 0.22, z - 0.91, 1.18, 0.33, 0.46)
  box(parent, '#b4a16a', x - 1.9, 0.41, z - 0.91, 1.12, 0.13, 0.36)
  for (let i = 0; i < 13; i++) {
    pebble(parent, pick(['#c0a065', '#b99a5b', '#a68b51']), x - 1.65 + random() * 0.8, 0.1 + random() * 0.19, z - 1.5 + random() * 0.4, 0.23, 0.14, 0.22)
  }
}

function well(parent: T.Object3D) {
  const { x, z } = locations.well
  const pump = group(parent, x, 0, z)
  cylinder(pump, '#69685b', 0, 0.27, 0, 0.65, 0.71, 0.57, 12)
  cylinder(pump, '#4c635c', 0, 0.57, 0, 0.52, 0.52, 0.02, 12)
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 11; i++) {
      const angle = (i + row * 0.5) * Math.PI * 2 / 11
      const radius = 0.60 + random() * 0.035
      const rock = box(pump, pick(stone), Math.sin(angle) * radius, 0.12 + row * 0.195, Math.cos(angle) * radius, 0.37, 0.18, 0.24)
      rock.rotation.y = angle
    }
  }
  for (const sign of [-1, 1]) {
    box(pump, '#745237', sign * 0.75, 1.04, 0, 0.15, 2.08, 0.17)
    box(pump, rawWood, sign * 0.75, 0.79, 0.006, 0.19, 0.13, 0.19)
  }
  beam(pump, '#99764b', v(-0.82, 1.41, 0.02), v(0.83, 1.41, 0.02), 0.115, true)
  cylinder(pump, '#bea67d', 0.04, 1.09, 0.03, 0.018, 0.018, 0.62, 5)
  cylinder(pump, '#9b7650', 0.04, 0.84, 0.03, 0.17, 0.12, 0.23, 8)
  cylinder(pump, '#66645c', 0.04, 0.88, 0.03, 0.174, 0.159, 0.038, 8)
  gable(pump, 2.06, 1.78, 1.91, 0.74, false)
}

function garden(parent: T.Object3D, scene: T.Object3D) {
  const { x, z } = locations.garden
  const patch = group(parent, x, 0, z)
  const greens = group(scene, x, 0, z)
  const crops: T.Group[] = []
  const leaves = ['#6b843b', '#899946', '#758a42', '#98a650', '#5b7839']
  box(patch, '#796444', 0, 0.065, 0, 4.72, 0.13, 2.82)
  for (const sign of [-1, 1]) {
    box(patch, '#a07a51', sign * 2.39, 0.105, 0, 0.13, 0.21, 2.94)
    box(patch, '#996e48', 0, 0.102, sign * 1.43, 4.9, 0.20, 0.14)
    for (const end of [-1, 1]) box(patch, darkWood, sign * 2.39, 0.13, end * 1.43, 0.2, 0.31, 0.2)
  }
  for (let row = 0; row < 4; row++) {
    const rz = (row - 1.5) * 0.63
    box(patch, pick(['#6a4d37', '#72513a', '#7b583e']), 0, 0.139, rz, 4.51, 0.16, 0.51)
    for (let col = 0; col < 9; col++) {
      const cx = (col - 4) * 0.49 + (random() - 0.5) * 0.1
      const target = col % 4 === 0 ? patch : greens
      const plant = group(target, cx, 0.21, rz + (random() - 0.5) * 0.17)
      if (target === greens) crops.push(plant)
      for (let petal = 0; petal < 3; petal++) {
        const angle = petal * 2.09 + row * 0.67
        const leaf = pebble(plant, pick(leaves), Math.cos(angle) * 0.08, 0.11, Math.sin(angle) * 0.08, 0.096, 0.21, 0.081)
        leaf.rotation.set(Math.sin(angle) * 0.79, 0, -Math.cos(angle) * 0.79)
      }
      if (row % 2 === 0) pebble(plant, '#c27f45', 0, 0.037, 0, 0.097, 0.087, 0.09)
    }
  }
  return crops
}

function bridge(parent: T.Object3D) {
  const z = bridgeZ
  const x = riverX(z)
  const crossing = group(parent, x, bankHeight(z), z)
  const deck = (xPos: number) => 0.13 + 0.51 * (1 - (xPos / 2.65) ** 2)
  for (let i = 0; i < 18; i++) {
    const px = (i - 8.5) * 0.29
    const board = box(crossing, pick(timber), px, deck(px), 0, 0.282, 0.14, 1.71 + random() * 0.1)
    board.rotation.z = -px * 0.14
  }
  for (const side of [-1, 1]) {
    const rz = side * 0.82
    for (const px of [-2.42, -1.2, 0, 1.2, 2.42]) box(crossing, darkWood, px, deck(px) + 0.28, rz, 0.115, 0.76, 0.12)
    for (let i = 0; i < 4; i++) {
      const start = -2.42 + i * 1.21
      const end = start + 1.21
      beam(crossing, '#ab8254', v(start, deck(start) + 0.65, rz), v(end, deck(end) + 0.65, rz), 0.1)
      beam(crossing, '#785336', v(start, deck(start) - 0.08, rz), v(end, deck(end) - 0.08, rz), 0.145)
    }
  }
}

function accents(parent: T.Object3D) {
  for (let i = 0; i < 130; i++) {
    const z = (random() - 0.5) * 59
    const x = riverX(z) + (random() > 0.5 ? 1 : -1) * (riverWidth(z) + (random() - 0.14) * 0.85)
    const size = 0.10 + random() * 0.29
    pebble(parent, pick(stone), x, groundHeight(x, z) + 0.02, z, size, size * 0.52, size * 0.79).rotation.y = random() * 6.28
  }
  for (let i = 0; i < 770; i++) {
    const x = (random() - 0.5) * 65
    const z = (random() - 0.5) * 56
    if ((Math.abs(x) < 9 && Math.abs(z) < 7.9) || Math.abs(x - riverX(z)) < riverWidth(z) + 0.39) continue
    const size = 0.13 + random() * 0.31
    const y = groundHeight(x, z)
    for (let blade = 0; blade < 3; blade++) {
      const grass = cylinder(parent, pick(['#7a8c4c', '#697e46', '#81904f', '#a1a35a', '#a1a45d']), x + blade * size * 0.21, y + size * 0.31, z, 0, size * 0.16, size, 3)
      grass.rotation.set((blade - 1) * 0.33, random() * 3.1, (blade - 1) * 0.27)
    }
    if (i % 8 === 0) pebble(parent, pick(['#e0d4a4', '#d7ad65', '#bd8f64']), x + 0.02, y + size * 0.73, z, 0.062, 0.05, 0.055)
  }
  for (let i = 0; i < 97; i++) {
    const x = (random() - 0.5) * 95
    const z = (random() - 0.57) * 80
    if (Math.abs(x) < 13.5 && z > -10.5 && z < 15) continue
    if (Math.abs(x - riverX(z)) < riverWidth(z) + 1.6) continue
    const size = 1.9 + random() * 4.5
    tree(parent, x, z, size, i % 6 === 0)
  }
  for (const [x, z, size, gold] of [
    [-10.08, -4.5, 4.35, 0], [-8.8, -9.4, 5.9, 0], [-6.1, -10.7, 4.8, 1],
    [2.3, -9.6, 4.8, 0], [8.6, -9.6, 5.75, 0], [11.25, -3.85, 4.85, 1],
    [12.2, -0.6, 4.45, 0], [10.9, 5.6, 3.2, 1], [-19.0, 9.4, 4.7, 0],
    [-19.4, 4.2, 3.8, 1], [10.8, 11.0, 3.0, 0], [-6.8, 12, 3.05, 1],
  ]) tree(parent, x, z, size, gold === 1)
  for (let i = 0; i < 46; i++) {
    const x = i < 23 ? 8.94 : -8.97
    const z = -7.0 + (i % 23) * 0.61
    const y = groundHeight(x, z)
    pebble(parent, pick(pine), x + (random() - 0.5) * 0.49, y + 0.14, z, 0.25, 0.26 + random() * 0.19, 0.25)
    if (i % 3 === 0) pebble(parent, '#cda96c', x + 0.06, y + 0.38, z + 0.02, 0.094, 0.078, 0.083)
  }
}

function mountains(scene: T.Object3D) {
  const backdrop = new T.Group()
  const distant = ['#a5a996', '#9da991', '#a6ab8e', '#a0a98d', '#9fad9f']
  for (let i = 0; i < 21; i++) {
    const angle = i * 0.326
    const distance = 53 + random() * 16
    const x = Math.cos(angle) * distance
    const z = Math.sin(angle) * distance
    const size = 8 + random() * 7
    pebble(backdrop, pick(distant), x, -2.4, z, size * 1.55, 3 + random() * 6, size * 0.85).rotation.y = angle
  }
  batch(backdrop, scene)
}

export function makeApiary(scene: T.Object3D) {
  const apiary = group(scene, 6.55, -0.03, 4.68)
  for (let i = 0; i < 2; i++) {
    const hive = group(apiary, (i - 0.5) * 0.91, 0, (i - 0.5) * 0.28)
    box(hive, darkWood, 0, 0.11, 0, 0.63, 0.20, 0.59)
    for (let row = 0; row < 3; row++) box(hive, pick(['#c19a5f', '#cda775', '#d1ab69']), 0, 0.29 + row * 0.17, 0, 0.65, 0.16, 0.61)
    box(hive, '#654b35', 0, 0.24, 0.311, 0.24, 0.06, 0.023)
    gable(hive, 0.85, 0.83, 0.73, 0.26, false)
  }
  return apiary
}

export function buildWorld(scene: T.Scene) {
  landscape(scene)
  mountains(scene)
  const track = ['#aa985f', '#ae9c63', '#b39e69', '#a9955e', '#a4925d']
  path(scene, [[riverX(bridgeZ) + 2.48, bridgeZ, 0.77], [-9.65, 7.52, 0.76], [-7.6, 8.8, 0.93], [-5.5, 9.46, 1.03], [-2.9, 9.48, 1.02], [-0.7, 8.77, 1.06], [0.83, 7.26, 0.95], [0.64, 5.1, 0.78], [-0.23, 3.36, 0.78], [-1.79, 1.7, 0.85], [-3.28, -0.8, 0.79]], track)
  path(scene, [[riverX(bridgeZ) - 2.42, bridgeZ, 0.79], [-17.4, 7.3, 0.88], [-19.4, 9.2, 1], [-21.7, 11.5, 0.91], [-25.5, 12.5, 0.79], [-28.4, 12.3, 0.55], [-31.5, 13, 0]], track)
  path(scene, [[-0.31, 3.31, 0.68], [1.2, 2.16, 0.73], [3.05, 1.6, 0.76], [4.94, 0.94, 0.8], [5.34, -1.14, 0.65]], track)
  const props = new T.Group()
  const chimney = cabin(props)
  farmFence(props)
  woodpile(props)
  sheepfold(props)
  well(props)
  const crops = garden(props, scene)
  bridge(props)
  accents(props)
  batch(props, scene)
  return { chimney, crops }
}
