import { writeFileSync } from 'node:fs'
import { expect, it, vi, afterEach } from 'vitest'
import { newGame } from '../src/core/state'
import { createLoop, order, setSpeed } from '../src/core/game'
import { calendar, dateHours, seasonAt, seasonKey, settlementYear } from '../src/core/calendar'
import { decode } from '../src/core/saves'
import { foodCount } from '../src/entities/inventory'
import { blocked, siteActions, getCost, type ActionKey } from '../src/systems/actions'
import { hasInterior, hayCapacity } from '../src/systems/construction'
import { answerElder } from '../src/systems/elder'
import { answerGuest } from '../src/systems/visitor'
import { betroth, marry, birth, hire, childAge } from '../src/systems/dynasty'
import { answerEvent, eventOptions } from '../src/systems/community'
import { buyAnimal, departForFair, marketPrice, openMarket, trade, type MarketGood, type MarketSource } from '../src/systems/market'
import { isInteriorTarget, toggleLoom } from '../src/systems/interior'

type Task = [string, ActionKey]
const projects: Task[][] = [
  [['tent','kurenFrame'],['tent','kuren'],['chopping','buildChopping'],['garden','clear'],['garden','till'],['garden','sow'],
    ['garden','harvest'],['orchard','plantApple'],['cabin','hutSite'],['cabin','hutFooting'],['cabin','foundation'],
    ['cabin','walls'],['cabin','rafters'],['cabin','roof'],['cellar','cellarStart'],['cellar','cellarFinish'],
    ['woodshed','buildWoodshed'],['tent','packTent'],['furnish','craftTable']],
  [['carpentry','buildCarpentry'],['komora','buildKomora'],['gate','gateStart'],['stable','stableStart'],
    ['stable','stablePen'],['haystack','buildHaystack'],['coop','buildCoop'],['kennel','buildKennel'],['komora','adoptCat']],
  [['cabin','upgradeHouse'],['gate','gateUpgrade'],['well','wellStart'],['well','wellFinish'],['gate','gateFinish'],
    ['stable','stableBarn'],['forge','buildForge'],['dairy','buildDairy'],['furnish','craftWheel'],['furnish','craftLoom'],
    ['furnish','craftCradle'],['wheel','spin'],['loom','weave'],['dairy','makeCheese']],
  [['bench','buildBench'],['forge','makeTools'],['forge','makeTools']],
  [['cabin','fortress']],
]

afterEach(() => vi.restoreAllMocks())

// Only clock ticks, player commands and accepted transactions can change the farm.
it('runs every minute from 1 April 1841 to 1 April 1846', () => {
  // Reproducible skill rolls, with the same uniform distribution as normal play.
  let seed = 1841
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  })
  const s = newGame('Іван')
  const end = dateHours(1846,4,1) + 8
  const plan = projects.map(year => year.slice())
  const milestones: Record<string,number> = {}
  const rows: ReturnType<typeof stats>[] = []
  let minHealth = 100, fainted = 0, losses = 0, trips = 0, unfed = 0, hired = false, feasts = 0
  let lastEvent = -Infinity, lastModal = -Infinity, modalCount = 0
  let season = seasonKey(s.hours), lastTrip = -1, lastMerchant = -1
  const x = s.stock
  const stats = () => ({ season:seasonAt(s.hours), date: calendar(s.hours).date, time:calendar(s.hours).time, money:s.money, food:foodCount(x), wood:x.wood,
    hay:x.hay, health:Math.round(s.hero.needs.health), honor:s.honor, logs:x.logs, herbs:x.herbs, eggs:x.eggs })
  const loop = createLoop(msg => { if (msg.includes('знесилився')) fainted++ }, key => {
    const year = plan.findIndex(list => list[0]?.[1] === key)
    if (year !== -1 && year < settlementYear(s.hours)) {
      plan[year].shift()
      milestones[key] = settlementYear(s.hours)
    }
  })
  setSpeed(s,4)
  function shop(source: MarketSource) {
    const fair = source === 'fair'
    function sell(good: MarketGood, keep: number) {
      while (x[good] > keep && trade(s,source,good,'sell')?.startsWith('Продано')) { /* sell surplus */ }
    }
    function buy(good: MarketGood, goal: number) {
      while (x[good] < goal && s.money >= marketPrice(s,good,'buy',source)! &&
        trade(s,source,good,'buy')?.startsWith('Придбано')) { /* replenish */ }
    }
    sell('herbs',6)
    sell('mushrooms',2)
    sell('wool',4)
    sell('lizhnyk',1)
    if (fair) {
      sell('eggs',6)
      sell('seed',6)
      sell('potato',10)
      if (!s.family.spouse) betroth(s,'carpathian')
      for (const id of ['buyDog','buySheep','buyHen','buyRooster'] as const) {
        if (buyAnimal(s,id).startsWith('До господарства')) milestones[id] ??= settlementYear(s.hours)
      }
    }
    buy('logs',fair ? 30 : 16)
    if (fair) {
      if (seasonAt(s.hours)==='Зима') buy('hay',30)
      buy('nails',18)
      buy('salt',4)
      buy('linen',4)
      if (!s.furnishings.wheel) buy('tools',1)
      if (settlementYear(s.hours) === 5) buy('logs',55)
      buy('stone',24)
      buy('flour',8)
    }
  }
  function decide(year:number): Task | undefined {
    const n = s.hero.needs
    const winter = seasonAt(s.hours) === 'Зима'
    const home = hasInterior(s.plots.cabin.stage)
    const forage = s.bushes.findIndex(t => t <= s.hours)
    const food = foodCount(x)
    const chop = s.trees.indexOf('tree')
    const cut = ():Task => ['tree-'+chop,siteActions(s,'tree-'+chop)[0]]
    if (n.satiety < 61 && food) return ['bag','eat']
    if (n.health < 80 && x.herbs) return ['bag','heal']
    if (n.rest < 39 || n.warmth < 34 || s.hours % 24 >= 20) return [home?'cabin':'tent','sleep']
    if (n.satiety < 60 && forage >= 0) return ['bush-'+forage,'forage']
    if (s.elder.visit === 'request' && !s.stoveHours && x.wood) return ['stove','lightStove']
    if (x.wood < 10 && x.logs && s.buildings.chopping && !blocked(s,'chopping','split')) return ['chopping','split']
    if (x.wood < 10 && chop >= 0) return cut()
    if (s.buildings.woodshed && x.wood < (winter ? 10 : 25) && !x.logs) return ['woodshed','gatherBrush']
    const broken = Object.keys(s.survival.damage)[0]
    const project = plan.slice(0,year).find(list => list.length)?.[0]
    const task:Task | undefined = broken ? [broken,'repairSite'] : project
    if (task) {
      const [id,key] = task
      const cost = getCost(key,s)
      if (!blocked(s,id,key)) return task
      if ((cost.stone ?? 0)>x.stone) return ['bridge','gatherStone']
      if ((cost.boards ?? 0)>x.boards && x.logs) return ['carpentry','sawBoards']
      if ((cost.logs ?? 0)>x.logs && chop>=0) return cut()
      if (key==='makeCheese' && !blocked(s,'stable','milkAnimals')) return ['stable','milkAnimals']
    }
    if (s.buildings.haystack && x.hay < hayCapacity && !winter && !blocked(s,'haystack','gatherHay')) return ['haystack','gatherHay']
    if (winter && s.survival.unfed && !blocked(s,'haystack','feedHay')) return ['haystack','feedHay']
    if (s.elder.endorsed && s.hours - lastTrip >= 24*21 && s.hours % 24 >= 6) {
      lastTrip = s.hours
      departForFair(s,'hero')
      trips++
      return
    }
    if (!food && x.flour>=2 && n.satiety < 54) {
      if (!x.water) return ['bridge','drawWater']
      if (home && !s.survival.damage.cabin && (x.wood || s.stoveHours>2)) return ['stove',s.stoveHours>2?'bake':'lightStove']
    }
    if (forage >= 0 && (food < 4 || !s.family.spouse)) return ['bush-'+forage,'forage']
    if (x.wood < (winter ? 18 : 55) && x.logs>3 && !blocked(s,'chopping','split')) return ['chopping','split']
    if (chop>=0 && x.logs<20) return cut()
    if (!winter && !blocked(s,'orchard','pickApples') && food<4) return ['orchard','pickApples']
    if (!winter && !blocked(s,'garden','harvest')) return ['garden','harvest']
    if (!winter && !blocked(s,'garden','sow')) return ['garden','sow']
  }
  while (s.hours < end) {
    const year = settlementYear(s.hours)
    if (season !== seasonKey(s.hours)) {
      rows.push(stats())
      season = seasonKey(s.hours)
      decode(JSON.stringify(s))
    }
    minHealth = Math.min(minHealth,s.hero.needs.health)
    if (s.survival.unfed) unfed++
    if (s.wildlifeEncounter) {
      expect(s.hours-lastModal).toBeGreaterThanOrEqual(30)
      lastModal = s.hours
      modalCount++
      delete s.wildlifeEncounter
    }
    if (end-s.hours <= 12) { loop.waitUntil(s,end,true); continue }
    if (s.hero.queue.length) { loop.advance(s,120,isInteriorTarget(s.hero.queue[0].target)); continue }
    if (s.market.trip) {
      const arrived = openMarket(s,'fair')
      if (arrived) shop('fair')
      loop.waitUntil(s,arrived?s.market.trip.returnsAt:s.market.trip.arrivesAt)
      continue
    }
    if (s.guest.phase==='waiting') answerGuest(s,'greet')
    if (s.elder.visit) answerElder(s,s.elder.visit==='request'?'accept':s.elder.visit==='help'?'flour':'listen')
    const event = s.community.pending[0]
    if (event && s.hours - lastEvent >= 30) {
      lastEvent = s.hours
      const option = eventOptions(s,event.id).find(o=>!o.disabled)!
      if (answerEvent(s,event.id,event.key,option.id) && event.key!=='saga') feasts++
    }
    if (openMarket(s,'merchant') && lastMerchant!==season) { shop('merchant'); lastMerchant=season }
    if (s.family.courtship && marry(s,'Марічка')) milestones.marriage = year
    if (s.furnishings.loom && !s.furnishings.loomDeployed) toggleLoom(s)
    if (year>=3 && !hired && x.wood>4) hired=hire(s,'seasonal','wood').startsWith('Найнято')
    if (year>=4 && !s.family.children.length && birth(s,'daughter','Ганна')) milestones.birth=year
    const task = decide(year)
    if (!task || order(s,...task)) loop.waitUntil(s,s.hours+2,hasInterior(s.plots.cabin.stage))
    else loop.advance(s,120,isInteriorTarget(task[0]) || task[0]==='furnish')
  }
  rows.push(stats())
  console.table(rows)
  if (process.env.FARM_REPORT) writeFileSync(process.env.FARM_REPORT, JSON.stringify(rows,null,2)+'\n')
  const storms = s.chronicle.filter(e=>/Буревій|Град/.test(e.text)).length
  const winterNights = s.chronicle.filter(e=>e.text.includes('Отара ціла')).length
  losses = s.chronicle.filter(e=>e.text.includes('втрачено')).length
  console.log({storms,winterNights,modalCount,minHealth,fainted,losses,unfed,feasts,trips,hired,milestones,remaining:plan.flat(),elder:s.elder.home})
  expect(rows).toHaveLength(21)
  expect(milestones).toMatchObject({kuren:1,roof:1,cellarFinish:1,buildWoodshed:1,buildCarpentry:2,buildKomora:2,
    buyHen:2,buySheep:2,marriage:2,upgradeHouse:3,spin:3,weave:3,makeCheese:3,birth:4,fortress:5})
  // Without automatic nighttime fuel use the farm buys fewer logs. Keep the
  // early-game ceiling and pin the new peak of this seeded five-year replay.
  expect(Math.max(...rows.slice(0,12).map(r=>r.money))).toBeLessThan(1000)
  expect(Math.max(...rows.map(r=>r.money))).toBe(1576.25)
  expect(Math.max(...rows.slice(4).map(r=>r.food))).toBeLessThan(50)
  expect(rows.filter(r=>r.date.includes('березня')).every(r=>r.wood>0)).toBe(true)
  expect(unfed).toBe(0)
  expect(storms).toBeGreaterThan(0)
  expect(modalCount).toBeLessThanOrEqual(rows.length + losses)
  expect(winterNights).toBeGreaterThan(0)
  expect(feasts).toBeGreaterThanOrEqual(25)
  expect(s.community.decisions.boundary2?.choice).toBe('rebuild')
  expect(s.chronicle.some(e=>e.text.includes('Старий житиме'))).toBe(true)
  expect(s.chronicle.some(e=>e.text.includes('в’язки зілля'))).toBe(true)
  expect(s.hours).toBe(end)
  expect(plan.flat()).toEqual([])
  expect(s.plots.cabin.stage).toBe('fortress')
  expect(s.family.spouse).toBe('Марічка')
  expect(childAge(s,0)).toBeGreaterThanOrEqual(1)
  expect(hired).toBe(true)
  expect(fainted).toBe(0)
  expect(Object.values(s.community.decisions).filter(d=>d.key==='saga')).toHaveLength(9)
},240000)
