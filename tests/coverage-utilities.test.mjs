import test from 'node:test'
import assert from 'node:assert/strict'
import { rememberPremiumInterest, hasPremiumInterest } from '../src/utils/registration.ts'
import { filterReport, groupReport, presetPeriod, reportCsv, summarize } from '../src/utils/reports.ts'

function useSessionStorage(t, storage) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  })
}

test('el interés Premium queda asociado al correo registrado y puede retirarse sin afectar otra cuenta', t => {
  const values = new Map()
  useSessionStorage(t, {
    setItem: (key, value) => values.set(key, value),
    getItem: key => values.get(key) ?? null,
    removeItem: key => values.delete(key),
  })
  assert.equal(hasPremiumInterest('first@example.test'), false)
  rememberPremiumInterest('  FIRST@example.test  ', true)
  assert.equal(hasPremiumInterest('first@EXAMPLE.test'), true)
  assert.equal(hasPremiumInterest('second@example.test'), false)
  rememberPremiumInterest('second@example.test', true)
  assert.equal(hasPremiumInterest('first@example.test'), false)
  assert.equal(hasPremiumInterest(' second@example.test '), true)
  rememberPremiumInterest('second@example.test', false)
  assert.equal(hasPremiumInterest('second@example.test'), false)
  assert.equal(values.size, 0)
})

test('bloquear el almacenamiento del navegador no interrumpe el registro ni habilita un interés inexistente', t => {
  const blocked = () => { throw new DOMException('Storage unavailable', 'SecurityError') }
  useSessionStorage(t, { getItem: blocked, setItem: blocked, removeItem: blocked })
  assert.doesNotThrow(() => rememberPremiumInterest('person@example.test', true))
  assert.doesNotThrow(() => rememberPremiumInterest('person@example.test', false))
  assert.equal(hasPremiumInterest('person@example.test'), false)
})

test('los preajustes de fecha respetan el cambio de año de Bogotá antes de la medianoche local', () => {
  const beforeLocalNewYear = new Date('2027-01-01T04:59:59.999Z')
  assert.deepEqual(presetPeriod('hoy', beforeLocalNewYear), { start: '2026-12-31', end: '2026-12-31' })
  assert.deepEqual(presetPeriod('anio', beforeLocalNewYear), { start: '2026-01-01', end: '2026-12-31' })
  assert.deepEqual(presetPeriod('mes', beforeLocalNewYear), { start: '2026-12-01', end: '2026-12-31' })
})

test('el reporte distingue cargos y reembolsos sin convertirlos en ejecuciones ni fórmulas al exportar', () => {
  const fee = (id, date, netMicros, description) => ({
    id, orderId: 'order-fixture', symbol: 'AAPL', date, type: 'COMISION', description, netMicros,
  })
  const data = { transactions: [], excluded: 2, fees: [
    fee('charge-fixture', '2026-11-02', -250000n, '=IMPORTAR("dato")'),
    fee('refund-fixture', '2026-11-03', 100000n, 'Corrección "parcial"'),
    fee('outside-fixture', '2026-10-31', -1000000n, 'Fuera del periodo'),
  ] }
  const filtered = filterReport(data, '2026-11-01', '2026-11-30')
  assert.deepEqual(filtered.fees.map(row => row.id), ['refund-fixture', 'charge-fixture'])
  assert.equal(filtered.excluded, 2)
  assert.deepEqual(summarize(filtered), {
    count: 0, purchases: 0n, sales: 0n, volume: 0n, charges: 250000n,
    refunds: 100000n, netFees: 150000n, netCash: -150000n,
  })
  const csv = reportCsv(filtered, '2026-11-01', '2026-11-30', 'Prueba local', 'fees', 'month')
  assert.equal(csv.split('\r\n').length, 3)
  assert.ok(csv.includes('"\'=IMPORTAR(""dato"")"'))
  assert.ok(csv.includes('"Corrección ""parcial"""'))
  assert.ok(csv.includes('"0.250000";"0.000000";"-0.250000"'))
  assert.ok(csv.includes('"0.000000";"0.100000";"0.100000"'))
  const month = groupReport(filtered, 'month')
  assert.equal(month.length, 1)
  assert.equal(month[0].period, '2026-11')
  assert.equal(month[0].count, 0)
  assert.equal(month[0].netCash, -150000n)
  const summary = reportCsv(filtered, '2026-11-01', '2026-11-30', 'Prueba local', 'summary', 'month')
  assert.equal(summary.split('\r\n').length, 2)
  assert.ok(summary.endsWith('"0.250000";"0.100000";"0.150000";"-0.150000"'))
})
