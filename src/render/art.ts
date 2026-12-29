import { Graphics } from 'pixi.js'
import type { PlotStage } from '../world/map'

const p = (x: number, y: number, z = 0) => [(x - y) * 20, (x + y) * 11.55 - z]
export const poly = (g: Graphics, color: number, ...points: number[][]) => g.poly(points.flat()).fill(color)
const line = (g: Graphics, color: number, width: number, ...points: number[][]) => {
  g.moveTo(points[0][0], points[0][1])
  for (const [x, y] of points.slice(1)) g.lineTo(x, y)
  g.stroke({ color, width, cap: 'round', join: 'round' })
}
export function shadow(g: Graphics, width: number, height: number, x = 0, y = 3) {
  for (const [size, alpha] of [[1.16, .045], [1, .07], [.82, .095], [.62, .13]]) {
    g.ellipse(x, y, width * size, height * size).fill({ color: 0x1f2418, alpha })
  }
}

export function pine(g: Graphics, variant = 0) {
  shadow(g, 25, 9, 6)
  g.roundRect(-4, -55, 8, 56, 3).fill(0x6a4c33)
  const colors = [
    [0x253d33, 0x395845, 0x58735b, 0x78916b],
    [0x293f2d, 0x456146, 0x638458, 0x839d69],
    [0x2a423b, 0x456757, 0x608372, 0x799882],
  ][variant % 3]
  for (let layer = 0; layer < 5; layer++) {
    const top = -62 - layer * 12
    const width = 30 - layer * 4.4
    const bottom = top + 46 - layer * 1.5
    poly(g, colors[0], [1, top], [width, bottom - 4], [width * .5, bottom - 3], [2, bottom + 6], [-width, bottom - 1])
    poly(g, colors[1], [1, top], [-width, bottom - 1], [-width * .58, bottom - 4], [0, bottom + 4], [width * .25, bottom])
    poly(g, colors[2], [1, top], [-width * .62, bottom - 9], [-width * .30, bottom - 9], [0, bottom - 1])
    line(g, colors[3], 1, [-width * .47, bottom - 12], [-width * .19, bottom - 11], [-2, bottom - 7])
  }
}

export function stump(g: Graphics) {
  shadow(g, 15, 7)
  poly(g, 0x6c4930, [-10, -13], [11, -13], [10, -2], [16, 4], [6, 3], [0, 7], [-5, 4], [-15, 4], [-9, -1])
  g.ellipse(0, -13, 11, 5).fill(0xc19a63)
  g.ellipse(0, -13, 6, 2.5).stroke({ color: 0x9a7149, width: 1 })
  line(g, 0x946a44, 1.2, [3, -8], [3, 0], [1, 3])
}

export function rock(g: Graphics, x = 0, y = 0, scale = 1) {
  const q = (a: number, b: number) => [x + a * scale, y + b * scale]
  poly(g, 0x575e56, q(-16, -2), q(-12, -12), q(1, -21), q(16, -14), q(20, -1), q(10, 7), q(-8, 7))
  poly(g, 0xa3a395, q(-12, -12), q(1, -21), q(16, -14), q(10, -8), q(-5, -6))
  poly(g, 0x7c8476, q(-16, -2), q(-12, -12), q(-5, -6), q(10, -8), q(10, 7), q(-8, 7))
  line(g, 0xb9b8a1, scale, q(-6, -13), q(1, -16), q(7, -15))
}

export function bush(g: Graphics, ripe: boolean) {
  shadow(g, 23, 8)
  for (let index = 0; index < 8; index++) {
    const x = Math.sin(index * 4.4) * 16
    const y = -8 + Math.cos(index * 4.1) * 7
    g.ellipse(x, y, 11, 8).fill([0x3c5638, 0x627d4e, 0x7b8f52][index % 3])
    g.ellipse(x - 3, y - 3, 3, 1.5).fill(0x98a463)
    if (ripe) g.circle(x + 3, y + 1, 2.8).fill(0x42416a).circle(x + 2.4, y + .1, .9).fill(0x8b8aa7)
  }
}

export function tentArt(g: Graphics) {
  shadow(g, 52, 17, 2, 7)
  const a = p(-1.13, -1.15)
  const b = p(1.13, -1.15)
  const c = p(1.13, 1.15)
  const d = p(-1.13, 1.15)
  const ridgeBack = p(0, -1.15, 46)
  const ridgeFront = p(0, 1.15, 46)
  poly(g, 0xa49b72, a, d, ridgeFront, ridgeBack)
  poly(g, 0xd0bf91, b, c, ridgeFront, ridgeBack)
  poly(g, 0xb6a781, d, c, ridgeFront)
  poly(g, 0x443c2b, p(-.32, 1.17), p(.42, 1.17), p(.03, 1.17, 33))
  line(g, 0xe3cfa3, 1.5, ridgeBack, ridgeFront, c)
  line(g, 0x857956, 2, p(0, 1.17), p(.03, 1.17, 33))
  line(g, 0xd5bc8c, 1.3, p(-1.62, 1.7), ridgeFront, p(1.57, 1.67))
  g.circle(...p(-1.62, 1.7) as [number, number], 2.2).fill(0x543b27)
}

export function fireArt(g: Graphics) {
  shadow(g, 19, 9)
  for (let i = 0; i < 9; i++) {
    const a = i * Math.PI * 2 / 9
    rock(g, Math.cos(a) * 15, Math.sin(a) * 8, .24)
  }
  line(g, 0x4a332a, 4, [-9, -5], [8, 0])
  line(g, 0x806045, 3, [8, -7], [-7, 1])
}

export function flame(g: Graphics, time: number) {
  const sway = Math.sin(time * 11) * 3
  const tip = -24 - Math.sin(time * 9) * 4
  g.moveTo(-9, -4).quadraticCurveTo(-14, -11, -4, -19).quadraticCurveTo(-4, -12, 0, -15)
    .quadraticCurveTo(sway, tip, sway + 4, tip - 3).quadraticCurveTo(5, -17, 9, -12)
    .quadraticCurveTo(15, -3, 1, 0).quadraticCurveTo(-6, 0, -9, -4).fill(0xec793e)
  poly(g, 0xffc565, [-5, -3], [-4, -9], [1, -15], [6, -8], [4, -2], [0, 0])
  g.ellipse(0, -4, 3.2, 4.2).fill(0xffeabd)
}

export function plotArt(g: Graphics, stage: PlotStage, ripe: boolean) {
  const base = [p(-1.15, -1.15), p(1.15, -1.15), p(1.15, 1.15), p(-1.15, 1.15)]
  if (stage === 'rocks') {
    shadow(g, 37, 14)
    rock(g, 0, 0, 1)
    rock(g, 20, 3, .65)
    rock(g, -18, 8, .68)
    return
  }
  if (stage === 'empty') {
    shadow(g, 40, 13)
    for (const x of [-30, 29]) {
      line(g, 0x694326, 4, [x, 0], [x, -16])
      line(g, 0xe2b777, 2, [x - 1, -2], [x - 1, -16])
    }
    line(g, 0xdabc8b, 1.5, [-30, -12], [0, -8], [29, -12])
    return
  }
  if (stage === 'tilled' || stage === 'sown') {
    poly(g, 0x72513a, ...base)
    for (let i = 0; i < 5; i++) {
      const x = -1 + i * .5
      line(g, i % 2 ? 0x986e48 : 0x8c6244, 4.5, p(x, -1), p(x, 1))
      if (stage !== 'sown') continue
      for (let j = 0; j < 5; j++) {
        const [px, py] = p(x, -.88 + j * .44)
        const size = ripe ? 4 : 2.2
        g.ellipse(px - 2, py - size, size, size * .65).fill(ripe ? 0x839548 : 0x688051)
        g.ellipse(px + 2, py - size + .5, size, size * .7).fill(ripe ? 0xa8a858 : 0x869958)
      }
    }
    return
  }
  const w = 1.2
  const d = 1.04
  shadow(g, 53, 21, 5, 5)
  const corners = (z: number) => [p(-w, -d, z), p(w, -d, z), p(w, d, z), p(-w, d, z)]
  const top = corners(9)
  const bottom = corners(0)
  poly(g, 0x89887a, ...top)
  poly(g, 0x676a5b, bottom[1], bottom[2], top[2], top[1])
  poly(g, 0x77776a, bottom[2], bottom[3], top[3], top[2])
  for (let i = 0; i <= 6; i++) {
    line(g, 0xaaa595, 1.4, p(w, -d + i * d / 3, 8), p(w, -d + i * d / 3, 2))
    line(g, 0xaaa595, 1.4, p(-w + i * w / 3, d, 8), p(-w + i * w / 3, d, 2))
  }
  if (stage === 'foundation') return
  const wallTop = 49
  for (let z = 12; z <= wallTop; z += 5) {
    line(g, z % 3 ? 0x956b47 : 0xa1754b, 5, p(-w - .07, d, z), p(w + .08, d, z))
    line(g, z % 3 ? 0x795439 : 0x8b5f3e, 5, p(w, -d - .07, z), p(w, d + .07, z))
    const [x, y] = p(w, d + .07, z)
    g.circle(x, y, 2).fill(0xb38758)
  }
  poly(g, 0x523827, p(-.35, d + .05, 9), p(.36, d + .05, 9), p(.36, d + .05, 37), p(-.35, d + .05, 37))
  poly(g, 0xd4a75c, p(w + .025, -.55, 27), p(w + .025, .03, 27), p(w + .025, .03, 37), p(w + .025, -.55, 37))
  line(g, 0x6c4d34, 1.5, p(w + .04, -.25, 27), p(w + .04, -.25, 37))
  if (stage === 'walls') return
  const peak = 77
  const eave = 47
  const over = 1.38
  if (stage === 'rafters') {
    for (const y of [-1.18, -.59, 0, .59, 1.18]) line(g, 0xb28b59, 3, p(-over, y, eave), p(0, y, peak), p(over, y, eave))
    line(g, 0x8c613e, 3, p(0, -1.3, peak), p(0, 1.3, peak))
    return
  }
  const far = -1.25
  const near = 1.25
  poly(g, 0x8f6545, p(-w, d, eave), p(w, d, eave), p(0, d, peak))
  poly(g, 0x604a3b, p(-over, far, eave), p(0, far, peak), p(0, near, peak), p(-over, near, eave))
  poly(g, 0x795d48, p(over, far, eave), p(0, far, peak), p(0, near, peak), p(over, near, eave))
  for (let i = 1; i <= 8; i++) {
    const x = over * i / 8
    const z = peak + (eave - peak) * i / 8
    line(g, i % 2 ? 0x896b51 : 0x5d4b3d, 1.5, p(x, far, z), p(x, near, z))
    line(g, 0x514338, 1, p(-x, far, z), p(-x, near, z))
    for (let j = 0; j < 8; j++) {
      const y = far + (j + (i % 2 ? .5 : .15)) * .3
      line(g, 0x6a5242, .8, p(x - .14, y, z + 3), p(x, y, z))
    }
  }
  line(g, 0xb48a61, 2.3, p(-over, near, eave), p(0, near, peak), p(over, near, eave))
}

export function bagArt(g: Graphics) {
  shadow(g, 11, 4)
  g.roundRect(-9, -15, 18, 15, 6).fill(0x957045).stroke({ color: 0x654f36, width: 1.5 })
  g.roundRect(-7, -14, 14, 7, 2).fill(0xc09a65)
  line(g, 0x6d5031, 2, [0, -13], [0, -6])
}

export function portrait(g: Graphics, guest = false) {
  const body = guest ? 0x5f6544 : 0xb89975
  g.roundRect(-8, -33, 16, 19, 5).fill(body)
  poly(g, guest ? 0x4a392f : 0x6b4834, [-7, -32], [-2, -30], [-1, -15], [-7, -15])
  poly(g, guest ? 0x4a392f : 0x6b4834, [7, -32], [2, -30], [1, -15], [7, -15])
  line(g, 0xb46e50, 1.6, [-7, -18], [7, -18])
  g.ellipse(0, -37, 6.8, 7.2).fill(0xd4a27e)
  g.ellipse(2.5, -34, 4.5, 3.3).fill(guest ? 0x665445 : 0xa46e55)
  g.circle(3, -38, .8).fill(0x392b25)
  g.ellipse(0, -42, 10, 3.1).fill(0x43362e)
  g.roundRect(-6.5, -49, 13, 8, 3).fill(guest ? 0x665847 : 0x564a3e)
  line(g, guest ? 0xa99d72 : 0x9d5844, 1.5, [-6, -43], [6, -43])
}
