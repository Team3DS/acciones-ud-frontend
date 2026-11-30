/** El foco solo comprueba el vencimiento; no revive una pestaña olvidada. */
export function watchSessionActivity(
  gateway: { markActivity: () => void; checkInactivity: () => boolean; heartbeatActivity?: () => void },
  target: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  onExpired: () => void,
) {
  const check = () => { if (gateway.checkInactivity()) onExpired() }
  const activity = (event: Event) => { check(); gateway.markActivity(); if (event.isTrusted) gateway.heartbeatActivity?.() }
  const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const
  events.forEach(event => target.addEventListener(event, activity, { passive: true, capture: true }))
  target.addEventListener('focus', check)
  target.addEventListener('pageshow', check)
  const timer = setInterval(check, 1000)
  check()
  return () => {
    clearInterval(timer)
    events.forEach(event => target.removeEventListener(event, activity, { capture: true }))
    target.removeEventListener('focus', check)
    target.removeEventListener('pageshow', check)
  }
}
