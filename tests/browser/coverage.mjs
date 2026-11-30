import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import crypto from 'node:crypto'
import { chromium } from 'playwright'

const require = createRequire(import.meta.url)
export const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)))
export const base = process.env.BROWSER_TEST_BASE || 'http://127.0.0.1:5189'
export const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8')
export const dictionaries = Object.fromEntries(await Promise.all(['es', 'en'].map(async language =>
  [language, JSON.parse(await readFile(path.join(root, 'src/i18n', language + '.json'), 'utf8'))])))

export async function launchBrowser() {
  return chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) })
}

export async function startCoverage(page) {
  await page.coverage.startJSCoverage({ resetOnNavigation: false })
}

export async function closeCovered(context, page, label) {
  try {
    const entries = await page.coverage.stopJSCoverage()
    const directory = path.join(root, 'coverage/browser-v8')
    await mkdir(directory, { recursive: true })
    await writeFile(path.join(directory, label.replaceAll(/[^a-zA-Z0-9_-]/g, '_') + '-' + crypto.randomUUID() + '.json'),
      JSON.stringify(entries.filter(entry => entry.url.startsWith(base + '/assets/') ||
        (entry.url.startsWith(base + '/site/') && new URL(entry.url).pathname.endsWith('.js')))))
  } finally {
    await context.close()
  }
}
