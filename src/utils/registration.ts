/** Códigos del catálogo inicial de M3, V2__cargar_catalogo_inicial.sql. */
export const REGISTRATION_MARKETS = ['NYSE', 'NASDAQ'] as const
export const REGISTRATION_SECTORS = ['TECNOLOGIA', 'SERVICIOS_COMUNICACION', 'CONSUMO_DISCRECIONAL', 'FINANCIERO', 'SALUD', 'ENERGIA'] as const
const premiumKey = 'acciones-ud.registration-premium.v1'
export function rememberPremiumInterest(correo: string, interested: boolean) {
  try {
    if (interested) sessionStorage.setItem(premiumKey, correo.trim().toLowerCase())
    else sessionStorage.removeItem(premiumKey)
  } catch { /* La suscripción sigue disponible desde Premium. */ }
}
export function hasPremiumInterest(correo: string) {
  try {
    if (sessionStorage.getItem(premiumKey) !== correo.trim().toLowerCase()) return false
    return true
  } catch { return false }
}
