import assert from 'node:assert/strict'
import { base, launchBrowser, startCoverage, closeCovered } from './coverage.mjs'

const browser = await launchBrowser()
try {
  for (const systemTheme of ['light', 'dark']) {
    const context = await browser.newContext({ colorScheme: systemTheme })
    await context.route('**/*', route => new URL(route.request().url()).origin === base
      ? route.continue() : route.abort())
    const page = await context.newPage()
    await startCoverage(page)
    try {
      await page.goto(base + '/site/index.html')
      await page.locator('[data-theme-choice="dark"]').click()
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
      await page.locator('[data-theme-choice="light"]').click()
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
      await page.locator('[data-theme-choice="system"]').click()
      assert.equal(await page.locator('html').getAttribute('data-theme'), systemTheme)
      await page.locator('[data-language-choice="en"]').click()
      assert.equal(await page.locator('html').getAttribute('lang'), 'en')
      assert.match(await page.locator('h1').textContent(), /trading simulator/i)
      await page.locator('[data-language-choice="es"]').click()
      assert.equal(await page.locator('html').getAttribute('lang'), 'es')
      await page.emulateMedia({ colorScheme: systemTheme === 'dark' ? 'light' : 'dark' })
      await page.waitForFunction(expected => document.documentElement.dataset.theme === expected,
        systemTheme === 'dark' ? 'light' : 'dark')
      assert.equal(await page.locator('html').getAttribute('data-theme'), systemTheme === 'dark' ? 'light' : 'dark')
      console.log('PASS public-preferences-' + systemTheme)
    } finally {
      await closeCovered(context, page, 'public-' + systemTheme)
    }
  }
} finally {
  await browser.close()
}
