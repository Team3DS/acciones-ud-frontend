import { lazy, Suspense, useEffect, useState } from 'react'
import { Icon } from '@/components/Icon'
import { useResource } from '@/hooks/useResource'
import { useQuotes } from '@/hooks/useQuotes'
import { useFavorites } from '@/hooks/useFavorites'
import { useI18n } from '@/i18n/I18n'
import { errorText } from '@/services/api'
import { gateway } from '@/services/gateway'
import { Card, Pager, Result, rows, Table, useFormat, type Listing } from './Resources'
import type { OrderDraft } from './Orders'
const TradingHistory = lazy(() => import('./TradingHistory'))

interface MarketInfo { code: string; name?: string; timeZone?: string; currency?: string; tradingHours?: { open: string; close: string } }
interface Instrument { id?: number; symbol: string; companyName?: string; name?: string; market?: MarketInfo; sector?: { code: string; name: string } }
export function useCatalog(query: string | null, revision: number) {
  const [result, setResult] = useState<{ query: string; revision: number; data?: Instrument[]; error?: string }>()
  useEffect(() => {
    if (query == null) return
    const controller = new AbortController()
    void (async () => {
      try {
        const instruments: Instrument[] = []
        for (let page = 0; ; page++) {
          const data = await gateway.request<Listing<Instrument>>('/instruments?' + query + '&size=100&page=' + page, { signal: controller.signal })
          const list = rows(data); instruments.push(...list)
          if (Array.isArray(data) || data.last || list.length < 100 || (data.totalPages != null && page + 1 >= data.totalPages)) break
        }
        if (!controller.signal.aborted) setResult({ query, revision, data: instruments })
      } catch (error) { if (!controller.signal.aborted) setResult({ query, revision, error: errorText(error) }) }
    })()
    return () => controller.abort()
  }, [query, revision])
  return query == null || result?.query !== query || result.revision !== revision ? { loading: query != null } : { loading: false, data: result.data, error: result.error }
}
const heatFilters = ['all', 'up', 'down'] as const
/** Traduce un valor del backend si hay texto para él; si no, lo muestra tal cual. */
export const known = (t: (key: string) => string, key: string, fallback: string) => { const text = t(key); return text === key ? fallback : text }

/** Estado del mercado de M4 (`EstadoMercado`): CERRADO, PRE_MARKET, ABIERTO o AFTER_HOURS. */
export function MarketStatus({ revision }: { revision: number }) {
  const { t } = useI18n()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const update = () => { if (document.visibilityState === 'visible') setTick(value => value + 1) }
    const timer = window.setInterval(update, 60_000)
    document.addEventListener('visibilitychange', update)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update) }
  }, [])
  const markets = useResource<MarketInfo[]>('/markets', revision)
  return <Card title={t('mkt.status')}><Result resource={markets}>{list => <div className="market-sessions">{list.map(market => <MarketSession key={market.code} market={market} revision={revision + tick}/>)}</div>}</Result></Card>
}
function MarketSession({ market, revision }: { market: MarketInfo; revision: number }) {
  const { t, locale } = useI18n()
  const session = useResource<{ market: string; openAt: string; closeAt: string }>('/market/session?' + new URLSearchParams({ market: market.code }), revision)
  return <div className="market-session"><strong>{market.code}</strong><Result resource={session}>{data => {
    const open = Date.parse(data.openAt) <= Date.now() && Date.now() < Date.parse(data.closeAt)
    const next = new Date(open ? data.closeAt : data.openAt)
    const format = (zone: string) => new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: 'long', hour: 'numeric', minute: '2-digit' }).format(next)
    return <><span className={'market-state market-state-' + (open ? 'abierto' : 'cerrado')}>{t(open ? 'mkt.state.ABIERTO' : 'mkt.state.CERRADO')}</span><p className="market-next">{t(open ? 'ux.marketCloses' : 'ux.marketOpens')}</p><dl className="market-timezones"><div><dt>{t('ux.colombia')}</dt><dd><time dateTime={next.toISOString()}>{format('America/Bogota')}</time></dd></div><div><dt>{t('ux.newYork')}</dt><dd><time dateTime={next.toISOString()}>{format('America/New_York')}</time></dd></div></dl></>
  }}</Result></div>
}

export function Market({ userId, revision, favoritesOnly = false, overview = false, trade, subscribe }: { userId: number; revision: number; favoritesOnly?: boolean; overview?: boolean; trade: (draft: OrderDraft) => void; subscribe: () => void }) {
  const { t } = useI18n()
  const { amount, percent, date } = useFormat()
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [marketFilter, setMarketFilter] = useState('')
  const [sectorFilter, setSectorFilter] = useState('')
  const [sort, setSort] = useState('symbol')
  const [direction, setDirection] = useState('asc')
  const [selected, setSelected] = useState('')
  const [paused, setPaused] = useState(false)
  const [filter, setFilter] = useState<typeof heatFilters[number]>('all')
  const { favorites, toggle, mode: favoritesMode, error: favoritesError } = useFavorites(userId, revision)
  const [term, setTerm] = useState('')
  useEffect(() => { const timer = setTimeout(() => setTerm(search.trim()), 300); return () => clearTimeout(timer) }, [search])
  // M3 busca con `query` por coincidencia parcial en el símbolo o el nombre de la empresa; `symbol` exige el símbolo exacto.
  const params = new URLSearchParams({ enabled: 'true' })
  if (term) params.set('query', term)
  if (marketFilter) params.set('market', marketFilter)
  if (sectorFilter) params.set('sector', sectorFilter)
  const catalog = useCatalog(favoritesOnly ? null : params.toString(), revision)
  const markets = useResource<MarketInfo[]>(overview || favoritesOnly ? null : '/markets', revision)
  const sectors = useResource<{ code: string; name: string }[]>(overview || favoritesOnly ? null : '/instruments/sectors', revision)
  const interests = useResource<{ markets: string[]; sectors: string[] }>(overview ? '/profile/preferences' : null, revision)
  const matches = (item: Instrument) => !term || [item.symbol, item.companyName, item.name].some(value => value?.toUpperCase().includes(term.toUpperCase()))
  const catalogRows: Instrument[] = favoritesOnly ? favorites.filter(matches) : catalog.data ?? []
  const candidates = catalogRows.filter(i => !overview || ((!interests.data?.markets.length || interests.data.markets.includes(i.market?.code ?? '')) && (!interests.data?.sectors.length || interests.data.sectors.includes(i.sector?.code ?? ''))))
  const symbols = candidates.map(i => i.symbol).join(',')
  const { bySymbol, error: quotesError, live } = useQuotes(symbols, revision)
  const list = candidates.slice().sort((a, b) => {
    if (sort === 'symbol') return a.symbol.localeCompare(b.symbol) * (direction === 'asc' ? 1 : -1)
    const av = bySymbol.get(a.symbol)?.[sort as 'price' | 'changePct' | 'volume'], bv = bySymbol.get(b.symbol)?.[sort as 'price' | 'changePct' | 'volume']
    if (av == null) return bv == null ? a.symbol.localeCompare(b.symbol) : 1
    if (bv == null) return -1
    return (av - bv) * (direction === 'asc' ? 1 : -1) || a.symbol.localeCompare(b.symbol)
  })
  const current = list.some(i => i.symbol === selected) ? selected : list[0]?.symbol
  const activeInstrument = useResource<Instrument>(current && !overview ? '/instruments/' + encodeURIComponent(current) : null, revision)
  const liveNote = symbols && <p className="quote-source" role="status">{live ? t('mkt.live') : t('mkt.polling')}</p>

  if (overview) {
    const latest = list.flatMap(i => bySymbol.get(i.symbol) ?? [])
    const heat = latest.filter(q => q.changePct != null && (filter === 'all' || (filter === 'up' ? q.changePct > 0 : q.changePct < 0)))
    return <div className="basic-screen" data-motion-paused={paused}>
      {!!latest.length && <div className="market-ticker"><span className="ticker-label">{t('mkt.ticker')}</span><div className="ticker-window"><div className="ticker-track" style={{ animationPlayState: paused ? 'paused' : undefined }}>
        {[0, 1].map(copy => <div className="ticker-copy" key={copy} aria-hidden={copy === 1}>{latest.map(q => <button type="button" key={q.symbol} tabIndex={copy ? -1 : 0} onClick={() => setSelected(q.symbol)}><b>{q.symbol}</b> {amount(q.price)}</button>)}</div>)}
      </div></div><button type="button" className="ticker-pause" aria-label={paused ? t('mkt.resume') : t('mkt.pause')} onClick={() => setPaused(!paused)}><Icon name={paused ? 'play' : 'pause'} size={15}/></button></div>}
      <Card title={t('mkt.pulse')}><Result resource={catalog}>{() => list.length ? <>
        <div className="market-symbols">{list.slice(0, 8).map(i => <button type="button" key={i.symbol} aria-pressed={i.symbol === current} onClick={() => setSelected(i.symbol)}>{i.symbol}</button>)}</div>
        {current && <div className="market-chart-footer"><strong>{current} · {amount(bySymbol.get(current)?.price)}</strong><div><button type="button" className="market-buy" onClick={() => trade({ symbol: current, side: 'BUY' })}>{t('mkt.buy')}</button><button type="button" className="market-sell" onClick={() => trade({ symbol: current, side: 'SELL' })}>{t('mkt.sell')}</button></div></div>}
      </> : <p>{t('mkt.emptyCatalog')}</p>}</Result>{quotesError && <p className="form-error" role="alert">{quotesError}</p>}{liveNote}</Card>
      {current && <Suspense fallback={<p role="status">{t('api.loading')}</p>}><TradingHistory key={current} symbol={current} revision={revision}/></Suspense>}
      {!!latest.length && <Card title={t('mkt.heatmap')}><div className="heat-filters">{heatFilters.map(f => <button type="button" key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}>{t('mkt.heat.' + f)}</button>)}</div>
        <div className="heatmap-grid">{heat.map(q => <button type="button" key={q.symbol} className={'heatmap-tile ' + (Number(q.changePct) >= 0 ? 'is-up' : 'is-down')} onClick={() => setSelected(q.symbol)}><b>{q.symbol}</b><span>{percent(q.changePct)}</span></button>)}</div>
        {!heat.length && <p>{t('mkt.noHeat')}</p>}</Card>}
    </div>
  }

  if (favoritesOnly && favoritesMode === 'premium-required') return <Card title={t('mkt.myFavorites')}><p className="card-note">{t('premium.required')}</p><button type="button" className="button button-primary" onClick={subscribe}>{t('premium.viewPlans')}</button></Card>

  function table() {
    return <Table headers={[t('mkt.col.symbol'), t('mkt.col.company'), t('ord.marketFilter'), t('mkt.sector'), t('mkt.col.price'), t('mkt.col.change'), t('mkt.volume'), t('mkt.col.favorite'), t('mkt.col.trade')]} empty={favoritesOnly ? t('mkt.noFavorites') : t('mkt.noInstruments')} values={list.slice(page * 20, (page + 1) * 20).map(i => {
      const q = bySymbol.get(i.symbol)
      const favorite = favorites.some(f => f.symbol === i.symbol)
      return { key: i.symbol, cells: [<button type="button" className="text-link" onClick={() => setSelected(i.symbol)}>{i.symbol}</button>, i.companyName || i.name, i.market?.code, i.sector?.name, amount(q?.price), percent(q?.changePct), q?.volume?.toLocaleString() ?? '—',
        <button type="button" className={'icon-button ' + (favorite ? 'is-favorite' : '')} disabled={favoritesMode === 'loading' || favoritesMode === 'unavailable'} aria-label={t('mkt.favoriteOf', { symbol: i.symbol })} aria-pressed={favorite} onClick={() => favoritesMode === 'premium-required' ? subscribe() : toggle(i)}><Icon name="star" size={17}/></button>,
        <button type="button" className="small-button" onClick={() => trade({ symbol: i.symbol, side: 'BUY' })}>{t('mkt.col.trade')}</button>] }
    })}/>
  }
  return <div className="basic-screen"><Card title={favoritesOnly ? t('mkt.myFavorites') : t('mkt.catalog')}>
    <div className="order-filters"><label>{t('mkt.search')}<input type="search" value={search} placeholder={t('mkt.searchHint')} onChange={e => { setSearch(e.target.value); setSelected(''); setPage(0) }}/></label>{!favoritesOnly && <><label>{t('ord.marketFilter')}<select value={marketFilter} onChange={e => { setMarketFilter(e.target.value); setPage(0) }}><option value="">{t('ord.allMarkets')}</option>{markets.data?.map(m => <option key={m.code}>{m.code}</option>)}</select></label><label>{t('mkt.sector')}<select value={sectorFilter} onChange={e => { setSectorFilter(e.target.value); setPage(0) }}><option value="">{t('business.allSectors')}</option>{sectors.data?.map(s => <option key={s.code} value={s.code}>{s.name}</option>)}</select></label></>}<label>{t('mkt.sort')}<select value={sort} onChange={e => { setSort(e.target.value); setPage(0) }}>{['symbol', 'price', 'changePct', 'volume'].map(value => <option key={value} value={value}>{t('mkt.sort.' + value)}</option>)}</select></label><label>{t('mkt.direction')}<select value={direction} onChange={e => { setDirection(e.target.value); setPage(0) }}><option value="asc">{t('mkt.ascending')}</option><option value="desc">{t('mkt.descending')}</option></select></label></div>
    {quotesError && <p className="form-error" role="alert">{t('mkt.quotesError', { error: quotesError })}</p>}
    {favoritesOnly && favoritesMode === 'server' && <p className="card-note">{t('fav.synced')}</p>}
    {favoritesError && <p className="form-error" role="alert">{t('fav.error', { error: favoritesError })}</p>}
    {favoritesOnly ? table() : <Result resource={catalog}>{() => table()}</Result>}
    {list.length > 20 && <Pager data={{ content: list.slice(page * 20, (page + 1) * 20), totalPages: Math.ceil(list.length / 20) }} page={page} change={setPage}/>}
    {liveNote}
  </Card>{current && <Card title={t('mkt.details', { symbol: current })}><Result resource={activeInstrument}>{instrument => {
    const quote = bySymbol.get(current)
    return <><h3>{instrument.companyName ?? instrument.name ?? current}</h3><dl className="preview-breakdown instrument-metrics"><div><dt>{t('ord.marketFilter')}</dt><dd>{instrument.market?.code ?? '—'}</dd></div><div><dt>{t('mkt.sector')}</dt><dd>{instrument.sector?.name ?? '—'}</dd></div><div><dt>{t('mkt.currency')}</dt><dd>{instrument.market?.currency ?? 'USD'}</dd></div>{[[t('mkt.col.price'), amount(quote?.price)], ['Bid', amount(quote?.bid)], ['Ask', amount(quote?.ask)], ['Spread', quote?.bid != null && quote.ask != null ? amount(quote.ask - quote.bid) : '—'], [t('mkt.col.change'), percent(quote?.changePct)], [t('mkt.volume'), quote?.volume?.toLocaleString() ?? '—'], [t('mkt.marketCap'), quote?.marketCap != null ? amount(quote.marketCap) : t('mkt.unavailable')]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><p className="card-note">{t('mkt.source')}: {quote?.source ?? t('mkt.unavailable')} · {quote?.timestamp ? date(quote.timestamp) : '—'}</p></>
  }}</Result></Card>}{current && <Suspense fallback={<p role="status">{t('api.loading')}</p>}><TradingHistory key={current} symbol={current} revision={revision}/></Suspense>}</div>
}
