import { motion } from 'motion/react'
import type { ViewState } from '../../../shared/types.ts'
import { call, duration, utc } from '../lib.ts'
import { Card, Page } from '../ui.tsx'

export function Summary({ s }: { s: ViewState }) {
  const r = s.lastSummary
  if (!r) return null
  const facts: [string, string | number][] = [['Duração', duration(r.endedAt - r.startedAt)], ['Pousos', r.landings], ['Decolagens', r.takeoffs], ['Voos assumidos', r.handled.length]]
  const short = r.endedAt - r.startedAt < 30 * 60_000 && !r.demo
  return (
    <Page title="Sessão encerrada" subtitle={<><span className="mono">{r.callsign}</span>, das {utc(r.startedAt, false)} às {utc(r.endedAt, false)} UTC</>}>
      <div className="stats">
        {facts.map(([k, v], i) => <motion.section key={k} className="card fact" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }}><strong>{v}</strong><small>{k}</small></motion.section>)}
      </div>
      {short && <p className="banner">Foram menos de 30 minutos. A IVAO pede esse mínimo de conexão, então confira se já pode desconectar no Aurora.</p>}
      <Card title="Voos que você assumiu">{r.handled.length ? <div className="chips">{r.handled.map((c) => <span key={c} className="tag mono">{c}</span>)}</div> : <p className="empty">Nenhum voo foi assumido no Aurora nesta sessão.</p>}</Card>
      <div className="row"><button className="btn accent big" onClick={() => void call('goHome')}>Voltar ao painel</button></div>
    </Page>
  )
}
