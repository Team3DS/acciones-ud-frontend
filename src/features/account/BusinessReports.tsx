import { useEffect, useRef, useState } from 'react'
import { useResource } from '@/hooks/useResource'
import { gateway } from '@/services/gateway'
import { useI18n } from '@/i18n/I18n'
import { Card, Result, Table, useAction, useFormat } from './Resources'

interface Operation { executionId: string; orderId: string; symbol: string; side: string; quantity: number; price: number; gross: number; commission: number; net: number; executedAt: string; market: string; sector: string }
interface Report { currency: string; operations: Operation[]; totals: { operations: number; quantity: number; gross: number; commissions: number; purchases: number; sales: number; netCashFlow: number; realizedGross: number; pendingRealizedExecutions: number }; generatedAt: string; snapshotId: string }
interface Pnl { currency: string; realizedGross: number; commissions: number; realizedNetAfterPeriodCommissions: number; pendingRealizedExecutions: number; portfolio: { totalValue: number; unrealizedPnl: number; valuedAt?: string }; valuationScope: string; historicalUnrealizedAvailable: boolean }
interface Dashboard { registeredUsers: number; activeUsers: number; transactions: number; volume: number; commissions: number; byLevel: { level: string; count: number }[]; byMarket: { market: string; transactions: number; volume: number; commissions: number }[]; bySector: { sector: string; transactions: number; volume: number; commissions: number }[]; growth: { currentPeriodRegistered: number; previousPeriodRegistered: number; absolute: number; percent: number | null }; definition: string }
const dateInput = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
export default function BusinessReports({ revision, executive = false }: { revision: number; executive?: boolean }) {
  const { t } = useI18n()
  const { amount, date, percent } = useFormat()
  const today = new Date()
  const [from, setFrom] = useState(() => dateInput(new Date(today.getFullYear(), today.getMonth(), 1)))
  const [to, setTo] = useState(() => dateInput(today))
  const [zone, setZone] = useState('America/Bogota')
  const [symbol, setSymbol] = useState('')
  const [market, setMarket] = useState('')
  const [sector, setSector] = useState('')
  const [submitted, setSubmitted] = useState(() => new URLSearchParams({ from: dateInput(new Date(today.getFullYear(), today.getMonth(), 1)), to: dateInput(today), zone: 'America/Bogota' }).toString())
  const [invalid, setInvalid] = useState('')
  const initialZoneApplied = useRef(false)
  const preferences = useResource<{ zoneId: string }>(executive ? null : '/profile/preferences', revision)
  useEffect(() => {
    if (initialZoneApplied.current || !preferences.data?.zoneId) return
    initialZoneApplied.current = true
    const savedZone = preferences.data.zoneId
    setZone(savedZone)
    setSubmitted(previous => { const query = new URLSearchParams(previous); query.set('zone', savedZone); return query.toString() })
  }, [preferences.data?.zoneId])
  const action = useAction()
  const report = useResource<Report>(executive ? null : '/reports/transactions?' + submitted, revision)
  const pnl = useResource<Pnl>(executive ? null : '/reports/pnl?' + submitted, revision)
  const dashboard = useResource<Dashboard>(executive ? '/reports/dashboard?' + submitted : null, revision)
  const markets = useResource<{ code: string }[]>(executive ? null : '/markets', revision)
  const sectors = useResource<{ code: string; name: string }[]>(executive ? null : '/instruments/sectors', revision)
  function apply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!from || !to || from > to) { setInvalid(t('error.dateOrder')); return }
    setInvalid('')
    const params = new URLSearchParams({ from, to, zone })
    if (!executive && symbol.trim()) params.set('symbol', symbol.trim().toUpperCase())
    if (!executive && market) params.set('market', market)
    if (!executive && sector) params.set('sector', sector)
    setSubmitted(params.toString())
  }
  function download(format: 'csv' | 'pdf') {
    void action.run(async () => {
      const blob = await gateway.request<Blob>('/reports/transactions?' + submitted + '&format=' + format, { responseType: 'blob' })
      const url = URL.createObjectURL(blob), link = document.createElement('a')
      const dates = new URLSearchParams(submitted)
      link.href = url; link.download = `operaciones-${dates.get('from')}-${dates.get('to')}.${format}`; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
  }
  const fields = <Card title={t('business.period')}><form onSubmit={apply}><div className="order-filters"><label>{t('ord.from')}<input type="date" required value={from} max={to} onChange={e => setFrom(e.target.value)}/></label><label>{t('ord.to')}<input type="date" required value={to} min={from} onChange={e => setTo(e.target.value)}/></label><label>{t('profile.zone')}<select name="reportZone" value={zone} onChange={e => { initialZoneApplied.current = true; setZone(e.target.value) }}>{[...new Set([zone, 'America/Bogota', 'America/New_York', 'UTC'])].map(x => <option key={x}>{x}</option>)}</select></label>{!executive && <><label>{t('ord.symbol')}<input value={symbol} onChange={e => setSymbol(e.target.value)} maxLength={10}/></label><label>{t('ord.marketFilter')}<select value={market} onChange={e => setMarket(e.target.value)}><option value="">{t('ord.allMarkets')}</option>{markets.data?.map(m => <option key={m.code}>{m.code}</option>)}</select></label><label>{t('acc.sectors')}<select value={sector} onChange={e => setSector(e.target.value)}><option value="">{t('business.allSectors')}</option>{sectors.data?.map(s => <option key={s.code} value={s.code}>{s.name}</option>)}</select></label></>}</div>{invalid && <p className="form-error" role="alert">{invalid}</p>}<button className="button button-primary" type="submit">{t('business.apply')}</button></form></Card>
  return <div className="basic-screen">{fields}{executive ? <Result resource={dashboard}>{data => <>
    <Card title={t('business.kpis')}><dl className="preview-breakdown">{[[t('business.registered'), data.registeredUsers], [t('business.active'), data.activeUsers], [t('business.transactions'), data.transactions], [t('business.volume'), amount(data.volume)], [t('business.commissions'), amount(data.commissions)], [t('business.growth'), `${data.growth.absolute} (${data.growth.percent == null ? '—' : percent(data.growth.percent)})`]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><p className="card-note">{data.definition}</p></Card>
    <Card title={t('business.byLevel')}><Table headers={[t('acc.level'), t('business.users')]} empty={t('api.noData')} values={data.byLevel.map(v => ({ key: v.level, cells: [v.level === 'PRINCIPIANTE' ? t('level.Principiante') : v.level === 'EXPERIMENTADO' ? t('level.Experimentado') : v.level, v.count] }))}/></Card>
    {[['byMarket', data.byMarket.map(v => ({ key: v.market, cells: [v.market, v.transactions, amount(v.volume), amount(v.commissions)] }))], ['bySector', data.bySector.map(v => ({ key: v.sector, cells: [t('catalog.sector.' + v.sector) === 'catalog.sector.' + v.sector ? v.sector : t('catalog.sector.' + v.sector), v.transactions, amount(v.volume), amount(v.commissions)] }))]] .map(([key, values]) => <Card key={String(key)} title={t('business.' + key)}><Table headers={[t(key === 'byMarket' ? 'ord.marketFilter' : 'mkt.sector'), t('business.transactions'), t('business.volume'), t('business.commissions')]} empty={t('api.noData')} values={values as { key: string; cells: (string | number)[] }[]}/></Card>)}
  </>}</Result> : <>
    <Card title={t('business.transactions')}><Result resource={report}>{data => <><p className="card-note">{t('business.generated', { date: date(data.generatedAt) })}</p><Table headers={[t('ord.col.date'), t('ord.symbol'), t('ord.marketFilter'), t('ord.side'), t('ord.quantity'), t('ord.col.price'), t('ord.gross'), t('ord.col.commission'), t('business.net')]} empty={t('ord.empty')} values={data.operations.map(o => ({ key: o.executionId, cells: [date(o.executedAt), o.symbol, o.market, t(o.side === 'COMPRA' || o.side === 'BUY' ? 'ord.side.BUY' : 'ord.side.SELL'), o.quantity, amount(o.price), amount(o.gross), amount(o.commission), amount(o.net)] }))}/><dl className="preview-breakdown"><div><dt>{t('business.volume')}</dt><dd>{amount(data.totals.gross)}</dd></div><div><dt>{t('business.commissions')}</dt><dd>{amount(data.totals.commissions)}</dd></div><div><dt>{t('business.cashflow')}</dt><dd>{amount(data.totals.netCashFlow)}</dd></div></dl><div className="billing-actions"><button type="button" className="button button-secondary" disabled={action.busy} onClick={() => download('csv')}>{t('business.csv')}</button><button type="button" className="button button-secondary" disabled={action.busy} onClick={() => download('pdf')}>{t('business.pdf')}</button></div></>}</Result></Card>
    <Card title={t('business.pnl')}><Result resource={pnl}>{data => <><dl className="preview-breakdown"><div><dt>{t('exs.grossPnl')}</dt><dd>{amount(data.realizedGross)}</dd></div><div><dt>{t('exs.totalCommissions')}</dt><dd>{amount(data.commissions)}</dd></div><div><dt>{t('business.netAfterCommissions')}</dt><dd>{amount(data.realizedNetAfterPeriodCommissions)}</dd></div><div><dt>{t('business.currentUnrealized')}</dt><dd>{amount(data.portfolio?.unrealizedPnl)}</dd></div><div><dt>{t('pf.value')}</dt><dd>{amount(data.portfolio?.totalValue)}</dd></div></dl><p className="card-note">{t('business.currentValuation')}</p>{data.pendingRealizedExecutions > 0 && <p className="card-note">{t('exs.pendingNote', { count: data.pendingRealizedExecutions })}</p>}</>}</Result></Card>
  </>}{action.error && <p className="form-error" role="alert">{action.error}</p>}</div>
}
