import { ArrowLeft, ArrowRight, Check, ExternalLink, MapPin, Plus, Search, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cleanLevel } from '../../../shared/atis.ts'
import { buildCallsign, POSITION_NAMES, POSITIONS } from '../../../shared/callsign.ts'
import { formatWind } from '../../../shared/metar.ts'
import { suggestRunways, windComponents } from '../../../shared/runway.ts'
import { transitionLevel } from '../../../shared/transition.ts'
import type { Airport, Notam, Plan, Position, ViewState, Wind } from '../../../shared/types.ts'
import { call } from '../lib.ts'
import { Card, CopyButton, Light, Page, Segments } from '../ui.tsx'
import { setSettings } from './Onboarding.tsx'
import { t } from '../../../shared/i18n.ts'

const STEPS = ['prepare', 'package', 'verify'] as const

export function Session({ s }: { s: ViewState }) {
  const names = { prepare: t('Prepare'), package: t('ATIS for Aurora'), verify: t('Verify') }
  const current = STEPS.findIndex((id) => id === s.stage)
  return (
    <motion.div className="session" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
      <div className="stepper">
        {STEPS.map((id, i) => (
          <motion.button key={id} layout layoutDependency={current} disabled={i > current} className={i === current ? 'on' : i < current ? 'past' : ''} animate={{ x: i === current ? 8 : 0 }} onClick={() => void call('go', id)}>
            <i>{i < current ? <Check size={13} /> : i + 1}</i>{names[id]}
          </motion.button>
        ))}
        <button className="btn quiet" onClick={() => void call('goHome')}><X size={15} />{t('Cancel')}</button>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {s.stage === 'prepare' ? <Prepare key="a" s={s} /> : s.stage === 'package' ? <Package key="b" s={s} /> : <Verify key="c" s={s} />}
      </AnimatePresence>
    </motion.div>
  )
}

// ---------- 1. Prepare ----------

function AirportSearch({ placeholder, onPick, onLeave }: { placeholder: string; onPick: (a: Airport) => void; onLeave?: () => void }) {
  const [q, setQ] = useState('')
  const [answer, setAnswer] = useState<{ q: string; list: Airport[] }>({ q: '', list: [] })
  const [active, setActive] = useState(0)
  const last = useRef('')
  useEffect(() => {
    last.current = q
    if (q.trim().length < 2) return setAnswer({ q, list: [] })
    void call('search', q).then((list: Airport[]) => { if (last.current === q) { setAnswer({ q, list }); setActive(0) } })
  }, [q])
  const found = answer.list
  const pick = (a: Airport | undefined) => { if (a) { onPick(a); setQ('') } }
  return (
    <div className="search">
      <Search size={17} />
      <input autoFocus value={q} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            // Fast typists press Enter before the list arrives. A mouse resting where the list opens does not choose.
            if (answer.q === q) pick(found[active])
            else void call('search', q).then((r: Airport[]) => pick(r[0]))
          }
          else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.max(0, Math.min(found.length - 1, i + 1))) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
          else if (e.key === 'Escape') { setQ(''); onLeave?.() }
        }} />
      <AnimatePresence>
        {(found.length > 0 || (q.trim().length >= 4 && answer.q === q)) && (
          <motion.ul initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {found.map((a, i) => <li key={a.icao}><button type="button" className={i === active ? 'on' : ''} onMouseMove={(e) => { if (e.movementX || e.movementY) setActive(i) }} onClick={() => pick(a)}><b className="mono">{a.icao}</b><span>{a.name}<small>{a.city}</small></span></button></li>)}
            {found.length === 0 && <li className="empty">{t('No airport with that name or code.')}</li>}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}

const empty: Plan = { callsign: '', position: 'TWR', airports: [], arr: [], dep: [], tl: '', ta: '', remarks: '' }

function Prepare({ s }: { s: ViewState }) {
  const [airports, setAirports] = useState<Airport[]>(s.airports)
  const [plan, setPlan] = useState<Plan>(s.plan ?? empty)
  const [middle, setMiddle] = useState(() => (s.plan ? s.plan.callsign.split('_').slice(1, -1).join('_') : ''))
  const [prefix, setPrefix] = useState(() => s.plan?.callsign.split('_')[0] ?? '')
  const [touched, setTouched] = useState(Boolean(s.plan?.byHand?.runways))
  const [tlTouched, setTlTouched] = useState(Boolean(s.plan?.byHand?.tl))
  const main = airports[0]
  const area = plan.position === 'CTR' || plan.position === 'FSS'
  const metar = main && s.metar?.icao === main.icao ? s.metar : null
  const callsign = buildCallsign(prefix || main?.icao || '', middle, plan.position)
  const suggested = useMemo(() => (main ? suggestRunways(main.runways, metar?.wind ?? null) : []), [main, metar])
  const tl = main ? transitionLevel(main.icao, +plan.ta, metar?.qnh ?? null) : null

  // Suggestions fill in by themselves until the person changes something.
  useEffect(() => { if (!touched && suggested.length) setPlan((p) => ({ ...p, arr: suggested, dep: suggested })) }, [suggested, touched])
  useEffect(() => { if (!tlTouched) setPlan((p) => ({ ...p, tl: tl?.value ?? '' })) }, [tl?.value, tlTouched])

  const draft = (p: Plan): Plan => ({ ...p, callsign, airports: airports.map((a) => a.icao), byHand: { runways: touched, tl: tlTouched } })
  // Whatever is on screen is kept, so a look at Settings does not start it over.
  useEffect(() => { if (main) void call('preview', draft(plan)) }, [plan, callsign, airports, touched, tlTouched])

  const choose = (a: Airport) => {
    setAirports([a]); setPrefix(a.icao); setTouched(false); setTlTouched(false)
    setPlan({ ...empty, position: plan.position, ta: s.settings.transitionAltitude[a.icao] ?? '' })
  }
  const toggle = (kind: 'arr' | 'dep', id: string) => { setTouched(true); setPlan((p) => ({ ...p, [kind]: p[kind].includes(id) ? p[kind].filter((x) => x !== id) : [...p[kind], id].sort() })) }
  const next = async () => {
    // Centers cover several airports and report no runways.
    await call('savePlan', { ...draft(plan), tl: cleanLevel(plan.tl), ...(area && { arr: [], dep: [] }) })
    await call('go', 'package')
  }
  const named = /^[A-Z][A-Z0-9]{3}$/.test(prefix)
  const ready = main && named && (area || (plan.arr.length > 0 && plan.dep.length > 0))

  return (
    <Page title={main ? main.name : t('Where are you controlling?')} subtitle={main ? t('{place}, elevation {ft} ft', { place: main.city || main.country, ft: main.elevation }) : t('Search by ICAO code, city or name.')}
      aside={main && <div className="callsign mono">{callsign}</div>}>
      <AirportSearch placeholder={main ? t('Change airport') : 'SBGR, Guarulhos, Congonhas...'} onPick={choose} />
      {main && <>
        <Card title={t('Position')}>
          <Segments id="pos" value={plan.position} options={POSITIONS.map((p) => ({ value: p, label: p, hint: t(POSITION_NAMES[p]) }))} onChange={(position: Position) => setPlan((p) => ({ ...p, position }))} />
          <div className="row fields">
            <label className="field short"><span>{t('Prefix')}</span><input className="mono" maxLength={4} value={prefix} onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></label>
            <label className="field short"><span>{t('Sector')}</span><input className="mono" maxLength={4} placeholder={t('optional')} value={middle} onChange={(e) => setMiddle(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></label>
            <p className="note">{t('Terminals and centers use the area code, such as SBWT_APP. Change the prefix and the traffic still comes from the airports below.')}</p>
          </div>
          <div className="chips">
            {airports.map((a, i) => <span key={a.icao} className="tag"><MapPin size={13} />{a.icao}{i > 0 && <button aria-label={t('Remove {name}', { name: a.icao })} onClick={() => setAirports(airports.filter((x) => x !== a))}><X size={13} /></button>}</span>)}
            {plan.position !== 'DEL' && plan.position !== 'GND' && plan.position !== 'TWR' && airports.length < 6 && <AddAirport onPick={(a) => { if (!airports.some((x) => x.icao === a.icao)) setAirports([...airports, a]) }} />}
          </div>
        </Card>
        {!area && <div className="two runway">
          <Card title={t('Runways')} tag={<span className="tag mono">{metar ? formatWind(metar.wind) : t('no METAR')}</span>}>
            <RunwayRose airport={main} wind={metar?.wind ?? null} plan={plan} />
          </Card>
          <Card title={t('In use')} tag={!touched && suggested.length ? <span className="tag ok">{t('suggested by the wind')}</span> : undefined}>
            <div className="rwy-head"><span /><span>{t('Head / cross')}</span><span>{t('Landing')}</span><span>{t('Takeoff')}</span></div>
            <ul className="rwys">
              {main.runways.map((r) => {
                const c = windComponents(r.heading, metar?.wind ?? null)
                return <li key={r.id}><b className="mono">{r.id}</b>
                  <span className={`mono ${c && c.head < 0 ? 'tail' : ''}`}>{c ? `${c.head < 0 ? t('tail {kt}', { kt: -c.head }) : c.head} / ${c.cross}${c.side && t(c.side)}` : '--'}</span>
                  {(['arr', 'dep'] as const).map((k) => <button key={k} type="button" role="checkbox" aria-checked={plan[k].includes(r.id)} aria-label={k === 'arr' ? t('Landing on {rwy}', { rwy: r.id }) : t('Takeoff on {rwy}', { rwy: r.id })} className={`pick ${k}`} onClick={() => toggle(k, r.id)}>{plan[k].includes(r.id) && <motion.i initial={{ scale: 0 }} animate={{ scale: 1 }}><Check size={14} /></motion.i>}</button>)}
                </li>
              })}
            </ul>
            {!suggested.length && metar && <p className="note">{t('The wind does not settle it. Pick one by the local procedure.')}</p>}
          </Card>
        </div>}
        <div className="two">
          <Card title={t('Transition')}>
            <div className="row fields">
              <label className="field"><span>{t('Altitude (TA), in feet')}</span><input className="mono" inputMode="numeric" placeholder="8000" maxLength={5} value={plan.ta} onChange={(e) => { const ta = e.target.value.replace(/\D/g, ''); setPlan((p) => ({ ...p, ta })) }} /></label>
              <label className="field"><span>{t('Level (TL)')}</span><input className="mono" placeholder="FL095" maxLength={5} value={plan.tl} onChange={(e) => { setTlTouched(e.target.value !== ''); setPlan((p) => ({ ...p, tl: e.target.value.toUpperCase() })) }} onBlur={() => setPlan((p) => ({ ...p, tl: cleanLevel(p.tl) }))} /></label>
            </div>
            <p className="note">{tl && plan.tl === tl.value ? (tl.estimated ? t('Estimated TL: the ICA 100-37 table stops at a TA of 9000 ft. Check the local manual.') : t('TL from the ICA 100-37 table for QNH {qnh}.', { qnh: metar?.qnh ?? '' })) : t('The TA is kept for next time. In Brazil, the TL is worked out from the QNH.')}</p>
          </Card>
          <Weather s={s} />
        </div>
      </>}
      {main && <div className="bar"><span className="note">{ready ? t('All set to build the ATIS.') : named ? t('Pick at least one landing and one takeoff runway.') : t('The prefix has 4 characters, such as {icao}.', { icao: main.icao })}</span><button className="btn accent big" disabled={!ready} onClick={() => void next()}>{t('Build the ATIS')}<ArrowRight size={18} /></button></div>}
    </Page>
  )
}

function AddAirport({ onPick }: { onPick: (a: Airport) => void }) {
  const [open, setOpen] = useState(false)
  return open ? <div className="add" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}><AirportSearch placeholder={t('Another airport')} onPick={(a) => { onPick(a); setOpen(false) }} onLeave={() => setOpen(false)} /></div>
    : <button className="tag button" onClick={() => setOpen(true)}><Plus size={13} />{t('Add airport')}</button>
}

export function Weather({ s }: { s: ViewState }) {
  return (
    <Card title={t('Weather')} tag={s.metar && <span className="tag">via {s.metar.source}</span>}>
      {s.metar ? <p className="mono raw">{s.metar.raw}</p> : <p className="empty">{t('Looking for a METAR at NOAA and IVAO. If there is none, pick the runways by hand.')}</p>}
      {s.taf && <details><summary>TAF</summary><p className="mono raw">{s.taf}</p></details>}
    </Card>
  )
}

/** The runways at their true heading, with the wind blowing across. */
function RunwayRose({ airport, wind, plan }: { airport: Airport; wind: Wind | null; plan: Plan }) {
  const pairs = airport.runways.filter((_, i) => i % 2 === 0).map((r, i) => ({ a: r, b: airport.runways[i * 2 + 1] }))
  const longest = Math.max(...pairs.map((p) => p.a.lengthFt), 1)
  const apart = (x: number, y: number) => Math.abs((((x - y) % 180) + 270) % 180 - 90)
  const side = (id: string) => id.replace('L', '0').replace('C', '1').replace('R', '2')
  const drawn = pairs.map(({ a, b }) => {
    // Parallels are spread apart only to fit the drawing, one place each. Left for someone landing on `a` stays on the left.
    const parallels = pairs.map((p) => p.a).filter((r) => apart(r.heading, a.heading) <= 5).sort((x, y) => side(x.id).localeCompare(side(y.id)))
    return { a, b, x: (parallels.indexOf(a) - (parallels.length - 1) / 2) * 24, half: 28 + 30 * (a.lengthFt / longest) }
  })
  const used = (id: string) => [plan.arr.includes(id) && 'arr', plan.dep.includes(id) && 'dep'].filter(Boolean).join(' ')
  const flow = wind && wind.dir !== null && wind.speed > 0
  return (
    <svg className="rose" viewBox="-110 -110 220 220" role="img" aria-label={t('Runways of {icao}', { icao: airport.icao })}>
      <circle r="100" /><circle r="66" className="thin" />
      {Array.from({ length: 36 }, (_, i) => <line key={i} className="tick" x1="0" y1={i % 9 ? -96 : -92} x2="0" y2="-100" transform={`rotate(${i * 10})`} />)}
      {['N', 'E', 'S', 'W'].map((c, i) => <text key={c} x={Math.sin((i * Math.PI) / 2) * 84} y={-Math.cos((i * Math.PI) / 2) * 84 + 3.5}>{t(c)}</text>)}
      {flow && <g transform={`rotate(${wind.dir})`} className="wind">{[-34, 0, 34].map((x) => <path key={x} d={`M${x} -78V78M${x - 5} 70l5 8 5-8`} style={{ animationDuration: `${Math.max(0.5, 14 / wind.speed)}s` }} />)}</g>}
      {drawn.map(({ a, x, half }) => <g key={a.id} transform={`rotate(${a.heading}) translate(${x})`} className="rwy"><rect x="-5" y={-half} width="10" height={half * 2} rx="1.5" /><line y1={-half + 9} y2={half - 9} /></g>)}
      {/* The numbers go over every runway, and the ones in use over the others. */}
      {drawn.flatMap(({ a, b, x, half }) => [{ id: a.id, a, x, y: half + 9 }, ...(b ? [{ id: b.id, a, x, y: -half - 9 }] : [])]).sort((m, n) => used(m.id).length - used(n.id).length).map(({ id, a, x, y }) => (
        <g key={id} className={`end ${used(id)}`} transform={`rotate(${a.heading}) translate(${x} ${y}) rotate(${-a.heading})`}><circle r="9.5" /><text y="3">{id}</text></g>
      ))}
    </svg>
  )
}

// ---------- 2. ATIS for Aurora ----------

function Package({ s }: { s: ViewState }) {
  const plan = s.plan!
  const icao = plan.airports[0]
  const [remarks, setRemarks] = useState(plan.remarks)
  const [copied, setCopied] = useState(plan.copied ?? [])
  const [name, setName] = useState('')
  const templates = s.settings.templates[icao] ?? []
  const fields: [string, string, string][] = [
    ['Callsign', plan.callsign, t('Connection window')],
    ['ICAO Airport Code', icao, t('ATIS button')],
    ['Arrival Runways', plan.arr.join(' '), t('Separated by spaces')],
    ['Departure Runways', plan.dep.join(' '), t('Separated by spaces')],
    ['Transition Level', plan.tl, t('Turn on the TL switch')],
    ['Transition Altitude', plan.ta, t('Turn on the TA switch')],
    ['Remarks', remarks.trim(), t('Bottom right corner')],
  ]
  const usable = fields.filter(([, v]) => v)
  const isCopied = (k: string, v: string) => copied.includes(`${k}=${v}`)
  const nextField = usable.find(([k, v]) => !isCopied(k, v))
  const mark = (k: string, v: string) => setCopied((c) => [...c.filter((x) => !x.startsWith(`${k}=`)), `${k}=${v}`])
  const save = () => call('savePlan', { ...plan, remarks: remarks.trim(), copied })
  // Saved on every change, so a look at another tab does not lose it.
  useEffect(() => { void save() }, [remarks, copied])
  const leave = async (stage: string) => { await save(); await call('go', stage) }
  const saveTemplate = () => { void setSettings({ templates: { ...s.settings.templates, [icao]: [...templates.filter((x) => x.name !== name.trim()), { name: name.trim(), text: remarks.trim() }] } }); setName('') }

  return (
    <Page title={t('Copy and paste into Aurora')} subtitle={t('In the same order as the ATIS window. Aurora does not accept a ready-made ATIS, so each field has its own button.')} aside={<div className="callsign mono">{plan.callsign}</div>}>
      <div className="two package">
        <Card title={t('Fields')} tag={<span className="tag">{t('{a} of {b}', { a: usable.filter(([k, v]) => isCopied(k, v)).length, b: usable.length })}</span>}>
          <ul className="copy">
            {usable.map(([k, v, hint]) => (
              <motion.li key={k} layout layoutDependency={usable.length} className={`${isCopied(k, v) ? 'copied' : ''} ${nextField?.[0] === k ? 'next' : ''}`} animate={{ x: nextField?.[0] === k ? 8 : 0 }}>
                <span><b>{k}</b><small>{hint}</small></span><em className="mono">{v}</em><CopyButton text={v} onCopied={() => mark(k, v)} />
              </motion.li>
            ))}
          </ul>
          <button className="btn accent wide" disabled={!nextField} onClick={() => { if (nextField) { void window.atc.copy(nextField[1]); mark(nextField[0], nextField[1]) } }}>{nextField ? t('Copy next: {field}', { field: nextField[0] }) : <><Check size={16} />{t('All copied')}</>}</button>
        </Card>
        <div className="stack">
          <Card title="Remarks" tag={<span className="tag mono">{remarks.length}</span>}>
            <textarea rows={4} value={remarks} placeholder={t('Local procedures, CPDLC, restrictions...')} aria-label="Remarks" onChange={(e) => setRemarks(e.target.value.replace(/\n/g, ' '))} />
            {templates.length > 0 && <div className="chips">{templates.map((m) => <span key={m.name} className="tag"><button title={m.text} onClick={() => setRemarks(m.text)}>{m.name}</button><button aria-label={t('Delete template {name}', { name: m.name })} onClick={() => void setSettings({ templates: { ...s.settings.templates, [icao]: templates.filter((x) => x !== m) } })}><X size={12} /></button></span>)}</div>}
            <div className="row fields"><label className="field"><span>{t('Save as a template for {icao}', { icao })}</span><input value={name} maxLength={24} placeholder={t('E.g. Parallel operations')} onChange={(e) => setName(e.target.value)} /></label><button className="btn" disabled={!name.trim() || !remarks.trim()} onClick={saveTemplate}>{t('Keep')}</button></div>
          </Card>
          <Notams list={s.notams} status={s.notamStatus} onUse={(text) => setRemarks((r) => `${r ? `${r} ` : ''}${text.replace(/\s+/g, ' ')}`)} />
        </div>
      </div>
      <div className="bar"><button className="btn big" onClick={() => void leave('prepare')}><ArrowLeft size={18} />{t('Back')}</button><button className="btn accent big" onClick={() => void leave('verify')}>{t('Pasted, verify now')}<ArrowRight size={18} /></button></div>
    </Page>
  )
}

export function Notams({ list, status, onUse }: { list: Notam[]; status: string; onUse?: (text: string) => void }) {
  return (
    <Card title="NOTAM" tag={<span className="tag">{list.length}</span>}>
      <ul className="notams">
        {list.map((n) => <li key={n.source + n.id}><header><b className="mono">{n.id}</b><span className="tag">{n.source}</span>{onUse && <button className="link" onClick={() => onUse(n.text)}>{t('Use in Remarks')}</button>}</header><p>{n.text}</p></li>)}
        {!list.length && <li className="empty">{t('No active NOTAMs found.')}</li>}
      </ul>
      {status && <p className="note">{status}.</p>}
    </Card>
  )
}

// ---------- 3. Verify ----------

function Verify({ s }: { s: ViewState }) {
  const done = s.checks.every((c) => c.state === 'ok' || c.state === 'skip')
  const problems = s.checks.filter((c) => c.state === 'problem').length
  return (
    <Page title={done ? t('All verified') : t('Connect in Aurora')} subtitle={done ? t('What is on the network matches what you prepared.') : t('The lights turn on by themselves. No need to refresh.')} aside={<div className="callsign mono">{s.plan!.callsign}</div>}>
      <ul className="checks">
        {s.checks.map((c, i) => (
          <motion.li key={c.id} className={`strip-check ${c.state}`} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: c.state === 'problem' ? 14 : 0 }} transition={{ delay: i * 0.06 }}>
            <Light state={c.state} /><span><b>{c.label}</b><small>{c.detail}</small></span>
            {c.state === 'ok' && <motion.i className="stamp" initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}><Check size={18} /></motion.i>}
          </motion.li>
        ))}
      </ul>
      <a className="link" href="https://webeye.ivao.aero" target="_blank" rel="noreferrer">{t('Open Webeye')}<ExternalLink size={13} /></a>
      <div className="bar"><button className="btn big" onClick={() => void call('go', 'package')}><ArrowLeft size={18} />{t('Back')}</button>
        <button className={`btn big ${done ? 'accent' : ''}`} onClick={() => void call('enterControl')}>{done ? t('Start the session') : problems ? t('Start anyway') : t('Start without waiting')}<ArrowRight size={18} /></button></div>
    </Page>
  )
}
