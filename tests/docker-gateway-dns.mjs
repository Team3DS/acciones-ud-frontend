// Uso: docker build -t acciones-ud-frontend:dns-test .
//      node tests/docker-gateway-dns.mjs acciones-ud-frontend:dns-test
// Prueba aislada: no usa el servidor ni los contenedores de producción.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const image = process.argv[2] ?? 'acciones-ud-frontend:dns-test'
const dockerExecutable = process.platform === 'win32'
  ? 'C:/Program Files/Docker/Docker/resources/bin/docker.exe'
  : '/usr/bin/docker'
const prefix = `acciones-dns-${randomUUID().slice(0, 8)}`
const network = `${prefix}-network`
const subnet = `10.231.${Number.parseInt(randomUUID().slice(0, 2), 16)}.0/24`
const frontend = `${prefix}-frontend`
const first = `${prefix}-first`
const second = `${prefix}-second`
const blocker = `${prefix}-old-ip`
const fixture = fileURLToPath(new URL('./fixtures/gateway-dns.cjs', import.meta.url))
const containers = [frontend, first, second, blocker]
const restPath = '/api/v1/market/status?source=dns-test&symbol=AAPL%2BMSFT'
const socketPath = '/api/v1/market/ws/quotes/websocket?feed=iex&symbol=AAPL%2BMSFT'

function docker(...args) {
  return execFileSync(dockerExecutable, args, { encoding: 'utf8', timeout: 60_000 }).trim()
}

function startGateway(name, instance) {
  docker('run', '-d', '--name', name, '--network', network, '--network-alias', 'gateway',
    '-e', `GATEWAY_INSTANCE=${instance}`, '--mount', `type=bind,src=${fixture},dst=/app/gateway.cjs,readonly`,
    'node:22-alpine', 'node', '/app/gateway.cjs')
}

function address(name) {
  const networks = JSON.parse(docker('inspect', '--format', '{{json .NetworkSettings.Networks}}', name))
  return networks[network].IPAddress
}

function workers() {
  return docker('top', frontend, '-eo', 'pid,args').split('\n')
    .filter((line) => line.includes('nginx: worker process')).sort()
}

async function waitForGateway(base, instance) {
  const deadline = Date.now() + 35_000
  let lastError
  while (Date.now() < deadline) {
    try {
      const reply = await fetch(base + restPath, { signal: AbortSignal.timeout(2500) })
      assert.equal(reply.status, 200)
      assert.deepEqual(await reply.json(), { instance, url: restPath })
      return
    } catch (error) {
      lastError = error
      await delay(1000)
    }
  }
  throw new Error(`El frontend no recuperó el gateway ${instance}`, { cause: lastError })
}

async function checkSocket(base, instance) {
  await new Promise((resolve, reject) => {
    const socket = new WebSocket(base.replace('http:', 'ws:') + socketPath)
    const timer = setTimeout(() => { socket.close(); reject(new Error('WebSocket sin respuesta')) }, 5000)
    socket.addEventListener('message', ({ data }) => {
      try {
        assert.deepEqual(JSON.parse(data), { instance, url: socketPath })
        resolve()
      } catch (error) {
        reject(error)
      } finally {
        clearTimeout(timer)
        socket.close()
      }
    }, { once: true })
    socket.addEventListener('error', () => {
      clearTimeout(timer)
      reject(new Error('Falló el WebSocket a través de Nginx'))
    }, { once: true })
  })
}

try {
  docker('network', 'create', '--subnet', subnet, network)
  startGateway(first, 'first')
  docker('run', '-d', '--name', frontend, '--network', network, '-p', '127.0.0.1::8080',
    '-e', 'GATEWAY_URL=http://gateway:8080', image)
  const port = docker('port', frontend, '8080/tcp').split(':').at(-1)
  const base = `http://127.0.0.1:${port}`
  docker('exec', frontend, 'nginx', '-t')
  const config = docker('exec', frontend, 'cat', '/etc/nginx/conf.d/default.conf')
  assert.match(config, /upstream gateway_balanced\s*\{[\s\S]*?least_conn;/)
  assert.ok(config.includes('server gateway:8080 resolve max_fails=2 fail_timeout=5s;'))
  assert.equal(config.match(/proxy_pass http:\/\/gateway_balanced\$request_uri;/g)?.length, 2)
  await waitForGateway(base, 'first')
  await checkSocket(base, 'first')
  const originalWorkers = workers()
  assert.ok(originalWorkers.length > 0)
  const oldAddress = address(first)

  docker('rm', '-f', first)
  // Ocupa la IP anterior sin escuchar en 8080, para impedir que Docker la reutilice.
  docker('run', '-d', '--name', blocker, '--network', network, '--ip', oldAddress,
    'node:22-alpine', 'node', '-e', 'setInterval(() => {}, 60000)')
  startGateway(second, 'second')
  const newAddress = address(second)
  assert.notEqual(newAddress, oldAddress)
  await waitForGateway(base, 'second')
  await checkSocket(base, 'second')
  assert.deepEqual(workers(), originalWorkers, 'Nginx debe recuperar el gateway sin recargar sus workers')
  console.log(`OK: nginx -t; HTTP y WebSocket conservan ruta/query; gateway ${oldAddress} -> ${newAddress}; sin recarga`)
} finally {
  for (const name of containers) {
    try { docker('rm', '-f', name) } catch {}
  }
  try { docker('network', 'rm', network) } catch {}
}
