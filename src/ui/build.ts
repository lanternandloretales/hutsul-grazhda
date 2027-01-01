import { durationText } from '../core/uk'
import type { GameState } from '../core/state'
import { goods, type Good } from '../entities/inventory'
import { itemArt } from '../render/itemArt'
import { actions, blocked, getCost, siteActions } from '../systems/actions'
import { buildings, camps, construction, constructionLock, dwelling, dwellingPhase, hasInterior } from '../systems/construction'
import { gardenIds, yardProps, type BuildingId } from '../world/map'

const tabs = ['Житло', 'Вода й город', 'Господарство', 'Оборона']
const descriptions: Record<BuildingId, [number, string]> = {
  well: [1,'Дає чисту воду поблизу дому.'],
  bridge: [1,'Відкриває перехід через потічок.'],
  barrel: [1,'Збирає під ринвою до 12 відер води.'],
  mill: [1,'Меле кукурудзу на борошно для кулеші.'],
  cellar: [1,'У готовому льосі можна квасити капусту й довше зберігати харчі.'],
  komora: [2,'Береже припаси від спеки й дає прихисток котові.'],
  woodshed: [2,'Вміщує 96 одиниць дерева й заощаджує чверть палива.'],
  carpentry: [2,'Тут з однієї одиниці дерева виходить три дошки.'],
  stable: [2,'Дає прихисток худобі.'],
  coop: [2,'Тут можна завести курей і збирати яйця.'],
  haystack: [2,'Вміщує до 108 оберемків сіна.'],
  smokehouse: [2,'Тут сушать гриби й яблука, а під дахом коптять м’ясо.'],
  dairy: [2,'Тут із молока роблять будз і бринзу.'],
  apiary: [2,'Бджоли принесуть мед за дві доби.'],
  forge: [2,'Тут кують інструменти та міцнішу сокиру.'],
  chopping: [2,'На колоді можна нагострити сокиру.'],
  cart: [2,'Дорога коротша на 12,5%. На ярмарку вміщує ще 2 од. товару.'],
  bench: [0,'Перепочинок на лавці повертає сили.'],
  banya: [0,'Окрема лазня доповнить житлову частину двору.'],
  shrine: [0,'Різьблений хрест додасть три пункти честі.'],
  gate: [3,'Зачинені ворота захищають двір уночі.'],
  kennel: [3,'Тут оселиться пес, який відганятиме звірів.'],
}
export const planTab = (id:BuildingId) => descriptions[id][0]

export const sourceLink = (key:Good) =>
  '<button class="source" data-locate="'+key+'">' + goods[key] + ' · Де взяти →</button>'

export function buildCards(s: GameState, tab: number, pinned?: BuildingId) {
  const rows: { ready: boolean; html: string }[] = []
  const add = (id: string, title: string, image: string, benefit: string) => {
    const action = pinned === id ? buildings[pinned].phases[s.buildings[pinned]]?.action : siteActions(s,id).find(k => Object.hasOwn(construction,k) || ['clear','till','uproot','chop'].includes(k))
    const reason = action && blocked(s,id,action)
    const cost = action ? getCost(action,s) : {}
    const chips = (Object.keys(cost) as Good[]).map(key => {
      const have = s.stock[key], need = cost[key]!
      return `<span class="resource ${have>=need?'enough':'short'}"><img class="resource-icon" data-art="${itemArt[key]}" alt="${goods[key]}">${goods[key]} ${have}/${need}${have<need?' (−'+(need-have)+')':''}</span>`
    }).join('')
    const links = (Object.keys(cost) as Good[]).filter(key => s.stock[key]<cost[key]!).map(sourceLink).join('')
    rows.push({ready: !!action && !reason, html: `<article class="plan" data-plan="${id}">
      <button data-site="${id}" class="plan-art"><img data-art="${image}" alt="${title}"></button>
      <div><strong>${title}</strong><p>${benefit}</p>
      ${chips ? '<div class="resources"><small>Маю / Треба</small>'+chips+'</div>' : ''}
      ${action ? `<button data-build="${id}" data-action="${action}" ${reason?'disabled':''}>${actions[action].name} · ${durationText(actions[action].hours)}</button>` : `<button data-site="${id}">Оглянути</button>`}
      ${links}${reason && (!chips || !reason.startsWith('Бракує')) ? '<small>'+reason+'</small>' : ''}</div></article>` })
  }
  if (!tab) {
    if (s.camp !== 'packed') add('tent', camps[s.camp].label, camps[s.camp].sprite, 'Під накриттям можна виспатися й зігрітися.')
    const stage = s.plots.cabin.stage
    add('cabin',hasInterior(stage) ? 'Хата' : 'Колиба', dwellingPhase(stage) ? dwelling[stage].sprite : 'hut_stage_4',
      hasInterior(stage) ? (s.stoveHours ? 'У хаті тепло, піч розпалена.' : 'Зайдіть до хати, щоб розпалити піч.') : 'Коли вкриєте дах, можна буде перебратися з намету.')
  }
  if (tab === 1 && !constructionLock(s,'garden')) gardenIds.forEach((id,i) => add(id, 'Грядка ' + (i+1),
    s.plots[id].stage === 'sown' ? s.hours >= s.plots[id].readyAt ? 'garden_ripe' : 'garden_plot' : 'garden_empty',
    'Бульба, капуста або кукурудза визріють за 14–18 год.'))
  for (const id of Object.keys(descriptions) as BuildingId[]) {
    const [group, description] = descriptions[id]
    if (group !== tab) continue
    const level = s.buildings[id]
    const next = buildings[id].phases[level]
    if (!level && id !== pinned && constructionLock(s,next.action)) continue
    const phase = next && (id === pinned || !constructionLock(s,next.action)) ? next : buildings[id].phases[level-1]
    add(id,buildings[id].name,phase.sprite,description)
  }
  return '<div class="build-tabs">' + tabs.map((name,i) => `<button data-tab="${i}" aria-pressed="${i===tab}">${name}</button>`).join('') + '</div>' +
    (yardProps.some(id => s.buildings[id]) ? '<button data-swap>Поміняти місцями</button>' : '') +
    (rows.sort((a,b)=>Number(b.ready)-Number(a.ready)).map(r=>r.html).join('') || '<p>Нових планів тут поки немає.</p>')
}
