import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Brand, Icon } from '@/components/Icon'
import { OnboardingStory } from '@/components/OnboardingStory'
import { ThemeSelector } from '@/components/ThemeSelector'
import { gateway } from '@/services/gateway'
import { ApiError, errorText, type Challenge } from '@/services/api'
import { passwordIssue, passwordResetErrorKey, passwordResetIssue, type PasswordResetEntry } from '@/services/passwordReset'
import { LanguageSelector, useI18n } from '@/i18n/I18n'
import { REGISTRATION_MARKETS, REGISTRATION_SECTORS, rememberPremiumInterest } from '@/utils/registration'

export default function Access({ message, clearMessage, initialPasswordReset, onResetExit, onResetComplete, onAuthenticated }: {
  message: string; clearMessage: () => void; initialPasswordReset: PasswordResetEntry | null
  onResetExit: () => void; onResetComplete: () => void; onAuthenticated: () => void
}) {
  const { t } = useI18n()
  const [step, setStep] = useState<'login' | 'register' | 'mfa' | 'resetRequest' | 'resetConfirm'>(initialPasswordReset ? initialPasswordReset.kind === 'link' ? 'resetConfirm' : 'resetRequest' : new URLSearchParams(window.location.search).get('registro') === '1' ? 'register' : 'login')
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [correo, setCorreo] = useState(initialPasswordReset?.kind === 'link' ? initialPasswordReset.correo : '')
  const [linkCode, setLinkCode] = useState<string | null>(initialPasswordReset?.kind === 'link' ? initialPasswordReset.code : null)
  const [error, setError] = useState(initialPasswordReset?.kind === 'invalid' ? t('acc.reset.linkInvalid') : '')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [resendAt, setResendAt] = useState(0)
  const [registrationStep, setRegistrationStep] = useState(0)
  const [registrationMfa, setRegistrationMfa] = useState(false)
  const [registration, setRegistration] = useState({ nombres: '', apellidos: '', tipoDocumento: 'CC', numeroDocumento: '', telefono: '', password: '', confirmPassword: '', nivelInversionista: 'PRINCIPIANTE', markets: [] as string[], sectors: [] as string[], privacy: false })
  const registrationPanel = useRef<HTMLDivElement>(null)
  const pending = useRef(false)
  const legacy = import.meta.env.VITE_IDENTITY_CONTRACT === 'main'
  const codeInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)
  const emailInput = useRef<HTMLInputElement>(null)
  const reset = step === 'resetRequest' || step === 'resetConfirm'
  // Cada paso recibe el foco sin moverlo durante la escritura.
  useEffect(() => {
    if (step === 'resetConfirm' && linkCode) passwordInput.current?.focus()
    else if (step === 'mfa' || step === 'resetConfirm') codeInput.current?.focus()
    else emailInput.current?.focus()
  }, [step, linkCode])
  useEffect(() => {
    if (step === 'register') registrationPanel.current?.querySelector<HTMLInputElement | HTMLSelectElement>('input,select')?.focus()
  }, [registrationStep, step])
  useEffect(() => {
    if (!resendAt) return
    const timer = window.setTimeout(() => setResendAt(0), Math.max(0, resendAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [resendAt])

  function change(next: typeof step) {
    setLinkCode(null)
    onResetExit()
    setChallenge(null)
    setError('')
    setNotice('')
    setRegistrationStep(0)
    setRegistrationMfa(false)
    clearMessage()
    setStep(next)
  }

  function updateRegistration(field: string, value: string | boolean) {
    setRegistration(previous => ({ ...previous, [field]: value }))
  }
  function toggleInterest(field: 'markets' | 'sectors', value: string, checked: boolean) {
    setRegistration(previous => ({ ...previous, [field]: checked ? [...previous[field], value] : previous[field].filter(item => item !== value) }))
  }

  async function resend() {
    if (pending.current || resendAt) return
    pending.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await gateway.requestPasswordReset(correo.trim())
      setLinkCode(null)
      onResetExit()
      setResendAt(Date.now() + 60_000)
      setNotice(t('acc.reset.requested'))
      codeInput.current?.focus()
    } catch (err) {
      setError(t(passwordResetErrorKey(err instanceof ApiError ? err.status : 0, false)))
    } finally { pending.current = false; setBusy(false) }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    if (step === 'register' && registrationStep < 2) {
      if (registrationStep === 1) {
        const issue = passwordIssue(registration.password)
        if (issue) { setError(t(issue)); return }
        if (registration.password !== registration.confirmPassword) { setError(t('acc.reset.passwordMismatch')); return }
      }
      setError('')
      setRegistrationStep(previous => previous + 1)
      return
    }
    pending.current = true
    setBusy(true)
    setError('')
    setNotice('')
    clearMessage()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const field = (name: string) => String(form.get(name) ?? '').trim()
    try {
      if (step === 'resetRequest') {
        const email = correo.trim()
        await gateway.requestPasswordReset(email)
        setCorreo(email)
        setResendAt(Date.now() + 60_000)
        setNotice(t('acc.reset.requested'))
        setStep('resetConfirm')
      } else if (step === 'resetConfirm') {
        const code = linkCode ?? field('code')
        const password = String(form.get('newPassword') ?? '')
        const issue = passwordResetIssue(code, password, String(form.get('confirmPassword') ?? ''))
        if (issue) { setError(t(issue)); return }
        await gateway.confirmPasswordReset(correo.trim(), code, password)
        formElement.reset()
        setLinkCode(null)
        setChallenge(null)
        setStep('login')
        setNotice(t('acc.reset.completed'))
        onResetComplete()
      } else if (step === 'register') {
        const password = registration.password
        const issue = passwordIssue(password)
        if (issue) { setError(t(issue)); return }
        const result = await gateway.register({
          correo: correo.trim(), password, nombres: registration.nombres.trim(), apellidos: registration.apellidos.trim(),
          tipoDocumento: registration.tipoDocumento, numeroDocumento: registration.numeroDocumento.trim(), telefono: registration.telefono.trim(),
          nivelInversionista: registration.nivelInversionista, solicitaReporteMensual: false,
          aceptoPoliticaDatos: registration.privacy,
          mercadosInteres: registration.markets, sectoresInteres: registration.sectors,
        }, legacy)
        setCorreo(result.correo || correo.trim())
        setRegistration(previous => ({ ...previous, password: '', confirmPassword: '' }))
        if (result.requiresMfa) {
          setChallenge({ userId: Number(result.userId ?? result.id), correo: result.correo || correo.trim() })
          setRegistrationMfa(true)
          setStep('mfa')
          setNotice(t('acc.registration.codeSent'))
        } else { setStep('login'); setNotice(t('acc.registered')) }
      } else if (step === 'login') {
        const next = await gateway.login(correo.trim(), String(form.get('password')))
        if (next) { setChallenge(next); setStep('mfa') }
        else onAuthenticated()
      } else if (challenge) {
        if (registrationMfa) rememberPremiumInterest(challenge.correo, true)
        await gateway.verify(challenge, field('code'))
        onAuthenticated()
      }
    } catch (err) {
      setError(reset ? t(passwordResetErrorKey(err instanceof ApiError ? err.status : 0, step === 'resetConfirm')) : errorText(err))
    } finally { pending.current = false; setBusy(false) }
  }

  return <div className="onboarding access-page">
    <section className="onboarding-main">
      <header className="onboarding-header" role="banner"><Brand/><div className="preference-controls"><ThemeSelector/><LanguageSelector/></div></header>
      <main className="onboarding-content">
        <form key={step} onSubmit={submit} className="onboarding-form access-card" aria-busy={busy} aria-labelledby="access-title">
          <span className="access-eyebrow"><Icon name="shield" size={16}/>{t('acc.safeSpace')}</span>
          <h1 id="access-title">{t('acc.title.' + step)}</h1>
          {step === 'login' && <p className="intro access-intro">{t('acc.loginIntro')}</p>}
          {step === 'resetRequest' && <p className="intro">{t('acc.reset.intro')}</p>}
          {step === 'register' && <>
            <ol className="registration-progress" aria-label={t('acc.registration.progress')}>
              {['identity', 'access', 'preferences'].map((name, index) => <li key={name} aria-current={registrationStep === index ? 'step' : undefined} data-complete={index < registrationStep}><span aria-hidden="true">{index < registrationStep ? <Icon name="check" size={13}/> : index + 1}</span>{t('acc.registration.' + name)}</li>)}
            </ol>
            <div ref={registrationPanel} className="registration-panel" key={registrationStep}>
              <p className="access-step-caption">{t('acc.registration.step', { step: registrationStep + 1 })}</p>
              <h2>{t('acc.registration.title.' + registrationStep)}</h2>
              <p className="field-hint">{t('acc.registration.intro.' + registrationStep)}</p>
              {registrationStep === 0 && <>
                <div className="field-row"><label htmlFor="register-names">{t('acc.firstNames')}<input id="register-names" name="nombres" autoComplete="given-name" required maxLength={120} value={registration.nombres} onChange={e => updateRegistration('nombres', e.target.value)}/></label><label htmlFor="register-surnames">{t('acc.lastNames')}<input id="register-surnames" name="apellidos" autoComplete="family-name" required maxLength={120} value={registration.apellidos} onChange={e => updateRegistration('apellidos', e.target.value)}/></label></div>
                <div className="field-row"><label htmlFor="register-document-type">{t('acc.docType')}<select id="register-document-type" name="tipoDocumento" value={registration.tipoDocumento} onChange={e => updateRegistration('tipoDocumento', e.target.value)}>{['CC', 'CE', 'PASAPORTE', 'PPT'].map(x => <option key={x}>{x}</option>)}</select></label><label htmlFor="register-document">{t('acc.docNumber')}<input id="register-document" name="numeroDocumento" required maxLength={30} value={registration.numeroDocumento} onChange={e => updateRegistration('numeroDocumento', e.target.value)}/></label></div>
                <label htmlFor="register-phone">{t('acc.phone')}<input id="register-phone" type="tel" autoComplete="tel" name="telefono" required maxLength={25} value={registration.telefono} onChange={e => updateRegistration('telefono', e.target.value)}/></label>
              </>}
              {registrationStep === 1 && <>
                <label htmlFor="register-email">{t('acc.email')}<input id="register-email" type="email" name="correo" value={correo} onChange={e => setCorreo(e.target.value)} autoComplete="email" required ref={emailInput}/></label>
                <label htmlFor="register-password">{t('acc.password')}<input id="register-password" type="password" name="password" required minLength={10} autoComplete="new-password" aria-describedby="registration-password-rule" value={registration.password} onChange={e => updateRegistration('password', e.target.value)}/></label>
                <p className="field-hint" id="registration-password-rule">{t('acc.reset.passwordHint')}</p>
                <label htmlFor="register-confirm-password">{t('acc.reset.confirmPassword')}<input id="register-confirm-password" type="password" name="confirmPassword" required minLength={10} autoComplete="new-password" value={registration.confirmPassword} onChange={e => updateRegistration('confirmPassword', e.target.value)}/></label>
              </>}
              {registrationStep === 2 && <>
                <label htmlFor="register-level">{t('acc.level')}<select id="register-level" name="nivelInversionista" value={registration.nivelInversionista} onChange={e => updateRegistration('nivelInversionista', e.target.value)}><option value="PRINCIPIANTE">{t('level.Principiante')}</option><option value="EXPERIMENTADO">{t('level.Experimentado')}</option></select></label>
                <fieldset className="registration-interest-group"><legend>{t('field.markets')} <small>{t('acc.registration.optional')}</small></legend><div className="registration-choices">{REGISTRATION_MARKETS.map(m => <label key={m} className="checkbox-label"><input type="checkbox" name="markets" value={m} checked={registration.markets.includes(m)} onChange={e => toggleInterest('markets', m, e.target.checked)}/><span>{m}</span></label>)}</div></fieldset>
                <fieldset className="registration-interest-group"><legend>{t('acc.sectors')} <small>{t('acc.registration.optional')}</small></legend><div className="registration-choices">{REGISTRATION_SECTORS.map(s => <label key={s} className="checkbox-label"><input type="checkbox" name="sectors" value={s} checked={registration.sectors.includes(s)} onChange={e => toggleInterest('sectors', s, e.target.checked)}/><span>{t('catalog.sector.' + s)}</span></label>)}</div></fieldset>
                <label className="checkbox-label registration-consent"><input type="checkbox" name="privacy" required checked={registration.privacy} onChange={e => updateRegistration('privacy', e.target.checked)}/><span>{t('acc.privacyAccept')} <a href="/politica-de-datos" target="_blank" rel="noopener noreferrer">{t('acc.privacyLink')}</a>.</span></label>
              </>}
            </div>
          </>}
          {step !== 'mfa' && step !== 'register' && <label htmlFor="access-email">{t('acc.email')}<input id="access-email" type="email" name="correo" value={correo} onChange={e => setCorreo(e.target.value)} autoComplete="email" required readOnly={step === 'resetConfirm'} disabled={reset && busy} ref={emailInput}/></label>}
          {step === 'login' && <label htmlFor="access-password">{t('acc.password')}<input id="access-password" type="password" name="password" required autoComplete="current-password"/></label>}
          {step === 'mfa' && <>
            <p className="intro">{t('acc.mfaIntro', { email: challenge?.correo ?? '' })}</p>
            <label htmlFor="access-code">{t('acc.code')}<input id="access-code" className="code-input" name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required ref={codeInput} aria-describedby={error ? 'access-error' : undefined} aria-invalid={!!error}/></label>
          </>}
          {step === 'resetConfirm' && <>
            <p className="intro" id="password-reset-help">{t(linkCode ? 'acc.reset.linkHelp' : 'acc.reset.codeHelp')}</p>
            {!linkCode && <label>{t('acc.code')}<input className="code-input" name="code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} autoComplete="one-time-code" required readOnly={busy} ref={codeInput} aria-describedby={error ? 'password-reset-help access-error' : 'password-reset-help'}/></label>}
            <label>{t('acc.reset.newPassword')}<input type="password" name="newPassword" autoComplete="new-password" minLength={10} required disabled={busy} ref={passwordInput} aria-describedby={error ? 'password-reset-rule access-error' : 'password-reset-rule'}/></label>
            <p className="intro" id="password-reset-rule">{t('acc.reset.passwordHint')}</p>
            <label>{t('acc.reset.confirmPassword')}<input type="password" name="confirmPassword" autoComplete="new-password" minLength={10} required disabled={busy} aria-describedby={error ? 'access-error' : undefined}/></label>
          </>}
          {(notice || message) && <p role="status" className="demo-note">{notice || message}</p>}
          {error && <p id="access-error" role="alert" className="form-error">{error}</p>}
          <div className="access-form-actions">
            {step === 'register' && registrationStep > 0 && <button type="button" disabled={busy} className="button button-secondary" onClick={() => { setError(''); setRegistrationStep(previous => previous - 1) }}>{t('acc.registration.back')}</button>}
            <button type="submit" disabled={busy} className="button button-primary full">{busy ? t('api.sending') : step === 'register' && registrationStep < 2 ? t('acc.registration.continue') : t('acc.submit.' + step)} <Icon name="arrow" size={17}/></button>
          </div>
          {step === 'login' && <button type="button" disabled={busy} className="demo-button" onClick={() => change('resetRequest')}>{t('acc.reset.forgot')}</button>}
          {step === 'resetConfirm' && <>
            {linkCode && <button type="button" disabled={busy} className="demo-button" onClick={() => { setLinkCode(null); onResetExit(); setError(''); setNotice('') }}>{t('acc.reset.manualCode')}</button>}
            <button type="button" disabled={busy || !!resendAt} className="demo-button" onClick={resend}>{t('acc.reset.resend')}</button>
            {!!resendAt && <p className="intro">{t('acc.reset.cooldown')}</p>}
            <button type="button" disabled={busy} className="demo-button" onClick={() => change('resetRequest')}>{t('acc.reset.changeEmail')}</button>
          </>}
          <button type="button" disabled={busy} className="demo-button" onClick={() => change(step === 'login' ? 'register' : 'login')}>
            {step === 'login' ? t('acc.toRegister') : t('acc.toLogin')}
          </button>
        </form>
      </main>
    </section>
    <OnboardingStory/>
  </div>
}
