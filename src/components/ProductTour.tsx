import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/i18n/I18n'
import { Icon } from './Icon'

const steps = [
  { section: 'overview', target: '.workspace-summary', icon: 'grid' },
  { section: 'market', target: '.order-filters', icon: 'chart' },
  { section: 'funds', target: '.card form', icon: 'wallet' },
  { section: 'orders', target: '.dashboard-main .card', icon: 'orders' },
] as const

export default function ProductTour({ navigate, finish }: { navigate: (section: typeof steps[number]['section']) => void; finish: () => void }) {
  const { t } = useI18n()
  const [step, setStep] = useState(0)
  const [target, setTarget] = useState<DOMRect | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.current?.showModal()
    return () => { dialog.current?.close(); if (previous?.isConnected) previous.focus() }
  }, [])
  useEffect(() => {
    navigate(steps[step].section)
    heading.current?.focus()
    const update = () => setTarget(document.querySelector(steps[step].target)?.getBoundingClientRect() ?? null)
    const timer = window.setTimeout(update, 400)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => { clearTimeout(timer); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true) }
  }, [step])
  return <dialog ref={dialog} className="product-tour" aria-labelledby="tour-title" aria-describedby="tour-copy" onCancel={event => { event.preventDefault(); finish() }}>
    {target && <span className="tour-spotlight" aria-hidden="true" style={{ top: Math.max(4, target.top - 5), left: Math.max(4, target.left - 5), width: Math.min(target.width + 10, window.innerWidth - 8), height: Math.min(target.height + 10, window.innerHeight - 8) }}/>}
    <div className="tour-top"><span className="section-tag">{t('ux.tourLabel')}</span><button type="button" className="icon-button" aria-label={t('common.closeWindow')} onClick={finish}><Icon name="close"/></button></div>
    <div className="tour-icon"><Icon name={steps[step].icon} size={26}/></div>
    <p className="card-note" role="status">{t('ux.tourProgress', { current: step + 1, total: steps.length })}</p>
    <h2 ref={heading} id="tour-title" tabIndex={-1}>{t('ux.tourTitle.' + step)}</h2>
    <p id="tour-copy">{t('ux.tourCopy.' + step)}</p>
    <div className="tour-dots" aria-hidden="true">{steps.map((_, i) => <i key={i} className={i === step ? 'active' : ''}/>)}</div>
    <div className="tour-actions"><button type="button" className="text-link" onClick={step ? () => setStep(step - 1) : finish}>{t(step ? 'ux.back' : 'ux.skipTour')}</button><button type="button" className="button button-primary" onClick={step === steps.length - 1 ? finish : () => setStep(step + 1)}>{t(step === steps.length - 1 ? 'ux.tourFinish' : 'ux.next')}<Icon name="arrow" size={16}/></button></div>
  </dialog>
}
