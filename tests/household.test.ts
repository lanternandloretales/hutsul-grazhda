import { nextGoal, choicesFor, readyBeds } from '../src/ui/day'
import { expect, it } from 'vitest'
import { newGame } from '../src/core/state'
import { decode } from '../src/core/saves'
import { dateHours } from '../src/core/calendar'
import { weatherAt } from '../src/core/weather'
import { createLoop, order } from '../src/core/game'
import { durationText, quantity } from '../src/core/uk'
import { edibleGoods } from '../src/entities/inventory'
import { blocked, harvestYield, siteActions, sitePosition, type ActionKey } from '../src/systems/actions'
import { finish } from '../src/systems/homestead'
import { burnHours, woodCapacity } from '../src/systems/hearth'
import { answerCat, catActivity, nameCat } from '../src/systems/animals'
import { updateSurvival } from '../src/systems/survival'
import { buildingSites, gardenIds, yardPropSlots } from '../src/world/map'
import { approaches } from '../src/world/room'

const reload = (s: unknown) => decode(JSON.stringify(s))
const quiet = () => {}
function homestead() {
  const s = newGame('Остап')
  s.elder.introduced = true
  s.guest.phase = 'done'
  s.plots.cabin.stage = 'roof'
  s.stoveHours = 8
  s.camp = 'kuren'
  return s
}

it('adds every old timber stack once, keeps overflow, active orders, plantings and rearrangements', () => {
  const s = homestead()
  const old = { ...s, version: 7, gardenWatered: true, stock: { ...s.stock, wood: 30, logs: 8, firewood: 3, brushwood: 2, wetWood: 4 },
    plots: { cabin:s.plots.cabin, garden:{stage:'sown',readyAt:s.hours+33} } }
  order(s,'tree-0','chop')
  s.hero.queue.unshift({target:'chopping',action:'split' as ActionKey,automatic:false,progress:.5})
  const next = reload(old)
  expect(next.stock.wood).toBe(47)
  expect(next.stock).not.toHaveProperty('logs')
  expect(next.hero.queue.map(job=>job.action)).toEqual(['chop'])
  expect(next.plots.garden).toMatchObject({watered:true,crop:'potato',readyAt:s.hours+12})
  expect(next.plots.garden3.stage).toBe('empty')
  expect(sitePosition(next,'barrel')).toEqual(buildingSites.barrel)
  expect(reload(next)).toEqual(next)
  const i = old.yardPropSlots.indexOf('barrel')
  old.yardPropSlots[i] = null
  old.yardPropSlots[old.yardPropSlots.length-1] = 'barrel'
  expect(sitePosition(reload(old),'barrel')).toEqual(yardPropSlots.at(-1))
})

it('actually spends a quarter less timber on both fires, including automatic winter heating', () => {
  const s = homestead()
  s.stock.wood = 40
  expect(blocked(s,'tree-0','chop')).toBeTruthy()
  const before = [burnHours(s,false),burnHours(s,true)]
  s.buildings.woodshed = 1
  expect(woodCapacity(s)).toBe(96)
  expect(blocked(s,'tree-0','chop')).toBeUndefined()
  s.stoveHours = s.fireHours = 0
  finish(s,'fire','fuel')
  finish(s,'stove','lightStove')
  expect(before[0]/s.fireHours).toBeCloseTo(.75)
  expect(before[1]/s.stoveHours).toBeCloseTo(.75)
  s.hours = dateHours(1841,12,4)
  s.stoveHours = 0
  updateSurvival(s,0,quiet)
  expect(s.stoveHours).toBeCloseTo(10/.75)
  expect(s.stock.wood).toBe(37)
})

it('grows three separate crops, waters once, reloads and harvests only when ready', () => {
  const s = homestead()
  Object.assign(s.stock,{corn:1,water:1,potato:0})
  const sowing = ['sow','sowVegetables','sowCorn'] as const
  gardenIds.forEach((id,i)=>{
    if(i===0)finish(s,id,'clear')
    finish(s,id,'till')
    expect(blocked(s,id,sowing[i])).toBeUndefined()
    finish(s,id,sowing[i])
    expect(s.plots[id].readyAt-s.hours).toBe([16,14,18][i])
    expect(blocked(s,id,'harvest')).toBeTruthy()
  })
  finish(s,'garden','waterPlot')
  expect(s.stock.water).toBe(0)
  expect(siteActions(s,'garden')).toEqual(['harvest'])
  const x = reload(s)
  for(const [i,id] of gardenIds.entries()){
    x.hours=s.hours+[12,14,18][i]
    expect(blocked(x,id,'harvest')).toBeUndefined()
    finish(x,id,'harvest')
    expect(x.plots[id]).toEqual({stage:'tilled',readyAt:0})
  }
  expect(x.stock).toMatchObject({corn:7,vegetables:6,potato:7})
  expect(edibleGoods).not.toContain('potato')
  expect(edibleGoods).not.toContain('corn')
  expect(edibleGoods).toContain('vegetables')
})

it.each(['rain','storm'])('speeds crops once and replenishes mushroom patches after %s', weather=>{
  const s = homestead()
  s.hours = dateHours(1841,6,1)
  while(s.hours<dateHours(1841,11,1) && weatherAt(s.hours)!==weather)s.hours++
  expect(weatherAt(s.hours)).toBe(weather)
  const t = s.hours
  s.mushrooms.fill(t+60)
  for(const id of gardenIds)Object.assign(s.plots[id],{stage:'sown',crop:'potato',readyAt:t+16})
  s.hours-=1/60
  createLoop(quiet).waitUntil(s,t+.25)
  for(const id of gardenIds)expect(s.plots[id].readyAt-t).toBeCloseTo(12,1)
  expect(s.mushrooms.map(at=>Math.round(at-t))).toEqual([6,8,10])
  s.hours=t+6.1
  expect(blocked(s,'mushroom-0','pickMushrooms')).toBeUndefined()
  finish(s,'mushroom-0','pickMushrooms')
  expect(s.stock.mushrooms).toBeGreaterThanOrEqual(6)
  expect(blocked(s,'mushroom-0','pickMushrooms')).toBeTruthy()
})

it('picks seasonal berries, dries mushrooms and prepares tea and soup from actual supplies',()=>{
  const s = homestead()
  for(const [month,n] of [[4,0],[7,4],[10,2],[12,0]]){
    s.hours=dateHours(1841,month,3)
    expect(harvestYield(s,'bush-0','forage').berries??0).toBe(n)
  }
  s.hours = 12
  Object.assign(s.stock,{herbs:2,water:2,mushrooms:3,potato:0})
  Object.assign(s.hero.needs,{health:30,rest:24,satiety:20,warmth:20})
  s.damp=true
  expect(blocked(s,'fire','cookTea')).toBeUndefined()
  finish(s,'fire','cookTea')
  expect(s.hero.needs).toMatchObject({health:44,warmth:52,rest:40})
  expect(s.damp).toBe(false)
  s.buildings.smokehouse=1
  finish(s,'smokehouse','dryMushrooms')
  expect(s.stock).toMatchObject({driedMushrooms:2,mushrooms:0})
  expect(siteActions(s,'fire')).not.toContain('cookSoup')
  expect(blocked(s,'stove','cookSoup')).toBeUndefined()
  finish(s,'stove','cookSoup')
  expect(s.stock).toMatchObject({water:0,driedMushrooms:1,herbs:0})
  expect(s.hero.needs).toMatchObject({satiety:72,warmth:87,rest:68})
})

it('whitewashing changes cooking time, food, rest and heat in the simulation',()=>{
  function run(white:boolean,cat=false){
    const s=homestead()
    s.hours=11
    Object.assign(s.stock,{water:4,mushrooms:2,potato:1})
    if(white)finish(s,'stove','stoveWhitewash')
    const heat=s.stoveHours
    s.room.position={...approaches.stove}
    const loop=createLoop(quiet)
    expect(order(s,'stove','cookSoup')).toBeUndefined()
    loop.advance(s,90,true)
    const hours=s.hours-11
    expect(s.hero.queue).toEqual([])
    expect(s.stock.mushrooms).toBe(0)
    Object.assign(s.hero.needs,{satiety:20,warmth:20,rest:20})
    finish(s,'stove','cookKulesha')
    expect(reload(s).oven).toEqual(s.oven)
    finish(s,'bag','eat','kulesha')
    const {satiety,warmth}=s.hero.needs
    if(cat)s.livestock.adoptCat=1
    s.room.position={...approaches.bed}
    expect(order(s,'bed','sleep')).toBeUndefined()
    loop.waitUntil(s,s.hours+1,true)
    return {hours,heat,satiety,warmth,rest:s.hero.needs.rest}
  }
  const a=run(false),b=run(true)
  expect(b.heat/a.heat).toBe(1.25)
  expect(a.hours/b.hours).toBeCloseTo(1.2,1)
  expect(b.satiety-20).toBe((a.satiety-20)*1.2)
  expect(b.warmth-20).toBe(Math.round((a.warmth-20)*1.2))
  expect(b.rest-a.rest).toBeCloseTo(2,1)
  expect(run(true,true).rest-b.rest).toBeCloseTo(2,1)
})

it.each(['guard','follow'] as const)('names a cat, protects grain and resolves %s exactly once',choice=>{
  const s=homestead()
  expect(siteActions(s,'komora')).not.toContain('adoptCat')
  s.buildings.komora=1
  s.hours=27
  s.stock.corn=4
  const alone=reload(s)
  const loop=createLoop(quiet)
  expect(order(s,'komora','adoptCat')).toBeUndefined()
  loop.advance(s,60)
  expect(nameCat(s,'  Кузьма ')).toBe(true)
  expect(nameCat(s,'Сивко')).toBe(false)
  updateSurvival(alone,3,quiet)
  updateSurvival(s,3,quiet)
  expect(s.stock.corn-alone.stock.corn).toBe(1)
  expect(answerCat(s,choice)).toBeUndefined()
  s.hours=119
  const next=reload(s)
  expect(catActivity(next)).toBe('cat_ward')
  expect(answerCat(next,choice)).toContain('Кузьма')
  expect(answerCat(reload(next),choice)).toBeUndefined()
  expect(next.honor-s.honor).toBe(choice==='guard'?3:0)
  expect(next.stock.corn-s.stock.corn).toBe(choice==='follow'?6:0)
})

it('inflects Ukrainian counts and renders long jobs in hours',()=>{
  expect([1,2,5,11,21].map(n=>quantity(n,'tree'))).toEqual(['1 дерево','2 дерева','5 дерев','11 дерев','21 дерево'])
  expect([1,2,5].map(n=>quantity(n,'coin'))).toEqual(['1 крейцар','2 крейцари','5 крейцарів'])
  expect([1,2,5].map(n=>quantity(n,'hour'))).toEqual(['1 година','2 години','5 годин'])
  expect(durationText(7)).toBe('7 год')
})

it('directs an early household to necessities and offers usable remedies before unavailable recipes',()=>{
  const s=newGame('Остап')
  expect(nextGoal(s).link).toContain('wood')
  s.stock.wood=7
  expect(nextGoal(s).link).toContain('tent')
  s.hero.needs.satiety=19
  expect(nextGoal(s).link).toContain('water')
  s.stock.water=2
  expect(nextGoal(s).link).toContain('fire')
  expect(choicesFor(s,'fire')[0]).toBe('cookKulesha')
  s.stock.herbs=2
  s.damp=true
  expect(choicesFor(s,'fire')[0]).toBe('cookTea')
  s.fireHours=0
  expect(choicesFor(s,'fire')[0]).toBe('fuel')
})

it('queues each ripe bed once and leaves immature corn growing through a reload',()=>{
  const s=homestead()
  for(const [i,id] of gardenIds.entries())Object.assign(s.plots[id],{stage:'sown',crop:['potato','vegetables','corn'][i],readyAt:i===2?s.hours+16:1})
  expect(readyBeds(s)).toEqual(['garden','garden2'])
  for(const id of readyBeds(s))expect(order(s,id,'harvest')).toBeUndefined()
  expect(readyBeds(s)).toEqual([])
  const next=reload(s)
  createLoop(quiet).advance(next,120)
  expect(next.stock).toMatchObject({potato:7,vegetables:6})
  expect(next.plots.garden3.crop).toBe('corn')
})
