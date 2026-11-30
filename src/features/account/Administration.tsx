import { useEffect, useState, type FormEvent } from 'react'
import { useResource } from '@/hooks/useResource'
import { gateway } from '@/services/gateway'
import { useI18n } from '@/i18n/I18n'
import { Card, Pager, Result, rows, Table, useAction, useFormat, type Listing } from './Resources'
interface ManagedUser { id: number; correo: string; nombres: string; apellidos: string; nivelInversionista: string; estadoUsuario: string }
interface Commission { id: number; mercadoCodigo: string; porcentaje: number; vigenteDesde: string; vigenteHasta?: string }
interface Market { code: string; name: string; enabled: boolean }
interface Instrument { symbol: string; companyName: string; market: { code: string }; state: string }
interface Restriction { id: number; targetType: string; targetCode: string; market?: string; startsAt: string; endsAt: string; reason: string }
const tabs = ['users', 'commissions', 'catalog', 'restrictions'] as const
export default function Administration({ revision, refresh, notify }: { revision: number; refresh: () => void; notify: (text: string) => void }) {
  const { t } = useI18n()
  const { date } = useFormat()
  const [tab, setTab] = useState<typeof tabs[number]>('users')
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(0)
  const action = useAction()
  useEffect(() => { const timer = setTimeout(() => setTerm(search.trim()), 300); return () => clearTimeout(timer) }, [search])
  const users = useResource<Listing<ManagedUser>>(tab === 'users' ? '/admin/users?' + new URLSearchParams({ page: String(page), size: '20', query: term }) : null, revision)
  const commissions = useResource<Commission[]>(tab === 'commissions' ? '/admin/commissions' : null, revision)
  const markets = useResource<Market[]>(tab === 'commissions' || tab === 'catalog' || tab === 'restrictions' ? '/admin/markets' : null, revision)
  const instruments = useResource<Listing<Instrument>>(tab === 'catalog' ? '/admin/instruments?' + new URLSearchParams({ page: String(page), size: '20', query: term }) : null, revision)
  const restrictions = useResource<Restriction[]>(tab === 'restrictions' ? '/admin/restrictions' : null, revision)
  const done = () => { refresh(); notify(t('admin.saved')) }
  function status(event: FormEvent<HTMLFormElement>, userId: number) {
    event.preventDefault(); const fields = new FormData(event.currentTarget)
    void action.run(async () => { await gateway.request(`/admin/users/${userId}/status`, { method: 'PATCH', body: { estado: fields.get('estado'), motivo: String(fields.get('motivo') ?? '').trim() } }); done() })
  }
  function commission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const fields = new FormData(event.currentTarget)
    void action.run(async () => { await gateway.request('/admin/commissions/' + encodeURIComponent(String(fields.get('market'))), { method: 'PUT', body: { rate: Number(fields.get('percent')) / 100, reason: String(fields.get('reason') ?? '').trim() } }); done() })
  }
  function restrict(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const fields = new FormData(event.currentTarget)
    void action.run(async () => {
      await gateway.request('/admin/restrictions', { method: 'POST', body: { targetType: fields.get('targetType'), targetCode: String(fields.get('targetCode') ?? '').trim().toUpperCase(), market: fields.get('market') || undefined, startsAt: new Date(String(fields.get('startsAt'))).toISOString(), endsAt: new Date(String(fields.get('endsAt'))).toISOString(), reason: String(fields.get('reason') ?? '').trim() } })
      done()
    })
  }
  return <div className="basic-screen"><Card title={t('admin.title')}><div className="heat-filters admin-tabs">{tabs.map(value => <button type="button" key={value} aria-pressed={tab === value} onClick={() => { setTab(value); setPage(0); setSearch(''); setTerm('') }}>{t('admin.' + value)}</button>)}</div></Card>
    {tab === 'users' && <Card title={t('admin.users')}><label>{t('admin.searchUsers')}<input type="search" value={search} onChange={e => { setSearch(e.target.value); setPage(0) }}/></label><Result resource={users}>{data => <><Table headers={[t('ws.profile.name'), t('acc.email'), t('acc.level'), t('table.status'), t('admin.changeStatus')]} empty={t('api.noData')} values={rows(data).map(user => ({ key: user.id, cells: [[user.nombres, user.apellidos].filter(Boolean).join(' '), user.correo, user.nivelInversionista === 'PRINCIPIANTE' ? t('level.Principiante') : user.nivelInversionista === 'EXPERIMENTADO' ? t('level.Experimentado') : user.nivelInversionista, t('admin.state.' + user.estadoUsuario), <form className="admin-row-form" key={user.id + '-' + revision} onSubmit={event => status(event, user.id)}><label>{t('table.status')}<select name="estado" defaultValue={user.estadoUsuario}>{['ACTIVO', 'OPERACIONES_RESTRINGIDAS', 'BLOQUEADO'].map(state => <option key={state} value={state}>{t('admin.state.' + state)}</option>)}</select></label><label>{t('admin.reason')}<input name="motivo" required maxLength={500}/></label><button type="submit" className="small-button" disabled={action.busy}>{t('admin.save')}</button></form>] }))}/><Pager data={data} page={page} change={setPage}/></>}</Result></Card>}
    {tab === 'commissions' && <Card title={t('admin.commissions')}><p className="card-note">{t('admin.commissionHelp')}</p><Result resource={commissions}>{data => <Table headers={[t('ord.marketFilter'), t('admin.rate'), t('ord.from'), t('ord.to')]} empty={t('api.noData')} values={data.map(c => ({ key: c.id, cells: [c.mercadoCodigo, `${Number(c.porcentaje) * 100} %`, date(c.vigenteDesde), date(c.vigenteHasta)] }))}/>}</Result><form onSubmit={commission}><fieldset className="api-fields" disabled={action.busy || markets.loading}><div className="field-row"><label>{t('ord.marketFilter')}<select name="market" required>{markets.data?.map(m => <option key={m.code}>{m.code}</option>)}</select></label><label>{t('admin.ratePercent')}<input name="percent" type="number" min={0} max={100} step="0.01" required/></label></div><label>{t('admin.reason')}<input name="reason" required maxLength={500}/></label><button type="submit" className="button button-primary">{t('admin.saveCommission')}</button></fieldset></form></Card>}
    {tab === 'catalog' && <><Card title={t('admin.markets')}><Result resource={markets}>{data => <Table headers={[t('ord.marketFilter'), t('table.status'), t('ord.col.actions')]} empty={t('api.noData')} values={data.map(m => ({ key: m.code, cells: [m.code, t(m.enabled ? 'admin.enabled' : 'admin.disabled'), <button type="button" className="small-button" disabled={action.busy} onClick={() => void action.run(async () => { await gateway.request('/admin/markets/' + encodeURIComponent(m.code), { method: 'PATCH', body: { enabled: !m.enabled } }); done() })}>{t(m.enabled ? 'admin.disable' : 'admin.enable')}</button>] }))}/>}</Result></Card><Card title={t('admin.instruments')}><label>{t('mkt.search')}<input type="search" value={search} onChange={e => { setSearch(e.target.value); setPage(0) }}/></label><Result resource={instruments}>{data => <><Table headers={[t('ord.symbol'), t('mkt.col.company'), t('ord.marketFilter'), t('table.status')]} empty={t('api.noData')} values={rows(data).map(i => ({ key: i.market.code + i.symbol, cells: [i.symbol, i.companyName, i.market.code, <label key={i.symbol}>{t('table.status')}<select disabled={action.busy} value={i.state} onChange={e => { const state = e.target.value; void action.run(async () => { await gateway.request('/admin/instruments/' + encodeURIComponent(i.symbol) + '?' + new URLSearchParams({ market: i.market.code }), { method: 'PATCH', body: { state } }); done() }) }}>{['ACTIVO', 'SUSPENDIDO', 'RETIRADO'].map(state => <option key={state} value={state}>{t('admin.instrument.' + state)}</option>)}</select></label>] }))}/><Pager data={data} page={page} change={setPage}/></>}</Result></Card></>}
    {tab === 'restrictions' && <Card title={t('admin.restrictions')}><p className="card-note">{t('admin.restrictionHelp')}</p><form onSubmit={restrict}><fieldset className="api-fields" disabled={action.busy}><div className="field-row"><label>{t('admin.targetType')}<select name="targetType"><option value="MARKET">{t('ord.marketFilter')}</option><option value="INSTRUMENT">{t('ord.symbol')}</option></select></label><label>{t('admin.targetCode')}<input name="targetCode" required maxLength={30}/></label><label>{t('ord.marketFilter')}<select name="market"><option value="">{t('admin.optionalMarket')}</option>{markets.data?.map(m => <option key={m.code}>{m.code}</option>)}</select></label></div><div className="field-row"><label>{t('ord.from')}<input type="datetime-local" name="startsAt" required/></label><label>{t('ord.to')}<input type="datetime-local" name="endsAt" required/></label></div><label>{t('admin.reason')}<input name="reason" required maxLength={500}/></label><button className="button button-primary" type="submit">{t('admin.createRestriction')}</button></fieldset></form><Result resource={restrictions}>{data => <Table headers={[t('admin.targetCode'), t('ord.from'), t('ord.to'), t('admin.reason')]} empty={t('api.noData')} values={data.map(r => ({ key: r.id, cells: [r.targetCode, date(r.startsAt), date(r.endsAt), r.reason] }))}/>}</Result></Card>}
    {action.error && <p className="form-error" role="alert">{action.error}</p>}
  </div>
}
