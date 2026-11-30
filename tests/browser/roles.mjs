// All application API responses are isolated fixtures. This suite never reaches a production API.
import { root as workspace, base, axeSource, dictionaries, launchBrowser, startCoverage, closeCovered } from './coverage.mjs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

const profileOnly = process.argv.includes('--profile-only')
const out = path.join(workspace, 'coverage/browser-results/roles')
await mkdir(out, { recursive: true })
const cases = [
  { key: 'investor', roles: ['INVERSIONISTA'], manager: false, admin: false, landing: 'overview' },
  { key: 'administrator', roles: ['ADMINISTRADOR'], manager: true, admin: true, landing: 'administration' },
  { key: 'executive', roles: ['DIRECTIVO'], manager: true, admin: false, landing: 'business' },
  { key: 'legacy-administrator', roles: ['INVERSIONISTA', 'ROLE_ADMINISTRADOR'], manager: true, admin: true, landing: 'administration' },
  { key: 'legacy-executive', roles: ['INVERSIONISTA', 'DIRECTIVO'], manager: true, admin: false, landing: 'business' },
  { key: 'admin-alias', roles: ['INVERSIONISTA', 'ROLE_ADMIN'], manager: true, admin: true, landing: 'administration' },
]
const runs = cases.flatMap(value => [360, 1440].flatMap(width => ['light', 'dark'].map(theme => ({ ...value, width, theme, language: 'es' }))))
runs.push(...cases.slice(0, 3).map(value => ({ ...value, width: 1440, theme: 'light', language: 'en' })))
const checks = [], snapshots = [], pageErrors = [], unexpectedRequests = [], forbiddenManagerRequests = [], requests = []
let browser
async function check(name, operation) {
  try { const details = await operation(); checks.push({ name, passed: true, ...(details || {}) }); process.stdout.write('PASS ' + name + '\n') }
  catch (error) { checks.push({ name, passed: false, message: error.message }); process.stdout.write('FAIL ' + name + ': ' + error.message + '\n') }
}
async function audit(page, name, screenshot = false) {
  await page.addScriptTag({ content: axeSource })
  const result = await page.evaluate(async () => {
    const report = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] } })
    return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth, violations: report.violations.map(value => ({ id: value.id, targets: value.nodes.map(node => node.target) })) }
  })
  snapshots.push({ name, ...result })
  assert.equal(result.violations.length, 0, 'axe ' + result.violations.map(value => value.id).join(', '))
  assert.ok(result.scrollWidth <= result.width, 'Horizontal overflow.')
  if (screenshot) await page.screenshot({ path: path.join(out, name + '.png'), fullPage: true })
  return result
}
try {
  browser = await launchBrowser()
  for (const run of runs) {
    const label = `${run.key}-${run.width}-${run.theme}-${run.language}`
    const t = key => dictionaries[run.language][key]
    const context = await browser.newContext({ viewport: { width: run.width, height: 1080 }, colorScheme: run.theme, reducedMotion: 'reduce' })
    await context.route('**/*', route => new URL(route.request().url()).origin === base
      ? route.continue() : route.abort())
    await context.routeWebSocket(/.*/, socket => socket.close())
    const user = { id: 9001, correo: 'roles-fixture@example.invalid', nombres: 'Prueba', apellidos: 'Gestión', roles: run.roles, nivelInversionista: 'PRINCIPIANTE', estadoUsuario: 'ACTIVO' }
    const preferences = { userId: 9001, markets: [], sectors: [], defaultOrderType: 'MARKET', dailyOrderLimit: null, secondOtpThreshold: null, zoneId: 'America/Bogota', version: 0 }
    const calls = []
    await context.addInitScript(({ user, run }) => {
      localStorage.setItem('acciones-ud.language', run.language)
      localStorage.setItem('acciones-ud.theme', run.theme)
      if (!run.manager) localStorage.setItem('acciones-ud.guide.v1.' + user.id, 'done')
      sessionStorage.setItem('acciones-ud.session.v1./api/v1', JSON.stringify({ user, accessToken: 'fixture-access', refreshToken: 'fixture-refresh', lastActivityAt: Date.now() }))
      if (run.key.startsWith('legacy')) sessionStorage.setItem('acciones-ud.registration-premium.v1', user.correo)
    }, { user, run })
    await context.route('**/api/v1/**', async route => {
      const request = route.request(), url = new URL(request.url()), pathname = url.pathname.replace('/api/v1', '')
      const body = request.postDataJSON()
      const record = { case: label, method: request.method(), path: pathname, ...(body ? { body } : {}) }
      calls.push(record); requests.push(record)
      if (run.manager && !(
        pathname === '/users/me' || pathname === '/users/me/password' || pathname === '/profile' || pathname === '/reports/dashboard' ||
        pathname.startsWith('/notifications') || pathname.startsWith('/auth/') || (run.admin && pathname.startsWith('/admin/'))
      )) forbiddenManagerRequests.push(record)
      let response
      if (pathname === '/users/me') response = user
      else if (pathname === '/profile' && request.method() === 'PUT') { Object.assign(user, body); response = user }
      else if (pathname === '/profile') response = { identity: user, preferences }
      else if (pathname === '/profile/preferences') response = preferences
      else if (pathname.startsWith('/notifications/unread-count')) response = { count: 0 }
      else if (pathname === '/notifications/preferences') response = ['ORDEN_EJECUTADA', 'ACTUALIZACION_SALDO', 'ALERTA_PRECIO', 'SUSCRIPCION', 'REPORTE_MENSUAL', 'REPORTE_DIARIO'].map(type => ({ type, channel: 'EMAIL', enabled: true }))
      else if (pathname === '/notifications') response = { content: [], totalPages: 0, last: true }
      else if (pathname === '/reports/dashboard') response = { registeredUsers: 12, activeUsers: 8, transactions: 4, volume: 1000, commissions: 2, byLevel: [], byMarket: [], bySector: [], growth: { currentPeriodRegistered: 2, previousPeriodRegistered: 1, absolute: 1, percent: 100 }, definition: 'Datos agregados de prueba.' }
      else if (pathname === '/admin/users' || pathname === '/admin/instruments') response = { content: [], totalPages: 0, last: true }
      else if (pathname.startsWith('/admin/')) response = []
      else if (pathname === '/markets' || pathname === '/instruments/sectors' || pathname === '/watchlist' || pathname === '/alerts/price') response = []
      else if (pathname === '/instruments') response = { content: [], totalPages: 0, last: true }
      else if (pathname === '/subscriptions/me') response = { userId: user.id, premium: false }
      else if (pathname.startsWith('/accounts/') && pathname.endsWith('/balance')) response = { available: 10000, reserved: 0, total: 10000, currency: 'USD' }
      else if (pathname.startsWith('/portfolio/')) response = { positions: [], totalValue: 0, totalCost: 0, unrealizedPnl: 0, currency: 'USD' }
      else if (pathname.startsWith('/auth/')) response = { ok: true }
      else { unexpectedRequests.push(record); response = {} }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(response) })
    })
    const page = await context.newPage()
    await startCoverage(page)
    page.setDefaultTimeout(10000)
    page.on('pageerror', error => pageErrors.push({ case: label, message: error.message }))
    async function showNavigation() { if (run.width <= 700 && !await page.locator('.sidebar').evaluate(element => element.classList.contains('mobile-open'))) await page.getByRole('button', { name: t('nav.openMenu'), exact: true }).click() }
    async function navigate(section) { await showNavigation(); await page.locator('.sidebar nav').getByRole('button', { name: t('ws.nav.' + section), exact: true }).click(); await page.waitForTimeout(80) }
    async function profile() { await showNavigation(); await page.locator('.sidebar .account-menu summary').click(); await page.locator('.account-menu-actions').getByRole('button', { name: t('ws.nav.profile'), exact: true }).click(); await page.locator('.profile-screen [name=nombres]').waitFor() }
    async function assertProfileBoundary() {
      for (const selector of ['[name=nivelInversionista]', '[name=monthlyReport]', '[name=defaultOrderType]', '[name=dailyOrderLimit]', '[name=secondOtpThreshold]']) assert.equal(await page.locator('.profile-screen ' + selector).count(), run.manager ? 0 : 1, selector)
      assert.equal(await page.locator('.profile-screen [name=currentPassword]').count(), 1)
      assert.equal(await page.locator('.profile-screen [name=nombres]').count(), 1)
      const notificationHeading = page.locator('.profile-screen').getByRole('heading', { name: t('notifications.preferences'), exact: true, level: 2 })
      assert.equal(await notificationHeading.count(), run.manager ? 0 : 1)
      const notificationPreferences = calls.filter(call => call.path === '/notifications/preferences')
      assert.equal(notificationPreferences.length > 0, !run.manager)
      if (!run.manager) await page.locator('.notification-preferences fieldset').first().waitFor()
      const categories = await page.locator('.profile-screen .notification-preferences legend').allTextContents()
      assert.equal(categories.length, run.manager ? 0 : 6)
      return { investmentFieldsVisible: !run.manager, personalDetailsVisible: true, passwordVisible: true, notificationPreferencesVisible: !run.manager, notificationPreferenceRequests: notificationPreferences.length, notificationCategories: categories }
    }
    try {
      await page.goto(base + '/app' + (run.key.startsWith('legacy') ? '?billing=success&session_id=fixture' : ''), { waitUntil: 'networkidle' })
      if (profileOnly) {
        await profile()
        await check('profile-role-boundary-' + label, assertProfileBoundary)
        await check('profile-a11y-' + label, () => audit(page, 'profile-' + label, true))
        if (run.manager) await check('profile-no-investor-network-' + label, async () => {
          const forbidden = forbiddenManagerRequests.filter(request => request.case === label)
          assert.equal(forbidden.length, 0, JSON.stringify(forbidden))
          assert.equal(calls.some(call => call.path === '/notifications/preferences'), false)
          return { investorRequests: 0, notificationPreferenceRequests: 0 }
        })
        continue
      }
      await check('landing-and-navigation-' + label, async () => {
        const nav = await page.locator('.sidebar nav button').allTextContents()
        const expected = run.manager ? [...(run.admin ? [t('ws.nav.administration')] : []), t('ws.nav.business'), t('ws.nav.help')] : ['overview', 'portfolio', 'market', 'orders', 'favorites', 'funds', 'premium', 'reports', 'help'].map(value => t('ws.nav.' + value))
        assert.deepEqual(nav.map(value => value.trim()), expected)
        assert.equal(await page.locator('.sidebar nav [aria-current=page]').textContent(), t('ws.nav.' + run.landing))
        assert.equal(await page.getByRole('button', { name: t('ws.newTrade'), exact: false }).count(), run.manager ? 0 : 1)
        assert.equal(await page.locator('.product-tour').count(), 0)
        if (run.manager) {
          assert.match(await page.locator('.account-switch').textContent(), new RegExp(t('management.workspace')))
          assert.equal((await page.locator('.account-switch small').textContent()).includes(String(user.id)), false)
          assert.equal(await page.locator('.sidebar-premium').count(), 0)
        }
        return { navigation: expected, landing: run.landing }
      })
      await check('landing-a11y-' + label, () => audit(page, 'landing-' + label, run.language === 'es' && run.theme === 'light'))
      if (run.admin) {
        for (const tab of ['commissions', 'catalog', 'restrictions']) {
          await page.locator('.admin-tabs').getByRole('button', { name: t('admin.' + tab), exact: true }).click()
          await page.waitForTimeout(80)
        }
        await navigate('business')
        await page.getByRole('heading', { name: t('business.kpis'), exact: true, level: 2 }).waitFor()
        await check('management-indicators-' + label, () => audit(page, 'indicators-' + label))
      }
      await navigate('help')
      await check('role-specific-help-' + label, async () => {
        assert.equal(await page.getByRole('button', { name: t('ux.restartTour'), exact: false }).count(), run.manager ? 0 : 1)
        const cards = await page.locator('.help-guide h3').allTextContents()
        const expected = run.manager ? [...(run.admin ? [t('management.helpCard.administration')] : []), t('management.helpCard.business'), t('management.helpCard.profile')] : ['market', 'funds', 'orders', 'premium'].map(key => t('ux.helpCard.' + key))
        assert.deepEqual(cards, expected)
        assert.equal(await page.locator('.product-tour').count(), 0)
        return { cards }
      })
      await check('help-a11y-' + label, () => audit(page, 'help-' + label, run.language === 'es' && run.theme === 'light'))
      if (run.manager) {
        const cards = [...(run.admin ? ['administration'] : []), 'business', 'profile']
        for (const section of cards) {
          await page.locator('.help-guide').filter({ has: page.getByRole('heading', { name: t('management.helpCard.' + section), exact: true }) }).getByRole('button').click()
          if (section === 'profile') await page.locator('.profile-screen [name=nombres]').waitFor()
          else await page.waitForTimeout(80)
          await check('help-navigation-' + section + '-' + label, async () => { assert.equal(await page.locator('.topbar-location strong').textContent(), t('ws.nav.' + section)); return { section } })
          await navigate('help')
        }
      }
      await profile()
      await check('profile-role-boundary-' + label, assertProfileBoundary)
      await check('profile-a11y-' + label, () => audit(page, 'profile-' + label, run.language === 'es' && run.theme === 'light'))
      if (run.manager && run.width === 1440 && run.theme === 'light') {
        await page.locator('.profile-screen [name=nombres]').fill('Prueba personal')
        await page.locator('.profile-screen form').first().getByRole('button', { name: t('profile.saveIdentity'), exact: true }).click()
        await page.waitForTimeout(150)
        await check('profile-personal-payload-' + label, async () => {
          const saved = calls.filter(call => call.path === '/profile' && call.method === 'PUT')
          assert.equal(saved.length, 1)
          assert.deepEqual(Object.keys(saved[0].body).sort((a, b) => a.localeCompare(b)), ['apellidos', 'celular', 'nombres'])
          return { fields: Object.keys(saved[0].body), mockedMutationOnly: true }
        })
      }
      await page.getByRole('button', { name: t('top.notifications'), exact: true }).click()
      await page.getByRole('heading', { name: 'Notificaciones', exact: true, level: 2 }).waitFor()
      await check('notifications-role-boundary-' + label, async () => {
        const alertRequests = calls.filter(call => call.path.startsWith('/alerts/'))
        const alertPanels = await page.getByRole('heading', { name: t('notifications.event.ALERTA_PRECIO'), exact: true, level: 2 }).count()
        assert.equal(alertPanels, run.manager ? 0 : 1)
        assert.equal(alertRequests.length, 0, 'The free fixture does not fetch premium alerts.')
        return { priceAlertsPanelVisible: alertPanels > 0, priceAlertsRequested: false }
      })
      await check('notifications-a11y-' + label, () => audit(page, 'notifications-' + label))
      if (run.manager) await check('no-investor-network-' + label, async () => {
        const forbidden = forbiddenManagerRequests.filter(request => request.case === label)
        assert.equal(forbidden.length, 0, JSON.stringify(forbidden))
        return { requests: calls.map(call => ({ method: call.method, path: call.path })), investorRequests: 0 }
      })
    } catch (error) {
      checks.push({ name: 'fatal-' + label, passed: false, message: error.stack })
      process.stderr.write('FATAL ' + label + ': ' + error.stack + '\n')
    } finally { await closeCovered(context, page, 'roles-' + label) }
  }
} catch (error) { pageErrors.push({ fatal: error.stack }) }
finally {
  const passed = checks.length > 0 && checks.every(value => value.passed) && pageErrors.length === 0 && unexpectedRequests.length === 0 && forbiddenManagerRequests.length === 0
  await writeFile(path.join(out, 'results.json'), JSON.stringify({ kind: 'isolated-role-fixtures', checks, snapshots, pageErrors, unexpectedRequests, forbiddenManagerRequests, requests, passed }, null, 2))
  if (browser) await browser.close()
  process.exitCode = passed ? 0 : 1
}
