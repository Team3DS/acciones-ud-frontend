import test from 'node:test'
import assert from 'node:assert/strict'
import { previewRequest, validatePreview, quoteAge, executedAmounts } from '../src/utils/orderPreview.ts'

const input = { symbol: 'AAPL', side: 'BUY', type: 'MARKET', quantity: 1, timeInForce: 'DIA', referencePrice: 999, instrumentId: 4 }
const preview = { symbol: 'AAPL', market: 'NASDAQ', currency: 'USD', referencePrice: 103.245, quoteTimestamp: '2026-11-29T15:00:00Z', quoteSource: 'ALPACA_IEX', quoteAgeSeconds: 2, quoteStale: false, marketOpen: true, priceBasis: 'MARKET_REFERENCE', pricingPrice: 103.245, commissionRate: .02, commissionValidFrom: '2026-11-01T00:00:00Z', gross: 103.25, commission: 2.07, total: 105.32, computedAt: '2026-11-29T15:00:02Z', executionPriceGuaranteed: false }

test('preview envía intención sin precio cliente, usuario, instrumento ni identificadores', () => {
  assert.deepEqual(previewRequest(input), { ticker: 'AAPL', lado: 'COMPRA', tipo: 'MARKET', vigencia: 'DIA', cantidad: 1 })
  assert.deepEqual(previewRequest({ ...input, side: 'SELL', type: 'LIMIT', threshold: 100 }), { ticker: 'AAPL', lado: 'VENTA', tipo: 'LIMIT', vigencia: 'DIA', cantidad: 1, precioLimite: 100 })
  for (const type of ['STOP_LOSS', 'TAKE_PROFIT']) assert.deepEqual(previewRequest({ ...input, type, threshold: 90 }), { ticker: 'AAPL', lado: 'COMPRA', tipo: type, vigencia: 'DIA', cantidad: 1, precioActivacion: 90 })
})

test('conserva importes HALF_UP del servidor sin recalcular la comisión sobre un bruto distinto', () => {
  const data = validatePreview(preview, previewRequest(input))
  assert.equal(data, preview)
  assert.equal(data.gross, 103.25)
  assert.equal(data.commission, 2.07)
  assert.equal(data.total, 105.32)
})

test('rechaza símbolo/basis equivocados, metadata ausente y promesas de precio garantizado', () => {
  for (const change of [{ symbol: 'MSFT' }, { priceBasis: 'LIMIT' }, { quoteTimestamp: '' }, { quoteTimestamp: 123 }, { quoteSource: '' }, { quoteSource: {} }, { market: [] }, { computedAt: 123 }, { quoteAgeSeconds: null }, { commissionRate: -1 }, { total: Infinity }, { executionPriceGuaranteed: true }]) assert.throws(() => validatePreview({ ...preview, ...change }, previewRequest(input)))
  assert.equal(validatePreview({ ...preview, quoteStale: true, marketOpen: false }, previewRequest(input)).quoteStale, true)
})

test('la edad avanza desde recepción y no depende de un desfase entre relojes de servidor y navegador', () => {
  assert.equal(quoteAge(preview, 1000, 4500), 5)
  assert.equal(quoteAge(preview, 1000, 500), 2)
})

test('sin fills no transforma estimación ni reserva en cobro; ejecución parcial conserva su comisión histórica', () => {
  const cost = { rate: .002, currency: 'USD', requestedQuantity: 10, executedQuantity: 0, estimatedGross: 1000, estimatedCommission: 2, estimatedTotal: 1002, executedGross: 0, executedCommission: 0, executedTotal: 0 }
  assert.equal(executedAmounts(cost), null)
  assert.deepEqual(executedAmounts({ ...cost, executedQuantity: 3, executedGross: 300, executedCommission: .6, executedTotal: 300.6 }), { gross: 300, commission: .6, total: 300.6 })
})
