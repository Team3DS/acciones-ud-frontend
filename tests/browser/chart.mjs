// OHLC fixtures exercise the real chart implementation without any market provider.
import assert from 'node:assert/strict'
import { base, dictionaries, launchBrowser, startCoverage, closeCovered } from './coverage.mjs'

const t = key => dictionaries.es[key]
const user = { id: 9010, correo: 'chart-fixture@example.invalid', nombres: 'Gráfico', apellidos: 'Local', roles: ['INVERSIONISTA'], nivelInversionista: 'PRINCIPIANTE', estadoUsuario: 'ACTIVO' }
const bars = Array.from({ length: 60 }, (_, index) => ({
  timestamp: new Date(Date.UTC(2026, 10, 27, 14, 30) + index * 300000).toISOString(),
  open: 100 + index / 10, high: 102 + index / 10, low: 99 + index / 10,
  close: 100 + index / 10 + (index % 2 ? .5 : -.5), ...(index === 5 ? {} : { volume: 1000 + index * 20 }),
}))
const browser = await launchBrowser()
const context = await browser.newContext({ viewport: { width: 1440, height: 1080 }, reducedMotion: 'reduce' })
const requests = [], errors = [], unexpected = []
let failHistory = false
await context.addInitScript(user => {
  localStorage.setItem('acciones-ud.language', 'es')
  localStorage.setItem('acciones-ud.theme', 'light')
  localStorage.setItem('acciones-ud.guide.v1.' + user.id, 'done')
  sessionStorage.setItem('acciones-ud.session.v1./api/v1', JSON.stringify({ user, accessToken: 'fixture-access', refreshToken: 'fixture-refresh', lastActivityAt: Date.now() }))
}, user)
await context.routeWebSocket(/.*/, socket => socket.close())
await context.route('**/*', async route => {
  const request = route.request(), url = new URL(request.url())
  if (url.origin !== base) return route.abort()
  if (!url.pathname.startsWith('/api/v1/')) return route.continue()
  const pathname = url.pathname.replace('/api/v1', '')
  requests.push(pathname + url.search)
  let value, status = 200
  if (/^\/quotes\/[^/]+\/history$/.test(pathname)) {
    value = failHistory ? { detail: 'Historia temporalmente no disponible' } : bars
    status = failHistory ? 503 : 200
  } else if (pathname === '/users/me') value = user
  else if (pathname === '/profile') value = { identity: user, preferences: { markets: [], sectors: [], version: 0 } }
  else if (pathname === '/profile/preferences') value = { markets: [], sectors: [], version: 0 }
  else if (pathname === '/subscriptions/me') value = { premium: false }
  else if (pathname.endsWith('/balance')) value = { available: 0, reserved: 0, total: 0 }
  else if (pathname === '/portfolio/me') value = { positions: [], totalValue: 0, totalCost: 0, unrealizedPnl: 0 }
  else if (pathname === '/notifications/unread-count') value = { count: 0 }
  else if (pathname === '/auth/session/activity') value = { ok: true }
  else if (pathname === '/instruments') value = { content: [{ id: 21, symbol: 'AAPL', companyName: 'Instrumento fixture', market: { code: 'NASDAQ' } }], last: true }
  else if (pathname === '/markets') value = [{ code: 'NASDAQ' }]
  else if (pathname === '/market/session') value = { market: 'NASDAQ', openAt: '2026-11-27T14:30:00Z', closeAt: '2026-11-27T21:00:00Z' }
  else if (pathname === '/quotes/latest') value = [{ symbol: 'AAPL', price: 106.4, changePct: 1, timestamp: bars.at(-1).timestamp }]
  else if (['/instruments/sectors', '/watchlist', '/notifications', '/notifications/preferences'].includes(pathname)) value = []
  else { unexpected.push(pathname); status = 500; value = { detail: 'Unexpected fixture API' } }
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) })
})
const page = await context.newPage()
page.on('pageerror', error => errors.push(error.message))
await startCoverage(page)
try {
  await page.goto(base + '/app', { waitUntil: 'networkidle' })
  await page.locator('.trading-chart-canvas canvas').first().waitFor()
  assert.equal(await page.locator('.trading-inspector dd').count(), 5)
  const initialTime = await page.locator('.trading-inspector time').getAttribute('datetime')
  assert.equal(initialTime, bars.at(-1).timestamp)
  const range = page.locator('.trading-inspect-range input')
  await range.focus()
  await range.press('Home')
  await range.press('ArrowRight')
  await page.waitForFunction(expected => document.querySelector('.trading-inspector time')?.getAttribute('datetime') === expected, bars[1].timestamp)
  await page.getByRole('button', { name: t('mkt.kind.line'), exact: true }).click()
  assert.equal(await page.getByRole('button', { name: t('mkt.kind.line'), exact: true }).getAttribute('aria-pressed'), 'true')
  await page.locator('.trading-average input').check()
  assert.equal(await page.locator('.trading-average input').isChecked(), true)
  for (const key of ['zoomIn', 'zoomOut']) await page.getByRole('button', { name: t('chart.' + key), exact: true }).click()
  await page.getByRole('button', { name: t('chart.fit'), exact: true }).click()
  await page.locator('.trading-data summary').click()
  assert.equal(await page.locator('.trading-data tbody tr').count(), 60)
  assert.match(await page.locator('.trading-data tbody tr').nth(5).textContent(), /—/)
  await page.locator('.theme-selector').first().getByRole('button').nth(1).click()
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  for (const period of ['1W', '1M', '3M', '1Y', '1D']) {
    const button = page.getByRole('group', { name: t('ov.periodsAria'), exact: true }).getByRole('button', { name: t('mkt.period.' + period), exact: true })
    await button.click()
    await page.locator('.trading-chart-canvas canvas').first().waitFor()
    assert.equal(await button.getAttribute('aria-pressed'), 'true')
  }
  failHistory = true
  await page.getByRole('button', { name: t('chart.refresh'), exact: true }).click()
  await page.locator('.trading-history .form-error').waitFor()
  // A refresh failure retains the existing chart, labeled with its last observed session.
  assert.ok(await page.locator('.trading-chart-canvas canvas').count() > 0)
  failHistory = false
  await page.getByRole('button', { name: t('chart.refresh'), exact: true }).click()
  await page.locator('.trading-history .form-error').waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
  assert.deepEqual(unexpected, [])
  assert.ok(requests.some(request => request.includes('interval=1d')))
  assert.ok(requests.some(request => request.includes('interval=5m')))
  console.log('PASS real-chart-fixture-inspection-periods-theme-zoom-sma-refresh')
} finally {
  await closeCovered(context, page, 'chart-controls')
  await browser.close()
}
