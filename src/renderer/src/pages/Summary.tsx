import { motion } from 'motion/react'
import type { ViewState } from '../../../shared/types.ts'
import { call, duration, utc } from '../lib.ts'
import { Card, Page } from '../ui.tsx'
import { t } from '../../../shared/i18n.ts'

export function Summary({ s }: { s: ViewState }) {
  const r = s.lastSummary
  if (!r) return null
  const facts: [string, string | number][] = [[t('Duration'), duration(r.endedAt - r.startedAt)], [t('Landings'), r.landings], [t('Takeoffs'), r.takeoffs], [t('Flights assumed'), r.handled.length]]
  const short = r.endedAt - r.startedAt < 30 * 60_000 && !r.demo
  return (
    <Page title={t('Session ended')} subtitle={<><span className="mono">{r.callsign}</span>, {t('from {a} to {b} UTC', { a: utc(r.startedAt, false), b: utc(r.endedAt, false) })}</>}>
      <div className="stats">
        {facts.map(([k, v], i) => <motion.section key={k} className="card fact" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }}><strong>{v}</strong><small>{k}</small></motion.section>)}
      </div>
      {short && <p className="banner">{t('It was less than 30 minutes. IVAO asks for that minimum connection time, so check whether you can disconnect in Aurora yet.')}</p>}
      <Card title={t('Flights you assumed')}>{r.handled.length ? <div className="chips">{r.handled.map((c) => <span key={c} className="tag mono">{c}</span>)}</div> : <p className="empty">{t('No flight was assumed in Aurora during this session.')}</p>}</Card>
      <div className="row"><button className="btn accent big" onClick={() => void call('goHome')}>{t('Back to the dashboard')}</button></div>
    </Page>
  )
}
