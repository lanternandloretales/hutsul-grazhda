import { existsSync } from 'node:fs'
import { chromium } from '@playwright/test'

export function launchGameBrowser() {
  const systemChrome = process.platform === 'win32' && existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
  const channel = process.env.CHROME_CHANNEL || (!existsSync(chromium.executablePath()) && systemChrome ? 'chrome' : undefined)
  return chromium.launch({ channel, args: ['--enable-unsafe-swiftshader'] })
}
