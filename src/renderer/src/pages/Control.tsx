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
import { t } from '../../../shared/i18n.ts'

type Column = 'arr' | 'dep' | 'other'

export function Control({ s }: { s: ViewState }) {
  const plan = s.plan!
  const [ending, setEnding] = useState(false)
  const [picked, setPicked] = useState('')
  const [tab, setTab] = useState<Column>('arr')
  const [drawer, setDrawer] = useState(false)
  // A flight clicked in Aurora shows up here, and one clicked here shows up in Aurora.
  useEffect(() => { if (s.selected) setPicked(s.selected) }, [s.selected])
  const flight = s.flights.find((f) => f.callsign === picked)
  const flagged = useMemo(() => new Map(s.alerts.filter((a) => a.callsign).reverse().map((a) => [a.callsign!, a])), [s.alerts])
  const by = { arr: s.flights.filter((f) => f.kind === 'arr'), dep: s.flights.filter((f) => f.kind === 'dep'), other: s.flights.filter((f) => f.kind === 'other') }
  const ground = plan.position === 'DEL' || plan.position === 'GND'
  const names: Record<Column, string> = { arr: t('Arrivals'), dep: t('Departures'), other: t('In the area') }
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
        {!by[k].length && <p className="empty">{k === 'arr' ? t('Nobody arriving in the next {min} minutes.', { min: s.settings.arrivalHorizonMin }) : k === 'dep' ? t('Nobody on the apron right now.') : t('Clear area.')}</p>}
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
          <button className="btn small" onClick={() => setDrawer(false)}><X size={15} />{t('Close')}</button>
          <section className="card"><h2>METAR</h2><p className="mono raw">{s.metar?.raw ?? t('No METAR.')}</p>{s.taf && <><h2>TAF</h2><p className="mono raw">{s.taf}</p></>}</section>
          <Notams list={s.notams} status={s.notamStatus} />
          <section className="card"><h2>{t('ATC nearby')}</h2><ul className="atc">{s.onlineAtc.map((a) => <li key={a.callsign}><b className="mono">{a.callsign}</b><span className="mono">{a.frequency?.toFixed(3)}</span></li>)}{!s.onlineAtc.length && <li className="empty">{t('No position nearby is online.')}</li>}</ul></section>
          <a className="link" href={`https://vectoratc.vercel.app/${plan.airports[0]?.toLowerCase()}`} target="_blank" rel="noreferrer">{t('Charts on Vector ATC')}<ExternalLink size={13} /></a>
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
  const bad = s.links.aurora.state !== 'ok' ? t('Aurora is not answering') : s.auroraCallsign !== plan.callsign ? t('Aurora is off position') : s.links.network.state !== 'ok' ? t('IVAO network is not answering') : ''
  return (
    <header className="top">
      <div className="top-clock mono"><Digits>{utc(s.now, !s.compact)}</Digits><small>{s.compact ? 'UTC' : plan.callsign}{s.startedAt && !s.compact ? `, ${duration(s.now - s.startedAt)}` : ''}</small></div>
      <dl>
        <div><dt>ATIS</dt><dd className="mono letter"><AnimatePresence mode="popLayout"><motion.span key={s.atis?.letter} initial={{ y: -14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 14, opacity: 0 }}>{s.atis?.letter || '-'}</motion.span></AnimatePresence></dd></div>
        <div><dt>{t('Landing')}</dt><dd className="mono arr">{active.arr.join(' ') || '-'}</dd></div>
        <div><dt>{t('Takeoff')}</dt><dd className="mono dep">{active.dep.join(' ') || '-'}</dd></div>
        <div className="top-wind"><dt className={c && c.head < 0 ? 'tail' : ''} title={c ? t('Components on runway {rwy}', { rwy: id! }) : undefined}>{c ? `${c.head < 0 ? t('tail {kt}', { kt: -c.head }) : t('head {kt}', { kt: c.head })}${c.cross ? `, ${t('cross {kt}', { kt: `${c.cross}${t(c.side)}` })}` : ''}` : t('Wind')}</dt><dd className="mono">{formatWind(s.metar?.wind ?? null)}</dd></div>
        <div><dt>QNH</dt><dd className="mono">{s.metar?.qnh ?? '-'}</dd></div>
        <div><dt>TL / TA</dt><dd className="mono">{plan.tl || '-'} / {plan.ta || '-'}</dd></div>
      </dl>
      <div className="top-actions">
        <AnimatePresence>{bad && <motion.span className="tag bad" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }}>{bad}</motion.span>}</AnimatePresence>
        {!s.compact && <button className="btn small" onClick={onDrawer}><WindIcon size={15} />{t('METAR and NOTAM')}</button>}
        <button className="btn small" title={s.compact ? t('Back to normal size') : t('A strip that stays on top, next to Aurora')} onClick={() => void window.atc.compact(!s.compact)}>{s.compact ? <><Maximize2 size={15} />{t('Expand')}</> : <><PanelRightClose size={15} />{t('Compact')}</>}</button>
        {!s.compact && <button className="btn small" onClick={onEnd}><LogOut size={15} />{t('End')}</button>}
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
      <span className="s-call"><b className="mono">{f.callsign}</b><small>{f.type || (f.hasPlan ? t('no type') : t('no plan'))}{f.wake && <em className={`wake ${f.wake}`}>{f.wake}</em>}</small></span>
      <span className="s-place mono"><b>{f.kind === 'arr' ? f.dep || '----' : f.arr || '----'}</b><small>{f.kind === 'other' ? f.dep : f.assigned?.gate || f.level.replace(/^F/, 'FL')}</small></span>
      <span className="s-alt mono"><b>{f.onGround ? `${f.gs} kt` : level(f)}</b><small>{f.assigned?.altitude ? t('to {level}', { level: f.assigned.altitude }) : f.onGround ? '' : `${f.gs} kt`}</small></span>
      <span className="s-sqk mono"><b>{f.squawk}</b><small>{f.assigned?.squawk && f.assigned.squawk !== f.squawk && !/^7[567]00$/.test(f.squawk) ? t('set {code}', { code: f.assigned.squawk }) : ''}</small></span>
      <span className="s-time"><b>{f.kind === 'arr' ? (f.onGround ? t('Landed') : `${Math.round(f.etaMin ?? 0)} min`) : t(PHASE_NAMES[f.phase])}</b><small>{f.kind === 'arr' ? (f.onGround ? '' : `${Math.round(f.distance ?? 0)} NM`) : f.kind === 'dep' && !f.onGround ? `${Math.round(f.distance ?? 0)} NM` : ''}{note && <StickyNote size={12} aria-label={t('Has a note')} />}</small></span>
    </motion.button>
  )
}

/** After each heavier departure, offers the wake interval. It starts only on a click. */
function WakeHint({ flights, timers }: { flights: Flight[]; timers: ViewState['timers'] }) {
  const leader = flights.filter((f) => f.phase === 'rolling' || (f.phase === 'climb' && (f.distance ?? 99) < 4)).sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))[0]
  const seconds = leader ? departureWakeSeconds(leader.wake, leader.wake === 'H' ? 'M' : 'L') : null
  if (!leader || !seconds || timers.some((x) => x.callsign === leader.callsign)) return null
  return <motion.button className="wake-hint" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} onClick={() => void call('addTimer', t('Wake of {callsign}', { callsign: leader.callsign }), seconds, leader.callsign)}><AlarmClock size={15} />{t('Start wake timer for {callsign}: 2 min for {who}', { callsign: leader.callsign, who: leader.wake === 'H' ? t('M and L') : 'L' })}</motion.button>
}

function Alerts({ s, onPick }: { s: ViewState; onPick: (c: string) => void }) {
  return (
    <section className="alerts" aria-live="polite">
      <header><h2>{t('Alerts')}</h2><span className="count mono">{s.alerts.length}</span></header>
      <div className="alert-list">
        <AnimatePresence initial={false} mode="popLayout">
          {s.alerts.map((a) => (
            <motion.div key={a.id} layout className={`alert ${a.severity}`} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, x: 60 }}>
              <TriangleAlert size={17} />
              <button className="alert-text" disabled={!a.callsign} onClick={() => a.callsign && onPick(a.callsign)}><b>{a.title}</b><small>{a.action}</small></button>
              <button className="icon" aria-label={t('Dismiss: {title}', { title: a.title })} onClick={() => void call('dismiss', a.id)}><X size={15} /></button>
            </motion.div>
          ))}
        </AnimatePresence>
        {!s.alerts.length && <p className="empty">{t('Nothing needs you.')}</p>}
      </div>
    </section>
  )
}

function Selected({ f, s }: { f?: Flight; s: ViewState }) {
  const [note, setNote] = useState(f ? s.notes[f.callsign] ?? '' : '')
  if (!f) return <section className="selected none"><h2>{t('Selected flight')}</h2><p className="empty">{t('Click a flight here or in Aurora.')}</p></section>
  return (
    <motion.section className={`selected ${f.kind}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <header><h2 className="mono">{f.callsign}</h2><button className="btn small" onClick={() => void call('select', f.callsign).catch(() => {})}><Crosshair size={14} />{t('Show in Aurora')}</button></header>
      <dl><div><dt>{t('Route')}</dt><dd className="mono">{t('{from} to {to}', { from: f.dep || '----', to: f.arr || '----' })}</dd></div><div><dt>{t('Aircraft')}</dt><dd className="mono">{f.type || '-'} {f.wake && `/ ${f.wake}`}</dd></div><div><dt>{t('Requested level')}</dt><dd className="mono">{f.level.replace(/^F/, 'FL') || '-'}</dd></div><div><dt>{t('With')}</dt><dd className="mono">{f.assumedBy || t('nobody')}</dd></div></dl>
      {f.route && <p className="mono raw">{f.route}</p>}
      {f.remarks && <details><summary>{t('Flight plan remarks')}</summary><p className="mono raw">{f.remarks}</p></details>}
      <input value={note} maxLength={200} placeholder={t('Note about this flight')} aria-label={t('Note about this flight')} onChange={(e) => setNote(e.target.value)} onBlur={() => void call('note', f.callsign, note.trim())} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      <div className="remind"><AlarmClock size={15} /><span>{t('Remind in')}</span>{[1, 3, 5].map((m) => <button key={m} className="btn small" aria-label={t('Remind in {min} min', { min: m })} onClick={() => void call('addTimer', t('Call {callsign}', { callsign: f.callsign }), m * 60, f.callsign)}>{m} min</button>)}</div>
    </motion.section>
  )
}

function Timers({ s }: { s: ViewState }) {
  const [label, setLabel] = useState('')
  const add = (m: number) => { void call('addTimer', label.trim() || t('{min} min timer', { min: m }), m * 60); setLabel('') }
  return (
    <section className="timers">
      <header><h2>Timers</h2></header>
      <div className="timer-list"><AnimatePresence initial={false}>
        {[...s.timers].sort((a, b) => a.endsAt - b.endsAt).map((x) => {
          const left = x.endsAt - s.now
          return <motion.div key={x.id} layout className={`timer ${left <= 0 ? 'over' : left < 15_000 ? 'near' : ''}`} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}><b className="mono"><Digits>{countdown(left)}</Digits></b><span>{x.label}</span><button className="icon" aria-label={t('Remove {name}', { name: x.label })} onClick={() => void call('removeTimer', x.id)}><X size={15} /></button></motion.div>
        })}
      </AnimatePresence></div>
      <div className="row timer-new"><input value={label} maxLength={60} placeholder={t('Name')} aria-label={t('Timer name')} onChange={(e) => setLabel(e.target.value)} />{[1, 2, 5].map((m) => <button key={m} className="btn small" aria-label={t('{min} min timer', { min: m })} onClick={() => add(m)}>{m} min</button>)}</div>
    </section>
  )
}

function EndDialog({ s, onClose }: { s: ViewState; onClose: () => void }) {
  const minutes = s.startedAt ? (s.now - s.startedAt) / 60_000 : 0
  const early = minutes < 30 && !s.demo
  const mine = s.flights.filter((f) => f.assumedBy === s.plan!.callsign)
  return (
    <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="wizard small" role="alertdialog" aria-modal aria-label={t('End the session')} initial={{ y: 20 }} animate={{ y: 0 }} exit={{ y: 12 }} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="wizard-body"><h2>{t('End the session?')}</h2>
          {early && <p>{t('You have been on position for {min} min. IVAO asks for at least 30 minutes of connection.', { min: Math.floor(minutes) })}</p>}
          {mine.length > 0 && <p>{t('Still with you:')} <span className="mono">{mine.map((f) => f.callsign).join(', ')}</span>. {t('Transfer or release them in Aurora.')}</p>}
          <p>{t('The app stops following the traffic. You still disconnect in Aurora.')}</p></div>
        <footer><button className="btn" autoFocus onClick={onClose}>{t('Keep controlling')}</button><button className="btn accent" onClick={() => void call('finish')}>{t('End')}</button></footer>
      </motion.div>
    </motion.div>
  )
}
