const http = require('node:http')
const { createHash } = require('node:crypto')

const response = (url) => JSON.stringify({ instance: process.env.GATEWAY_INSTANCE, url })
const server = http.createServer((request, reply) => {
  reply.writeHead(200, { 'Content-Type': 'application/json' })
  reply.end(response(request.url))
})

server.on('upgrade', (request, socket) => {
  // RFC 6455 section 4.2.2 requires SHA-1 for Sec-WebSocket-Accept.
  // This local test handshake does not hash credentials or authenticate a user.
  const accept = createHash('sha1')
    .update(request.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
    + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`)
  const payload = Buffer.from(response(request.url))
  const header = Buffer.alloc(payload.length < 126 ? 2 : 4)
  header[0] = 0x81
  header[1] = payload.length < 126 ? payload.length : 126
  if (payload.length >= 126) header.writeUInt16BE(payload.length, 2)
  socket.write(Buffer.concat([header, payload]))
  socket.on('data', (data) => {
    if ((data[0] & 0x0f) === 8) socket.end(Buffer.from([0x88, 0]))
  })
  socket.on('error', () => {})
})

server.listen(8080, '0.0.0.0')
