const shapes = {
  wood: '<path d="m7 16 8-10 4 3-8 10m-4-3c-1.2-1-2.7-.8-3.5.2-.8 1-.5 2.5.7 3.5 1.2 1 2.8.9 3.5-.1.8-1 .4-2.6-.7-3.6Zm6.5-9.5 4 3M9 12l-2-2 5-6 3 2M4 17.5l1.5 1.2"/>',
  wool: '<path d="M5 17a3.5 3.5 0 0 1-1-6.9 3.5 3.5 0 0 1 5-4 3.6 3.6 0 0 1 6.7.4 3.5 3.5 0 0 1 4.6 4.6A3.1 3.1 0 0 1 19 17H5Zm3 0 1 3m7-3-1 3m-5-8a2 2 0 0 1 4 0"/>',
  cheese: '<path d="m3 11 12-6 6 6v7H3v-7Zm0 0h18m-13 3h.01M13 16h.01M17 13.5h.01"/>',
  coins: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8m-2-7h3a1.5 1.5 0 0 1 0 3h-2a1.5 1.5 0 0 0 0 3h3"/>',
  sun: '<circle cx="12" cy="12" r="3.7"/><path d="M12 2.8v2m0 14.4v2m9.2-9.2h-2M4.8 12h-2m15.7-6.5L17 7m-10 10-1.5 1.5m13 0L17 17M7 7 5.5 5.5"/>',
  pause: '<path d="M9 6v12m6-12v12"/>',
  play: '<path d="m9 6 9 6-9 6V6Z"/>',
  fast: '<path d="m4 7 7 5-7 5V7Zm9 0 7 5-7 5V7Z"/>',
  garden: '<path d="M12 21V10m0 7c-5 0-7-3-7-6 4 0 7 2 7 6Zm0-3c0-5 3-7 7-7 0 4-2 7-7 7Zm0-4c-3-1-4-3-3-6 3 1 4 3 3 6ZM7 21h10"/>',
  water: '<path d="M12 3c2.3 3.9 5.7 7.3 5.7 11a5.7 5.7 0 0 1-11.4 0c0-3.7 3.4-7.1 5.7-11Zm-2.5 12a2.5 2.5 0 0 0 2.5 2.5"/>',
  home: '<path d="m3 11 9-7 9 7m-16-1v9h14v-9M9 19v-5h6v5m2-12V4h2v4"/>',
  trade: '<path d="M3 8h16m-4-4 4 4-4 4m6 4H5m4-4-4 4 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  focus: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/><circle cx="12" cy="12" r="2.5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  check: '<path d="m5 12 4 4 10-9"/>',
  apiary: '<path d="m8 4 8 0 4 4v8l-4 4H8l-4-4V8l4-4Zm-4 8h16M7 8h10M7 16h10"/>',
} as const

export type Icon = keyof typeof shapes

export function icon(name: Icon) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`
}
