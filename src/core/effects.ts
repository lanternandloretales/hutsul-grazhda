import type { ActionKey } from '../systems/actions'
import { construction } from '../systems/construction'
import { random, Synth } from './synth'

export type Effect = 'axe' | 'fall' | 'step' | 'hammer' | 'stone' | 'saw' | 'water' | 'paper' | 'coins' | 'feast'

export function workEffect(action: ActionKey, stroke: number): Effect | undefined {
  switch (action) {
    case 'chop': case 'chopGrove': case 'split': case 'uproot': return 'axe'
    case 'clear': case 'gatherStone': case 'honeAxe': return 'stone'
    case 'drawWater': return 'water'
    case 'sawBoards': return 'saw'
    case 'makeTools': case 'forgeAxe': return 'hammer'
    default:
      if (Object.hasOwn(construction, action) || action === 'repairSite') return stroke % 5 === 3 ? 'saw' : 'hammer'
  }
}

export function sound(s: Synth, effect: Effect) {
  const bus = s.sfx
  const shift = random(.94, 1.06)
  switch (effect) {
    case 'axe':
      s.burst(bus, 460, .18, .85)
      s.tone(bus, 174 * shift, .21, .19, { partials: [.25, .08], end: 76 })
      for (const delay of [.017, .042, .059]) s.burst(bus, random(960, 1740), .049, .47, { delay })
      break
    case 'fall':
      s.burst(bus, 510, .69, .61, { attack: .17, hold: .43 })
      s.burst(bus, 225, .37, .83, { delay: .37 })
      s.tone(bus, 112, .45, .19, { delay: .38, end: 48 })
      break
    case 'step':
      s.burst(bus, 415 * shift, .14, .42)
      s.tone(bus, 93, .11, .044, { end: 54 })
      break
    case 'hammer':
      s.burst(bus, 790, .12, .68)
      s.tone(bus, 278 * shift, .18, .16, { partials: [.4, .19], end: 206 })
      s.tone(bus, 568 * shift, .097, .056, { delay: .054 })
      break
    case 'stone':
      s.burst(bus, 1120, .124, .65)
      for (const ratio of [1, 1.68, 2.41]) s.tone(bus, 735 * shift * ratio, .46 / ratio, .086 / ratio)
      break
    case 'saw':
      for (const delay of [0, .286]) {
        s.burst(bus, (delay ? 650 : 940) * shift, .3, .49, { delay, attack: .062, hold: .67 })
        s.burst(bus, 420, .28, .21, { delay, attack: .035, hold: .58 })
      }
      break
    case 'water':
      s.burst(bus, 580, .54, .57, { attack: .069, hold: .34 })
      for (let i = 0; i < 6; i++) {
        const hz = random(230, 680)
        s.tone(bus, hz, .12, .032, { delay: random(.03, .38), end: hz * 1.71, pan: random(-.32, .32) })
      }
      break
    case 'paper':
      s.burst(bus, 1320 * shift, .17, .36, { attack: .034, hold: .37, pan: -.2 })
      s.burst(bus, 790, .19, .32, { delay: .08, attack: .036, pan: .2 })
      break
    case 'coins':
      s.tone(bus, 1180, .32, .054)
      s.tone(bus, 1574, .23, .039, { delay: .065 })
      break
    case 'feast':
      for (const [i, hz] of [147, 220, 294, 440].entries())
        s.tone(bus, hz, .8, .053, { delay: i * .044, partials: [.26, .11] })
  }
}
