import test from 'node:test'
import assert from 'node:assert/strict'
import { Gateway, INACTIVITY_TIMEOUT_MS } from '../src/services/api.ts'
import { watchSessionActivity } from '../src/services/idleSession.ts'

const initial = Date.UTC(2026, 10, 27, 12)
const key = 'acciones-ud.session.v1.https://gateway.test/api/v1'
const saved = { accessToken: 'fixture-access', refreshToken: 'fixture-refresh', user: { id: 42, correo: 'idle@example.test' }, lastActivityAt: initial }
function session() {
  const values = new Map([[key, JSON.stringify(saved)]])
  const storage = { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) }
  return { api: new Gateway('https://gateway.test/api/v1', storage), values, storage }
}

test('RF04: polling y refresh no renuevan la actividad; a 30 minutos no se envía otra petición', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: initial })
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls++; return Response.json({ count: 0 }) })
  const { api, values, storage } = session()
  for (let minute = 1; minute < 30; minute++) {
    t.mock.timers.setTime(initial + minute * 60000)
    await api.request('/notifications/unread-count')
  }
  assert.equal(api.snapshot().lastActivityAt, initial)
  assert.equal(new Gateway('https://gateway.test/api/v1', storage).snapshot().lastActivityAt, initial)
  t.mock.timers.setTime(initial + INACTIVITY_TIMEOUT_MS)
  await assert.rejects(api.request('/orders'), error => error.status === 401 && /inactividad/.test(error.message))
  assert.equal(calls, 29)
  assert.equal(api.snapshot(), null)
  assert.equal(values.size, 0)
  api.markActivity()
  assert.equal(api.snapshot(), null)
})

test('RF04: teclado/scroll renuevan; foco no renueva; limpieza elimina temporizador y escuchas', t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: initial })
  const { api } = session()
  const events = new EventTarget()
  let expired = 0
  const stop = watchSessionActivity(api, events, () => expired++)
  t.mock.timers.setTime(initial + 20 * 60000)
  events.dispatchEvent(new Event('keydown'))
  assert.equal(api.snapshot().lastActivityAt, initial + 20 * 60000)
  t.mock.timers.setTime(initial + 40 * 60000)
  events.dispatchEvent(new Event('scroll'))
  assert.equal(api.snapshot().lastActivityAt, initial + 40 * 60000)
  t.mock.timers.setTime(initial + 69 * 60000)
  events.dispatchEvent(new Event('focus'))
  assert.equal(api.snapshot().lastActivityAt, initial + 40 * 60000)
  t.mock.timers.setTime(initial + 70 * 60000)
  t.mock.timers.tick(1000)
  assert.equal(api.snapshot(), null)
  assert.equal(expired, 1)
  stop()
  t.mock.timers.tick(1000)
  events.dispatchEvent(new Event('pointerdown'))
  assert.equal(expired, 1)
})

test('RF04: pestaña restaurada vencida se descarta antes de renderizar o llamar API', t => {
  t.mock.timers.enable({ apis: ['Date'], now: initial + INACTIVITY_TIMEOUT_MS })
  const { api, values } = session()
  assert.equal(api.snapshot(), null)
  assert.equal(values.size, 0)
})

test('RF04: refresh en curso respeta interacción nueva y nunca revive una sesión vencida', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: initial })
  const { api } = session()
  const started = Promise.withResolvers(), pending = Promise.withResolvers()
  let first = true
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/auth/refresh')) { started.resolve(); return pending.promise }
    if (first) { first = false; return Response.json({}, { status: 401 }) }
    return Response.json({ count: 0 })
  })
  const request = api.request('/notifications/unread-count')
  await started.promise
  t.mock.timers.setTime(initial + 10 * 60000)
  api.markActivity()
  pending.resolve(Response.json({ accessToken: 'new-fixture-access' }))
  await request
  assert.equal(api.snapshot().lastActivityAt, initial + 10 * 60000)
  t.mock.timers.setTime(initial + 40 * 60000)
  assert.equal(api.checkInactivity(), true)
  assert.equal(api.snapshot(), null)
})

test('RF04: heartbeat de servidor solo sigue gestos trusted y no foco/polling', t => {
  const handlers = new Map(), calls = []
  const target = { addEventListener: (name, handler) => handlers.set(name, handler), removeEventListener: name => handlers.delete(name) }
  const stop = watchSessionActivity({ markActivity: () => calls.push('local'), checkInactivity: () => false, heartbeatActivity: () => calls.push('server') }, target, () => {})
  handlers.get('focus')({ isTrusted: true })
  assert.deepEqual(calls, [])
  handlers.get('keydown')({ isTrusted: false })
  assert.deepEqual(calls, ['local'])
  handlers.get('pointerdown')({ isTrusted: true })
  assert.deepEqual(calls, ['local', 'local', 'server'])
  stop()
  assert.equal(handlers.size, 0)
})

test('RF04: heartbeat de API está limitado a un envío cada30 segundos sin renovar por consultas', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: initial })
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => { calls.push({ url, method: options.method }); return Response.json({ active: true }) })
  const { api } = session()
  api.markActivity(); api.heartbeatActivity(); api.heartbeatActivity()
  assert.equal(calls.length, 1)
  t.mock.timers.setTime(initial + 29000); api.markActivity(); api.heartbeatActivity()
  assert.equal(calls.length, 1)
  await api.request('/notifications/unread-count')
  assert.equal(calls.length, 2)
  t.mock.timers.setTime(initial + 30000); api.markActivity(); api.heartbeatActivity()
  assert.equal(calls.filter(c => c.url.endsWith('/auth/session/activity')).length, 2)
  assert.ok(calls.filter(c => c.url.endsWith('/auth/session/activity')).every(c => c.method === 'POST'))
})
