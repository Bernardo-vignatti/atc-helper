import { ArrowLeft, ArrowRight, Check, ExternalLink, MapPin, Plus, Search, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { buildCallsign, POSITION_NAMES, POSITIONS } from '../../../shared/callsign.ts'
import { formatWind } from '../../../shared/metar.ts'
import { suggestRunways, windComponents } from '../../../shared/runway.ts'
import { transitionLevel } from '../../../shared/transition.ts'
import type { Airport, Notam, Plan, Position, ViewState, Wind } from '../../../shared/types.ts'
import { call } from '../lib.ts'
import { Card, CopyButton, Light, Page, Segments } from '../ui.tsx'
import { setSettings } from './Onboarding.tsx'

const STEPS = [['prepare', 'Preparar'], ['package', 'ATIS para o Aurora'], ['verify', 'Conferir']] as const

export function Session({ s }: { s: ViewState }) {
  const current = STEPS.findIndex(([id]) => id === s.stage)
  return (
    <motion.div className="session" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
      <div className="stepper">
        {STEPS.map(([id, label], i) => (
          <motion.button key={id} layout disabled={i > current} className={i === current ? 'on' : i < current ? 'past' : ''} animate={{ x: i === current ? 8 : 0 }} onClick={() => void call('go', id)}>
            <i>{i < current ? <Check size={13} /> : i + 1}</i>{label}
          </motion.button>
        ))}
        <button className="btn quiet" onClick={() => void call('goHome')}><X size={15} />Cancelar</button>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {s.stage === 'prepare' ? <Prepare key="a" s={s} /> : s.stage === 'package' ? <Package key="b" s={s} /> : <Verify key="c" s={s} />}
      </AnimatePresence>
    </motion.div>
  )
}

// ---------- 1. Preparar ----------

function AirportSearch({ placeholder, onPick }: { placeholder: string; onPick: (a: Airport) => void }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Airport[]>([])
  const [active, setActive] = useState(0)
  const last = useRef('')
  useEffect(() => {
    last.current = q
    if (q.trim().length < 2) return setFound([])
    void call('search', q).then((r: Airport[]) => { if (last.current === q) { setFound(r); setActive(0) } })
  }, [q])
  const pick = (a: Airport | undefined) => { if (a) { onPick(a); setQ(''); setFound([]) } }
  return (
    <div className="search">
      <Search size={17} />
      <input autoFocus value={q} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            // Quem digita rápido aperta Enter antes de a lista chegar.
            if (found.length) pick(found[active])
            else void call('search', q).then((r: Airport[]) => pick(r[0]))
          }
          else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(found.length - 1, i + 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
          else if (e.key === 'Escape') setFound([])
        }} />
      <AnimatePresence>
        {(found.length > 0 || (q.trim().length >= 4 && last.current === q)) && (
          <motion.ul initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {found.map((a, i) => <li key={a.icao}><button type="button" className={i === active ? 'on' : ''} onMouseEnter={() => setActive(i)} onClick={() => pick(a)}><b className="mono">{a.icao}</b><span>{a.name}<small>{a.city}</small></span></button></li>)}
            {found.length === 0 && <li className="empty">Nenhum aeródromo com esse nome ou código.</li>}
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
  const [touched, setTouched] = useState(Boolean(s.plan?.arr.length || s.plan?.dep.length))
  const [tlTouched, setTlTouched] = useState(Boolean(s.plan?.tl))
  const main = airports[0]
  const area = plan.position === 'CTR' || plan.position === 'FSS'
  const metar = main && s.metar?.icao === main.icao ? s.metar : null
  const callsign = buildCallsign(prefix || main?.icao || '', middle, plan.position)
  const suggested = useMemo(() => (main ? suggestRunways(main.runways, metar?.wind ?? null) : []), [main, metar])
  const tl = main ? transitionLevel(main.icao, +plan.ta, metar?.qnh ?? null) : null

  // As sugestões entram sozinhas até a pessoa mexer.
  useEffect(() => { if (!touched && suggested.length) setPlan((p) => ({ ...p, arr: suggested, dep: suggested })) }, [suggested, touched])
  useEffect(() => { if (!tlTouched) setPlan((p) => ({ ...p, tl: tl?.value ?? '' })) }, [tl?.value, tlTouched])

  const choose = (a: Airport) => {
    const next = { ...empty, position: plan.position, airports: [a.icao], callsign: buildCallsign(a.icao, middle, plan.position), ta: s.settings.transitionAltitude[a.icao] ?? '' }
    setAirports([a]); setPrefix(a.icao); setPlan(next); setTouched(false); setTlTouched(false)
    void call('preview', next)
  }
  const toggle = (kind: 'arr' | 'dep', id: string) => { setTouched(true); setPlan((p) => ({ ...p, [kind]: p[kind].includes(id) ? p[kind].filter((x) => x !== id) : [...p[kind], id].sort() })) }
  const next = async () => {
    await call('savePlan', { ...plan, callsign, airports: airports.map((a) => a.icao) })
    await call('go', 'package')
  }
  const ready = main && /^[A-Z][A-Z0-9]{3}$/.test(prefix) && (area || (plan.arr.length > 0 && plan.dep.length > 0))

  return (
    <Page title={main ? main.name : 'Onde você vai controlar?'} subtitle={main ? `${main.city || main.country}, elevação ${main.elevation} ft` : 'Procure pelo código ICAO, pela cidade ou pelo nome.'}
      aside={main && <div className="callsign mono">{callsign}</div>}>
      <AirportSearch placeholder={main ? 'Trocar de aeródromo' : 'SBGR, Guarulhos, Congonhas...'} onPick={choose} />
      {main && <>
        <Card title="Posição">
          <Segments id="pos" value={plan.position} options={POSITIONS.map((p) => ({ value: p, label: p, hint: POSITION_NAMES[p] }))} onChange={(position: Position) => setPlan((p) => ({ ...p, position }))} />
          <div className="row fields">
            <label className="field short"><span>Prefixo</span><input className="mono" maxLength={4} value={prefix} onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></label>
            <label className="field short"><span>Setor</span><input className="mono" maxLength={4} placeholder="opcional" value={middle} onChange={(e) => setMiddle(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></label>
            <p className="note">Terminais e centros usam o código da área, como SBWT_APP. Mude o prefixo e o tráfego continua sendo o dos aeródromos abaixo.</p>
          </div>
          <div className="chips">
            {airports.map((a, i) => <span key={a.icao} className="tag"><MapPin size={13} />{a.icao}{i > 0 && <button aria-label={`Remover ${a.icao}`} onClick={() => setAirports(airports.filter((x) => x !== a))}><X size={13} /></button>}</span>)}
            {plan.position !== 'DEL' && plan.position !== 'GND' && plan.position !== 'TWR' && airports.length < 6 && <AddAirport onPick={(a) => { if (!airports.some((x) => x.icao === a.icao)) setAirports([...airports, a]) }} />}
          </div>
        </Card>
        {!area && <div className="two runway">
          <Card title="Pistas" tag={<span className="tag mono">{metar ? formatWind(metar.wind) : 'sem METAR'}</span>}>
            <RunwayRose airport={main} wind={metar?.wind ?? null} plan={plan} />
          </Card>
          <Card title="Em uso" tag={!touched && suggested.length ? <span className="tag ok">sugeridas pelo vento</span> : undefined}>
            <div className="rwy-head"><span /><span>Proa / través</span><span>Pouso</span><span>Decolagem</span></div>
            <ul className="rwys">
              {main.runways.map((r) => {
                const c = windComponents(r.heading, metar?.wind ?? null)
                return <li key={r.id}><b className="mono">{r.id}</b>
                  <span className={`mono ${c && c.head < 0 ? 'tail' : ''}`}>{c ? `${c.head < 0 ? `cauda ${-c.head}` : c.head} / ${c.cross}${c.side}` : '--'}</span>
                  {(['arr', 'dep'] as const).map((k) => <button key={k} type="button" role="checkbox" aria-checked={plan[k].includes(r.id)} aria-label={`${k === 'arr' ? 'Pouso' : 'Decolagem'} na ${r.id}`} className={`pick ${k}`} onClick={() => toggle(k, r.id)}>{plan[k].includes(r.id) && <motion.i initial={{ scale: 0 }} animate={{ scale: 1 }}><Check size={14} /></motion.i>}</button>)}
                </li>
              })}
            </ul>
            {!suggested.length && metar && <p className="note">O vento não decide a pista. Escolha pelo padrão local.</p>}
          </Card>
        </div>}
        <div className="two">
          <Card title="Transição">
            <div className="row fields">
              <label className="field"><span>Altitude (TA), em pés</span><input className="mono" inputMode="numeric" placeholder="8000" maxLength={5} value={plan.ta} onChange={(e) => { const ta = e.target.value.replace(/\D/g, ''); setPlan((p) => ({ ...p, ta })) }} /></label>
              <label className="field"><span>Nível (TL)</span><input className="mono" placeholder="FL095" maxLength={5} value={plan.tl} onChange={(e) => { setTlTouched(true); setPlan((p) => ({ ...p, tl: e.target.value.toUpperCase() })) }} /></label>
            </div>
            <p className="note">{tl && plan.tl === tl.value ? (tl.estimated ? 'TL estimado: a tabela da ICA 100-37 vai só até TA de 9000 ft. Confira no manual local.' : `TL da tabela da ICA 100-37 para QNH ${metar?.qnh}.`) : 'A TA fica guardada para a próxima vez. No Brasil, o TL sai sozinho pelo QNH.'}</p>
          </Card>
          <Weather s={s} />
        </div>
      </>}
      {main && <div className="bar"><span className="note">{ready ? 'Tudo certo para montar o ATIS.' : 'Escolha ao menos uma pista de pouso e uma de decolagem.'}</span><button className="btn accent big" disabled={!ready} onClick={() => void next()}>Montar o ATIS<ArrowRight size={18} /></button></div>}
    </Page>
  )
}

function AddAirport({ onPick }: { onPick: (a: Airport) => void }) {
  const [open, setOpen] = useState(false)
  return open ? <div className="add"><AirportSearch placeholder="Outro aeródromo" onPick={(a) => { onPick(a); setOpen(false) }} /></div>
    : <button className="tag button" onClick={() => setOpen(true)}><Plus size={13} />Incluir aeródromo</button>
}

export function Weather({ s }: { s: ViewState }) {
  return (
    <Card title="Meteorologia" tag={s.metar && <span className="tag">via {s.metar.source}</span>}>
      {s.metar ? <p className="mono raw">{s.metar.raw}</p> : <p className="empty">Buscando METAR na NOAA e na IVAO. Se não houver, defina as pistas à mão.</p>}
      {s.taf && <details><summary>TAF</summary><p className="mono raw">{s.taf}</p></details>}
    </Card>
  )
}

/** Desenho das pistas no rumo real, com o vento atravessando. */
function RunwayRose({ airport, wind, plan }: { airport: Airport; wind: Wind | null; plan: Plan }) {
  const pairs = airport.runways.filter((_, i) => i % 2 === 0).map((r, i) => ({ a: r, b: airport.runways[i * 2 + 1] }))
  const longest = Math.max(...pairs.map((p) => p.a.lengthFt), 1)
  const groups = new Map<number, number>()
  const flow = wind && wind.dir !== null && wind.speed > 0
  return (
    <svg className="rose" viewBox="-110 -110 220 220" role="img" aria-label={`Pistas de ${airport.icao}`}>
      <circle r="100" /><circle r="66" className="thin" />
      {Array.from({ length: 36 }, (_, i) => <line key={i} className="tick" x1="0" y1={i % 9 ? -96 : -92} x2="0" y2="-100" transform={`rotate(${i * 10})`} />)}
      {['N', 'L', 'S', 'O'].map((t, i) => <text key={t} x={Math.sin((i * Math.PI) / 2) * 84} y={-Math.cos((i * Math.PI) / 2) * 84 + 3.5}>{t}</text>)}
      {flow && <g transform={`rotate(${wind.dir})`} className="wind">{[-34, 0, 34].map((x) => <path key={x} d={`M${x} -78V78M${x - 5} 70l5 8 5-8`} style={{ animationDuration: `${Math.max(0.5, 14 / wind.speed)}s` }} />)}</g>}
      {pairs.map(({ a, b }) => {
        const axis = Math.round((a.heading % 180) / 10)
        const n = groups.get(axis) ?? 0
        groups.set(axis, n + 1)
        const siblings = pairs.filter((p) => Math.round((p.a.heading % 180) / 10) === axis).length
        // Paralelas são afastadas só para caber no desenho. A esquerda de quem pousa em `a` fica à esquerda.
        const order = a.id.endsWith('L') ? 0 : a.id.endsWith('C') ? 1 : a.id.endsWith('R') ? siblings - 1 : n
        const x = (order - (siblings - 1) / 2) * 24
        const half = 28 + 30 * (a.lengthFt / longest)
        const used = (id: string) => (plan.arr.includes(id) ? 'arr' : '') + (plan.dep.includes(id) ? ' dep' : '')
        return <g key={a.id} transform={`rotate(${a.heading}) translate(${x})`} className="rwy">
          <rect x="-5" y={-half} width="10" height={half * 2} rx="1.5" /><line y1={-half + 9} y2={half - 9} />
          <g className={`end ${used(a.id)}`} transform={`translate(0 ${half + 9}) rotate(${-a.heading})`}><circle r="9.5" /><text y="3">{a.id}</text></g>
          {b && <g className={`end ${used(b.id)}`} transform={`translate(0 ${-half - 9}) rotate(${-a.heading})`}><circle r="9.5" /><text y="3">{b.id}</text></g>}
        </g>
      })}
    </svg>
  )
}

// ---------- 2. Pacote para o Aurora ----------

function Package({ s }: { s: ViewState }) {
  const plan = s.plan!
  const icao = plan.airports[0]
  const [remarks, setRemarks] = useState(plan.remarks)
  const [copied, setCopied] = useState<string[]>([])
  const [name, setName] = useState('')
  const templates = s.settings.templates[icao] ?? []
  const fields: [string, string, string][] = [
    ['Callsign', plan.callsign, 'Janela de conexão'],
    ['ICAO Airport Code', icao, 'Botão ATIS'],
    ['Arrival Runways', plan.arr.join(' '), 'Separadas por espaço'],
    ['Departure Runways', plan.dep.join(' '), 'Separadas por espaço'],
    ['Transition Level', plan.tl, 'Ligue a chave TL'],
    ['Transition Altitude', plan.ta, 'Ligue a chave TA'],
    ['Remarks', remarks.trim(), 'Canto inferior direito'],
  ]
  const usable = fields.filter(([, v]) => v)
  const nextField = usable.find(([k]) => !copied.includes(k))
  const mark = (k: string) => setCopied((c) => (c.includes(k) ? c : [...c, k]))
  const save = () => call('savePlan', { ...plan, remarks: remarks.trim() })
  const leave = async (stage: string) => { await save(); await call('go', stage) }
  const saveTemplate = () => { void setSettings({ templates: { ...s.settings.templates, [icao]: [...templates.filter((t) => t.name !== name.trim()), { name: name.trim(), text: remarks.trim() }] } }); setName('') }

  return (
    <Page title="Copie e cole no Aurora" subtitle="Na mesma ordem da janela de ATIS. O Aurora não aceita receber o ATIS pronto, então cada campo tem seu botão." aside={<div className="callsign mono">{plan.callsign}</div>}>
      <div className="two package">
        <Card title="Campos" tag={<span className="tag">{copied.length} de {usable.length}</span>}>
          <ul className="copy">
            {usable.map(([k, v, hint]) => (
              <motion.li key={k} layout className={`${copied.includes(k) ? 'copied' : ''} ${nextField?.[0] === k ? 'next' : ''}`} animate={{ x: nextField?.[0] === k ? 8 : 0 }}>
                <span><b>{k}</b><small>{hint}</small></span><em className="mono">{v}</em><CopyButton text={v} onCopied={() => mark(k)} />
              </motion.li>
            ))}
          </ul>
          <button className="btn accent wide" disabled={!nextField} onClick={() => { if (nextField) { void window.atc.copy(nextField[1]); mark(nextField[0]) } }}>{nextField ? `Copiar o próximo: ${nextField[0]}` : <><Check size={16} />Todos copiados</>}</button>
        </Card>
        <div className="stack">
          <Card title="Remarks" tag={<span className="tag mono">{remarks.length}</span>}>
            <textarea rows={4} value={remarks} placeholder="Procedimentos locais, CPDLC, restrições..." aria-label="Remarks" onChange={(e) => { setRemarks(e.target.value.replace(/\n/g, ' ')); setCopied((c) => c.filter((k) => k !== 'Remarks')) }} />
            {templates.length > 0 && <div className="chips">{templates.map((t) => <span key={t.name} className="tag"><button title={t.text} onClick={() => setRemarks(t.text)}>{t.name}</button><button aria-label={`Apagar modelo ${t.name}`} onClick={() => void setSettings({ templates: { ...s.settings.templates, [icao]: templates.filter((x) => x !== t) } })}><X size={12} /></button></span>)}</div>}
            <div className="row fields"><label className="field"><span>Guardar como modelo de {icao}</span><input value={name} maxLength={24} placeholder="Ex.: Operação paralela" onChange={(e) => setName(e.target.value)} /></label><button className="btn" disabled={!name.trim() || !remarks.trim()} onClick={saveTemplate}>Guardar</button></div>
          </Card>
          <Notams list={s.notams} status={s.notamStatus} onUse={(t) => setRemarks((r) => `${r ? `${r} ` : ''}${t.replace(/\s+/g, ' ')}`)} />
        </div>
      </div>
      <div className="bar"><button className="btn big" onClick={() => void leave('prepare')}><ArrowLeft size={18} />Voltar</button><button className="btn accent big" onClick={() => void leave('verify')}>Já colei, conferir<ArrowRight size={18} /></button></div>
    </Page>
  )
}

export function Notams({ list, status, onUse }: { list: Notam[]; status: string; onUse?: (t: string) => void }) {
  return (
    <Card title="NOTAM" tag={<span className="tag">{list.length}</span>}>
      <ul className="notams">
        {list.map((n) => <li key={n.source + n.id}><header><b className="mono">{n.id}</b><span className="tag">{n.source}</span>{onUse && <button className="link" onClick={() => onUse(n.text)}>Usar no Remarks</button>}</header><p>{n.text}</p></li>)}
        {!list.length && <li className="empty">Nenhum NOTAM ativo encontrado.</li>}
      </ul>
      {status && <p className="note">{status}.</p>}
    </Card>
  )
}

// ---------- 3. Conferir ----------

function Verify({ s }: { s: ViewState }) {
  const done = s.checks.every((c) => c.state === 'ok' || c.state === 'skip')
  const problems = s.checks.filter((c) => c.state === 'problem').length
  return (
    <Page title={done ? 'Tudo conferido' : 'Conecte no Aurora'} subtitle={done ? 'O que está na rede bate com o que você preparou.' : 'As luzes acendem sozinhas. Não precisa atualizar nada.'} aside={<div className="callsign mono">{s.plan!.callsign}</div>}>
      <ul className="checks">
        {s.checks.map((c, i) => (
          <motion.li key={c.id} className={`strip-check ${c.state}`} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: c.state === 'problem' ? 14 : 0 }} transition={{ delay: i * 0.06 }}>
            <Light state={c.state} /><span><b>{c.label}</b><small>{c.detail}</small></span>
            {c.state === 'ok' && <motion.i className="stamp" initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}><Check size={18} /></motion.i>}
          </motion.li>
        ))}
      </ul>
      <a className="link" href="https://webeye.ivao.aero" target="_blank" rel="noreferrer">Ver no Webeye<ExternalLink size={13} /></a>
      <div className="bar"><button className="btn big" onClick={() => void call('go', 'package')}><ArrowLeft size={18} />Voltar</button>
        <button className={`btn big ${done ? 'accent' : ''}`} onClick={() => void call('enterControl')}>{done ? 'Entrar no controle' : problems ? 'Entrar assim mesmo' : 'Entrar sem esperar'}<ArrowRight size={18} /></button></div>
    </Page>
  )
}
