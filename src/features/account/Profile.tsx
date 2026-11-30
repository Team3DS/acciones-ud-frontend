import { useState, type FormEvent } from 'react'
import { useResource } from '@/hooks/useResource'
import { gateway } from '@/services/gateway'
import { passwordIssue } from '@/services/passwordReset'
import type { UserInfo } from '@/services/api'
import { useI18n } from '@/i18n/I18n'
import { Card, Result, useAction } from './Resources'
import { Preferences } from './Notifications'

export interface ProfilePreferences { userId: number; markets: string[]; sectors: string[]; defaultOrderType: 'MARKET' | 'LIMIT'; dailyOrderLimit: number | null; secondOtpThreshold: number | null; zoneId: string; version: number; updatedAt?: string }
interface ProfileIdentity extends UserInfo { celular?: string; telefono?: string; nivelInversionista?: string }
interface CatalogChoice { code: string; name?: string }
export default function Profile({ revision, refresh, notify, management = false }: { revision: number; refresh: () => void; notify: (text: string) => void; management?: boolean }) {
  const { t } = useI18n()
  const profile = useResource<{ identity: ProfileIdentity; preferences: ProfilePreferences }>('/profile', revision)
  const markets = useResource<CatalogChoice[]>(management ? null : '/markets', revision)
  const sectors = useResource<CatalogChoice[]>(management ? null : '/instruments/sectors', revision)
  const action = useAction()
  const [passwordError, setPasswordError] = useState('')
  function identity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    void action.run(async () => {
      await gateway.request('/profile', { method: 'PUT', body: {
        nombres: String(fields.get('nombres') ?? '').trim(), apellidos: String(fields.get('apellidos') ?? '').trim(),
        celular: String(fields.get('celular') ?? '').trim(),
        ...(!management && { nivelInversionista: fields.get('nivelInversionista'), solicitaReporteMensual: fields.has('monthlyReport') }),
      } })
      refresh(); notify(t('profile.saved'))
    })
  }
  function preferences(event: FormEvent<HTMLFormElement>, previous: ProfilePreferences) {
    event.preventDefault()
    if (management) return
    const fields = new FormData(event.currentTarget)
    void action.run(async () => {
      await gateway.request('/profile/preferences', { method: 'PUT', body: {
        markets: fields.getAll('markets').map(String), sectors: fields.getAll('sectors').map(String),
        defaultOrderType: fields.get('defaultOrderType'), zoneId: fields.get('zoneId'), version: previous.version,
        dailyOrderLimit: fields.get('dailyOrderLimit') ? Number(fields.get('dailyOrderLimit')) : null,
        secondOtpThreshold: fields.get('secondOtpThreshold') ? Number(fields.get('secondOtpThreshold')) : null,
      } })
      refresh(); notify(t('profile.saved'))
    })
  }
  function password(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget, fields = new FormData(form)
    const next = String(fields.get('newPassword') ?? '')
    const problem = passwordIssue(next) ?? (next !== fields.get('confirmPassword') ? 'acc.reset.passwordMismatch' : null)
    setPasswordError(problem ? t(problem) : '')
    if (problem) return
    void action.run(async () => {
      await gateway.request('/users/me/password', { method: 'POST', body: { currentPassword: fields.get('currentPassword'), newPassword: next } })
      form.reset(); notify(t('profile.passwordSaved'))
    })
  }
  return <div className="basic-screen profile-screen"><Result resource={profile}>{data => <>
    <Card title={t('ws.profile.title')}><form key={'identity-' + revision} onSubmit={identity}>
      <fieldset className="api-fields" disabled={action.busy}>
        <p className="card-note">{data.identity.correo}</p>
        <div className="field-row"><label>{t('acc.firstNames')}<input name="nombres" required maxLength={100} autoComplete="given-name" defaultValue={data.identity.nombres}/></label><label>{t('acc.lastNames')}<input name="apellidos" required maxLength={100} autoComplete="family-name" defaultValue={data.identity.apellidos}/></label></div>
        <label>{t('acc.phone')}<input type="tel" name="celular" maxLength={30} autoComplete="tel" defaultValue={data.identity.celular ?? data.identity.telefono}/></label>
        {!management && <><label>{t('acc.level')}<select name="nivelInversionista" defaultValue={data.identity.nivelInversionista ?? 'PRINCIPIANTE'}><option value="PRINCIPIANTE">{t('level.Principiante')}</option><option value="EXPERIMENTADO">{t('level.Experimentado')}</option></select></label>
        <label className="checkbox-label"><input type="checkbox" name="monthlyReport" defaultChecked={!!data.identity.solicitaReporteMensual}/>{t('acc.monthlyReport')}</label></>}
        <button type="submit" className="button button-primary">{t('profile.saveIdentity')}</button>
      </fieldset>
    </form></Card>
    {!management && <Card title={t('profile.preferences')}><form key={'preferences-' + revision} onSubmit={event => preferences(event, data.preferences)}>
      <fieldset className="api-fields" disabled={action.busy || markets.loading || sectors.loading || !!markets.error || !!sectors.error}>
        <fieldset className="profile-choice-group"><legend>{t('field.markets')}</legend><div className="registration-choices">{(markets.data ?? []).map(m => <label className="checkbox-label" key={m.code}><input type="checkbox" name="markets" value={m.code} defaultChecked={data.preferences.markets.includes(m.code)}/>{m.code}</label>)}</div></fieldset>
        <fieldset className="profile-choice-group"><legend>{t('acc.sectors')}</legend><div className="registration-choices">{(sectors.data ?? []).map(s => <label className="checkbox-label" key={s.code}><input type="checkbox" name="sectors" value={s.code} defaultChecked={data.preferences.sectors.includes(s.code)}/>{s.name ?? s.code}</label>)}</div></fieldset>
        <div className="field-row"><label>{t('profile.defaultOrder')}<select name="defaultOrderType" defaultValue={data.preferences.defaultOrderType}><option value="MARKET">{t('ord.type.MARKET')}</option><option value="LIMIT">{t('ord.type.LIMIT')}</option></select></label>
        <label>{t('profile.zone')}<select name="zoneId" defaultValue={data.preferences.zoneId}>{[...new Set([data.preferences.zoneId, 'America/Bogota', 'America/New_York', 'UTC'])].map(zone => <option key={zone}>{zone}</option>)}</select></label></div>
        <div className="field-row"><label>{t('profile.dailyLimit')}<input name="dailyOrderLimit" type="number" min={1} max={10000} step={1} defaultValue={data.preferences.dailyOrderLimit ?? ''}/></label>
        <label>{t('profile.secondOtp')}<input name="secondOtpThreshold" type="number" min="0.01" step="0.01" defaultValue={data.preferences.secondOtpThreshold ?? ''}/></label></div>
        <p className="field-hint">{t('profile.optionalLimits')}</p>
        <button type="submit" className="button button-primary">{t('profile.savePreferences')}</button>
      </fieldset>
      {(markets.error || sectors.error) && <p className="form-error" role="alert">{markets.error || sectors.error}</p>}
    </form></Card>}
    <Card title={t('profile.password')}><form onSubmit={password}><fieldset className="api-fields" disabled={action.busy}>
      <label>{t('profile.currentPassword')}<input type="password" name="currentPassword" autoComplete="current-password" required/></label>
      <label>{t('acc.reset.newPassword')}<input type="password" name="newPassword" autoComplete="new-password" minLength={10} required aria-describedby="profile-password-rule"/></label>
      <p className="field-hint" id="profile-password-rule">{t('acc.reset.passwordHint')}</p>
      <label>{t('acc.reset.confirmPassword')}<input type="password" name="confirmPassword" autoComplete="new-password" minLength={10} required/></label>
      {passwordError && <p className="form-error" role="alert">{passwordError}</p>}
      <button type="submit" className="button button-primary">{t('profile.savePassword')}</button>
    </fieldset></form></Card>
  </>}</Result>{action.error && <p className="form-error" role="alert">{action.error}</p>}{!management && <Preferences revision={revision} refresh={refresh}/>}</div>
}
