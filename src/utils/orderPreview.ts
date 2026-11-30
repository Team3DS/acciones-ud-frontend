import type { OrderInput } from './orders'

/** Read-only M5 preview. It never creates an order or authorizes an operation. */
export interface OrderPreview {
  symbol: string; market: string; currency: string
  referencePrice: number; quoteTimestamp: string; quoteSource: string; quoteAgeSeconds: number
  quoteStale: boolean; marketOpen: boolean; priceBasis: 'LIMIT' | 'MARKET_REFERENCE'; pricingPrice: number
  commissionRate: number; commissionValidFrom: string
  gross: number; commission: number; total: number; computedAt: string; executionPriceGuaranteed: false
}
export interface OrderCosts {
  rate: number; currency: string; requestedQuantity: number; executedQuantity: number
  estimatedGross: number; estimatedCommission: number; estimatedTotal: number
  executedGross: number; executedCommission: number; executedTotal: number
}

export function previewRequest(input: OrderInput) {
  return {
    ticker: input.symbol, lado: input.side === 'BUY' ? 'COMPRA' : 'VENTA', tipo: input.type,
    vigencia: input.timeInForce, cantidad: input.quantity,
    ...(input.type === 'LIMIT' ? { precioLimite: Number(input.threshold) } : {}),
    ...(input.type === 'STOP_LOSS' || input.type === 'TAKE_PROFIT' ? { precioActivacion: Number(input.threshold) } : {}),
  }
}

/** A response must correspond to the requested intent; no local fallback invents monetary amounts. */
export function validatePreview(value: OrderPreview, request: NonNullable<ReturnType<typeof previewRequest>>) {
  const positive = (number: unknown) => typeof number === 'number' && Number.isFinite(number) && number > 0
  const nonnegative = (number: unknown) => typeof number === 'number' && Number.isFinite(number) && number >= 0
  const dated = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
  if (!value || value.symbol !== request.ticker || typeof value.market !== 'string' || !value.market.trim() || value.currency !== 'USD'
    || !positive(value.referencePrice) || !positive(value.pricingPrice)
    || typeof value.quoteSource !== 'string' || !value.quoteSource.trim() || !dated(value.quoteTimestamp)
    || !nonnegative(value.quoteAgeSeconds) || typeof value.quoteStale !== 'boolean' || typeof value.marketOpen !== 'boolean'
    || value.priceBasis !== (request.tipo === 'LIMIT' ? 'LIMIT' : 'MARKET_REFERENCE')
    || !nonnegative(value.commissionRate) || value.commissionRate > 1
    || !dated(value.commissionValidFrom) || !dated(value.computedAt)
    || ![value.gross, value.commission, value.total].every(nonnegative) || value.executionPriceGuaranteed !== false) {
    throw new Error('La estimación recibida no es válida. Actualiza la revisión antes de enviar la orden.')
  }
  return value
}

export function quoteAge(preview: OrderPreview, receivedAt: number, now = Date.now()) {
  return preview.quoteAgeSeconds + Math.floor(Math.max(0, now - receivedAt) / 1000)
}

/** Money comes from recorded fills; an unexecuted order never displays a reservation as a charge. */
export function executedAmounts(costs: OrderCosts) {
  return Number.isSafeInteger(costs.executedQuantity) && costs.executedQuantity > 0
    ? { gross: costs.executedGross, commission: costs.executedCommission, total: costs.executedTotal }
    : null
}
