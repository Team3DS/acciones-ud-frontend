import { useEffect, useRef, useState } from 'react'
import { Brand, Icon } from '@/components/Icon'
import { ThemeSelector } from '@/components/ThemeSelector'
import PreviewDialog from '@/components/PreviewDialog'
import { LanguageSelector, useI18n } from '@/i18n/I18n'
import { useResource } from '@/hooks/useResource'
import type { UserInfo } from '@/services/api'
import { BalanceCard, Funds, PortfolioCard, type Balance } from '@/features/account/Accounts'
import { Market, MarketStatus } from '@/features/account/Market'
import { OrderForm, Orders, type Order, type OrderDraft } from '@/features/account/Orders'
import { needsQueueConfirmation } from '@/utils/orders'
import { Notifications, PriceAlerts } from '@/features/account/Notifications'
import Profile from '@/features/account/Profile'
import Billing from '@/features/account/Billing'
import BusinessReports from '@/features/account/BusinessReports'
import Administration from '@/features/account/Administration'
import HelpCenter from '@/features/account/HelpCenter'
import ProductTour from '@/components/ProductTour'
import '@/styles/workspace.css'
import '@/styles/dashboard.css'
import '@/styles/account.css'
import { hasPremiumInterest, rememberPremiumInterest } from '@/utils/registration'

const navigation = [
  ['grid', 'overview'], ['briefcase', 'portfolio'], ['chart', 'market'], ['orders', 'orders'],
  ['star', 'favorites'], ['wallet', 'funds'],
  ['crown', 'premium'], ['orders', 'reports'], ['shield', 'administration'], ['chart', 'business'], ['help', 'help'],
] as const
type Section = typeof navigation[number][1] | 'profile' | 'notifications'
const roleNames = (user: UserInfo) => new Set((user.roles ?? []).map(role => role.replace(/^ROLE_/, '').toUpperCase()))
const isManagement = (user: UserInfo) => {
  const roles = roleNames(user)
  return roles.has('ADMIN') || roles.has('ADMINISTRADOR') || roles.has('DIRECTIVO')
}
const landing = (user: UserInfo): Section => {
  const roles = roleNames(user)
  if (roles.has('ADMIN') || roles.has('ADMINISTRADOR')) return 'administration'
  return roles.has('DIRECTIVO') ? 'business' : 'overview'
}

/** Aviso tras crear una orden según la respuesta de M5. */
function orderNotice(order?: Order) {
  if (!order) return 'ws.orderReceived'
  if (needsQueueConfirmation(order)) return 'ord.queuedNotice'
  if (order.status === 'RECHAZADA') return 'ord.rejectedNotice'
  return 'ws.orderReceived'
}

export default function Workspace({ user, logout }: { user: UserInfo; logout: () => void }) {
  const { t } = useI18n()
  // Stripe devuelve a /?billing=success|cancel (success-url y cancel-url de M10): se abre Premium y se limpia la dirección.
  const [returning] = useState<'success' | 'cancel' | undefined>(() => {
    if (isManagement(user)) return undefined
    const value = new URLSearchParams(window.location.search).get('billing')
    return value === 'success' || value === 'cancel' ? value : undefined
  })
  const [premiumInterest] = useState(() => !isManagement(user) && hasPremiumInterest(user.correo))
  useEffect(() => { if (premiumInterest || isManagement(user)) rememberPremiumInterest(user.correo, false) }, [premiumInterest, user])
  const [requestedSection, setSection] = useState<Section>(returning || premiumInterest ? 'premium' : landing(user))
  const [mobileNav, setMobileNav] = useState(false)
  const [revision, setRevision] = useState(0)
  const [draft, setDraft] = useState<OrderDraft | null>(null)
  const [notice, setNotice] = useState('')
  const [guideDismissed, setGuideDismissed] = useState(() => { try { return localStorage.getItem('acciones-ud.guide.v1.' + user.id) === 'done' } catch { return false } })
  const [guideOpen, setGuideOpen] = useState(false)
  const menuPanel = useRef<HTMLDivElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!mobileNav) return
    const media = window.matchMedia('(max-width: 700px)')
    if (!media.matches) { setMobileNav(false); return }
    const panel = menuPanel.current
    const trigger = menuButton.current
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel?.querySelector<HTMLButtonElement>('nav button')?.focus()
    const closeOnDesktop = () => { if (!media.matches) setMobileNav(false) }
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setMobileNav(false); return }
      if (event.key !== 'Tab' || !panel) return
      const items = Array.from(panel.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),summary,[tabindex="0"]')).filter(element => element.getClientRects().length)
      const first = items[0], last = items.at(-1)
      if (!first || !last) { event.preventDefault(); panel.focus(); return }
      const outside = !panel.contains(document.activeElement)
      if (event.shiftKey && (document.activeElement === first || outside)) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && (document.activeElement === last || outside)) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', keydown)
    media.addEventListener('change', closeOnDesktop)
    return () => {
      document.removeEventListener('keydown', keydown)
      media.removeEventListener('change', closeOnDesktop)
      document.body.style.overflow = overflow
      if (trigger?.getClientRects().length) trigger.focus()
    }
  }, [mobileNav])
  useEffect(() => {
    const url = new URL(window.location.href)
    if (!['success', 'cancel'].includes(url.searchParams.get('billing') ?? '')) return
    url.searchParams.delete('billing')
    url.searchParams.delete('session_id')
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  }, [returning])
  const refresh = () => setRevision(value => value + 1)
  const profile = useResource<UserInfo>(import.meta.env.VITE_IDENTITY_CONTRACT === 'main' ? null : '/users/me', revision)
  const identity = profile.data ?? user
  const roles = roleNames(identity)
  const administrator = roles.has('ADMIN') || roles.has('ADMINISTRADOR')
  const executive = administrator || roles.has('DIRECTIVO')
  // Management takes precedence over investor claims retained in an older session.
  const investor = !administrator && !executive
  function canAccess(to: Section) {
    if (to === 'administration') return administrator
    if (to === 'business') return executive
    return ['profile', 'notifications', 'help'].includes(to) || investor
  }
  const section = canAccess(requestedSection) ? requestedSection : landing(identity)
  const subscription = useResource<{ premium: boolean }>(investor ? '/subscriptions/me' : null, revision)
  const account = useResource<Balance>(investor ? '/accounts/me/balance' : null, revision)
  const visibleNavigation = navigation.filter(([, id]) => canAccess(id))
  const unread = useResource<{ count: number }>('/notifications/unread-count', revision)
  const unreadCount = unread.data?.count ?? 0
  const notificationLabel = unreadCount > 0 ? t('ws.unread', { count: unreadCount }) : t('top.notifications')
  const title = t('ws.nav.' + section)
  const name = [identity.nombres, identity.apellidos].filter(Boolean).join(' ') || identity.correo || user.correo
  const props = { userId: user.id, revision }
  const beginTrade = (next: OrderDraft) => { if (investor) setDraft(next) }
  const sell = (symbol: string) => beginTrade({ symbol, side: 'SELL' })
  function navigate(to: Section) { setSection(canAccess(to) ? to : landing(identity)); setMobileNav(false) }
  function dismissGuide() { setGuideOpen(false); setGuideDismissed(true); navigate('overview'); try { localStorage.setItem('acciones-ud.guide.v1.' + user.id, 'done') } catch { /* Guía cerrada durante esta visita. */ } }
  useEffect(() => { if (section === 'overview' && investor && identity.nivelInversionista === 'PRINCIPIANTE' && !guideDismissed) setGuideOpen(true) }, [section, investor, identity.nivelInversionista, guideDismissed])
  useEffect(() => { if (!investor) { setDraft(null); setGuideOpen(false) } }, [investor])

  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }) }, [section])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 6000)
    return () => clearTimeout(timer)
  }, [notice])

  return <div className="app-shell dynamic-dashboard">
    {mobileNav && <button type="button" className="nav-backdrop" aria-label={t('nav.closeMenu')} onClick={() => setMobileNav(false)}/>}
    <div id="workspace-navigation" ref={menuPanel} className={'sidebar ' + (mobileNav ? 'mobile-open' : '')} role={mobileNav ? 'dialog' : 'complementary'} aria-modal={mobileNav || undefined} aria-label={mobileNav ? t('top.mySpace') : undefined} tabIndex={mobileNav ? -1 : undefined}><Brand/>
      {!investor && <div className="account-switch management-space"><span className="account-symbol"><Icon name={administrator ? 'shield' : 'chart'}/></span><div><strong>{t('management.workspace')}</strong><small>{t(administrator ? 'management.administrator' : 'management.executive')}</small></div></div>}
      <nav>{visibleNavigation.map(([icon, id]) => <button type="button" key={id} className={section === id ? 'active' : ''} aria-current={section === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon name={icon}/>{t('ws.nav.' + id)}</button>)}</nav>
      <div className="sidebar-bottom">{investor && subscription.data?.premium === false && <button type="button" className="sidebar-premium" onClick={() => navigate('premium')}><span><Icon name="crown" size={16}/> Premium</span><strong>{t('ux.premiumTitle')}</strong><small>{t('ux.premiumCopy')}</small><b>USD 12/{t('ux.month')} · USD 120/{t('ux.year')} →</b></button>}<details className="account-menu"><summary className="sidebar-user"><span className="avatar">{name[0]?.toUpperCase()}</span><span><strong>{name}</strong><small>{t('ux.accountMenu')}</small></span><Icon name="menu" size={16}/></summary><div className="account-menu-actions"><button type="button" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); navigate('profile') }}><Icon name="sun" size={17}/>{t('ws.nav.profile')}</button><button type="button" onClick={logout}><Icon name="exit" size={17}/>{t('nav.logout')}</button></div></details></div>
    </div>
    <div className="main-shell" inert={mobileNav}><header className="topbar"><div className="topbar-location"><button ref={menuButton} type="button" className="mobile-menu icon-button" aria-label={t('nav.openMenu')} aria-expanded={mobileNav} aria-controls="workspace-navigation" onClick={() => setMobileNav(true)}><Icon name="menu"/></button><span>{t(investor ? 'top.mySpace' : 'management.workspace')}</span><span className="breadcrumb-slash">/</span><strong>{title}</strong></div>
      <div className="topbar-tools"><ThemeSelector/><LanguageSelector/><button type="button" className="icon-button notification-button" aria-label={notificationLabel} title={notificationLabel} onClick={() => navigate('notifications')}><Icon name="bell"/>{unreadCount > 0 && <span className="notification-count" aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span>}</button></div></header>
      <main className="dashboard-main"><div className="welcome-heading"><div><h1>{section === 'overview' && identity.nombres ? t('ws.hello', { name: identity.nombres }) : title}</h1></div>
        <div className="overview-heading-actions"><button type="button" className="button button-secondary" onClick={refresh}>{t('ws.refresh')}</button>
          {investor && <button type="button" className="button button-primary" onClick={() => beginTrade({ symbol: '', side: 'BUY' })}>{t('ws.newTrade')} <Icon name="plus" size={16}/></button>}</div></div>
        {investor && section === 'overview' && <><div className="workspace-overview workspace-summary"><BalanceCard {...props} resource={account}/><PortfolioCard {...props} sell={sell} compact open={() => navigate('portfolio')}/><MarketStatus revision={revision}/></div>
          <div className="overview-market"><Market {...props} trade={beginTrade} subscribe={() => navigate('premium')} overview/></div></>}
        {investor && section === 'portfolio' && <PortfolioCard {...props} sell={sell}/>}
        {investor && (section === 'market' || section === 'favorites') && <Market key={section} {...props} trade={beginTrade} subscribe={() => navigate('premium')} favoritesOnly={section === 'favorites'}/>}
        {investor && section === 'orders' && <Orders revision={revision} refresh={refresh} notify={setNotice}/>}
        {investor && section === 'funds' && <Funds {...props} refresh={refresh} notify={setNotice} resource={account}/>}
        {section === 'notifications' && <div className="basic-screen"><Notifications revision={revision} refresh={refresh}/>{investor && <PriceAlerts revision={revision} refresh={refresh} subscribe={() => navigate('premium')}/>}</div>}
        {investor && section === 'premium' && <>{premiumInterest && <section className="premium-welcome"><div><span className="preview-icon"><Icon name="check"/></span><h2>{t('ux.verifiedTitle')}</h2><p>{t('ux.verifiedCopy')}</p><p className="card-note">{t('ux.premiumBenefits')}</p></div><button type="button" className="button button-secondary" onClick={() => navigate('overview')}>{t('ux.continueFree')}<Icon name="arrow" size={16}/></button></section>}<Billing revision={revision} refresh={refresh} notify={setNotice} returning={returning}/></>}
        {investor && section === 'reports' && <BusinessReports revision={revision}/>}
        {section === 'administration' && administrator && <Administration revision={revision} refresh={refresh} notify={setNotice}/>}
        {section === 'business' && executive && <BusinessReports revision={revision} executive/>}
        {section === 'profile' && <Profile revision={revision} refresh={refresh} notify={setNotice} management={!investor}/>}
        {section === 'help' && <HelpCenter navigate={navigate} startTour={() => { if (investor) setGuideOpen(true) }} investor={investor} administrator={administrator} executive={executive}/>}
      </main>
    </div>
    {investor && draft && <PreviewDialog title={draft.protection ? t('ws.protect.dialog') : t('ws.newTrade')} preview={false} onClose={() => setDraft(null)}><OrderForm draft={draft} done={order => { setDraft(null); refresh(); navigate('orders'); setNotice(t(orderNotice(order))) }}/></PreviewDialog>}
    {investor && guideOpen && <ProductTour navigate={navigate} finish={dismissGuide}/>}
    {notice && <div className="toast" role="status"><Icon name="check"/>{notice}</div>}
  </div>
}
