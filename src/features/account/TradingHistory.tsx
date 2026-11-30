import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, TickMarkType, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts'
import { Icon } from '@/components/Icon'
import { useI18n } from '@/i18n/I18n'
import { errorText } from '@/services/api'
import { gateway } from '@/services/gateway'
import { historyPath, historyPeriods, normalizeHistory, visibleHistory, type HistoryBar, type HistoryPeriod } from '@/utils/tradingHistory'
import '@/styles/trading-chart.css'

type ChartKind = 'candles' | 'line'
const REFRESH_MS = 60_000
const asTime = (time: number) => time as UTCTimestamp

export default function TradingHistory({ symbol, revision }: { symbol: string; revision: number }) {
  const { t, locale } = useI18n()
  const [period, setPeriod] = useState<HistoryPeriod>(historyPeriods[0])
  const [kind, setKind] = useState<ChartKind>('candles')
  const [reload, setReload] = useState(0)
  const key = symbol + ':' + period.key
  const [result, setResult] = useState<{ key: string; bars: HistoryBar[]; error?: string; fetchedAt?: string }>()
  const [fetching, setFetching] = useState(true)
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') setReload(value => value + 1) }, REFRESH_MS)
    const visible = () => { if (document.visibilityState === 'visible') setReload(value => value + 1) }
    document.addEventListener('visibilitychange', visible)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', visible) }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    setFetching(true)
    gateway.request<unknown>(historyPath(symbol, period, Date.now()), { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ key, bars: visibleHistory(normalizeHistory(data), period.key), fetchedAt: new Date().toISOString() })
    }).catch(error => {
      if (!controller.signal.aborted) setResult(previous => ({ key, bars: previous?.key === key ? previous.bars : [], fetchedAt: previous?.key === key ? previous.fetchedAt : undefined, error: errorText(error) }))
    }).finally(() => { if (!controller.signal.aborted) setFetching(false) })
    return () => controller.abort()
  }, [symbol, period, key, revision, reload])

  const current = result?.key === key ? result : undefined
  const bars = current?.bars ?? []
  const last = bars.at(-1)
  const timestamp = (value: string) => new Date(value).toLocaleString(locale, { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  return <article className="card trading-history" aria-label={t('mkt.historyOf', { symbol })}>
    <div className="trading-heading"><div><span className="section-tag">{t('chart.marketData')}</span><h2>{t('mkt.historyOf', { symbol })}</h2></div><span className="trading-source">Alpaca · IEX <small>USD</small></span></div>
    <div className="trading-toolbar">
      <div className="trading-options" role="group" aria-label={t('ov.periodsAria')}>{historyPeriods.map(option => <button type="button" key={option.key} aria-pressed={option.key === period.key} onClick={() => setPeriod(option)}>{t('mkt.period.' + option.key)}</button>)}</div>
      <div className="trading-options" role="group" aria-label={t('ov.kindsAria')}>{(['candles', 'line'] as const).map(value => <button type="button" key={value} aria-pressed={kind === value} onClick={() => setKind(value)}><Icon name={value === 'candles' ? 'candles' : 'chart'} size={15}/>{t('mkt.kind.' + value)}</button>)}</div>
      <button type="button" className="trading-refresh" disabled={fetching} onClick={() => setReload(value => value + 1)} aria-label={t('chart.refresh')}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3"/></svg><span>{t('chart.refresh')}</span></button>
    </div>
    {!current && <div className="trading-placeholder" role="status">{t('api.loading')}</div>}
    {current?.error && <p className="form-error" role="alert">{t('chart.loadError', { error: current.error })}</p>}
    {current && !bars.length && !current.error && <div className="trading-placeholder" role="status"><Icon name="candles" size={30}/><p>{t('mkt.noHistory')}</p><small>{t('chart.emptyHint')}</small></div>}
    {!!bars.length && <TradingChart key={key} bars={bars} kind={kind} intraday={period.interval !== '1d'}/>}
    <div className="trading-footnote"><p>{last ? t(period.key === '1D' ? 'chart.lastSession' : 'chart.lastBar', { date: timestamp(last.timestamp) }) : t('chart.emptyHint')}</p><span>{t('chart.exchangeTime')}</span></div>
    <p className="trading-disclosure">{t('chart.feedNote')}{current?.fetchedAt && <> · {t('chart.checked', { time: new Date(current.fetchedAt).toLocaleTimeString(locale) })}</>}</p>
  </article>
}

function TradingChart({ bars, kind, intraday }: { bars: HistoryBar[]; kind: ChartKind; intraday: boolean }) {
  const { t, locale, money, number } = useI18n()
  const chartElement = useRef<HTMLDivElement>(null)
  const chart = useRef<IChartApi | null>(null)
  const candles = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const line = useRef<ISeriesApi<'Line'> | null>(null)
  const volume = useRef<ISeriesApi<'Histogram'> | null>(null)
  const barsRef = useRef(bars)
  barsRef.current = bars
  const [focusTime, setFocusTime] = useState<number>()
  const [showAverage, setShowAverage] = useState(false)
  const average = useRef<ISeriesApi<'Line'> | null>(null)
  const initialized = useRef(false)
  const id = useId()
  const focusedIndex = focusTime === undefined ? -1 : bars.findIndex(bar => bar.time === focusTime)
  const index = focusedIndex < 0 ? bars.length - 1 : focusedIndex
  const active = bars[index]
  const formatTime = (time: number, full = false) => new Date(time * 1000).toLocaleString(locale, { timeZone: 'America/New_York', month: 'short', day: 'numeric', ...(full ? { year: 'numeric', hour: '2-digit', minute: '2-digit' } : intraday ? { hour: '2-digit', minute: '2-digit' } : {}) })
  const averageData = useMemo(() => {
    let sum = 0
    return bars.flatMap((bar, position) => {
      sum += bar.close
      if (position >= 20) sum -= bars[position - 20].close
      return position >= 19 ? [{ time: asTime(bar.time), value: sum / 20 }] : []
    })
  }, [bars])

  useEffect(() => {
    if (!chartElement.current) return
    const element = chartElement.current
    const colors = () => {
      const style = getComputedStyle(element)
      const color = (name: string) => style.getPropertyValue(name).trim()
      return { surface: color('--surface'), muted: color('--muted'), border: color('--border'), accent: color('--accent'), up: color('--positive'), down: color('--negative') }
    }
    const palette = colors()
    const api = createChart(element, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: palette.surface }, textColor: palette.muted, fontFamily: 'Inter, sans-serif', fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: palette.border }, horzLines: { color: palette.border } },
      rightPriceScale: { borderColor: palette.border, scaleMargins: { top: .12, bottom: .10 } },
      timeScale: { borderColor: palette.border, timeVisible: intraday, secondsVisible: false, rightOffset: 4, minBarSpacing: 2, tickMarkMaxCharacterLength: 8, tickMarkFormatter: (time: number, type: TickMarkType) => {
        const value = new Date(time * 1000)
        if (intraday && type >= TickMarkType.Time) return value.toLocaleTimeString(locale, { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        return value.toLocaleDateString(locale, { timeZone: 'America/New_York', ...(type === TickMarkType.Year ? { year: 'numeric' } : { month: 'short', day: 'numeric' }) })
      } },
      localization: { locale, timeFormatter: (time: number) => formatTime(time, true) },
      crosshair: { mode: CrosshairMode.Normal },
      handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
    })
    chart.current = api
    candles.current = api.addSeries(CandlestickSeries, { upColor: palette.up, downColor: palette.down, borderVisible: false, wickUpColor: palette.up, wickDownColor: palette.down, visible: kind === 'candles', priceFormat: { type: 'price', precision: 2, minMove: .01 } })
    line.current = api.addSeries(LineSeries, { color: palette.accent, lineWidth: 2, visible: kind === 'line', priceFormat: { type: 'price', precision: 2, minMove: .01 } })
    average.current = api.addSeries(LineSeries, { color: '#6d9fe8', lineWidth: 1, lastValueVisible: false, priceLineVisible: false, visible: false, crosshairMarkerVisible: false })
    volume.current = api.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false }, 1)
    api.panes()[1].setHeight(88)
    api.subscribeCrosshairMove(event => { if (typeof event.time === 'number') setFocusTime(event.time); else if (!event.point) setFocusTime(undefined) })
    const themeObserver = new MutationObserver(() => {
      const next = colors()
      api.applyOptions({ layout: { background: { type: ColorType.Solid, color: next.surface }, textColor: next.muted }, grid: { vertLines: { color: next.border }, horzLines: { color: next.border } }, rightPriceScale: { borderColor: next.border }, timeScale: { borderColor: next.border } })
      candles.current?.applyOptions({ upColor: next.up, downColor: next.down, wickUpColor: next.up, wickDownColor: next.down })
      line.current?.applyOptions({ color: next.accent })
      volume.current?.setData(barsRef.current.filter(bar => bar.volume !== undefined).map(bar => ({ time: asTime(bar.time), value: bar.volume!, color: bar.close >= bar.open ? next.up + '80' : next.down + '80' })))
    })
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    initialized.current = false
    return () => { themeObserver.disconnect(); api.remove(); chart.current = null }
    // Chart is created once per language/time axis; live bars update the existing view below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, intraday])

  useEffect(() => {
    const element = chartElement.current
    if (!element) return
    const style = getComputedStyle(element)
    candles.current?.setData(bars.map(bar => ({ ...bar, time: asTime(bar.time) })))
    line.current?.setData(bars.map(bar => ({ time: asTime(bar.time), value: bar.close })))
    volume.current?.setData(bars.filter(bar => bar.volume !== undefined).map(bar => ({ time: asTime(bar.time), value: bar.volume!, color: style.getPropertyValue(bar.close >= bar.open ? '--positive' : '--negative').trim() + '80' })))
    average.current?.setData(averageData)
    if (!initialized.current) { chart.current?.timeScale().fitContent(); initialized.current = true }
  }, [bars, averageData, locale, intraday])
  useEffect(() => { candles.current?.applyOptions({ visible: kind === 'candles' }); line.current?.applyOptions({ visible: kind === 'line' }) }, [kind, locale, intraday])
  useEffect(() => { average.current?.applyOptions({ visible: showAverage }) }, [showAverage, locale, intraday])

  function zoom(factor: number) {
    const range = chart.current?.timeScale().getVisibleLogicalRange()
    if (!range) return
    const middle = (range.from + range.to) / 2
    const half = Math.max(4, (range.to - range.from) * factor / 2)
    chart.current?.timeScale().setVisibleLogicalRange({ from: middle - half, to: middle + half })
  }
  function inspect(position: number) {
    const bar = bars[position]
    if (!bar) return
    setFocusTime(bar.time)
    const series = kind === 'candles' ? candles.current : line.current
    if (series) chart.current?.setCrosshairPosition(bar.close, asTime(bar.time), series)
    const range = chart.current?.timeScale().getVisibleLogicalRange()
    if (range && (position < range.from || position > range.to)) {
      const width = range.to - range.from
      const from = Math.min(Math.max(-.5, position - width / 2), Math.max(-.5, bars.length + 3 - width))
      chart.current?.timeScale().setVisibleLogicalRange({ from, to: from + width })
    }
  }
  return <>
    <div className="trading-inspector"><time dateTime={active.timestamp}>{formatTime(active.time, true)} ET</time><dl>{[['open', active.open], ['high', active.high], ['low', active.low], ['close', active.close]].map(([key, value]) => <div key={key}><dt>{t('chart.' + key)}</dt><dd>{money(Number(value))}</dd></div>)}<div><dt>{t('chart.volume')}</dt><dd>{active.volume === undefined ? '—' : number(active.volume, 0)}</dd></div></dl></div>
    <div className="trading-chart-actions"><label className="trading-average"><input type="checkbox" checked={showAverage} onChange={event => setShowAverage(event.target.checked)}/><span>{t('chart.sma')}</span></label><div role="group" aria-label={t('chart.zoom')}><button type="button" onClick={() => zoom(.65)} aria-label={t('chart.zoomIn')}>+</button><button type="button" onClick={() => zoom(1.5)} aria-label={t('chart.zoomOut')}>−</button><button type="button" onClick={() => chart.current?.timeScale().fitContent()}>{t('chart.fit')}</button></div></div>
    <div ref={chartElement} className="trading-chart-canvas" role="group" aria-label={t('chart.canvas', { count: bars.length })} aria-describedby={id + '-help'}/>
    <p id={id + '-help'} className="trading-chart-help">{t('chart.help')}</p>
    <label className="trading-inspect-range" htmlFor={id + '-point'}><span>{t('mkt.inspect')}</span><input id={id + '-point'} type="range" min={0} max={bars.length - 1} value={index} onChange={event => inspect(Number(event.target.value))} aria-valuetext={`${formatTime(active.time, true)} ET · ${t('chart.close')} ${money(active.close)}`}/></label>
    <details className="trading-data"><summary>{t('chart.dataTable')}</summary><div className="table-scroll"><table><caption>{t('chart.tableCaption')}</caption><thead><tr><th>{t('table.date')} ET</th>{['open', 'high', 'low', 'close', 'volume'].map(key => <th key={key}>{t('chart.' + key)}</th>)}</tr></thead><tbody>{bars.slice(-60).map(bar => <tr key={bar.time}><th scope="row">{formatTime(bar.time, true)}</th><td>{money(bar.open)}</td><td>{money(bar.high)}</td><td>{money(bar.low)}</td><td>{money(bar.close)}</td><td>{bar.volume === undefined ? '—' : number(bar.volume, 0)}</td></tr>)}</tbody></table></div></details>
  </>
}
