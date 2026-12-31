import { isYardProp, type BuildingId } from '../world/map'
import type { SpriteKey } from './assetPaths'

// Maximum half-width before painted-slope scaling. Contact shadows and selection
// markers use the smaller of the actual texture width and this envelope.
export const slopeScale = 1.4
export const siteRadius = (id: BuildingId | 'tent' | 'cabin' | 'garden', fortress = false) =>
  id === 'cabin' ? (fortress ? 163 : 134) : id === 'tent' ? 67 : id.startsWith('garden') ? 52
    : isYardProp(id) ? 31 : id === 'woodshed' || id === 'carpentry' ? 52 : id === 'gate' ? 60 : 75

export interface AlphaBounds { minX: number; minY: number; maxX: number; maxY: number }

export function scanAlpha({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>): AlphaBounds {
  let minX = width, minY = height, maxX = -1, maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[4 * (y * width + x) + 3] <= 24) continue
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = y
    }
  }
  if (maxX < minX) throw new Error('Спрайт не містить видимих пікселів.')
  return { minX, minY, maxX, maxY }
}

export function groundCenter({ minX, maxX, minY, maxY }: AlphaBounds, building: boolean) {
  return { x: (minX + maxX) / 2, y: maxY - (maxY - minY) * (building ? .12 : .03) }
}

export const nativeFacing = {
  hero_daily_full: -1, hero_festive_full: -1, hero_work_full: -1, hero_winter_full: -1,
  elder_idle: -1, elder_idle_winter: -1,
  bride_carpathian_daily_full: 1, bride_carpathian_festive_full: 1, bride_carpathian_winter_full: 1,
  bride_polissia_daily_full: 1, bride_polissia_festive_full: 1, bride_polissia_winter_full: 1,
  bride_steppe_daily_full: 1, bride_steppe_festive_full: 1, bride_steppe_winter_full: 1,
} satisfies Partial<Record<SpriteKey, 1 | -1>>

export function facing(previous: number, dx: number) {
  return Math.abs(dx) > 5 ? Math.sign(dx) : previous
}
