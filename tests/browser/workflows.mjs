// Stateful UI regressions against local fixtures; no production API is contacted.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { root, base, dictionaries, launchBrowser, startCoverage, closeCovered } from './coverage.mjs'

const t = (key, values = {}) => dictionaries.es[key].replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match)
const stamp = () => new Date().toISOString()
const publicId = suffix => '019d6acf-7341-7001-8000-' + String(suffix).padStart(12, '0')
const markets = [{ code: 'NASDAQ', name: 'NASDAQ', currency: 'USD', enabled: true }, { code: 'NYSE', name: 'NYSE', currency: 'USD', enabled: true }]
const sectors = [{ code: 'TECNOLOGIA', name: 'Tecnología' }]
const instruments = [{ id: 1, symbol: 'AAPL', companyName: 'Apple fixture', market: markets[0], sector: sectors[0], state: 'ACTIVO' }]
const pageOf = content => ({ content, last: true, totalPages: 1, size: 20 })
const checks = []
const errors = []
const unexpected = []
const browser = await launchBrowser()

async function fixture(roles) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1080 }, reducedMotion: 'reduce', acceptDownloads: true })
  context.setDefaultTimeout(8000)
  context.setDefaultNavigationTimeout(15000)
  const user = { id: 42, correo: 'workflow-fixture@example.invalid', nombres: 'Prueba', apellidos: 'Aislada', telefono: '', roles, estadoUsuario: 'ACTIVO', nivelInversionista: 'EXPERIMENTADO' }
  let preferences = { userId: user.id, markets: [], sectors: [], defaultOrderType: 'MARKET', dailyOrderLimit: null, secondOtpThreshold: null, zoneId: 'America/Bogota', version: 0 }
  const calls = []
  const favorites = []
  const commissions = [{ id: 1, mercadoCodigo: 'NASDAQ', porcentaje: .02, vigenteDesde: stamp() }]
  const restrictions = []
  let favoriteFailure = true
  const totals = { operations: 1, quantity: 1, gross: 100, commissions: 2, purchases: 100, sales: 0, netCashFlow: -102, realizedGross: 0, pendingRealizedExecutions: 0 }
  const report = { currency: 'USD', operations: [{ executionId: publicId(1), orderId: publicId(2), symbol: 'AAPL', side: 'COMPRA', quantity: 1, price: 100, gross: 100, commission: 2, net: -102, executedAt: stamp(), market: 'NASDAQ', sector: 'TECNOLOGIA' }], totals, generatedAt: stamp(), snapshotId: publicId(3) }
  await context.addInitScript(user => {
    localStorage.setItem('acciones-ud.language', 'es')
    localStorage.setItem('acciones-ud.theme', 'light')
    localStorage.setItem('acciones-ud.guide.v1.' + user.id, 'done')
    sessionStorage.setItem('acciones-ud.session.v1./api/v1', JSON.stringify({ user, accessToken: 'fixture-access', refreshToken: 'fixture-refresh', lastActivityAt: Date.now() }))
  }, user)
  await context.routeWebSocket('**/*', socket => socket.close())
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url())
    if (url.origin !== base) return route.abort()
    if (!url.pathname.startsWith('/api/v1/')) return route.continue()
    const pathname = url.pathname.slice('/api/v1'.length), method = request.method()
    const body = request.postData() ? request.postDataJSON() : undefined
    calls.push({ pathname, query: url.search, method, body, headers: request.headers() })
    let data, status = 200
    if (pathname === '/users/me') data = user
    else if (pathname === '/users/me/password') data = {}
    else if (pathname === '/profile') {
      if (method === 'PUT') Object.assign(user, body)
      data = { identity: user, preferences }
    } else if (pathname === '/profile/preferences') {
      if (method === 'PUT') { assert.equal(body.version, preferences.version); preferences = { ...preferences, ...body, version: preferences.version + 1 } }
      data = preferences
    } else if (pathname.startsWith('/auth/')) data = {}
    else if (pathname === '/notifications/unread-count') data = { count: 0 }
    else if (pathname === '/notifications/preferences') data = [{ type: 'REPORTE_DIARIO', channel: 'CORREO', enabled: true }]
    else if (pathname === '/notifications') data = pageOf([])
    else if (pathname === '/accounts/me/balance') data = { accountId: publicId(4), available: 1000, reserved: 0, total: 1000, currency: 'USD' }
    else if (pathname === '/accounts/me/movements') data = pageOf([])
    else if (pathname === '/orders') data = []
    else if (pathname === '/portfolio/me') data = { positions: [], totalValue: 0, totalCost: 0, unrealizedPnl: 0, currency: 'USD', valuedAt: stamp() }
    else if (pathname === '/subscriptions/me') data = { premium: true }
    else if (pathname === '/markets' || pathname === '/admin/markets') data = markets
    else if (pathname === '/instruments/sectors') data = sectors
    else if (pathname === '/instruments' || pathname === '/admin/instruments') data = pageOf(instruments)
    else if (pathname === '/instruments/AAPL') data = instruments[0]
    else if (pathname === '/quotes/latest') data = [{ symbol: 'AAPL', price: 100, changePct: 1, volume: 1000, bid: 99.9, ask: 100.1, source: 'Fixture', timestamp: stamp() }]
    else if (pathname.endsWith('/history')) data = []
    else if (pathname === '/market/session') data = { market: url.searchParams.get('market'), openAt: new Date(Date.now() - 3600000).toISOString(), closeAt: new Date(Date.now() + 3600000).toISOString() }
    else if (pathname === '/watchlist') data = favorites
    else if (pathname === '/watchlist/items' && method === 'POST') {
      if (favoriteFailure) { favoriteFailure = false; status = 503; data = { detail: 'No se pudo guardar favorito.' } }
      else { favorites.push(instruments[0]); data = {} }
    } else if (pathname === '/watchlist/items/AAPL' && method === 'DELETE') { favorites.length = 0; data = {} }
    else if (pathname === '/reports/transactions') {
      const format = url.searchParams.get('format')
      if (format) return route.fulfill({ status: 200, contentType: format === 'pdf' ? 'application/pdf' : 'text/csv', body: format === 'pdf' ? '%PDF-1.4\nlocal transport fixture' : 'symbol,gross\nAAPL,100\n' })
      data = report
    } else if (pathname === '/reports/pnl') data = { currency: 'USD', realizedGross: 0, commissions: 2, realizedNetAfterPeriodCommissions: -2, pendingRealizedExecutions: 1, portfolio: { totalValue: 100, unrealizedPnl: 5 }, valuationScope: 'CURRENT', historicalUnrealizedAvailable: false }
    else if (pathname === '/admin/users') data = pageOf([user])
    else if (pathname === '/admin/users/42/status') { user.estadoUsuario = body.estado; data = user }
    else if (pathname === '/admin/commissions') data = commissions
    else if (pathname === '/admin/commissions/NASDAQ') { commissions[0].porcentaje = body.rate; data = commissions[0] }
    else if (pathname === '/admin/markets/NASDAQ') { markets[0].enabled = body.enabled; data = markets[0] }
    else if (pathname === '/admin/instruments/AAPL') {
      if (!['ACTIVO', 'SUSPENDIDO', 'RETIRADO'].includes(body.state)) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ detail: 'Unsupported M3 instrument state' }) })
      instruments[0].state = body.state; data = instruments[0]
    }
    else if (pathname === '/admin/restrictions') {
      if (method === 'POST') restrictions.push({ id: 1, ...body })
      data = restrictions
    } else { status = 501; data = { detail: 'Unexpected fixture route' }; unexpected.push({ pathname, method }) }
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await startCoverage(page)
  await page.goto(base + '/app')
  await page.locator('.sidebar').waitFor()
  return { context, page, calls, user, preferences: () => preferences, favorites, commissions, restrictions }
}

async function navigate(page, section) {
  if (section === 'profile') {
    await page.locator('.account-menu summary').click()
    await page.locator('.account-menu-actions').getByRole('button', { name: t('ws.nav.profile'), exact: true }).click()
  } else await page.locator('.sidebar nav').getByRole('button', { name: t('ws.nav.' + section), exact: true }).click()
  await page.getByRole('heading', { level: 1, name: t('ws.nav.' + section), exact: true }).waitFor()
}

async function check(name, action) {
  await action()
  checks.push(name)
  process.stdout.write('PASS ' + name + '\n')
}

async function submit(page, button, pathname, method) {
  const pending = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1' + pathname && response.request().method() === method)
  await button.click()
  assert.equal((await pending).status(), 200)
}

try {
  const investor = await fixture(['INVERSIONISTA'])
  const { page, context, calls } = investor
  try {
    await check('perfil guarda identidad, preferencias versionadas y contraseña sin editar roles', async () => {
      await navigate(page, 'profile')
      await page.getByLabel(t('acc.firstNames'), { exact: true }).fill('Nombre actualizado')
      await page.getByLabel(t('acc.monthlyReport'), { exact: true }).check()
      await submit(page, page.getByRole('button', { name: t('profile.saveIdentity'), exact: true }), '/profile', 'PUT')
      await page.getByText(t('profile.saved'), { exact: true }).waitFor()
      assert.equal(investor.user.nombres, 'Nombre actualizado')
      assert.equal(investor.user.solicitaReporteMensual, true)
      await page.getByLabel('NASDAQ', { exact: true }).check()
      await page.getByLabel('Tecnología', { exact: true }).check()
      await page.locator('select[name=defaultOrderType]').selectOption('LIMIT')
      await page.locator('select[name=zoneId]').selectOption('America/New_York')
      await page.locator('input[name=dailyOrderLimit]').fill('5')
      await page.locator('input[name=secondOtpThreshold]').fill('500')
      await submit(page, page.getByRole('button', { name: t('profile.savePreferences'), exact: true }), '/profile/preferences', 'PUT')
      assert.deepEqual(investor.preferences().markets, ['NASDAQ'])
      assert.equal(investor.preferences().dailyOrderLimit, 5)
      assert.equal(investor.preferences().secondOtpThreshold, 500)
      assert.equal(investor.preferences().zoneId, 'America/New_York')
      await page.locator('input[name=currentPassword]').fill('Anterior12345')
      await page.locator('input[name=newPassword]').fill('NuevaClave12345')
      await page.locator('input[name=confirmPassword]').fill('Diferente12345')
      await page.getByRole('button', { name: t('profile.savePassword'), exact: true }).click()
      await page.getByText(t('acc.reset.passwordMismatch'), { exact: true }).waitFor()
      assert.equal(calls.filter(call => call.pathname === '/users/me/password').length, 0)
      await page.locator('input[name=confirmPassword]').fill('NuevaClave12345')
      await page.getByRole('button', { name: t('profile.savePassword'), exact: true }).click()
      await page.waitForFunction(() => document.querySelector('input[name=currentPassword]')?.value === '')
      assert.equal(calls.filter(call => call.pathname === '/users/me/password').length, 1)
    })
    await check('favoritos confirma altas y bajas y permite reintentar un fallo de guardado', async () => {
      await navigate(page, 'market')
      const star = page.getByRole('button', { name: t('mkt.favoriteOf', { symbol: 'AAPL' }), exact: true })
      await star.click()
      await page.getByText(/No se pudo guardar favorito/).waitFor()
      assert.equal(investor.favorites.length, 0)
      await star.click()
      await page.waitForFunction(() => document.querySelector('.is-favorite') != null)
      assert.equal(investor.favorites.length, 1)
      await star.click()
      await page.waitForFunction(() => document.querySelector('.is-favorite') == null)
      assert.equal(investor.favorites.length, 0)
    })
    await check('reportes aplica filtros y conserva la consulta autenticada en PDF y CSV', async () => {
      await navigate(page, 'reports')
      await page.locator('input[type=date]').first().fill('2026-11-01')
      await page.locator('input[type=date]').nth(1).fill('2026-11-30')
      await page.locator('select[name=reportZone]').selectOption('UTC')
      await page.getByLabel(t('ord.symbol'), { exact: true }).fill('aapl')
      await page.locator('.order-filters select').nth(1).selectOption('NASDAQ')
      await page.locator('.order-filters select').nth(2).selectOption('TECNOLOGIA')
      await page.getByRole('button', { name: t('business.apply'), exact: true }).click()
      for (const format of ['csv', 'pdf']) {
        const pending = page.waitForEvent('download')
        await page.getByRole('button', { name: t('business.' + format), exact: true }).click()
        const download = await pending
        assert.equal(await download.failure(), null)
        assert.match(download.suggestedFilename(), new RegExp('2026-11-01-2026-11-30\\.' + format + '$'))
        const request = calls.findLast(call => call.pathname === '/reports/transactions' && call.query.includes('format=' + format))
        const query = new URLSearchParams(request.query)
        assert.deepEqual(['from', 'to', 'zone', 'symbol', 'market', 'sector'].map(key => query.get(key)), ['2026-11-01', '2026-11-30', 'UTC', 'AAPL', 'NASDAQ', 'TECNOLOGIA'])
        assert.equal(request.headers.authorization, 'Bearer fixture-access')
      }
    })
    await check('la guía interactiva recorre cuatro secciones y termina en el resumen', async () => {
      await navigate(page, 'help')
      await page.getByRole('button', { name: t('ux.restartTour'), exact: true }).click()
      for (let step = 0; step < 4; step++) {
        await page.getByRole('dialog').getByRole('heading', { name: t('ux.tourTitle.' + step), exact: true }).waitFor()
        await page.getByRole('dialog').getByRole('button', { name: t(step === 3 ? 'ux.tourFinish' : 'ux.next'), exact: true }).click()
      }
      await page.getByRole('dialog').waitFor({ state: 'hidden' })
      assert.equal(await page.locator('.sidebar [aria-current=page]').innerText(), t('ws.nav.overview'))
    })
  } finally { await closeCovered(context, page, 'workflows-investor') }

  const admin = await fixture(['ADMINISTRADOR'])
  try {
    await check('administración valida destinos y guarda estados, tasas, catálogo y restricciones', async () => {
      const page = admin.page
      await page.locator('select[name=estado]').selectOption('OPERACIONES_RESTRINGIDAS')
      await page.locator('input[name=motivo]').fill('Restricción de prueba aislada')
      await page.getByRole('button', { name: t('admin.save'), exact: true }).click()
      await page.getByText(t('admin.saved'), { exact: true }).waitFor()
      assert.equal(admin.user.estadoUsuario, 'OPERACIONES_RESTRINGIDAS')
      await page.getByRole('button', { name: t('admin.commissions'), exact: true }).click()
      await page.locator('input[name=percent]').fill('1.5')
      await page.locator('input[name=reason]').fill('Tarifa de prueba')
      await page.getByRole('button', { name: t('admin.saveCommission'), exact: true }).click()
      await page.waitForFunction(() => document.querySelector('tbody')?.innerText.includes('1.5 %'))
      assert.equal(admin.commissions[0].porcentaje, .015)
      await page.getByRole('button', { name: t('admin.catalog'), exact: true }).click()
      await page.getByRole('button', { name: t('admin.disable'), exact: true }).first().click()
      await page.getByRole('button', { name: t('admin.enable'), exact: true }).first().waitFor()
      assert.equal(markets[0].enabled, false)
      for (const state of ['SUSPENDIDO', 'RETIRADO']) {
        const pending = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/admin/instruments/AAPL' && response.request().method() === 'PATCH')
        await page.locator('.card').last().locator('select').selectOption(state)
        assert.equal((await pending).status(), 200)
        assert.equal(admin.calls.findLast(call => call.pathname === '/admin/instruments/AAPL' && call.method === 'PATCH').body.state, state)
      }
      await page.getByRole('button', { name: t('admin.restrictions'), exact: true }).click()
      await page.locator('select[name=targetType]').selectOption('INSTRUMENT')
      await page.locator('input[name=targetCode]').fill('aapl')
      await page.locator('select[name=market]').selectOption('NASDAQ')
      await page.locator('input[name=startsAt]').fill('2026-12-01T09:00')
      await page.locator('input[name=endsAt]').fill('2026-12-01T10:00')
      await page.locator('input[name=reason]').fill('Intervalo de prueba')
      await page.getByRole('button', { name: t('admin.createRestriction'), exact: true }).click()
      await page.getByRole('cell', { name: 'AAPL', exact: true }).waitFor()
      assert.equal(admin.restrictions[0].targetCode, 'AAPL')
      assert.equal(admin.restrictions[0].market, 'NASDAQ')
      for (const call of admin.calls.filter(call => ['POST', 'PUT', 'PATCH'].includes(call.method) && call.pathname.startsWith('/admin/'))) assert.ok(call.headers['idempotency-key'])
    })
  } finally { await closeCovered(admin.context, admin.page, 'workflows-admin') }
  assert.deepEqual(errors, [])
  assert.deepEqual(unexpected, [])
  await mkdir(path.join(root, 'coverage/browser-results/workflows'), { recursive: true })
  await writeFile(path.join(root, 'coverage/browser-results/workflows/results.json'), JSON.stringify({ checks, errors, unexpected }, null, 2))
} finally { await browser.close() }
