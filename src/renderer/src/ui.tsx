import { Check, Copy } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import type { CheckState, LinkState } from '../../shared/types.ts'
import { t } from '../../shared/i18n.ts'

const LIGHTS: Record<LinkState | CheckState, string> = { ok: 'ok', waiting: 'wait', off: 'off', problem: 'bad', skip: 'off' }
export const Light = ({ state }: { state: LinkState | CheckState }) => <i className={`light ${LIGHTS[state]}`} />

export function Card({ title, tag, children, className = '' }: { title?: ReactNode; tag?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{title && <header className="card-head"><h2>{title}</h2>{tag}</header>}{children}</section>
}

export function Page({ title, subtitle, aside, children }: { title: string; subtitle: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <motion.div className="page" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6, transition: { duration: 0.1 } }}>
      <header className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{aside}</header>
      {children}
    </motion.div>
  )
}

export function Switch({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="switch-row" onClick={() => onChange(!on)}>
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <i className={`switch ${on ? 'on' : ''}`}><motion.i layout /></i>
    </button>
  )
}

export function Slider({ label, value, min, max, step = 1, unit, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (v: number) => void }) {
  const [v, set] = useState(value)
  useEffect(() => set(value), [value])
  return (
    <label className="slider"><span><b>{label}</b><em className="mono">{v} {unit}</em></span>
      <input type="range" min={min} max={max} step={step} value={v} style={{ '--fill': `${((v - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={(e) => set(+e.target.value)} onPointerUp={() => onChange(v)} onKeyUp={() => onChange(v)} />
    </label>
  )
}

/** Single choice, with the highlight sliding to the selected option. */
export function Segments<T extends string>({ id, value, options, onChange }: { id: string; value: T; options: { value: T; label: string; hint?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="segments" role="radiogroup">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.value === value && <motion.i layoutId={`seg-${id}`} className="segment-on" />}
          <span><b>{o.label}</b>{o.hint && <small>{o.hint}</small>}</span>
        </button>
      ))}
    </div>
  )
}

export function CopyButton({ text, onCopied, label = t('Copy') }: { text: string; onCopied?: () => void; label?: string }) {
  const [done, setDone] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button type="button" className={`btn small ${done ? 'done' : ''}`} disabled={!text} aria-label={`${label} ${text}`}
      onClick={async () => { await window.atc.copy(text); setDone(true); onCopied?.(); clearTimeout(timer.current); timer.current = setTimeout(() => setDone(false), 1500) }}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={done ? 'y' : 'n'} className="btn-in" initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }}>
          {done ? <><Check size={15} />{t('Copied')}</> : <><Copy size={15} />{label}</>}
        </motion.span>
      </AnimatePresence>
    </button>
  )
}

/** Time with centered colons: in B612 Mono they stick to the digit on the left. */
export const Digits = ({ children }: { children: string }) => <>{children.split(':').map((part, i) => <Fragment key={i}>{i > 0 && <i className="colon">:</i>}{part}</Fragment>)}</>
