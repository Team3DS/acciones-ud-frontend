import { useState } from 'react'
import { Icon } from '@/components/Icon'
import { useI18n } from '@/i18n/I18n'
import { Card } from './Resources'

type HelpSection = 'market' | 'funds' | 'orders' | 'premium' | 'administration' | 'business' | 'profile'
export default function HelpCenter({ navigate, startTour, investor, administrator, executive }: { navigate: (section: HelpSection) => void; startTour: () => void; investor: boolean; administrator: boolean; executive: boolean }) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const questionKeys = investor ? ['1', '2', '3', '4', '5', '6'] : [...(administrator ? ['administration'] : []), ...(executive ? ['business'] : []), 'profile', 'notifications']
  const questionPrefix = investor ? 'ux.help' : 'management.help'
  const questions = questionKeys.filter(key => (t(questionPrefix + 'Q.' + key) + t(questionPrefix + 'A.' + key)).toLocaleLowerCase().includes(query.toLocaleLowerCase()))
  const sections: { section: HelpSection; icon: string }[] = investor
    ? [{ section: 'market', icon: 'chart' }, { section: 'funds', icon: 'wallet' }, { section: 'orders', icon: 'orders' }, { section: 'premium', icon: 'crown' }]
    : [...(administrator ? [{ section: 'administration' as const, icon: 'shield' }] : []), ...(executive ? [{ section: 'business' as const, icon: 'chart' }] : []), { section: 'profile', icon: 'sun' }]
  return <div className="help-center">
    <section className="help-hero" aria-labelledby="help-title"><span className="preview-icon"><Icon name={investor ? 'help' : 'shield'} size={30}/></span><div><p className="section-tag">{t(investor ? 'ux.helpEyebrow' : 'management.helpEyebrow')}</p><h2 id="help-title">{t(investor ? 'ux.helpTitle' : 'management.helpTitle')}</h2><p>{t(investor ? 'ux.helpCopy' : administrator ? 'management.helpCopy.admin' : 'management.helpCopy.executive')}</p></div>{investor && <button type="button" className="button button-primary" onClick={startTour}>{t('ux.restartTour')}<Icon name="arrow" size={16}/></button>}</section>
    <div className={'help-guide-grid' + (investor ? '' : ' management-help-grid')}>{sections.map(({ section, icon }) => <article className="card help-guide" key={section}><span className="preview-icon"><Icon name={icon}/></span><h3>{t((investor ? 'ux.helpCard.' : 'management.helpCard.') + section)}</h3><p>{t((investor ? 'ux.helpCardCopy.' : 'management.helpCardCopy.') + section)}</p><button type="button" className="text-link" onClick={() => navigate(section)}>{t('ux.helpOpen')}<Icon name="arrow" size={16}/></button></article>)}</div>
    <Card title={t('ux.faqTitle')}><label className="help-search" htmlFor="help-search">{t('ux.helpSearch')}<input id="help-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={t(investor ? 'ux.helpPlaceholder' : 'management.helpPlaceholder')}/></label><div className="help-questions">{questions.map(key => <details key={key}><summary>{t(questionPrefix + 'Q.' + key)}</summary><p>{t(questionPrefix + 'A.' + key)}</p></details>)}</div>{!questions.length && <p role="status" className="empty-state">{t('ux.helpEmpty')}</p>}</Card>
  </div>
}
