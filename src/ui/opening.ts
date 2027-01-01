import { calendarYear, seasonAt } from '../core/calendar'
import { saveIds, slotInfo, saveTitle } from '../core/saves'
import type { GameState } from '../core/state'
import { camps, dwelling, dwellingPhase } from '../systems/construction'

export const opening = `<dialog data-opening aria-labelledby="game-name">
  <div class="entry">
    <div class="carving" aria-hidden="true">◇ ❖ ◇</div>
    <h1 id="game-name">Гуцульська <i>ґражда</i></h1>
    <p>Чорногора · Весна 1841 року</p>
    <section data-entry>
      <button data-continue>Продовжити рід<small></small></button>
      <button data-begin>Новий початок</button>
      <div><button data-archive>Збереження</button><button data-quiet></button></div>
    </section>
    <section data-archive-list hidden></section>
    <small role="status" data-entry-message></small>
  </div>
</dialog>`

export function showOpening(dialog: HTMLDialogElement, s: GameState, saved: boolean) {
  const resume = dialog.querySelector<HTMLButtonElement>('[data-continue]')!
  resume.hidden = !saved
  const stage = s.plots.cabin.stage
  const house = stage === 'roof' && s.houseLevel === 2 ? 'Добротна світлиця'
    : dwellingPhase(stage) ? dwelling[stage].label : s.camp === 'packed' ? 'Ділянка' : camps[s.camp].label
  resume.querySelector('small')!.textContent = s.hero.name + ' · ' + seasonAt(s.hours) + ' ' + calendarYear(s.hours) + ' · ' + house
  dialog.querySelector('[data-begin]')!.classList.toggle('primary', !saved)
  dialog.showModal()
}

export function archive(dialog: HTMLDialogElement, open: boolean) {
  const list = dialog.querySelector<HTMLElement>('[data-archive-list]')!
  list.hidden = !open
  dialog.querySelector<HTMLElement>('[data-entry]')!.hidden = open
  if (!open) { list.replaceChildren(); return }
  list.innerHTML = '<button data-import>Імпортувати з JSON</button><button data-return>Назад</button>'
  for (const id of [...saveIds].reverse()) {
    const info = slotInfo(id)
    const button = document.createElement('button')
    button.dataset.load = String(id)
    button.disabled = !info.available
    button.textContent = saveTitle(id) + ' · ' + (info.title || info.hero || info.description)
    if (info.available) {
      const small = document.createElement('small')
      small.textContent = info.description.split('\n')[0]
      button.append(small)
    }
    list.prepend(button)
  }
}
