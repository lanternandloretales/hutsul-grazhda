type Insets = Partial<Record<'top' | 'bottom' | 'left' | 'right', number>>
export interface DeviceStorage {
  getItem(key: string, callback: (error?: string, value?: string | null) => void): void
  setItem(key: string, value: string, callback: (error?: string, result?: boolean) => void): void
}
interface WebApp {
  initData?: string
  ready(): void
  expand(): void
  disableVerticalSwipes?(): void
  enableClosingConfirmation?(): void
  setHeaderColor?(color: string): void
  setBackgroundColor?(color: string): void
  setBottomBarColor?(color: string): void
  isVersionAtLeast?(version: string): boolean
  isFullscreen?: boolean
  isActive?: boolean
  requestFullscreen?(): void
  exitFullscreen?(): void
  safeAreaInset?: Insets
  contentSafeAreaInset?: Insets
  viewportStableHeight?: number
  onEvent?(name: string, listener: () => void): void
  BackButton?: { show(): void; hide(): void; onClick(listener: () => void): void }
  HapticFeedback?: { impactOccurred(style: 'light'): void }
  DeviceStorage?: DeviceStorage
  openTelegramLink?(url: string): void
}

declare global {
  interface Window { Telegram?: { WebApp?: WebApp } }
}
let app: WebApp | undefined
function attempt(run: () => void) {
  try { run(); return true } catch { return false }
}
export const deviceStore = () => app?.isVersionAtLeast?.('9.0') === false ? undefined : app?.DeviceStorage
export const fullscreenSupported = () => !!(app?.requestFullscreen && app.exitFullscreen && app.isVersionAtLeast?.('8.0') !== false)
export const fullscreen = () => app?.isFullscreen
export const toggleFullscreen = () => attempt(() => fullscreen() ? app?.exitFullscreen?.() : app?.requestFullscreen?.())
export function listen(event: string, listener: () => void) {
  attempt(() => app?.onEvent?.(event, listener))
}
export const inactive = () => app?.isActive === false

export async function connectTelegram() {
  // The SDK is not injected by every Telegram client. Never fetch it on ordinary launches.
  if (!window.Telegram?.WebApp && new URLSearchParams(location.hash.slice(1)).has('tgWebAppData')) {
    await new Promise<void>(resolve => {
      const sdk = document.createElement('script')
      sdk.src = 'https://telegram.org/js/telegram-web-app.js'
      sdk.onload = sdk.onerror = () => resolve()
      document.head.append(sdk)
      setTimeout(resolve, 2500)
    })
  }
  const tg = window.Telegram?.WebApp
  if (!tg?.initData) return
  app = tg
  const layout = () => {
    const style = document.documentElement.style
    for (const side of ['top','bottom','left','right'] as const) {
      const system = tg.safeAreaInset?.[side]
      const chrome = tg.contentSafeAreaInset?.[side] ?? 0
      const base = system ? system + 'px' : 'env(safe-area-inset-' + side + ', 0px)'
      style.setProperty('--safe-' + side, 'calc(' + base + ' + ' + chrome + 'px)')
    }
    style.setProperty('--viewport', tg.viewportStableHeight ? tg.viewportStableHeight + 'px' : '100dvh')
  }
  for (const event of ['viewportChanged','safeAreaChanged','contentSafeAreaChanged','fullscreenChanged']) listen(event, layout)
  for (const action of [() => tg.ready(), () => tg.expand(), () => tg.disableVerticalSwipes?.(),
    () => tg.enableClosingConfirmation?.(), () => tg.setHeaderColor?.('#20352d'),
    () => tg.setBackgroundColor?.('#192e27'), () => tg.setBottomBarColor?.('#20352d')]) attempt(action)
  layout()
}

export function bindBack(root: HTMLElement, active: () => boolean, back: () => void) {
  let visible = false, popping = false
  const button = app?.BackButton
  function sync() {
    const show = active()
    if (show !== visible) {
      visible = show
      attempt(() => show ? button?.show() : button?.hide())
    }
    if (popping) return
    if (show && !history.state?.grazhdaBack)
      attempt(() => history.pushState({ grazhdaBack: true }, ''))
    else if (!show && history.state?.grazhdaBack) {
      popping = true
      history.back()
    }
  }
  attempt(() => button?.onClick(() => { back(); sync() }))
  window.addEventListener('popstate', () => {
    if (!popping && active()) back()
    popping = false
    sync()
  })
  new MutationObserver(sync).observe(root, { subtree: true, attributeFilter: ['hidden','open'] })
  sync()
}

export function pulse(enabled: boolean) {
  if (!enabled || document.hidden) return
  if (app?.HapticFeedback && attempt(() => app!.HapticFeedback!.impactOccurred('light'))) return
  if (/Android/i.test(navigator.userAgent)) attempt(() => navigator.vibrate?.(18))
}

export async function share(text: string) {
  if (app?.openTelegramLink) {
    const url = new URL('https://t.me/share/url')
    url.searchParams.set('url', location.origin + location.pathname)
    url.searchParams.set('text', text)
    if (attempt(() => app!.openTelegramLink!(url.href))) return
  }
  await navigator.clipboard.writeText(text)
  return 'Літопис скопійовано.'
}
