import { useEffect, useRef, useState } from 'react'
import { gateway } from '@/services/gateway'
import { errorText } from '@/services/api'
import { useQuotes } from './useQuotes'
import { previewRequest, validatePreview, type OrderPreview } from '@/utils/orderPreview'
import { orderError, type OrderInput } from '@/utils/orders'

export const ORDER_PREVIEW_DEBOUNCE_MS = 250
export const ORDER_PREVIEW_REFRESH_MS = 15000
const MIN_REFRESH_GAP_MS = 1000

interface PreviewState { intent: string; data?: OrderPreview; receivedAt?: number; loading: boolean; error?: string }

export function useOrderPreview(input: OrderInput, enabled = true) {
  const body = orderError(input) ? null : previewRequest(input)
  const intent = body ? JSON.stringify(body) : ''
  const quotes = useQuotes(enabled && body ? body.ticker : '', 0)
  const quote = body ? quotes.bySymbol.get(body.ticker) : undefined
  const quoteSignal = quote ? quote.timestamp + ':' + quote.price : ''
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<PreviewState>()
  const [now, setNow] = useState(Date.now)
  const sequence = useRef(0)
  const requestRefresh = useRef<() => void>(() => {})

  useEffect(() => {
    if (!enabled || !intent) return
    const refresh = () => { if (document.visibilityState !== 'hidden') setRevision(value => value + 1) }
    const polling = window.setInterval(refresh, ORDER_PREVIEW_REFRESH_MS)
    const clock = window.setInterval(() => setNow(Date.now()), 1000)
    document.addEventListener('visibilitychange', refresh)
    return () => { clearInterval(polling); clearInterval(clock); document.removeEventListener('visibilitychange', refresh) }
  }, [intent, enabled])

  useEffect(() => {
    const current = ++sequence.current
    if (!enabled || !intent) { requestRefresh.current = () => {}; setState(undefined); return }
    const controller = new AbortController()
    let timer: ReturnType<typeof window.setTimeout> | undefined
    let inFlight = false
    let queued = false
    let lastStarted = 0
    const schedule = (initial = false) => {
      if (controller.signal.aborted || document.visibilityState === 'hidden') return
      if (inFlight) { queued = true; return }
      // Keep the earliest scheduled refresh when quotes arrive continuously.
      if (timer !== undefined) return
      const delay = initial ? ORDER_PREVIEW_DEBOUNCE_MS : Math.max(0, MIN_REFRESH_GAP_MS - (Date.now() - lastStarted))
      timer = window.setTimeout(run, delay)
    }
    const run = async () => {
      timer = undefined
      if (controller.signal.aborted || document.visibilityState === 'hidden') return
      inFlight = true
      queued = false
      lastStarted = Date.now()
      setState(previous => ({ intent, ...(previous?.intent === intent ? { data: previous.data, receivedAt: previous.receivedAt } : {}), loading: true }))
      try {
        const request = JSON.parse(intent) as NonNullable<ReturnType<typeof previewRequest>>
        const result = await gateway.request<OrderPreview>('/orders/preview', { method: 'POST', body: request, signal: controller.signal, key: crypto.randomUUID() })
        const data = validatePreview(result, request)
        if (!controller.signal.aborted && sequence.current === current) {
          const receivedAt = Date.now()
          setNow(receivedAt)
          setState({ intent, data, receivedAt, loading: false })
        }
      } catch (error) {
        if (!controller.signal.aborted && sequence.current === current) setState({ intent, error: errorText(error), loading: false })
      } finally {
        inFlight = false
        if (queued) schedule()
      }
    }
    requestRefresh.current = () => schedule()
    schedule(true)
    return () => { requestRefresh.current = () => {}; clearTimeout(timer); controller.abort() }
  }, [intent, enabled])

  useEffect(() => { requestRefresh.current() }, [quoteSignal, revision])

  const matching = enabled && intent && state?.intent === intent ? state : undefined
  return { intent, data: matching?.data, receivedAt: matching?.receivedAt, loading: !!(enabled && intent) && (!matching || matching.loading), error: matching?.error, now, refresh: () => setRevision(value => value + 1) }
}
