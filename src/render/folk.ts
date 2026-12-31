import type { Graphics } from 'pixi.js'
import { shadow } from './art'

export function folk(g: Graphics, role: 'merchant' | 'worker' | 'petro_boichuk') {
  const merchant = role === 'merchant'
  const wool = merchant ? 0x924330 : role === 'worker' ? 0x536849 : 0x795039
  shadow(g,16,5)
  if (merchant) {
    g.roundRect(6,-39,14,29,5).fill(0x966039).stroke({width:1,color:0x573424})
    g.roundRect(6,-38,14,8,4).fill(0xd3a060)
    g.rect(14,-37,2,24).fill(0x69422a)
  }
  for (const side of [-1,1]) {
    const x = side*5
    g.roundRect(x-4,-20,8,16,3).fill(0xaa7345)
    g.roundRect(x-4,-9,8,9,2).fill(0x492e24)
    g.ellipse(x-2,-2,5,2.3).fill(0x63402d)
    g.ellipse(side*10,-24,4.4,9).fill(side < 0 ? 0xfff3d7 : 0xdec598)
    g.circle(side*10,-16,3.4).fill(0xe39d68)
  }
  g.roundRect(-9,-34,18,20,5).fill(wool)
  g.poly([-6,-34,6,-34,0,-19]).fill(0xffefd0)
  for (const side of [-1,1]) {
    g.moveTo(side*6,-33).lineTo(side*2,-20).stroke({width:2,color:0xf3d393})
    for (let i=0;i<3;i++) g.circle(side*6,-27+i*3,1).fill(i===1 ? 0xe78842 : 0xffca62)
  }
  g.rect(-9,-19,18,4).fill(0x673226)
  g.rect(-3,-18,5,2).fill(0xf3bc57)
  g.moveTo(-7,-33).lineTo(10,-16).stroke({width:2,color:0x91582e})
  g.roundRect(5,-19,9,9,3).fill(0xc38743)
  g.circle(9,-16,1.2).fill(0xf8d384)
  g.ellipse(0,-38,8,9).fill(0x593621)
  g.ellipse(-2,-37,6.7,7.8).fill(0xf0b47c)
  g.circle(-5,-38,1).fill(0x39221b)
  g.ellipse(-6,-35,2.7,1.6).fill(0xcb7550)
  g.ellipse(-3,-33,4.5,1.6).fill(merchant ? 0xe6ceb0 : 0x693719)
  g.roundRect(-8,-51,16,9,4).fill(0x63402c)
  g.rect(-8,-46,16,3).fill(0xb7492a)
  g.ellipse(0,-43,14,3).fill(0x473027)
  g.ellipse(-3,-44,9,1).fill(0x966438)
  g.ellipse(7,-50,1.7,5).fill(0xe8b94f)
}
