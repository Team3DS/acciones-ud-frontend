export interface HistoryBar {
  timestamp: string
  open: number
  high: number
  low: number
  close: number
  volume?: number
  time: number
}

export const historyPeriods = [
  { key: '1D', days: 10, interval: '5m' },
  { key: '1W', days: 7, interval: '15m' },
  { key: '1M', days: 30, interval: '1h' },
  { key: '3M', days: 90, interval: '1d' },
  { key: '1Y', days: 365, interval: '1d' },
] as const
export type HistoryPeriod = typeof historyPeriods[number]

const finite = (value: unknown): number | undefined => {
  if (value == null || value === '' || (typeof value !== 'number' && typeof value !== 'string')) return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}
const newYorkDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })

/** Keep real OHLC only; sorted and unique seconds are required by the chart. */
export function normalizeHistory(input: unknown): HistoryBar[] {
  const list = Array.isArray(input) ? input : input && typeof input === 'object' && 'content' in input && Array.isArray(input.content) ? input.content : []
  const unique = new Map<number, HistoryBar>()
  for (const item of list) {
    if (!item || typeof item !== 'object' || typeof item.timestamp !== 'string') continue
    const milliseconds = Date.parse(item.timestamp)
    const open = finite(item.open), high = finite(item.high), low = finite(item.low), close = finite(item.close)
    if (!Number.isFinite(milliseconds) || open === undefined || high === undefined || low === undefined || close === undefined) continue
    if (low <= 0 || high < Math.max(open, close) || low > Math.min(open, close)) continue
    const volume = finite(item.volume)
    const time = Math.floor(milliseconds / 1000)
    unique.set(time, { timestamp: new Date(time * 1000).toISOString(), time, open, high, low, close, volume: volume !== undefined && volume >= 0 ? volume : undefined })
  }
  return [...unique.values()].sort((a, b) => a.time - b.time)
}

/** A holiday/weekend still shows the last day supplied by Alpaca, with its date. */
export function visibleHistory(bars: HistoryBar[], period: HistoryPeriod['key']): HistoryBar[] {
  if (period !== '1D' || !bars.length) return bars
  const day = newYorkDay.format(new Date(bars[bars.length - 1].time * 1000))
  return bars.filter(bar => newYorkDay.format(new Date(bar.time * 1000)) === day)
}

export function historyPath(symbol: string, period: HistoryPeriod, now: number): string {
  const query = new URLSearchParams({ from: new Date(now - period.days * 86400000).toISOString(), to: new Date(now).toISOString(), interval: period.interval })
  return '/quotes/' + encodeURIComponent(symbol) + '/history?' + query
}
