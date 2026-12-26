import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const timber = ['#87603e', '#976941', '#a2764b', '#80573a', '#ab7d51']
export const roof = ['#824b34', '#90543a', '#9b5c3d', '#a26345', '#754733', '#ae6e4e']
export const stone = ['#92928a', '#777e70', '#a5a69a', '#b0aea0', '#697368']
export const pine = ['#526e45', '#688052', '#78905b', '#879564', '#435e3e']

const materials = new Map<string, T.MeshStandardMaterial>()
const cube = new T.BoxGeometry(1, 1, 1)
const round = new Map<string, T.CylinderGeometry>()
const polyhedra = [new T.IcosahedronGeometry(1, 0), new T.IcosahedronGeometry(1, 1)]
const moving = new T.Matrix4()

export function material(color: string) {
  let result = materials.get(color)
  if (!result) {
    result = new T.MeshStandardMaterial({ color, roughness: 0.92, flatShading: true })
    materials.set(color, result)
  }
  return result
}

export function mesh(parent: T.Object3D, geometry: T.BufferGeometry, surface: T.Material, x: number, y: number, z: number) {
  const object = new T.Mesh(geometry, surface)
  object.position.set(x, y, z)
  object.castShadow = true
  object.receiveShadow = true
  parent.add(object)
  return object
}

export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const object = new T.Group()
  parent.add(object)
  object.position.set(x, y, z)
  return object
}

export function box(parent: T.Object3D, color: string, x: number, y: number, z: number, w: number, h: number, d: number) {
  const object = mesh(parent, cube, material(color), x, y, z)
  object.scale.set(w, h, d)
  return object
}

export function cylinder(parent: T.Object3D, color: string, x: number, y: number, z: number, top: number, bottom: number, height: number, sides = 8) {
  const key = `${top / bottom}:${sides}`
  let geometry = round.get(key)
  if (!geometry) {
    geometry = new T.CylinderGeometry(top / bottom, 1, 1, sides)
    round.set(key, geometry)
  }
  const object = mesh(parent, geometry, material(color), x, y, z)
  object.scale.set(bottom, height, bottom)
  return object
}

export function pebble(parent: T.Object3D, color: string, x: number, y: number, z: number, w: number, h: number, d: number, detailed = false) {
  const object = mesh(parent, polyhedra[Number(detailed)], material(color), x, y, z)
  object.scale.set(w, h, d)
  return object
}

export function beam(parent: T.Object3D, color: string, start: T.Vector3, end: T.Vector3, thickness: number, isLog = false) {
  const center = start.clone().lerp(end, 0.5)
  const length = start.distanceTo(end)
  const object = isLog
    ? cylinder(parent, color, center.x, center.y, center.z, thickness / 2, thickness / 2, length)
    : box(parent, color, center.x, center.y, center.z, thickness, length, thickness)
  object.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP, end.clone().sub(start).normalize())
  return object
}

export function batch(source: T.Group, target: T.Object3D) {
  source.updateMatrixWorld(true)
  const batches = new Map<T.Material, T.BufferGeometry[]>()
  source.traverse((entry) => {
    if (!(entry instanceof T.Mesh) || Array.isArray(entry.material)) return
    const geometry = entry.geometry.index ? entry.geometry.toNonIndexed() : entry.geometry.clone()
    geometry.applyMatrix4(moving.copy(entry.matrixWorld))
    const entries = batches.get(entry.material) ?? []
    entries.push(geometry)
    batches.set(entry.material, entries)
  })
  for (const [surface, geometries] of batches) {
    const merged = mergeGeometries(geometries)
    if (merged) mesh(target, merged, surface, 0, 0, 0)
    geometries.forEach((geometry) => geometry.dispose())
  }
  source.clear()
}

export function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
