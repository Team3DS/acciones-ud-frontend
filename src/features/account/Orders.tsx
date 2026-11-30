import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useResource } from '@/hooks/useResource'
import { gateway } from '@/services/gateway'
import { useI18n } from '@/i18n/I18n'
import { Card, Result, rows, Table, useAction, useFormat, type Listing } from './Resources'
import { ApiError, errorText } from '@/services/api'
import { useOrderPreview } from '@/hooks/useOrderPreview'
import { executedAmounts, quoteAge, type OrderCosts, type OrderPreview } from '@/utils/orderPreview'
import { known, useCatalog } from './Market'
import {
  filterOrders, isCancelable, needsQueueConfirmation, needsThreshold, ORDER_STATUSES, ORDER_TYPES, orderError,
  orderRequest, sideOf, type OrderDetail, type OrderType, type Side, type TimeInForce,
} from '@/utils/orders'

export type Order = OrderDetail
export interface OrderDraft { symbol: string; side: Side; protection?: boolean }
/** EjecucionOrden de M5 (GET /orders/{id}/fills). */
interface Fill { id: string; cantidad: number; precioEjecucion: number; comision?: number; ejecutadaEn: string }
interface Instrument { id?: number; symbol: string; market?: { code: string } }
interface OrderAuthorization { body: ReturnType<typeof orderRequest>; key: string; challengeId: string; expiresAt: string; intent: string; preview: OrderPreview }

/** Busca el id del instrumento en M3 para enviarlo como accionId; si no aparece, M5 usa su valor por defecto. */
async function instrumentId(symbol: string): Promise<number | undefined> {
  try {
    const data = await gateway.request<{ content?: Instrument[] } | Instrument[]>('/instruments?' + new URLSearchParams({ query: symbol, size: '10' }))
    const list = Array.isArray(data) ? data : data?.content ?? []
    return list.find(i => i.symbol?.toUpperCase() === symbol)?.id
  } catch { return undefined }
}

export function OrderForm({ draft, done }: { draft: OrderDraft; done: (order?: Order) => void }) {
  const { t, locale } = useI18n()
  const { amount } = useFormat()
  const action = useAction()
  const types: OrderType[] = draft.protection ? ['STOP_LOSS', 'TAKE_PROFIT'] : ORDER_TYPES
  const [type, setType] = useState<OrderType>(types[0])
  const [side, setSide] = useState<Side>(draft.protection ? 'SELL' : draft.side)
  const [symbol, setSymbol] = useState(draft.symbol.trim().toUpperCase())
  const [quantity, setQuantity] = useState('1')
  const [threshold, setThreshold] = useState('')
  const [timeInForce, setTimeInForce] = useState<TimeInForce>('DIA')
  const [invalid, setInvalid] = useState('')
  const [authorization, setAuthorization] = useState<OrderAuthorization>()
  const [authorizationCode, setAuthorizationCode] = useState('')
  const [lookupSymbol, setLookupSymbol] = useState(symbol)
  const catalog = useCatalog('enabled=true', 0)
  const explicitType = useRef(false)
  const orderKey = useRef(crypto.randomUUID())
  const submittedPreview = useRef<OrderPreview | undefined>(undefined)
  useEffect(() => { const timer = setTimeout(() => setLookupSymbol(symbol), 300); return () => clearTimeout(timer) }, [symbol])
  const preferences = useResource<{ defaultOrderType: OrderType }>('/profile/preferences')
  useEffect(() => { if (!draft.protection && !explicitType.current && preferences.data?.defaultOrderType && types.includes(preferences.data.defaultOrderType)) setType(preferences.data.defaultOrderType) }, [preferences.data?.defaultOrderType])
  const validSymbol = /^[A-Z][A-Z0-9.]{0,9}$/.test(lookupSymbol)
  const instrument = useResource<Instrument>(validSymbol ? '/instruments/' + encodeURIComponent(lookupSymbol) : null)
  const input = { symbol, side, type, quantity: Number(quantity), threshold: Number(threshold), timeInForce }
  const semanticIntent = JSON.stringify(input)
  const preview = useOrderPreview(input, !authorization)
  const displayed = authorization?.preview ?? (action.busy ? submittedPreview.current : preview.data)
  const rateText = displayed ? new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(displayed.commissionRate * 100) : ''
  const referenceText = displayed ? new Intl.NumberFormat(locale, { style: 'currency', currency: displayed.currency, currencyDisplay: 'code', minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(displayed.referencePrice) : ''
  useEffect(() => {
    if (authorization && authorization.intent !== semanticIntent) {
      setAuthorization(undefined); setAuthorizationCode(''); orderKey.current = crypto.randomUUID()
      setInvalid(t('orderPreview.reviewChanged'))
    }
  }, [semanticIntent, authorization])

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (authorization) {
      if (!/^[0-9]{6}$/.test(authorizationCode)) { setInvalid(t('acc.reset.codeInvalid')); return }
      setInvalid('')
      void action.run(async () => {
        const created = await gateway.request<Order>('/orders', { method: 'POST', key: authorization.key, body: { ...authorization.body, authorizationChallengeId: authorization.challengeId, authorizationCode } })
        done(created)
      })
      return
    }
    const fields = new FormData(e.currentTarget)
    const requestInput = {
      symbol: String(fields.get('symbol') ?? '').trim().toUpperCase(), side, type,
      quantity: Number(quantity), threshold: Number(threshold), referencePrice: preview.data?.referencePrice, timeInForce,
    }
    const problem = orderError(requestInput)
    setInvalid(problem ? t(problem) : '')
    if (problem) return
    const reviewed = preview.data
    if (!reviewed || preview.error) { setInvalid(t('ord.estimateUnavailable')); return }
    submittedPreview.current = reviewed
    void action.run(async () => {
      const knownInstrument = lookupSymbol === symbol && instrument.data?.symbol === symbol ? instrument.data.id : undefined
      const body = orderRequest({ ...requestInput, instrumentId: knownInstrument ?? await instrumentId(requestInput.symbol) })
      try {
        const created = await gateway.request<Order>('/orders', { method: 'POST', body, key: orderKey.current })
        done(created)
      } catch (error) {
        if (error instanceof ApiError && error.status === 428 && error.details?.code === 'ORDER_AUTH_REQUIRED' && typeof error.details.challengeId === 'string' && typeof error.details.expiresAt === 'string') {
          setAuthorization({ body, key: orderKey.current, challengeId: error.details.challengeId, expiresAt: error.details.expiresAt, intent: semanticIntent, preview: reviewed })
          setAuthorizationCode('')
          return
        }
        throw error
      }
    })
  }

  return <form className="trade-form" onSubmit={submit} onChange={() => { if (!authorization) orderKey.current = crypto.randomUUID(); setInvalid('') }} noValidate>
    <fieldset disabled={action.busy || !!authorization} className="api-fields">
      <label htmlFor="order-symbol">{t('ord.symbol')}<select id="order-symbol" name="symbol" required value={symbol} onChange={e => setSymbol(e.target.value)} disabled={catalog.loading}>
        <option value="">{t(catalog.loading ? 'api.loading' : 'ux.selectAsset')}</option>
        {symbol && !catalog.data?.some(item => item.symbol === symbol) && <option value={symbol}>{symbol}</option>}
        {catalog.data?.map(item => <option key={item.symbol} value={item.symbol}>{item.symbol} · {item.companyName ?? item.name ?? item.symbol}</option>)}
      </select></label>
      {catalog.error && <p className="form-error" role="alert">{catalog.error}</p>}
      <div className="field-row">
        <label>{t('ord.side')}<select value={side} disabled={draft.protection} onChange={e => setSide(e.target.value as Side)}>
          <option value="BUY">{t('ord.side.BUY')}</option><option value="SELL">{t('ord.side.SELL')}</option></select></label>
        <label>{t('ord.quantity')}<input type="number" name="qty" min="1" step="1" required value={quantity} onChange={e => setQuantity(e.target.value)}/></label>
      </div>
      <label>{t('ord.type')}<select value={type} onChange={e => { explicitType.current = true; setType(e.target.value as OrderType) }}>
        {types.map(value => <option key={value} value={value}>{t('ord.type.' + value)}</option>)}</select></label>
      <small className="field-hint">{t('ord.typeHint.' + type)}</small>
      {needsThreshold(type) && <label>{t(type === 'LIMIT' ? 'ord.limitPrice' : 'ord.stopPrice')}<input name="threshold" type="number" min="0.0001" step="0.0001" required value={threshold} onChange={e => setThreshold(e.target.value)}/></label>}
      <label>{t('ord.timeInForce')}<select name="timeInForce" value={timeInForce} onChange={event => setTimeInForce(event.target.value as TimeInForce)}>
        <option value="DIA">{t('ord.tif.DIA')}</option><option value="HASTA_CANCELACION">{t('ord.tif.HASTA_CANCELACION')}</option></select></label>
      <section className="order-preview" aria-label={t('orderPreview.title')} aria-busy={preview.loading && !authorization}>
        {displayed && <><div className="order-reference"><div><span>{t(authorization ? 'orderPreview.reviewSnapshot' : 'orderPreview.reference')}</span><strong>{referenceText}</strong></div><small>{displayed.quoteSource} · {new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'America/Bogota', timeZoneName: 'short' }).format(new Date(displayed.quoteTimestamp))}</small></div>
          {!authorization && preview.receivedAt && <p className="order-preview-freshness">{t('orderPreview.age', { seconds: quoteAge(displayed, preview.receivedAt, preview.now) })}{preview.loading ? ' · ' + t('orderPreview.updating') : ''}</p>}
          {(displayed.quoteStale || !displayed.marketOpen) && <p className="card-note order-quote-note">{t(displayed.marketOpen ? 'orderPreview.olderQuote' : 'orderPreview.marketClosed')}</p>}
          <p className="order-preview-disclaimer">{t(displayed.priceBasis === 'LIMIT' ? 'orderPreview.limitBasis' : type === 'MARKET' ? 'orderPreview.marketBasis' : 'orderPreview.triggerBasis')}</p>
          <dl className="preview-breakdown order-preview-amounts"><div><dt>{t('orderPreview.gross')}</dt><dd>{amount(displayed.gross, displayed.currency)}</dd></div><div><dt>{t('orderPreview.commission', { rate: rateText })}</dt><dd>{amount(displayed.commission, displayed.currency)}</dd></div><div><dt>{t(side === 'BUY' ? 'orderPreview.totalDebit' : 'orderPreview.totalCredit')}</dt><dd>{amount(displayed.total, displayed.currency)}</dd></div></dl>
        </>}
        {!displayed && <p className="card-note" role="status">{t(preview.loading ? 'orderPreview.updating' : 'ord.estimateUnavailable')}</p>}
        {preview.error && !authorization && <p className="form-error" role="alert">{preview.error}</p>}
      </section>
    </fieldset>
    {authorization && <div className="order-authorization"><p className="card-note">{t('ord.authorizationHelp', { date: new Date(authorization.expiresAt).toLocaleTimeString() })}</p><label>{t('acc.code')}<input className="code-input" value={authorizationCode} onChange={e => setAuthorizationCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus disabled={action.busy}/></label><button type="button" className="small-button" disabled={action.busy} onClick={() => { setAuthorization(undefined); setAuthorizationCode(''); setInvalid('') }}>{t('ord.authorizationRestart')}</button></div>}
    {(invalid || action.error) && <p className="form-error" role="alert">{invalid || action.error}</p>}
    <button type="submit" disabled={action.busy || (!authorization && (!preview.data || !!preview.error))} className="button button-primary full">{action.busy ? t('api.sending') : t(authorization ? 'ord.authorize' : 'ord.submit')}</button>
  </form>
}

export function Orders({ revision, refresh, notify }: { revision: number; refresh: () => void; notify: (s: string) => void }) {
  const { t, locale } = useI18n()
  const { amount, date } = useFormat()
  const [symbol, setSymbol] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [marketFilter, setMarketFilter] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [marketCatalog, setMarketCatalog] = useState<{ market: string; symbols?: Set<string>; error?: string }>()
  const [selected, setSelected] = useState<string>()
  const action = useAction()
  // Un único GET del listado; escribir en la búsqueda filtra sin esperar coincidencia exacta ni hacer peticiones por letra.
  const orders = useResource<Order[]>('/orders', revision)
  const markets = useResource<{ code: string; name?: string }[]>('/markets', revision)
  useEffect(() => {
    if (!marketFilter) return
    const controller = new AbortController()
    async function loadMarket() {
      const symbols = new Set<string>()
      try {
        for (let page = 0; ; page++) {
          const params = new URLSearchParams({ market: marketFilter, size: '100', page: String(page) })
          const data = await gateway.request<Listing<Instrument>>('/instruments?' + params, { signal: controller.signal })
          const list = rows(data)
          list.forEach(item => symbols.add(item.symbol.toUpperCase()))
          if (Array.isArray(data) || data.last || list.length < 100 || (data.totalPages != null && page + 1 >= data.totalPages)) break
        }
        if (!controller.signal.aborted) setMarketCatalog({ market: marketFilter, symbols })
      } catch (error) {
        if (!controller.signal.aborted) setMarketCatalog({ market: marketFilter, error: errorText(error) })
      }
    }
    void loadMarket()
    return () => controller.abort()
  }, [marketFilter, revision])
  const detail = useResource<Order>(selected == null ? null : '/orders/' + selected, revision)
  const fills = useResource<Fill[]>(selected == null ? null : '/orders/' + selected + '/fills', revision)
  const timeline = useResource<{ id: string; state: string; actorType: string; cause?: string; occurredAt: string }[]>(selected == null ? null : '/orders/' + selected + '/timeline', revision)
  const costs = useResource<OrderCosts>(selected == null ? null : '/orders/' + selected + '/costs', revision)
  const statusText = (value: string) => known(t, 'ord.status.' + value, value)
  const sideText = (value: string) => t('ord.side.' + sideOf(value))

  function cancel(id: string) {
    void action.run(async () => {
      await gateway.request(`/orders/${id}/cancel?` + new URLSearchParams({ motivo: t('ord.cancelReason') }), { method: 'POST' })
      refresh(); notify(t('ord.cancelled'))
    })
  }
  function confirmQueue(id: string) {
    void action.run(async () => {
      await gateway.request(`/orders/${id}/confirm-queue`, { method: 'POST' })
      refresh(); notify(t('ord.queueConfirmed'))
    })
  }
  function actions(order: Order) {
    const buttons = []
    if (needsQueueConfirmation(order)) buttons.push(<button key="q" type="button" className="small-button" disabled={action.busy} onClick={() => confirmQueue(order.id)}>{t('ord.confirmQueue')}</button>)
    if (isCancelable(order)) buttons.push(<button key="c" type="button" className="small-button" disabled={action.busy} onClick={() => cancel(order.id)}>{t('ord.cancel')}</button>)
    return buttons.length ? <div className="table-actions">{buttons}</div> : '—'
  }

  return <div className="basic-screen"><Card title={t('ws.nav.orders')}>
    <div className="order-filters">
      <label>{t('ord.search')}<input type="search" value={symbol} placeholder={t('ord.searchHint')} onChange={e => setSymbol(e.target.value)}/></label>
      <label>{t('ord.statusFilter')}<select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
        <option value="">{t('ord.allStatuses')}</option>{ORDER_STATUSES.map(s => <option key={s} value={s}>{statusText(s)}</option>)}</select></label>
      <label>{t('ord.marketFilter')}<select value={marketFilter} onChange={e => setMarketFilter(e.target.value)}>
        <option value="">{t('ord.allMarkets')}</option>{(markets.data ?? []).map(m => <option key={m.code} value={m.code}>{m.code}</option>)}</select></label>
      <label>{t('ord.from')}<input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)}/></label>
      <label>{t('ord.to')}<input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)}/></label>
    </div>
    {(symbol || statusFilter || marketFilter || from || to) && <button type="button" className="small-button order-clear" onClick={() => { setSymbol(''); setStatusFilter(''); setMarketFilter(''); setFrom(''); setTo('') }}>{t('ord.clearFilters')}</button>}
    {from && to && from > to && <p className="form-error" role="alert">{t('error.dateOrder')}</p>}
    {markets.error && <p className="form-error" role="alert">{markets.error}</p>}
    {marketFilter && marketCatalog?.market === marketFilter && marketCatalog.error && <p className="form-error" role="alert">{marketCatalog.error}</p>}
    <Result resource={orders}>{data => {
      if (marketFilter && (marketCatalog?.market !== marketFilter || !marketCatalog.symbols)) return marketCatalog?.market === marketFilter && marketCatalog.error ? null : <p role="status">{t('api.loading')}</p>
      const list = filterOrders(Array.isArray(data) ? data : [], { query: symbol, status: statusFilter, from, to, marketSymbols: marketFilter ? marketCatalog?.symbols : undefined })
      return <><p className="card-note" role="status">{t('ord.results', { count: list.length })}</p><Table headers={[t('mkt.col.symbol'), t('ord.side'), t('ord.type'), t('ord.quantity'), t('ord.col.status'), t('ord.col.date'), t('ord.col.detail'), t('ord.col.actions')]} empty={t('ord.empty')} values={list.map(order => ({
        key: order.id, cells: [order.symbol, sideText(order.side), t('ord.type.' + order.type), `${order.executedQuantity ?? 0}/${order.quantity}`,
          statusText(order.status), date(order.createdAt),
          <button type="button" className="small-button" aria-pressed={selected === order.id} onClick={() => setSelected(order.id)}>{t('ord.view')}</button>,
          actions(order)],
      }))}/></>
    }}</Result>
    {action.error && <p role="alert" className="form-error">{action.error}</p>}
  </Card>
  {selected != null && <Card title={t('orderPreview.detailTitle')}><p className="order-public-id">{selected}</p>
    <Result resource={detail}>{order => <>
      {needsQueueConfirmation(order) && <p className="card-note" role="status">{t('ord.queueHint')}</p>}
      <dl className="preview-breakdown">
        <div><dt>{t('ord.col.status')}</dt><dd>{statusText(order.status)}</dd></div>
        <div><dt>{t('ord.operation')}</dt><dd>{sideText(order.side)} · {order.symbol} · {t('ord.type.' + order.type)}</dd></div>
        <div><dt>{t('ord.executed')}</dt><dd>{t('ord.executedOf', { done: order.executedQuantity ?? 0, total: order.quantity, left: order.remainingQuantity ?? order.quantity })}</dd></div>
        {order.limitPrice != null && <div><dt>{t('ord.limitPrice')}</dt><dd>{amount(order.limitPrice)}</dd></div>}
        {order.stopPrice != null && <div><dt>{t('ord.stopPrice')}</dt><dd>{amount(order.stopPrice)}</dd></div>}
        {order.timeInForce && <div><dt>{t('ord.timeInForce')}</dt><dd>{known(t, 'ord.tif.' + order.timeInForce, order.timeInForce)}</dd></div>}
      </dl>
    </>}</Result>
    <h3 className="card-subtitle">{t('ord.fills')}</h3>
    <Result resource={fills}>{data => <Table headers={[t('ord.col.date'), t('ord.quantity'), t('ord.col.price'), t('ord.col.commission')]} empty={t('ord.noFills')}
      values={(Array.isArray(data) ? data : []).map(f => ({ key: f.id, cells: [date(f.ejecutadaEn), f.cantidad, amount(f.precioEjecucion), amount(f.comision)] }))}/>}</Result>
    <h3 className="card-subtitle">{t('ord.costs')}</h3><Result resource={costs}>{data => {
      const money = executedAmounts(data)
      const remaining = Math.max(0, data.requestedQuantity - data.executedQuantity)
      const finishedWithoutFills = !money && ['CANCELADA', 'RECHAZADA', 'EXPIRADA', 'FALLIDA'].includes(detail.data?.status ?? '')
      return <><p className="card-note" role="status">{t(!money ? finishedWithoutFills ? 'orderPreview.notExecuted' : 'orderPreview.pendingExecution' : remaining > 0 ? 'orderPreview.partialExecution' : 'orderPreview.executedSummary', { done: data.executedQuantity, left: remaining })}</p><dl className="preview-breakdown order-costs"><div><dt>{t('ord.executedGross')}</dt><dd>{amount(money?.gross, data.currency)}</dd></div><div><dt>{t('ord.executedCommission')}</dt><dd>{amount(money?.commission, data.currency)}</dd></div><div><dt>{t('ord.executedTotal')}</dt><dd>{amount(money?.total, data.currency)}</dd></div></dl><p className="card-note">{t('orderPreview.originalRate', { rate: new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 4 }).format(data.rate) })}</p></>
    }}</Result>
    <h3 className="card-subtitle">{t('ord.timeline')}</h3><Result resource={timeline}>{data => <ol className="order-timeline">{data.map(event => <li key={event.id}><strong>{statusText(event.state)}</strong><time dateTime={event.occurredAt}>{date(event.occurredAt)}</time><p>{[event.actorType, event.cause].filter(Boolean).join(' · ')}</p></li>)}</ol>}</Result>
  </Card>}</div>
}
