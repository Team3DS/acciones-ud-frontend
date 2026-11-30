import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const source = await readFile(new URL('../public/site/app-entry.js', import.meta.url), 'utf8')
function navigate({ path = '/', search = '', hash = '', stored = null, blocked = false } = {}) {
  const redirects = []
  const keys = []
  const location = { pathname: path, search, hash, replace: target => redirects.push(target) }
  const sessionStorage = { getItem(key) { keys.push(key); if (blocked) throw new Error('Storage blocked'); return stored } }
  vm.runInNewContext(source, { location, sessionStorage, URLSearchParams, Number },
    { filename: fileURLToPath(new URL('../public/site/app-entry.js', import.meta.url)) })
  return { redirects, keys }
}

test('la portada conserva íntegro el fragmento de recuperación en una navegación del mismo origen', () => {
  const hash = '#password-reset?correo=fixture%40example.invalid&code=012345'
  const result = navigate({ hash })
  assert.deepEqual(result.redirects, ['/app' + hash])
  assert.deepEqual(result.keys, [])
})

test('enlaces de recuperación malformados llegan al limpiador y al aviso de la aplicación', () => {
  assert.deepEqual(navigate({ hash: '#password-reset-invalid' }).redirects, ['/app#password-reset-invalid'])
})

test('retornos Stripe conocidos conservan query y no consultan la sesión', () => {
  for (const status of ['success', 'cancel']) {
    const search = '?billing=' + status + '&session_id=fixture-session'
    const result = navigate({ search })
    assert.deepEqual(result.redirects, ['/app' + search])
    assert.deepEqual(result.keys, [])
  }
})

test('el visitante nuevo permanece en la portada y no se acepta un destino externo en query', () => {
  assert.deepEqual(navigate().redirects, [])
  assert.deepEqual(navigate({ search: '?next=https://example.invalid&billing=unknown' }).redirects, [])
})

test('la portada pública permanece visible con una sesión existente sin leer sus credenciales', () => {
  const stored = JSON.stringify({ accessToken: 'fixture-token', user: { id: 42 } })
  const result = navigate({ stored })
  assert.deepEqual(result.redirects, [])
  assert.deepEqual(result.keys, [])
})

test('sesiones corruptas o almacenamiento bloqueado no rompen la portada', () => {
  for (const stored of ['{invalid', '{}', '{"accessToken":"fixture","user":{"id":-1}}']) assert.deepEqual(navigate({ stored }).redirects, [])
  assert.deepEqual(navigate({ blocked: true }).redirects, [])
})

test('el puente nunca navega desde guías o desde /app', () => {
  for (const path of ['/app', '/aprender/velas-japonesas']) assert.deepEqual(navigate({ path, hash: '#password-reset-invalid' }).redirects, [])
})
