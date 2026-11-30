import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeHistory, visibleHistory, historyPath, historyPeriods } from '../src/utils/tradingHistory.ts'

const candle = (timestamp, overrides = {}) => ({ timestamp, open: '101', high: '105', low: '99', close: '104', volume: 1250, ...overrides })

test('El gráfico ordena y deduplica velas reales sin convertir vacíos o precios incoherentes en datos', () => {
  const result = normalizeHistory([
    candle('2026-11-25T15:05:00Z'),
    candle('2026-11-25T15:00:00Z'),
    candle('2026-11-25T15:00:00Z', { close: '103' }),
    candle('invalid'),
    candle('2026-11-25T15:10:00Z', { open: null }),
    candle('2026-11-25T15:15:00Z', { high: '100' }),
    candle('2026-11-25T15:20:00Z', { low: '106' }),
    candle('2026-11-25T15:25:00Z', { close: '' }),
  ])
  assert.equal(result.length, 2)
  assert.equal(result[0].close, 103)
  assert.ok(result[0].time < result[1].time)
  assert.equal(result[1].volume, 1250)
  assert.deepEqual(normalizeHistory({ content: result }), result)
  assert.deepEqual(normalizeHistory(null), [])
})

test('1D conserva la última fecha negociada de Nueva York ante un festivo y no la confunde con UTC', () => {
  const bars = normalizeHistory([
    candle('2026-11-24T20:00:00Z'),
    candle('2026-11-25T15:00:00Z'),
    candle('2026-11-26T00:30:00Z'), // Nov 25 ET, not Nov 26.
  ])
  const daily = visibleHistory(bars, '1D')
  assert.equal(daily.length, 2)
  assert.equal(daily[0].timestamp, '2026-11-25T15:00:00.000Z')
  assert.equal(daily[1].timestamp, '2026-11-26T00:30:00.000Z')
  assert.equal(visibleHistory(bars, '1W').length, 3)
  assert.deepEqual(visibleHistory([], '1D'), [])
})

test('El volumen desconocido o negativo no se inventa como cero', () => {
  const result = normalizeHistory([
    candle('2026-11-25T15:00:00Z', { volume: null }),
    candle('2026-11-25T15:05:00Z', { volume: -1 }),
    candle('2026-11-25T15:10:00Z', { volume: 0 }),
  ])
  assert.equal(result[0].volume, undefined)
  assert.equal(result[1].volume, undefined)
  assert.equal(result[2].volume, 0)
})

test('Las consultas usan intervalos válidos y 1D busca diez días para recuperar la última sesión', () => {
  const now = Date.parse('2026-11-26T12:00:00Z')
  const url = new URL(historyPath('AAPL', historyPeriods[0], now), 'https://example.invalid')
  assert.equal(url.pathname, '/quotes/AAPL/history')
  assert.equal(url.searchParams.get('interval'), '5m')
  assert.equal(url.searchParams.get('from'), '2026-11-16T12:00:00.000Z')
  assert.equal(url.searchParams.get('to'), '2026-11-26T12:00:00.000Z')
  for (const period of historyPeriods) assert.ok(['5m', '15m', '1h', '1d'].includes(period.interval))
})
