import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { gateway } from '@/services/gateway'
import { errorText } from '@/services/api'
import { useI18n } from '@/i18n/I18n'
import Access from '@/pages/Access'
import Workspace from '@/pages/Workspace'
import { consumePasswordResetFragment, type PasswordResetEntry } from '@/services/passwordReset'
import { watchSessionActivity } from '@/services/idleSession'

const DemoApp = lazy(() => import('@/pages/DemoApp'))

export default function App({ initialPasswordReset }: { initialPasswordReset: PasswordResetEntry | null }) {
  const { t } = useI18n()
  const session = useSyncExternalStore(gateway.subscribe, gateway.snapshot)
  const [message, setMessage] = useState('')
  const [passwordReset, setPasswordReset] = useState(initialPasswordReset)
  const [forceAccess, setForceAccess] = useState(initialPasswordReset !== null)
  const [accessRevision, setAccessRevision] = useState(0)
  const currentAccessRevision = useRef(0)
  useEffect(() => watchSessionActivity(gateway, window, () => setMessage(t('app.inactive'))), [t])
  useEffect(() => {
    const receiveLink = () => {
      const next = consumePasswordResetFragment(window.location, window.history)
      if (!next) return
      setPasswordReset(next)
      setForceAccess(true)
      currentAccessRevision.current++
      setAccessRevision(currentAccessRevision.current)
    }
    window.addEventListener('hashchange', receiveLink)
    receiveLink()
    return () => window.removeEventListener('hashchange', receiveLink)
  }, [])
  function finishRecovery(revision: number) {
    if (revision !== currentAccessRevision.current) return
    setPasswordReset(null)
    setForceAccess(false)
  }
  function exitReset(revision: number) {
    if (revision === currentAccessRevision.current) setPasswordReset(null)
  }
  async function logout() {
    setMessage(t('app.loggedOut'))
    try { await gateway.logout() }
    catch (error) { setMessage(t('app.logoutUnconfirmed', { error: errorText(error) })) }
  }
  if (!forceAccess && import.meta.env.VITE_DEMO_MODE === 'true') return <Suspense fallback={<p>{t('app.loadingDemo')}</p>}><DemoApp/></Suspense>
  if (forceAccess || !session) return <Access key={accessRevision} message={message} clearMessage={() => setMessage('')} initialPasswordReset={passwordReset} onResetExit={() => exitReset(accessRevision)} onResetComplete={() => finishRecovery(accessRevision)} onAuthenticated={() => finishRecovery(accessRevision)}/>
  return <Workspace key={session.user.id} user={session.user} logout={logout}/>
}
