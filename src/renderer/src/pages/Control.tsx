import { AlarmClock, Crosshair, ExternalLink, LogOut, Maximize2, PanelRightClose, StickyNote, TriangleAlert, Wind as WindIcon, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { PHASE_NAMES } from '../../../shared/flights.ts'
import { formatWind } from '../../../shared/metar.ts'
import { windComponents } from '../../../shared/runway.ts'
import type { Alert, Flight, ViewState } from '../../../shared/types.ts'
import { departureWakeSeconds } from '../../../shared/wake.ts'
import { call, countdown, duration, utc } from '../lib.ts'
import { Digits } from '../ui.tsx'
import { Notams } from './Session.tsx'

type Column = 'arr' | 'dep' | 'other'

export function Control({ s }: { s: ViewState }) {
  const plan = s.plan!
  const [ending, setEnding] = useState(false)
  const [picked, setPicked] = useState('')
  const [tab, setTab] = useState<Column>('arr')
  const [drawer, setDrawer] = useState(false)
  // Quem é clicado no Aurora aparece aqui, e quem é clicado aqui aparece no Aurora.
  useEffect(() => { if (s.selected) setPicked(s.selected) }, [s.selected])
  const flight = s.flights.find((f) => f.callsign === picked)
  const flagged = useMemo(() => new Map(s.alerts.filter((a) => a.callsign).reverse().map((a) => [a.callsign!, a])), [s.alerts])
  const by = { arr: s.flights.filter((f) => f.kind === 'arr'), dep: s.flights.filter((f) => f.kind === 'dep'), other: s.flights.filter((f) => f.kind === 'other') }
  const ground = plan.position === 'DEL' || plan.position === 'GND'
  const names: Record<Column, string> = { arr: 'Chegadas', dep: 'Saídas', other: 'Na área' }
  const order: Column[] = [...(ground ? (['dep', 'arr'] as const) : (['arr', 'dep'] as const)), ...(by.other.length && !ground && plan.position !== 'TWR' ? (['other'] as const) : [])]
  const pick = (c: string) => { setPicked(c); void call('select', c).catch(() => {}) }

  const column = (k: Column) => (
    <section key={k} className={`bay ${k}`}>
      <header><h2>{names[k]}</h2><span className="count mono">{by[k].length}</span></header>
      {k === 'dep' && <WakeHint flights={by.dep} timers={s.timers} />}
      <div className="bay-list">
        <AnimatePresence initial={false}>
          {by[k].map((f) => <Strip key={f.callsign} f={f} me={plan.callsign} alert={flagged.get(f.callsign)} note={s.notes[f.callsign]} on={f.callsign === picked} onPick={() => pick(f.callsign)} />)}
        </AnimatePresence>
        {!by[k].length && <p className="empty">{k === 'arr' ? `Ninguém chegando nos próximos ${s.settings.arrivalHorizonMin} minutos.` : k === 'dep' ? 'Ninguém no pátio agora.' : 'Área livre.'}</p>}
      </div>
    </section>
  )

  return (
    <motion.div className={`control ${s.compact ? 'is-compact' : ''}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
      <Header s={s} onEnd={() => setEnding(true)} onDrawer={() => setDrawer(!drawer)} />
      <div className="control-body">
        {s.compact ? <>
          <Alerts s={s} onPick={pick} />
          <div className="tabs">{order.map((k) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{tab === k && <motion.i layoutId="tab" />}<span>{names[k]} {by[k].length}</span></button>)}</div>
          {column(order.includes(tab) ? tab : order[0])}
          <Timers s={s} />
        </> : <>
          <div className="bays">{order.map(column)}</div>
          <aside className="rail"><Alerts s={s} onPick={pick} /><Selected key={picked} f={flight} s={s} /><Timers s={s} /></aside>
        </>}
      </div>
      <AnimatePresence>
        {drawer && <motion.aside className="drawer" initial={{ x: 420 }} animate={{ x: 0 }} exit={{ x: 420 }}>
          <button className="btn small" onClick={() => setDrawer(false)}><X size={15} />Fechar</button>
          <section className="card"><h2>METAR</h2><p className="mono raw">{s.metar?.raw ?? 'Sem METAR.'}</p>{s.taf && <><h2>TAF</h2><p className="mono raw">{s.taf}</p></>}</section>
          <Notams list={s.notams} status={s.notamStatus} />
          <section className="card"><h2>ATC por perto</h2><ul className="atc">{s.onlineAtc.map((a) => <li key={a.callsign}><b className="mono">{a.callsign}</b><span className="mono">{a.frequency?.toFixed(3)}</span></li>)}{!s.onlineAtc.length && <li className="empty">Nenhuma posição próxima online.</li>}</ul></section>
          <a className="link" href={`https://vectoratc.vercel.app/${plan.airports[0]?.toLowerCase()}`} target="_blank" rel="noreferrer">Cartas no Vector ATC<ExternalLink size={13} /></a>
        </motion.aside>}
        {ending && <EndDialog s={s} onClose={() => setEnding(false)} />}
      </AnimatePresence>
    </motion.div>
  )
}

function Header({ s, onEnd, onDrawer }: { s: ViewState; onEnd: () => void; onDrawer: () => void }) {
  const plan = s.plan!
  const active = s.atis && (s.atis.arr.length || s.atis.dep.length) ? s.atis : plan
  const main = s.airports[0]
  const id = active.arr[0] ?? active.dep[0]
  const heading = main?.runways.find((r) => r.id === id)?.heading
  const c = heading !== undefined ? windComponents(heading, s.metar?.wind ?? null) : null
  const bad = s.links.aurora.state !== 'ok' ? 'Aurora sem resposta' : s.auroraCallsign !== plan.callsign ? 'Aurora fora da posição' : s.links.network.state !== 'ok' ? 'Rede IVAO sem resposta' : ''
  return (
    <header className="top">
      <div className="top-clock mono"><Digits>{utc(s.now, !s.compact)}</Digits><small>{s.compact ? 'UTC' : plan.callsign}{s.startedAt && !s.compact ? `, ${duration(s.now - s.startedAt)}` : ''}</small></div>
      <dl>
        <div><dt>ATIS</dt><dd className="mono letter"><AnimatePresence mode="popLayout"><motion.span key={s.atis?.letter} initial={{ y: -14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 14, opacity: 0 }}>{s.atis?.letter || '-'}</motion.span></AnimatePresence></dd></div>
        <div><dt>Pouso</dt><dd className="mono arr">{active.arr.join(' ') || '-'}</dd></div>
        <div><dt>Decolagem</dt><dd className="mono dep">{active.dep.join(' ') || '-'}</dd></div>
        <div className="top-wind"><dt className={c && c.head < 0 ? 'tail' : ''} title={c ? `Componentes na pista ${id}` : undefined}>{c ? `${c.head < 0 ? `cauda ${-c.head}` : `proa ${c.head}`}${c.cross ? `, través ${c.cross}${c.side}` : ''}` : 'Vento'}</dt><dd className="mono">{formatWind(s.metar?.wind ?? null)}</dd></div>
        <div><dt>QNH</dt><dd className="mono">{s.metar?.qnh ?? '-'}</dd></div>
        <div><dt>TL / TA</dt><dd className="mono">{plan.tl || '-'} / {plan.ta || '-'}</dd></div>
      </dl>
      <div className="top-actions">
        <AnimatePresence>{bad && <motion.span className="tag bad" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }}>{bad}</motion.span>}</AnimatePresence>
        {!s.compact && <button className="btn small" onClick={onDrawer}><WindIcon size={15} />METAR e NOTAM</button>}
        <button className="btn small" title={s.compact ? 'Voltar ao tamanho normal' : 'Faixa sempre visível ao lado do Aurora'} onClick={() => void window.atc.compact(!s.compact)}>{s.compact ? <><Maximize2 size={15} />Expandir</> : <><PanelRightClose size={15} />Compacto</>}</button>
        {!s.compact && <button className="btn small" onClick={onEnd}><LogOut size={15} />Encerrar</button>}
      </div>
    </header>
  )
}

const level = (f: Flight) => (f.altitude >= 18000 ? `FL${String(Math.round(f.altitude / 100)).padStart(3, '0')}` : `${Math.round(f.altitude / 100) * 100}`)

function Strip({ f, me, alert, note, on, onPick }: { f: Flight; me: string; alert?: Alert; note?: string; on: boolean; onPick: () => void }) {
  const cocked = alert && alert.severity !== 'info'
  const mine = f.assumedBy === me
  return (
    <motion.button layout="position" type="button" initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: cocked ? 14 : 0 }} exit={{ opacity: 0, x: -60, transition: { duration: 0.18 } }} whileTap={{ scale: 0.985 }}
      className={`strip ${f.kind} ${f.phase} ${on ? 'on' : ''} ${alert ? alert.severity : ''} ${mine ? 'mine' : ''}`} onClick={onPick} title={alert?.action}>
      <span className="s-call"><b className="mono">{f.callsign}</b><small>{f.type || (f.hasPlan ? 'sem tipo' : 'sem plano')}{f.wake && <em className={`wake ${f.wake}`}>{f.wake}</em>}</small></span>
      <span className="s-place mono"><b>{f.kind === 'arr' ? f.dep || '----' : f.arr || '----'}</b><small>{f.kind === 'other' ? f.dep : f.assigned?.gate || f.level.replace(/^F/, 'FL')}</small></span>
      <span className="s-alt mono"><b>{f.onGround ? `${f.gs} kt` : level(f)}</b><small>{f.assigned?.altitude ? `para ${f.assigned.altitude}` : f.onGround ? '' : `${f.gs} kt`}</small></span>
      <span className="s-sqk mono"><b>{f.squawk}</b><small>{f.assigned?.squawk && f.assigned.squawk !== f.squawk && !/^7[567]00$/.test(f.squawk) ? `dar ${f.assigned.squawk}` : ''}</small></span>
      <span className="s-time"><b>{f.kind === 'arr' ? (f.onGround ? 'Pousou' : `${Math.round(f.etaMin ?? 0)} min`) : PHASE_NAMES[f.phase]}</b><small>{f.kind === 'arr' ? (f.onGround ? '' : `${Math.round(f.distance ?? 0)} NM`) : f.kind === 'dep' && !f.onGround ? `${Math.round(f.distance ?? 0)} NM` : ''}{note && <StickyNote size={12} aria-label="Tem nota" />}</small></span>
    </motion.button>
  )
}

/** Depois de cada decolagem pesada, oferece o intervalo de esteira. Só começa com um clique. */
function WakeHint({ flights, timers }: { flights: Flight[]; timers: ViewState['timers'] }) {
  const leader = flights.filter((f) => f.phase === 'rolling' || (f.phase === 'climb' && (f.distance ?? 99) < 4)).sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))[0]
  const seconds = leader ? departureWakeSeconds(leader.wake, leader.wake === 'H' ? 'M' : 'L') : null
  if (!leader || !seconds || timers.some((t) => t.callsign === leader.callsign)) return null
  return <motion.button className="wake-hint" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} onClick={() => void call('addTimer', `Esteira de ${leader.callsign}`, seconds, leader.callsign)}><AlarmClock size={15} />Iniciar esteira de {leader.callsign}: 2 min para {leader.wake === 'H' ? 'M e L' : 'L'}</motion.button>
}

function Alerts({ s, onPick }: { s: ViewState; onPick: (c: string) => void }) {
  return (
    <section className="alerts" aria-live="polite">
      <header><h2>Avisos</h2><span className="count mono">{s.alerts.length}</span></header>
      <div className="alert-list">
        <AnimatePresence initial={false} mode="popLayout">
          {s.alerts.map((a) => (
            <motion.div key={a.id} layout className={`alert ${a.severity}`} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, x: 60 }}>
              <TriangleAlert size={17} />
              <button className="alert-text" disabled={!a.callsign} onClick={() => a.callsign && onPick(a.callsign)}><b>{a.title}</b><small>{a.action}</small></button>
              <button className="icon" aria-label={`Dispensar: ${a.title}`} onClick={() => void call('dismiss', a.id)}><X size={15} /></button>
            </motion.div>
          ))}
        </AnimatePresence>
        {!s.alerts.length && <p className="empty">Nada pedindo atenção.</p>}
      </div>
    </section>
  )
}

function Selected({ f, s }: { f?: Flight; s: ViewState }) {
  const [note, setNote] = useState(f ? s.notes[f.callsign] ?? '' : '')
  if (!f) return <section className="selected none"><h2>Voo selecionado</h2><p className="empty">Clique em um voo aqui ou no Aurora.</p></section>
  return (
    <motion.section className={`selected ${f.kind}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <header><h2 className="mono">{f.callsign}</h2><button className="btn small" onClick={() => void call('select', f.callsign).catch(() => {})}><Crosshair size={14} />Ver no Aurora</button></header>
      <dl><div><dt>Rota</dt><dd className="mono">{f.dep || '----'} para {f.arr || '----'}</dd></div><div><dt>Aeronave</dt><dd className="mono">{f.type || '-'} {f.wake && `/ ${f.wake}`}</dd></div><div><dt>Nível pedido</dt><dd className="mono">{f.level.replace(/^F/, 'FL') || '-'}</dd></div><div><dt>Com</dt><dd className="mono">{f.assumedBy || 'ninguém'}</dd></div></dl>
      {f.route && <p className="mono raw">{f.route}</p>}
      {f.remarks && <details><summary>Observações do plano</summary><p className="mono raw">{f.remarks}</p></details>}
      <input value={note} maxLength={200} placeholder="Nota sobre este voo" aria-label="Nota sobre este voo" onChange={(e) => setNote(e.target.value)} onBlur={() => void call('note', f.callsign, note.trim())} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      <div className="remind"><AlarmClock size={15} /><span>Lembrar em</span>{[1, 3, 5].map((m) => <button key={m} className="btn small" aria-label={`Lembrar em ${m} min`} onClick={() => void call('addTimer', `Chamar ${f.callsign}`, m * 60, f.callsign)}>{m} min</button>)}</div>
    </motion.section>
  )
}

function Timers({ s }: { s: ViewState }) {
  const [label, setLabel] = useState('')
  const add = (m: number) => { void call('addTimer', label.trim() || `Timer de ${m} min`, m * 60); setLabel('') }
  return (
    <section className="timers">
      <header><h2>Timers</h2></header>
      <div className="timer-list"><AnimatePresence initial={false}>
        {[...s.timers].sort((a, b) => a.endsAt - b.endsAt).map((t) => {
          const left = t.endsAt - s.now
          return <motion.div key={t.id} layout className={`timer ${left <= 0 ? 'over' : left < 15_000 ? 'near' : ''}`} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}><b className="mono"><Digits>{countdown(left)}</Digits></b><span>{t.label}</span><button className="icon" aria-label={`Remover ${t.label}`} onClick={() => void call('removeTimer', t.id)}><X size={15} /></button></motion.div>
        })}
      </AnimatePresence></div>
      <div className="row timer-new"><input value={label} maxLength={60} placeholder="Nome" aria-label="Nome do timer" onChange={(e) => setLabel(e.target.value)} />{[1, 2, 5].map((m) => <button key={m} className="btn small" aria-label={`Timer de ${m} min`} onClick={() => add(m)}>{m} min</button>)}</div>
    </section>
  )
}

function EndDialog({ s, onClose }: { s: ViewState; onClose: () => void }) {
  const minutes = s.startedAt ? (s.now - s.startedAt) / 60_000 : 0
  const early = minutes < 30 && !s.demo
  const mine = s.flights.filter((f) => f.assumedBy === s.plan!.callsign)
  return (
    <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="wizard small" role="alertdialog" aria-modal aria-label="Encerrar a sessão" initial={{ y: 20 }} animate={{ y: 0 }} exit={{ y: 12 }} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="wizard-body"><h2>Encerrar a sessão?</h2>
          {early && <p>Você está há {Math.floor(minutes)} min na posição. A IVAO pede no mínimo 30 minutos de conexão.</p>}
          {mine.length > 0 && <p>Ainda com você: <span className="mono">{mine.map((f) => f.callsign).join(', ')}</span>. Transfira ou libere no Aurora.</p>}
          <p>O app para de acompanhar o tráfego. A desconexão continua sendo feita no Aurora.</p></div>
        <footer><button className="btn" autoFocus onClick={onClose}>Continuar controlando</button><button className="btn accent" onClick={() => void call('finish')}>Encerrar</button></footer>
      </motion.div>
    </motion.div>
  )
}
