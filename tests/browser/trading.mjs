// Isolated browser fixtures only. No production APIs, mail, funds, orders or Stripe calls.
import { root, base, axeSource, dictionaries, launchBrowser, startCoverage, closeCovered } from './coverage.mjs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

const copyOnly = process.argv.includes('--copy-only')
const out = path.join(root, 'coverage/browser-results/trading')
await mkdir(out, { recursive: true })
const ids = Object.fromEntries(['account', 'pending', 'partial', 'filled', 'cancelled', 'fill', 'timeline', 'notice', 'alert', 'subscription', 'receipt', 'movement'].map((key, index) => [key, '019a6b72-8000-7001-8000-' + String(index + 1).padStart(12, '0')]))
const checks = [], screens = [], jsErrors = [], unexpected = [], calls = [], external = []
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
async function until(operation, message, timeout = 10000) { const started = Date.now(); while (Date.now() - started < timeout) { if (await operation()) return; await sleep(50) } throw new Error(message) }
async function check(name, operation) { try { const detail = await operation(); checks.push({ name, passed: true, ...(detail || {}) }); process.stdout.write('PASS ' + name + '\n') } catch (error) { checks.push({ name, passed: false, message: error.message }); process.stdout.write('FAIL ' + name + ': ' + error.message + '\n') } }
const pageOf = content => ({ content, totalPages: 1, last: true })
const money = value => Math.floor(value * 100 + 0.500000001) / 100
const createdAt = '2026-11-27T16:15:00Z'
function fixture() {
  return {
    accountId: ids.account, prices: { AAPL: 103.245, MSFT: 210, NVDA: 150 }, rate: 0.02,
    stale: false, open: true, previewError: false, delayQuantity: null, sockets: [],
    orders: [
      { id: ids.pending, symbol: 'AAPL', side: 'COMPRA', type: 'MARKET', status: 'PENDIENTE', quantity: 5, executedQuantity: 0, remainingQuantity: 5, createdAt },
      { id: ids.partial, symbol: 'MSFT', side: 'COMPRA', type: 'MARKET', status: 'PARCIALMENTE_EJECUTADA', quantity: 5, executedQuantity: 2, remainingQuantity: 3, createdAt },
      { id: ids.filled, symbol: 'NVDA', side: 'COMPRA', type: 'MARKET', status: 'EJECUTADA', quantity: 1, executedQuantity: 1, remainingQuantity: 0, createdAt },
      { id: ids.cancelled, symbol: 'AAPL', side: 'COMPRA', type: 'LIMIT', limitPrice: 90, status: 'CANCELADA', quantity: 1, executedQuantity: 0, remainingQuantity: 1, createdAt },
    ],
  }
}
async function setup(browser, { width = 1440, theme = 'light', language = 'es', roles = ['INVERSIONISTA'], label = 'main' } = {}) {
  const f = fixture(), t = key => dictionaries[language][key]
  const context = await browser.newContext({ viewport: { width, height: 1080 }, colorScheme: theme, reducedMotion: 'reduce' })
  const user = { id: 9001, correo: 'trading-fixture@example.invalid', nombres: 'Prueba', apellidos: 'Local', roles, nivelInversionista: 'PRINCIPIANTE', estadoUsuario: 'ACTIVO' }
  const preferences = { markets: [], sectors: [], defaultOrderType: 'MARKET', zoneId: 'America/Bogota', version: 0 }
  const instruments = ['AAPL', 'MSFT', 'NVDA'].map((symbol, index) => ({ id: index + 21, symbol, companyName: 'Instrumento ' + symbol, market: { code: 'NASDAQ' } }))
  await context.addInitScript(({ user, theme, language }) => {
    localStorage.setItem('acciones-ud.language', language); localStorage.setItem('acciones-ud.theme', theme)
    localStorage.setItem('acciones-ud.guide.v1.' + user.id, 'done')
    sessionStorage.setItem('acciones-ud.session.v1./api/v1', JSON.stringify({ user, accessToken: 'fixture-access', refreshToken: 'fixture-refresh', lastActivityAt: Date.now() }))
  }, { user, theme, language })
  await context.routeWebSocket(/.*/, socket => {
    const channel = { socket, subscription: null }
    f.sockets.push(channel)
    socket.onMessage(message => {
      const text = String(message)
      if (text.startsWith('CONNECT')) socket.send('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0')
      if (text.startsWith('SUBSCRIBE')) channel.subscription = /\nid:([^\n]+)/.exec(text)?.[1]
    })
  })
  f.emit = symbol => { const payload = JSON.stringify({ symbol, price: f.prices[symbol], changePct: 0, timestamp: new Date().toISOString(), source: 'FIXTURE' }); for (const channel of f.sockets) if (channel.subscription) { try { channel.socket.send('MESSAGE\nsubscription:' + channel.subscription + '\nmessage-id:' + crypto.randomUUID() + '\ndestination:/topic/quotes\ncontent-type:application/json\n\n' + payload + '\0') } catch { /* disposed socket */ } } }
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), pathname = url.pathname.replace('/api/v1', '')
    if (url.hostname === 'fonts.googleapis.com') { await route.fulfill({ status: 200, contentType: 'text/css', body: '' }); return }
    if (url.origin !== base) { external.push({ label, url: url.origin + url.pathname }); await route.abort(); return }
    if (!url.pathname.startsWith('/api/v1/')) { await route.continue(); return }
    const body = request.postDataJSON(), method = request.method()
    const call = { label, method, path: pathname, query: url.search, ...(body && { body }), key: request.headers()['idempotency-key'], at: Date.now() }
    calls.push(call)
    let response, status = 200
    if (pathname === '/users/me') response = user
    else if (pathname === '/profile') response = { identity: user, preferences }
    else if (pathname === '/profile/preferences') response = preferences
    else if (pathname === '/notifications/unread-count') response = { count: 1 }
    else if (pathname === '/notifications/preferences') response = []
    else if (pathname === '/notifications') response = pageOf([{ id: ids.notice, title: 'Aviso de prueba', message: 'Mensaje local', readAt: null, createdAt }])
    else if (pathname === '/notifications/' + ids.notice + '/read') response = {}
    else if (pathname === '/subscriptions/me') response = { premium: true, validUntil: '2026-12-29T00:00:00Z', subscription: { id: ids.subscription, plan: 'PREMIUM', interval: 'MENSUAL', amount: 12, currency: 'USD', status: 'ACTIVA', cancelAtPeriodEnd: false } }
    else if (pathname === '/subscriptions/' + ids.subscription + '/change-plan') response = { id: ids.subscription }
    else if (pathname === '/subscriptions/' + ids.subscription + '/cancel') response = { id: ids.subscription, currentPeriodEnd: '2026-12-29T00:00:00Z' }
    else if (pathname === '/payments/plans') response = []
    else if (pathname === '/payments/invoices') response = pageOf([{ id: ids.receipt, amount: 12, currency: 'USD', status: 'PAGADO', issuedAt: createdAt }])
    else if (pathname === '/alerts/price' && method === 'GET') response = [{ id: ids.alert, symbol: 'AAPL', targetPrice: 120, condition: 'SUPERA', active: true }]
    else if (pathname === '/alerts/price/' + ids.alert && method === 'DELETE') response = {}
    else if (pathname === '/accounts/me/balance') response = { accountId: f.accountId, available: 10000, reserved: 10, total: 10010, currency: 'USD' }
    else if (pathname === '/accounts/me/movements') response = pageOf([{ movementId: ids.movement, type: 'DEPOSITO', amount: 100, balanceAfter: 10000, description: 'Fixture', createdAt }])
    else if (pathname === '/funds/deposits' || pathname === '/funds/withdrawals') response = { movementId: ids.movement, accountId: ids.account, amount: body.amount, available: 10000, reserved: 0, total: 10000, currency: 'USD', createdAt }
    else if (pathname === '/portfolio/me') response = { positions: [], totalValue: 0, totalCost: 0, unrealizedPnl: 0, currency: 'USD' }
    else if (pathname === '/watchlist') response = []
    else if (pathname === '/markets') response = [{ code: 'NASDAQ', currency: 'USD' }]
    else if (pathname === '/instruments/sectors') response = []
    else if (pathname === '/market/session') response = { market: 'NASDAQ', openAt: '2026-11-29T00:00:00Z', closeAt: '2026-11-30T23:00:00Z' }
    else if (pathname === '/instruments') response = pageOf(instruments)
    else if (pathname.startsWith('/instruments/')) response = instruments.find(item => pathname === '/instruments/' + item.symbol)
    else if (pathname === '/quotes/latest') response = (url.searchParams.get('symbols') || '').split(',').map(symbol => ({ symbol, price: f.prices[symbol], changePct: 0, timestamp: new Date().toISOString(), source: 'FIXTURE' }))
    else if (/^\/quotes\/[^/]+\/history$/.test(pathname)) response = []
    else if (pathname === '/orders/preview') {
      const referencePrice = f.prices[body.ticker], pricingPrice = body.tipo === 'LIMIT' ? body.precioLimite : referencePrice
      const gross = money(pricingPrice * body.cantidad), commission = money(gross * f.rate)
      response = { symbol: body.ticker, market: 'NASDAQ', currency: 'USD', referencePrice, quoteTimestamp: new Date().toISOString(), quoteSource: 'FIXTURE', quoteAgeSeconds: f.stale ? 172800 : 2, quoteStale: f.stale, marketOpen: f.open, priceBasis: body.tipo === 'LIMIT' ? 'LIMIT' : 'MARKET_REFERENCE', pricingPrice, commissionRate: f.rate, commissionValidFrom: '2026-11-01T00:00:00Z', gross, commission, total: money(gross + (body.lado === 'COMPRA' ? commission : -commission)), computedAt: new Date().toISOString(), executionPriceGuaranteed: false }
      if (f.previewError) { status = 503; response = { code: 'QUOTE_UNAVAILABLE', detail: 'Cotización temporalmente no disponible.' } }
      if (body.cantidad === f.delayQuantity) await sleep(1000)
    }
    else if (pathname === '/orders' && method === 'GET') response = f.orders
    else if (pathname === '/orders' && method === 'POST') {
      if (!body.authorizationCode) { status = 428; response = { code: 'ORDER_AUTH_REQUIRED', challengeId: 'fixture-challenge', expiresAt: new Date(Date.now() + 300000).toISOString() } }
      else response = { ...f.orders[0], id: ids.pending }
    }
    else if (pathname.startsWith('/orders/')) {
      const [, , id, part] = pathname.split('/'), order = f.orders.find(value => value.id === id)
      if (!order) { unexpected.push(call); response = {} }
      else if (!part) response = order
      else if (part === 'costs') {
        const historical = id === ids.partial, executed = order.executedQuantity > 0
        response = { rate: historical ? 0.002 : 0.02, currency: 'USD', requestedQuantity: order.quantity, executedQuantity: order.executedQuantity, estimatedGross: 9999, estimatedCommission: 999, estimatedTotal: 10998, executedGross: executed ? historical ? 300 : 103.25 : 0, executedCommission: executed ? historical ? 0.6 : 2.07 : 0, executedTotal: executed ? historical ? 300.6 : 105.32 : 0 }
      } else if (part === 'fills') response = order.executedQuantity ? [{ id: ids.fill, cantidad: order.executedQuantity, precioEjecucion: id === ids.partial ? 150 : 103.245, comision: id === ids.partial ? 0.6 : 2.07, ejecutadaEn: createdAt }] : []
      else if (part === 'timeline') response = [{ id: ids.timeline, state: order.status, actorType: 'SISTEMA', cause: 'Fixture', occurredAt: createdAt }]
      else if (part === 'cancel' || part === 'confirm-queue') response = {}
      else { unexpected.push(call); response = {} }
    }
    else if (pathname === '/reports/dashboard') response = { registeredUsers: 12, activeUsers: 8, transactions: 4, volume: 1000, commissions: 2, byLevel: [], byMarket: [], bySector: [], growth: { currentPeriodRegistered: 2, previousPeriodRegistered: 1, absolute: 1, percent: 100 } }
    else if (pathname === '/reports/transactions') response = { currency: 'USD', generatedAt: createdAt, snapshotId: 'fixture-snapshot', operations: [{ executionId: ids.fill, orderId: ids.filled, symbol: 'AAPL', side: 'COMPRA', quantity: 1, price: 103.245, gross: 103.25, commission: 2.07, net: 105.32, executedAt: createdAt, market: 'NASDAQ', sector: 'TECH' }], totals: { operations: 1, quantity: 1, gross: 103.25, commissions: 2.07, purchases: 105.32, sales: 0, netCashFlow: -105.32, realizedGross: 0, pendingRealizedExecutions: 0 } }
    else if (pathname === '/reports/pnl') response = { currency: 'USD', realizedGross: 0, commissions: 2.07, realizedNetAfterPeriodCommissions: -2.07, pendingRealizedExecutions: 0, portfolio: { totalValue: 0, unrealizedPnl: 0 } }
    else if (pathname.startsWith('/admin/')) response = pageOf([])
    else if (pathname.startsWith('/auth/')) response = {}
    else { unexpected.push(call); response = {} }
    try { await route.fulfill({ status, contentType: 'application/json', headers: { 'Cache-Control': 'no-store' }, body: JSON.stringify(response) }) } catch { /* a deliberately aborted old response */ }
  })
  const page = await context.newPage()
  await startCoverage(page)
  page.setDefaultTimeout(10000)
  page.on('pageerror', error => jsErrors.push({ label, message: error.message }))
  await page.goto(base + '/app', { waitUntil: 'networkidle' })
  const ownCalls = () => calls.filter(call => call.label === label)
  async function showNavigation() { if (width <= 700 && !await page.locator('.sidebar').evaluate(element => element.classList.contains('mobile-open'))) await page.getByRole('button', { name: t('nav.openMenu'), exact: true }).click() }
  async function navigate(section) { await showNavigation(); await page.locator('.sidebar nav').getByRole('button', { name: t('ws.nav.' + section), exact: true }).click(); await sleep(80) }
  async function newTrade(symbol = 'AAPL') { await page.getByRole('button', { name: t('ws.newTrade'), exact: false }).click(); await page.locator('#order-symbol').selectOption(symbol); await until(async () => await page.locator('.order-preview-amounts dd').count() === 3 && await page.locator('.order-preview').getAttribute('aria-busy') === 'false', 'Preview did not become ready') }
  const values = () => page.locator('.order-preview-amounts dd').allTextContents()
  const currency = value => new Intl.NumberFormat(language === 'es' ? 'es-CO' : 'en-US', { style: 'currency', currency: 'USD', currencyDisplay: 'code' }).format(value)
  return { f, context, page, t, ownCalls, showNavigation, navigate, newTrade, values, currency, label }
}
async function audit(run, name) {
  const { page } = run
  await page.addScriptTag({ content: axeSource })
  const result = await page.evaluate(async () => {
    const report = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] } })
    const dialog = document.querySelector('dialog[open]')
    return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth, dialogWidth: dialog?.getBoundingClientRect().width, violations: report.violations.map(value => ({ id: value.id, targets: value.nodes.map(node => node.target) })) }
  })
  screens.push({ name, ...result })
  await page.screenshot({ path: path.join(out, name + '.png'), fullPage: true })
  assert.equal(result.violations.length, 0, 'axe ' + JSON.stringify(result.violations))
  assert.ok(result.scrollWidth <= result.width, 'Horizontal page overflow')
  if (result.dialogWidth) assert.ok(result.dialogWidth <= result.width, 'Horizontal dialog overflow')
  return result
}

let browser
try {
  browser = await launchBrowser()
  if (copyOnly) {
    for (const width of [360, 1440]) for (const theme of ['light', 'dark']) for (const language of ['es', 'en']) {
      const label = `copy-${width}-${theme}-${language}`, r = await setup(browser, { width, theme, language, label })
      await r.newTrade()
      await check(label + '-market-labels-and-one-warning', async () => {
        assert.deepEqual(await r.page.locator('.order-preview-amounts dt').allTextContents(), language === 'es' ? ['Valor de la operación', 'Comisión (2 %)', 'Total a descontar'] : ['Order value', 'Commission (2%)', 'Total debit'])
        assert.equal(await r.page.locator('.order-preview-disclaimer').count(), 1)
        assert.equal((await r.page.locator('.order-preview-amounts').textContent()).match(/estimad|indicativ|estimated|indicative/gi), null)
        assert.match(await r.page.locator('.order-preview-disclaimer').textContent(), language === 'es' ? /finales.*ejecuciones.*variar/ : /final.*executions.*differ/)
        await audit(r, label + '-market')
      })
      await check(label + '-sell-total-label', async () => { await r.page.locator('.trade-form select').nth(1).selectOption('SELL'); await until(async () => (await r.values())[2] === r.currency(101.18), 'Sell review not ready'); assert.equal(await r.page.locator('.order-preview-amounts dt').last().textContent(), language === 'es' ? 'Total a recibir' : 'Total proceeds') })
      await check(label + '-limit-explains-price-bound-once', async () => {
        await r.page.locator('.trade-form select').nth(2).selectOption('LIMIT'); await r.page.locator('[name=threshold]').fill('358.245')
        await until(async () => (await r.values())[0] === r.currency(358.25), 'Limit review not ready')
        assert.equal(await r.page.locator('.order-preview-disclaimer').count(), 1)
        assert.match(await r.page.locator('.order-preview-disclaimer').textContent(), language === 'es' ? /máximo.*mínimo.*finales.*ejecuciones/ : /maximum.*minimum.*Final.*executions/)
        await audit(r, label + '-limit')
      })
      await closeCovered(r.context, r.page, 'trading-' + r.label)
    }
    await check('copy-no-javascript-errors', async () => assert.deepEqual(jsErrors, []))
    await check('copy-no-unexpected-api-contracts', async () => assert.deepEqual(unexpected, []))
    await check('copy-all-network-isolated', async () => assert.deepEqual(external, []))
  } else {
  const run = await setup(browser), { page, f, t, ownCalls, values, currency } = run
  await check('compact-sidebar-and-owner-routes', async () => {
    assert.equal(await page.locator('.sidebar .account-switch').count(), 0)
    assert.equal(await page.locator('.sidebar .account-public-id').count(), 0)
    assert.equal((await page.locator('.sidebar').innerText()).includes(ids.account), false)
    await until(() => ownCalls().some(call => call.path === '/accounts/me/balance') && ownCalls().some(call => call.path === '/portfolio/me'), 'Owner resources were not requested')
    assert.ok(ownCalls().some(call => call.path === '/accounts/me/balance'))
    assert.ok(ownCalls().some(call => call.path === '/portfolio/me'))
    assert.equal(ownCalls().some(call => /\/(accounts|portfolio)\/9001/.test(call.path)), false)
  })
  await run.newTrade()
  await check('server-rounding-three-amounts', async () => { assert.deepEqual(await values(), [currency(103.25), currency(2.07), currency(105.32)]); assert.match(await page.locator('.order-preview').textContent(), /2\s*%/); assert.match(await page.locator('.order-preview-disclaimer').textContent(), /ejecuci/i); assert.equal(ownCalls().some(call => call.path === '/orders/preview' && ('accionId' in call.body || 'precioEstimado' in call.body || 'userId' in call.body)), false) })
  await check('quantity-live-update', async () => { await page.locator('[name=qty]').fill('3'); await until(async () => (await values())[0] === currency(309.74), 'Quantity total stale'); assert.deepEqual(await values(), [currency(309.74), currency(6.19), currency(315.93)]) })
  await check('side-live-net-credit', async () => { await page.locator('.trade-form select').nth(1).selectOption('SELL'); await until(async () => (await values())[2] === currency(303.55), 'Sell total did not subtract commission'); assert.match(await page.locator('.order-preview-amounts dt').last().textContent(), /recibir/i) })
  await check('limit-price-live-update', async () => { await page.locator('.trade-form select').nth(2).selectOption('LIMIT'); await page.locator('[name=threshold]').fill('100'); await until(async () => (await values())[0] === currency(300), 'Limit total stale'); await page.locator('[name=threshold]').fill('101'); await until(async () => (await values())[0] === currency(303), 'Changed limit total stale'); assert.equal(ownCalls().filter(call => call.path === '/orders/preview').at(-1).body.precioLimite, 101); assert.equal(await page.locator('.order-reference strong').textContent(), new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'USD', currencyDisplay: 'code', minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(103.245)) })
  await check('stop-trigger-is-not-pricing-price', async () => { await page.locator('.trade-form select').nth(2).selectOption('STOP_LOSS'); await page.locator('[name=threshold]').fill('90'); await until(async () => (await values())[0] === currency(309.74), 'Stop wrongly priced at trigger'); const call = ownCalls().filter(call => call.path === '/orders/preview').at(-1); assert.equal(call.body.precioActivacion, 90); assert.equal('precioLimite' in call.body, false) })
  await check('take-profit-and-time-in-force-invalidate-review', async () => { await page.locator('.trade-form select').nth(2).selectOption('TAKE_PROFIT'); await page.locator('[name=threshold]').fill('120'); await page.locator('[name=timeInForce]').selectOption('HASTA_CANCELACION'); await until(() => ownCalls().some(call => call.path === '/orders/preview' && call.body.tipo === 'TAKE_PROFIT' && call.body.precioActivacion === 120 && call.body.vigencia === 'HASTA_CANCELACION'), 'Changed time/type not reviewed'); await until(async () => await page.locator('.order-preview').getAttribute('aria-busy') === 'false', 'Review still loading') })
  await check('late-response-never-overwrites-new-intent', async () => { f.delayQuantity = 7; await page.locator('[name=qty]').fill('7'); await until(() => ownCalls().some(call => call.path === '/orders/preview' && call.body.cantidad === 7), 'Delayed request absent'); await page.locator('[name=qty]').fill('8'); await until(async () => (await values())[0] === currency(825.96), 'Latest quantity absent'); await sleep(1100); assert.equal((await values())[0], currency(825.96)); f.delayQuantity = null })
  await check('symbol-change-removes-old-amounts', async () => { await page.locator('#order-symbol').selectOption('MSFT'); assert.equal(await page.locator('.order-preview-amounts').count(), 0); await until(async () => (await values())[0] === currency(1680), 'New symbol not repriced'); assert.equal(ownCalls().filter(call => call.path === '/orders/preview').at(-1).body.ticker, 'MSFT') })
  await check('invalid-input-disables-submit-and-clears-money', async () => { await page.locator('[name=qty]').fill('0'); assert.equal(await page.locator('.order-preview-amounts').count(), 0); assert.ok(await page.locator('.trade-form button[type=submit]').isDisabled()); await page.locator('[name=qty]').fill('1'); await until(async () => (await values())[0] === currency(210), 'Preview not recovered') })
  await check('preview-unavailable-has-no-fabricated-fallback', async () => { f.previewError = true; await page.locator('[name=qty]').fill('2'); await until(async () => await page.locator('.order-preview .form-error').count() === 1, '503 unavailable not visible'); assert.equal(await page.locator('.order-preview-amounts').count(), 0); assert.ok(await page.locator('.trade-form button[type=submit]').isDisabled()); f.previewError = false; await page.locator('[name=qty]').fill('1'); await until(async () => (await values())[0] === currency(210), 'Preview not recovered') })
  await check('streamed-quote-refreshes-authoritative-preview', async () => { const count = ownCalls().filter(call => call.path === '/orders/preview').length; f.prices.MSFT = 211.123; const started = Date.now(); f.emit('MSFT'); await until(async () => (await values())[0] === currency(211.12), 'Stream quote did not trigger preview', 5000); assert.ok(ownCalls().filter(call => call.path === '/orders/preview').length > count); return { labRefreshMilliseconds: Date.now() - started } })
  await check('periodic-commission-refresh-without-price-change', async () => { f.rate = 0.03; const started = Date.now(); await until(async () => (await values())[1] === currency(6.33), 'Commission did not refresh in 15s', 18000); assert.match(await page.locator('.order-preview').textContent(), /3\s*%/); return { labRefreshMilliseconds: Date.now() - started, pollingIntervalMilliseconds: 15000 } })
  await check('continuous-stream-coalesces-slow-previews-without-starvation', async () => {
    f.delayQuantity = 1; f.prices.MSFT = 220; const start = Date.now(), before = ownCalls().filter(call => call.path === '/orders/preview').length
    const ticker = setInterval(() => f.emit('MSFT'), 50)
    try { await until(async () => (await values())[0] === currency(220), 'Slow valid response starved by continuous quotes', 4500); await sleep(2100); assert.ok(!await page.locator('.trade-form button[type=submit]').isDisabled(), 'Same-intent refresh prevents submitting reviewed snapshot') }
    finally { clearInterval(ticker); f.delayQuantity = null }
    const refreshes = ownCalls().filter(call => call.path === '/orders/preview').slice(before), duration = Date.now() - start
    assert.ok(refreshes.length <= Math.ceil(duration / 1000) + 1, 'Unbounded preview rate')
    for (let index = 1; index < refreshes.length; index++) assert.ok(refreshes[index].at - refreshes[index - 1].at >= 900, 'Preview refresh interval below throttle')
    return { continuousQuoteIntervalMilliseconds: 50, responseDelayMilliseconds: 1000, durationMilliseconds: duration, previewRequests: refreshes.length }
  })
  await check('closed-stale-quote-is-explicit', async () => { f.stale = true; f.open = false; await page.locator('[name=qty]').fill('2'); await until(async () => await page.locator('.order-quote-note').count() === 1, 'Closed market not explained'); assert.match(await page.locator('.order-quote-note').textContent(), /cerrado/i); assert.match(await page.locator('.order-preview-freshness').textContent(), /172800/); assert.equal(await page.locator('.order-preview-amounts dd').count(), 3) })
  await check('otp-freezes-reviewed-money-and-stops-preview', async () => { f.stale = false; f.open = true; await page.locator('.trade-form select').nth(2).selectOption('MARKET'); await page.locator('.trade-form select').nth(1).selectOption('BUY'); await until(async () => await page.locator('.order-preview').getAttribute('aria-busy') === 'false', 'Not ready for OTP'); const before = await values(); await page.locator('.trade-form button[type=submit]').click(); await page.locator('.order-authorization').waitFor(); const count = ownCalls().filter(call => call.path === '/orders/preview').length; f.prices.MSFT = 250; f.rate = 0.04; f.emit('MSFT'); await sleep(1600); assert.deepEqual(await values(), before); assert.equal(ownCalls().filter(call => call.path === '/orders/preview').length, count); assert.ok(await page.locator('#order-symbol').isDisabled()); await audit(run, 'otp-review-frozen'); })
  await check('otp-retry-retains-body-and-idempotency-key', async () => { const first = ownCalls().filter(call => call.path === '/orders' && call.method === 'POST').at(-1); await page.locator('.order-authorization .code-input').fill('123456'); await page.locator('.trade-form button[type=submit]').click(); await page.locator('dialog').waitFor({ state: 'hidden' }); const second = ownCalls().filter(call => call.path === '/orders' && call.method === 'POST').at(-1); const { authorizationChallengeId, authorizationCode, ...body } = second.body; assert.deepEqual(body, first.body); assert.equal(first.key, second.key); assert.equal(authorizationCode, '123456'); assert.equal(authorizationChallengeId, 'fixture-challenge'); assert.equal(second.body.accionId, 22) })
  await check('semantic-change-invalidates-existing-otp-authorization', async () => { await run.newTrade(); await page.locator('.trade-form button[type=submit]').click(); await page.locator('.order-authorization').waitFor(); const count = ownCalls().filter(call => call.path === '/orders' && call.method === 'POST').length; await page.locator('[name=timeInForce]').evaluate(element => { element.value = 'HASTA_CANCELACION'; element.dispatchEvent(new Event('change', { bubbles: true })) }); await page.locator('.order-authorization').waitFor({ state: 'hidden' }); assert.match(await page.locator('.trade-form > .form-error').textContent(), /revis/i); assert.equal(ownCalls().filter(call => call.path === '/orders' && call.method === 'POST').length, count); await until(() => ownCalls().some(call => call.path === '/orders/preview' && call.body.ticker === 'AAPL' && call.body.vigencia === 'HASTA_CANCELACION'), 'New review missing after intent change'); await page.keyboard.press('Escape') })
  for (const key of ['pending', 'partial', 'filled', 'cancelled']) await check('detail-three-recorded-amounts-' + key, async () => {
    const index = f.orders.findIndex(order => order.id === ids[key]); await page.locator('.basic-screen table tbody tr').nth(index).getByRole('button', { name: t('ord.view'), exact: true }).click(); await until(async () => await page.locator('.order-public-id').textContent() === ids[key] && await page.locator('.order-costs dd').count() === 3, 'Detail incomplete'); const amounts = await page.locator('.order-costs dd').allTextContents(); assert.equal(amounts.length, 3); assert.equal((await page.locator('.order-costs').textContent()).includes('9.999'), false)
    if (key === 'partial') { assert.deepEqual(amounts, [currency(300), currency(0.6), currency(300.6)]); assert.ok((await page.locator('.order-costs + p').textContent()).replaceAll(/\s/g, '').includes('0,2%')); const progress = await page.locator('.order-costs').evaluate(node => node.previousElementSibling.textContent); const executed = progress.indexOf('2'); assert.ok(executed >= 0 && progress.indexOf('3', executed + 1) > executed); await audit(run, 'detail-partial-historical') }
    else if (key === 'filled') assert.deepEqual(amounts, [currency(103.25), currency(2.07), currency(105.32)])
    else { assert.deepEqual(amounts, ['—', '—', '—']); assert.match(await page.locator('.order-costs').evaluate(node => node.previousElementSibling.textContent), key === 'pending' ? /pendiente/i : /no.*ejecu/i) }
    for (const part of ['fills', 'timeline', 'costs']) assert.ok(ownCalls().some(call => call.path === '/orders/' + ids[key] + '/' + part))
  })
  await check('cancel-uses-opaque-order-uuid', async () => { await page.locator('.basic-screen table tbody tr').first().getByRole('button', { name: t('ord.cancel'), exact: true }).click(); await until(() => ownCalls().some(call => call.path === '/orders/' + ids.pending + '/cancel'), 'UUID cancellation not called') })
  await check('owner-implicit-funds-body-and-movement-uuid', async () => { await run.navigate('funds'); await page.locator('input[name=amount]').fill('100'); await page.locator('input[name=description]').fill('Prueba local aislada'); await page.getByRole('button', { name: t('funds.depositAction'), exact: true }).click(); await until(() => ownCalls().some(call => call.path === '/funds/deposits'), 'Local deposit fixture not called'); assert.deepEqual(ownCalls().filter(call => call.path === '/funds/deposits').at(-1).body, { amount: 100, description: 'Prueba local aislada' }); assert.ok(ownCalls().some(call => call.path === '/accounts/me/movements')) })
  await check('notifications-and-alerts-use-opaque-uuids', async () => { await page.getByRole('button', { name: t('ws.unread').replace('{count}', '1'), exact: true }).click(); await page.getByRole('button', { name: 'Marcar como leída', exact: true }).click(); await until(() => ownCalls().some(call => call.path === '/notifications/' + ids.notice + '/read'), 'Read notification UUID absent'); await page.getByRole('button', { name: 'Desactivar', exact: true }).click(); await until(() => ownCalls().some(call => call.path === '/alerts/price/' + ids.alert), 'Alert UUID absent') })
  await check('billing-resource-uuids-remain-opaque', async () => { await run.navigate('premium'); await page.getByRole('button', { name: t('bill.toAnnual'), exact: true }).click(); await until(() => ownCalls().some(call => call.path === '/subscriptions/' + ids.subscription + '/change-plan'), 'Plan UUID absent'); await page.getByRole('button', { name: t('bill.cancel'), exact: true }).click(); await page.getByRole('button', { name: t('bill.cancelYes'), exact: true }).click(); await until(() => ownCalls().some(call => call.path === '/subscriptions/' + ids.subscription + '/cancel'), 'Subscription UUID absent'); assert.ok((await page.locator('.basic-screen').textContent()).includes(ids.receipt)) })
  await check('report-uuid-executions-render-without-numeric-conversion', async () => { await run.navigate('reports'); await until(async () => await page.locator('.table-scroll tbody tr').count() === 1, 'UUID report row absent'); assert.match(await page.locator('.table-scroll tbody tr').textContent(), /AAPL/); assert.ok(ownCalls().some(call => call.path === '/reports/transactions')); await audit(run, 'report-public-uuids') })
  await check('null-account-shows-no-internal-id', async () => {
    const previousBalanceReads = ownCalls().filter(call => call.path === '/accounts/me/balance').length
    f.accountId = null
    await page.getByRole('button', { name: t('ws.refresh'), exact: true }).click()
    await until(() => ownCalls().filter(call => call.path === '/accounts/me/balance').length > previousBalanceReads, 'Balance was not refreshed')
    assert.equal(await page.locator('.sidebar .account-switch').count(), 0)
    assert.equal(await page.locator('.sidebar .account-public-id').count(), 0)
    const sidebarText = await page.locator('.sidebar').innerText()
    assert.equal(sidebarText.includes(ids.account), false)
    assert.equal(sidebarText.includes('9001'), false)
  })
  await closeCovered(run.context, run.page, 'trading-' + run.label)

  for (const width of [360, 768, 1920]) for (const theme of ['light', 'dark']) for (const language of ['es', 'en']) {
    const label = `responsive-${width}-${theme}-${language}`, r = await setup(browser, { width, theme, language, label })
    await r.newTrade()
    await check(label + '-preview-a11y', () => audit(r, label + '-preview'))
    await check(label + '-keyboard-dialog', async () => { assert.equal(await r.page.getByRole('dialog').count(), 1); await r.page.keyboard.press('Escape'); await r.page.locator('dialog').waitFor({ state: 'hidden' }); assert.ok(await r.page.getByRole('button', { name: r.t('ws.newTrade'), exact: false }).evaluate(element => element === document.activeElement)) })
    await r.navigate('orders'); await r.page.locator('.basic-screen table tbody tr').nth(1).getByRole('button', { name: r.t('ord.view'), exact: true }).click(); await r.page.locator('.order-costs').waitFor()
    await check(label + '-detail-a11y', () => audit(r, label + '-detail'))
    await closeCovered(r.context, r.page, 'trading-' + r.label)
  }
  for (const roles of [['ADMINISTRADOR'], ['DIRECTIVO'], ['INVERSIONISTA', 'ROLE_ADMINISTRADOR'], ['INVERSIONISTA', 'DIRECTIVO']]) {
    const label = 'manager-' + roles.join('-'), r = await setup(browser, { roles, label })
    await check(label + '-no-investor-fetches-or-actions', async () => { assert.equal(await r.page.locator('.account-public-id').count(), 0); assert.equal(await r.page.getByRole('button', { name: r.t('ws.newTrade'), exact: false }).count(), 0); assert.equal(r.ownCalls().some(call => /^\/(accounts|portfolio|orders|quotes|subscriptions|profile\/preferences|markets|instruments)/.test(call.path)), false) })
    await closeCovered(r.context, r.page, 'trading-' + r.label)
  }
  await check('no-javascript-errors', async () => assert.deepEqual(jsErrors, []))
  await check('no-unexpected-api-contracts', async () => assert.deepEqual(unexpected, []))
  await check('all-network-isolated-from-production', async () => assert.deepEqual(external, []))
  }
} catch (error) { checks.push({ name: 'harness', passed: false, message: error.stack }); process.stdout.write(error.stack + '\n') }
finally {
  const result = { passed: checks.every(value => value.passed), checks: checks.length, passedChecks: checks.filter(value => value.passed).length, screens: screens.length, apiRequests: calls.length, fixtureOnly: true, jsErrors, unexpected, external, checksDetail: checks, screensDetail: screens }
  await writeFile(path.join(out, 'results.json'), JSON.stringify(result, null, 2))
  await writeFile(path.join(out, 'requests.json'), JSON.stringify(calls, null, 2))
  process.stdout.write(JSON.stringify({ passed: result.passed, checks: result.checks, passedChecks: result.passedChecks, screens: result.screens, apiRequests: result.apiRequests }) + '\n')
  if (browser) await browser.close()
  process.exitCode = result.passed ? 0 : 1
}
