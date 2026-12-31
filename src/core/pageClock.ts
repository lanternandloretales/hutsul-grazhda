import { inactive, listen } from '../platform/telegram'

// The window can lose focus while still visible, and pagehide can precede
// visibilitychange when the browser puts the page in its back/forward cache.
export function pageClock(onPause: (paused: boolean) => void) {
  let away = false
  let chat = inactive()
  let paused = chat || document.hidden || !document.hasFocus()
  let skipElapsed = true

  function sync() {
    const next = chat || away || document.hidden || !document.hasFocus()
    if (next === paused) return
    paused = next
    skipElapsed = true
    onPause(paused)
  }
  listen('activated', () => { chat = false; sync() })
  listen('deactivated', () => { chat = true; sync() })
  window.addEventListener('blur', sync)
  window.addEventListener('focus', sync)
  window.addEventListener('pagehide', () => { away = true; sync() })
  window.addEventListener('pageshow', () => { away = false; sync() })
  document.addEventListener('visibilitychange', sync)

  return {
    get paused() { return paused },
    reset() { skipElapsed = true },
    elapsed(ms: number) {
      if (paused) return 0
      const dt = skipElapsed ? 0 : Math.min(ms / 1000, .25)
      skipElapsed = false
      return dt
    },
  }
}
