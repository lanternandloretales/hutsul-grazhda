import { childKinds, randomName, type FamilyNames, sonsNames, womenNames } from '../entities/family'
import { heroNames, nameLimit, normalizeName } from '../entities/person'

const nameField = (id: string, label: string, list: string, required = false) =>
  `<label class="name-field"><span>${label}</span><input name="${id}" list="${list}"
    maxlength="${nameLimit}" autocomplete="off"${required ? ' required' : ''}></label>`
const presets = (id: string, names: readonly string[]) =>
  `<datalist id="${id}">${names.map(name => `<option value="${name}"></option>`).join('')}</datalist>`
const childLabel = { daughter: 'Ім’я доньки', son: 'Ім’я сина' }

export class NameDialog {
  private readonly form: HTMLFormElement
  private submit?: (data: FormData) => void
  private mandatory = false

  constructor(private dialog: HTMLDialogElement) {
    dialog.innerHTML = `<form class="name-form parchment"></form>
      ${presets('hero-names', heroNames)}${presets('women-names', womenNames)}${presets('sons-names', sonsNames)}`
    this.form = dialog.querySelector('form')!
    dialog.addEventListener('cancel', event => {
      event.preventDefault()
      if (!this.mandatory) this.close()
    })
    this.form.addEventListener('submit', event => {
      event.preventDefault()
      for (const field of this.form.querySelectorAll('input')) {
        if (field.required && !normalizeName(field.value)) {
          field.setCustomValidity('Введіть ім’я.')
          field.reportValidity()
          return
        }
      }
      this.submit?.(new FormData(this.form))
      this.close()
    })
    this.form.addEventListener('input', event => {
      if (event.target instanceof HTMLInputElement) event.target.setCustomValidity('')
    })
    this.form.addEventListener('click', event => {
      const button = (event.target as HTMLElement).closest('button')
      if (!button) return
      if ('cancelNames' in button.dataset) this.close()
      if ('randomName' in button.dataset) {
        const input = this.form.querySelector<HTMLInputElement>('input[name="hero"]')!
        input.value = randomName(heroNames, [normalizeName(input.value)])
        input.setCustomValidity('')
        input.focus()
      }
      const kind = childKinds.find(kind => kind === button.dataset.addName)
      if (kind) {
        button.insertAdjacentHTML('beforebegin', nameField(kind, childLabel[kind], kind === 'son' ? 'sons-names' : 'women-names'))
        button.previousElementSibling?.querySelector('input')?.focus()
        button.hidden = this.form.querySelectorAll(`input[name="${kind}"]`).length >= 100
      }
    })
  }

  get open() { return this.dialog.open }
  close() {
    if (this.open) this.dialog.close()
    this.submit = undefined
    this.form.replaceChildren()
  }

  start(mandatory: boolean, saves: string, onStart: (name: string, preferred: FamilyNames) => void) {
    const children = childKinds.map(kind => `<div class="child-names">
      ${nameField(kind, childLabel[kind], kind === 'son' ? 'sons-names' : 'women-names')}
      <button type="button" data-add-name="${kind}">Ще одне ім’я</button></div>`).join('')
    this.show('Початок нового життя (квітень 1841)', `
      <div class="hero-name-row">${nameField('hero', 'Ім’я героя', 'hero-names', true)}
        <button type="button" data-random-name>Випадкове ім’я</button>
      </div>
      <details><summary>Імена для майбутньої родини (за бажанням)</summary>
        ${nameField('spouse', 'Ім’я майбутньої дружини', 'women-names')}
        <div class="future-children">${children}</div>
        <p>Порожні поля гра заповнить під час події. Тоді ім’я можна буде змінити.</p>
      </details>${saves}`, 'Почати гру', mandatory, data => {
      const names = (key: string) => data.getAll(key).map(value => normalizeName(String(value))).filter(Boolean)
      onStart(names('hero')[0], { spouse: names('spouse')[0] ?? '', daughter: names('daughter'), son: names('son') })
    })
  }

  name(title: string, suggested: string, list: string, onSave: (name: string) => void, scene = '', action = 'Зберегти ім’я') {
    this.show(title, scene + nameField('name', 'Ім’я', list, true), action, false,
      data => onSave(normalizeName(String(data.get('name')))))
    const input = this.form.querySelector('input')!
    input.value = suggested
    input.select()
  }

  private show(title: string, fields: string, action: string, mandatory: boolean, submit: (data: FormData) => void) {
    if (this.open) return
    this.mandatory = mandatory
    this.submit = submit
    this.form.innerHTML = `<h2 id="name-title">${title}</h2>${fields}
      <div class="name-actions">
        ${mandatory ? '' : '<button type="button" data-cancel-names>Скасувати</button>'}
        <button type="submit">${action}</button>
      </div>`
    this.dialog.showModal()
    this.form.querySelector('input')?.focus()
  }
}
