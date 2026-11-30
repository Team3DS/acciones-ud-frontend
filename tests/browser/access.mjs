// These access journeys use isolated API fixtures and never call production.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { root, base, dictionaries, launchBrowser, startCoverage, closeCovered } from './coverage.mjs'

const t = key => dictionaries.es[key]
const results = []
const browser = await launchBrowser()
const identity = { id: 9002, correo: 'access-fixture@example.invalid', nombres: 'Prueba', apellidos: 'Acceso', roles: ['INVERSIONISTA'], nivelInversionista: 'EXPERIMENTADO', estadoUsuario: 'ACTIVO' }
const tokens = { accessToken: 'fixture-access-only', refreshToken: 'fixture-refresh-only', user: identity }

async function journey(name, handler, run) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 1000 }, reducedMotion: 'reduce' })
  await context.addInitScript(() => {
    localStorage.setItem('acciones-ud.language', 'es')
    localStorage.setItem('acciones-ud.theme', 'light')
  })
  const calls = []
  await context.route('**/api/v1/**', async route => {
    const request = route.request()
    const pathname = new URL(request.url()).pathname.replace('/api/v1', '')
    const body = request.postData() ? request.postDataJSON() : undefined
    calls.push({ path: pathname, method: request.method(), body })
    let reply = await handler(pathname, body, request)
    if (!reply) {
      let value = {}
      if (pathname === '/users/me') value = identity
      else if (pathname === '/subscriptions/me') value = { premium: false }
      else if (pathname === '/profile') value = { identity, preferences: { markets: [], sectors: [], version: 0 } }
      else if (pathname === '/profile/preferences') value = { markets: [], sectors: [], version: 0 }
      else if (pathname.includes('/balance')) value = { available: 0, reserved: 0, total: 0 }
      else if (pathname.startsWith('/portfolio/')) value = { positions: [], totalValue: 0, totalCost: 0, unrealizedPnl: 0 }
      else if (pathname.includes('unread-count')) value = { count: 0 }
      else if (pathname === '/markets' || pathname === '/payments/plans' || pathname.endsWith('/sectors') || pathname === '/quotes/latest') value = []
      else if (pathname === '/instruments' || pathname === '/notifications') value = { content: [], totalPages: 0, last: true }
      reply = { status: 200, value }
    }
    await route.fulfill({ status: reply.status, contentType: 'application/json', body: JSON.stringify(reply.value) })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await startCoverage(page)
  try {
    await run(page, calls)
    results.push({ name, passed: true, apiRequests: calls.length })
    process.stdout.write('PASS ' + name + '\n')
  } catch (error) {
    results.push({ name, passed: false, message: error.message })
    throw error
  } finally {
    await closeCovered(context, page, 'access-' + name)
  }
}

const button = (page, key) => page.getByRole('button', { name: t(key), exact: true })
const heading = (page, key) => page.getByRole('heading', { name: t(key), exact: true })
async function visible(locator) { await locator.waitFor({ state: 'visible' }) }
async function alert(page, key) { await visible(page.getByRole('alert').filter({ hasText: t(key) })) }

try {
  let registrations = 0, verifications = 0
  await journey('register-and-mfa', async (pathname, body) => {
    if (pathname === '/auth/register') {
      registrations++
      assert.equal(body.aceptoPoliticaDatos, true)
      assert.deepEqual(body.mercadosInteres, ['NASDAQ'])
      assert.deepEqual(body.sectoresInteres, ['SALUD'])
      return registrations === 1 ? { status: 409, value: { message: 'Registro de prueba rechazado' } }
        : { status: 201, value: { id: identity.id, userId: identity.id, correo: identity.correo, requiresMfa: true } }
    }
    if (pathname === '/auth/mfa/verify') {
      verifications++
      assert.equal(body.userId, identity.id)
      return body.code === '123456' ? { status: 200, value: tokens } : { status: 401, value: { message: 'Código de prueba incorrecto' } }
    }
  }, async (page, calls) => {
    await page.goto(base + '/app?registro=1')
    await visible(heading(page, 'acc.title.register'))
    await page.locator('#register-names').fill('Prueba')
    await page.locator('#register-surnames').fill('Acceso')
    await page.locator('#register-document-type').selectOption('CE')
    await page.locator('#register-document').fill('fixture-document')
    await page.locator('#register-phone').fill('3000000000')
    await button(page, 'acc.registration.continue').click()
    await page.locator('#register-email').fill(identity.correo)
    await page.locator('#register-password').fill('abcdefghij')
    await page.locator('#register-confirm-password').fill('abcdefghij')
    await button(page, 'acc.registration.continue').click()
    await alert(page, 'acc.reset.passwordCharacters')
    await page.locator('#register-password').fill('Examplepass123')
    await page.locator('#register-confirm-password').fill('Otherpass123')
    await button(page, 'acc.registration.continue').click()
    await alert(page, 'acc.reset.passwordMismatch')
    await page.locator('#register-confirm-password').fill('Examplepass123')
    await button(page, 'acc.registration.continue').click()
    await page.locator('#register-level').selectOption('EXPERIMENTADO')
    await page.locator('[name=markets][value=NYSE]').check()
    await page.locator('[name=markets][value=NYSE]').uncheck()
    await page.locator('[name=markets][value=NASDAQ]').check()
    await page.locator('[name=sectors][value=TECNOLOGIA]').check()
    await page.locator('[name=sectors][value=TECNOLOGIA]').uncheck()
    await page.locator('[name=sectors][value=SALUD]').check()
    await button(page, 'acc.submit.register').click()
    assert.equal(calls.filter(call => call.path === '/auth/register').length, 0, 'Consent is required before transmission')
    await page.locator('[name=privacy]').check()
    await button(page, 'acc.registration.back').click()
    await button(page, 'acc.registration.continue').click()
    await button(page, 'acc.submit.register').click()
    await visible(page.getByRole('alert').filter({ hasText: 'Registro de prueba rechazado' }))
    await button(page, 'acc.submit.register').click()
    await visible(heading(page, 'acc.title.mfa'))
    assert.equal(await page.evaluate(() => sessionStorage.getItem('acciones-ud.session.v1./api/v1')), null)
    await page.locator('#access-code').fill('000000')
    await button(page, 'acc.submit.mfa').click()
    await visible(page.getByRole('alert').filter({ hasText: 'Código de prueba incorrecto' }))
    await page.locator('#access-code').fill('123456')
    await button(page, 'acc.submit.mfa').click()
    await visible(page.locator('.sidebar'))
    assert.equal(verifications, 2)
    assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('acciones-ud.session.v1./api/v1')).user.id), identity.id)
  })

  await journey('login-variants', async (pathname, body) => {
    if (pathname === '/auth/register') return { status: 201, value: { id: identity.id, correo: identity.correo } }
    if (pathname === '/auth/login') return body.password === 'Wrongpass123' ? { status: 401, value: { message: 'Acceso de prueba rechazado' } }
      : { status: 200, value: { ...tokens, requiresMfa: false } }
  }, async page => {
    await page.goto(base + '/app')
    await button(page, 'acc.toRegister').click()
    await button(page, 'acc.toLogin').click()
    await page.locator('#access-email').fill(identity.correo)
    await page.locator('#access-password').fill('Wrongpass123')
    await button(page, 'acc.submit.login').click()
    await visible(page.getByRole('alert').filter({ hasText: 'Acceso de prueba rechazado' }))
    await page.locator('#access-password').fill('Examplepass123')
    await button(page, 'acc.submit.login').click()
    await visible(page.locator('.sidebar'))
  })

  let requests = 0, confirmations = 0
  await journey('password-recovery', async (pathname, body) => {
    if (pathname === '/auth/password-reset/request') {
      requests++
      assert.equal(body.correo, identity.correo)
      if (requests === 1) return { status: 429, value: { message: 'Fixture rate limited' } }
      if (requests === 3) return { status: 503, value: { message: 'Fixture unavailable' } }
      return { status: 200, value: { message: 'Generic response' } }
    }
    if (pathname === '/auth/password-reset/confirm') {
      confirmations++
      assert.equal(body.correo, identity.correo)
      assert.equal(body.code, '123456')
      assert.equal(body.newPassword, 'Examplepass123')
      return confirmations === 1 ? { status: 403, value: { message: 'Fixture expired' } } : { status: 200, value: { message: 'Updated' } }
    }
  }, async page => {
    await page.clock.install()
    await page.goto(base + '/app')
    await button(page, 'acc.reset.forgot').click()
    await page.locator('#access-email').fill(identity.correo)
    await button(page, 'acc.submit.resetRequest').click()
    await alert(page, 'acc.reset.rateLimit')
    await button(page, 'acc.submit.resetRequest').click()
    await visible(heading(page, 'acc.title.resetConfirm'))
    assert.equal(await button(page, 'acc.reset.resend').isDisabled(), true)
    await page.clock.fastForward(60001)
    await button(page, 'acc.reset.resend').click()
    await alert(page, 'acc.reset.serviceError')
    await button(page, 'acc.reset.resend').click()
    await page.locator('[name=code]').fill('123456')
    await page.locator('[name=newPassword]').fill('abcdefghij')
    await page.locator('[name=confirmPassword]').fill('abcdefghij')
    await button(page, 'acc.submit.resetConfirm').click()
    await alert(page, 'acc.reset.passwordCharacters')
    await page.locator('[name=newPassword]').fill('Examplepass123')
    await page.locator('[name=confirmPassword]').fill('Otherpass123')
    await button(page, 'acc.submit.resetConfirm').click()
    await alert(page, 'acc.reset.passwordMismatch')
    await page.locator('[name=confirmPassword]').fill('Examplepass123')
    await button(page, 'acc.submit.resetConfirm').click()
    await alert(page, 'acc.reset.invalid')
    await button(page, 'acc.submit.resetConfirm').click()
    await visible(heading(page, 'acc.title.login'))
    await visible(page.getByRole('status').filter({ hasText: t('acc.reset.completed') }))
    assert.equal(await page.evaluate(() => sessionStorage.getItem('acciones-ud.session.v1./api/v1')), null)
  })

  await journey('recovery-links', async pathname => {
    if (pathname.startsWith('/auth/password-reset/')) return { status: 200, value: { message: 'Generic response' } }
  }, async page => {
    const fragment = '#password-reset?correo=' + encodeURIComponent(identity.correo) + '&code=123456'
    await page.goto(base + '/app' + fragment)
    await visible(heading(page, 'acc.title.resetConfirm'))
    assert.equal(new URL(page.url()).hash, '')
    assert.equal(await page.locator('[name=code]').count(), 0)
    await button(page, 'acc.reset.manualCode').click()
    await visible(page.locator('[name=code]'))
    await button(page, 'acc.reset.resend').click()
    await visible(page.getByRole('status').filter({ hasText: t('acc.reset.requested') }))
    await button(page, 'acc.reset.changeEmail').click()
    await visible(heading(page, 'acc.title.resetRequest'))
    await button(page, 'acc.toLogin').click()
    await page.goto(base + '/app#password-reset-invalid')
    await alert(page, 'acc.reset.linkInvalid')
    await button(page, 'acc.toLogin').click()
    await page.goto(base + '/app' + fragment)
    await page.locator('[name=newPassword]').fill('Examplepass123')
    await page.locator('[name=confirmPassword]').fill('Examplepass123')
    await button(page, 'acc.submit.resetConfirm').click()
    await visible(heading(page, 'acc.title.login'))
  })
} finally {
  await browser.close()
  const out = path.join(root, 'coverage/browser-results/access')
  await mkdir(out, { recursive: true })
  await writeFile(path.join(out, 'results.json'), JSON.stringify({ passed: results.every(result => result.passed), cases: results }, null, 2))
}
