import { useEffect, useState } from 'react'
import { ApiError, errorText } from '@/services/api'
import { gateway } from '@/services/gateway'
export interface Favorite { symbol: string; companyName?: string; name?: string }
export type FavoritesMode = 'loading' | 'server' | 'premium-required' | 'unavailable'
/** La watchlist depende de una suscripción activa. Una caída de M10 no concede acceso local. */
export function useFavorites(_userId: number, revision: number) {
  const [mode, setMode] = useState<FavoritesMode>('loading')
  const [items, setItems] = useState<Favorite[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setMode('loading')
    gateway.request<Favorite[]>('/watchlist', { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return
      setItems((Array.isArray(data) ? data : []).filter(item => item?.symbol)); setMode('server'); setError('')
    }).catch(reason => {
      if (controller.signal.aborted) return
      setItems([])
      setMode(reason instanceof ApiError && reason.status === 403 ? 'premium-required' : 'unavailable')
      setError(reason instanceof ApiError && reason.status === 403 ? '' : errorText(reason))
    })
    return () => controller.abort()
  }, [revision])
  function toggle(item: Favorite) {
    if (mode !== 'server') return
    const exists = items.some(f => f.symbol === item.symbol)
    setError('')
    const request = exists
      ? gateway.request('/watchlist/items/' + encodeURIComponent(item.symbol), { method: 'DELETE' })
      : gateway.request('/watchlist/items', { method: 'POST', body: { symbol: item.symbol } })
    request.then(() => setItems(current => exists ? current.filter(f => f.symbol !== item.symbol) : current.some(f => f.symbol === item.symbol) ? current : [...current, item])).catch(reason => {
      if (reason instanceof ApiError && reason.status === 403) { setMode('premium-required'); setItems([]); return }
      setError(errorText(reason))
    })
  }
  return { favorites: items, toggle, mode, error }
}
