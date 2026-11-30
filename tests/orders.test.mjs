import test from 'node:test'
import assert from 'node:assert/strict'
import { filterOrders, isCancelable, needsQueueConfirmation, orderError, orderEstimate, orderRequest, sideOf } from '../src/utils/orders.ts'

const base = { symbol: 'AAPL', side: 'BUY', quantity: 10, type: 'MARKET', timeInForce: 'DIA' }

test('arma la orden de mercado con el contrato de M5', () => {
  assert.deepEqual(orderRequest({ ...base, referencePrice: 228.4, instrumentId: 3 }),
    { ticker: 'AAPL', lado: 'COMPRA', tipo: 'MARKET', vigencia: 'DIA', cantidad: 10, precioEstimado: 228.4, accionId: 3 })
  assert.deepEqual(orderRequest(base), { ticker: 'AAPL', lado: 'COMPRA', tipo: 'MARKET', vigencia: 'DIA', cantidad: 10 })
})

test('límite usa precioLimite; stop loss y take profit usan precioActivacion', () => {
  const limit = orderRequest({ ...base, side: 'SELL', type: 'LIMIT', threshold: 150, timeInForce: 'HASTA_CANCELACION' })
  assert.equal(limit.lado, 'VENTA'); assert.equal(limit.precioLimite, 150); assert.equal(limit.precioEstimado, 150)
  assert.equal(limit.vigencia, 'HASTA_CANCELACION'); assert.equal('precioActivacion' in limit, false)
  for (const type of ['STOP_LOSS', 'TAKE_PROFIT']) {
    const order = orderRequest({ ...base, side: 'SELL', type, threshold: 140 })
    assert.equal(order.precioActivacion, 140); assert.equal('precioLimite' in order, false)
  }
})

test('valida símbolo, cantidad y precio', () => {
  assert.equal(orderError(base), null)
  assert.equal(orderError({ ...base, symbol: '' }), 'ord.err.symbol')
  assert.equal(orderError({ ...base, symbol: 'aapl' }), 'ord.err.symbol')
  for (const quantity of [0, -1, 1.5, Number.NaN]) assert.equal(orderError({ ...base, quantity }), 'ord.err.quantity')
  assert.equal(orderError({ ...base, type: 'LIMIT' }), 'ord.err.price')
  assert.equal(orderError({ ...base, type: 'STOP_LOSS', threshold: 0 }), 'ord.err.price')
  assert.equal(orderError({ ...base, type: 'LIMIT', threshold: 10 }), null)
})

test('estados que se pueden cancelar o que esperan confirmar el encolamiento', () => {
  for (const status of ['PENDIENTE', 'ENVIADA']) assert.equal(isCancelable({ status }), true)
  for (const status of ['FIRMADA_COMISIONISTA', 'EN_EJECUCION', 'PARCIALMENTE_EJECUTADA', 'EN_REVISION', 'DETENIDA', 'EJECUTADA', 'CANCELADA', 'RECHAZADA', 'EXPIRADA', 'FALLIDA']) assert.equal(isCancelable({ status }), false)
  assert.equal(isCancelable({ status: 'ENVIADA', executedQuantity: 1 }), false)
  assert.equal(isCancelable({ status: 'PENDIENTE', executedQuantity: 1 }), false)
  assert.equal(isCancelable({ status: 'ENVIADA', executedQuantity: 0 }), true)
  assert.equal(needsQueueConfirmation({ status: 'PENDIENTE', requiresQueuing: true, confirmedQueuingAt: null }), true)
  assert.equal(needsQueueConfirmation({ status: 'PENDIENTE', requiresQueuing: true, confirmedQueuingAt: '2026-11-22T14:00:00Z' }), false)
  assert.equal(needsQueueConfirmation({ status: 'ENVIADA', requiresQueuing: true }), false)
})

test('traduce el lado y estima el monto', () => {
  assert.equal(sideOf('VENTA'), 'SELL'); assert.equal(sideOf('COMPRA'), 'BUY'); assert.equal(sideOf('sell'), 'SELL')
  assert.equal(orderEstimate({ quantity: 10, type: 'MARKET', referencePrice: 2.5 }), 25)
  assert.equal(orderEstimate({ quantity: 2, type: 'LIMIT', threshold: 100 }), 200)
  assert.equal(orderEstimate({ quantity: 2, type: 'MARKET' }), null)
})

test('búsqueda de órdenes parcial, sin distinguir mayúsculas, combina estado/mercado/fechas inclusivas', () => {
  const local = (day, hour) => new Date(2026, 10, day, hour).toISOString()
  const list = [
    { id: 1, symbol: 'AAPL', status: 'EJECUTADA', createdAt: local(26, 23) },
    { id: 2, symbol: 'AMZN', status: 'PENDIENTE', createdAt: local(27, 0) },
    { id: 3, symbol: 'AAPL', status: 'PENDIENTE', createdAt: local(27, 23) },
    { id: 4, symbol: 'AAPL', status: 'PENDIENTE', createdAt: local(28, 0) },
    { id: 5, symbol: 'JNJ', status: 'PENDIENTE', createdAt: local(27, 10) },
  ]
  assert.deepEqual(filterOrders(list, { query: ' aa ' }).map(o => o.id), [4, 3, 1])
  assert.deepEqual(filterOrders(list, { query: 'a', status: 'PENDIENTE', marketSymbols: new Set(['AAPL', 'AMZN']), from: '2026-11-27', to: '2026-11-27' }).map(o => o.id), [3, 2])
  assert.deepEqual(filterOrders(list, { marketSymbols: new Set(['JNJ']) }).map(o => o.id), [5])
  assert.deepEqual(filterOrders(list, { marketSymbols: new Set() }), [])
  assert.deepEqual(filterOrders(list, { from: '2026-11-28', to: '2026-11-26' }), [])
  assert.equal(list[0].id, 1)
})

test('los identificadores públicos UUID se conservan opacos al filtrar y ordenar', () => {
  const first = '019d6acf-7341-7001-8000-000000000001'
  const second = '019d6acf-7341-7001-8000-000000000002'
  const orders = [{ id: first, symbol: 'AAPL', status: 'PENDIENTE', createdAt: '2026-11-29T12:00:00Z' }, { id: second, symbol: 'AAPL', status: 'EJECUTADA', createdAt: '2026-11-29T13:00:00Z' }]
  assert.deepEqual(filterOrders(orders, { query: 'aap' }).map(order => order.id), [second, first])
  assert.equal(orders[0].id, first)
})
