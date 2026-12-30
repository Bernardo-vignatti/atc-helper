import { ArrowRight, CloudSun, Download, ExternalLink, Globe, GraduationCap, Play, Radar, UserRound } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import type { LinkState, ViewState } from '../../../shared/types.ts'
import { call, duration, utc } from '../lib.ts'
import { Card, Digits, Light, Page } from '../ui.tsx'

export const Clock = ({ now }: { now: number }) => <div className="clock"><span className="mono"><Digits>{utc(now)}</Digits></span><small>UTC</small></div>

export function Dashboard({ s, openSession }: { s: ViewState; openSession: () => void }) {
  const running = s.stage !== 'home'
  const { aurora, network } = s.links
  const begin = (demo: boolean) => void call('begin', demo)
  const cards: { icon: typeof Radar; name: string; state: LinkState; text: string }[] = [
    { icon: Radar, name: 'Aurora', state: aurora.state, text: aurora.state === 'off' ? 'fechado ou sem acesso' : aurora.detail },
    { icon: Globe, name: 'Rede IVAO', state: network.state, text: network.detail },
    { icon: UserRound, name: 'Seu VID', state: s.settings.vid ? 'ok' : 'waiting', text: s.settings.vid || 'ainda não informado' },
    { icon: CloudSun, name: 'Meteorologia', state: s.metar ? 'ok' : 'off', text: s.metar ? `${s.metar.icao}, via ${s.metar.source}` : 'aparece ao escolher o aeródromo' },
  ]
  const last = s.lastSummary
  return (
    <Page title="Painel" subtitle="Da preparação ao fim da sessão, ao lado do Aurora." aside={<Clock now={s.now} />}>
      <AnimatePresence><UpdateBanner s={s} /></AnimatePresence>
      <section className="hero">
        <div className="hero-text">
          <h2>{running ? (s.plan?.callsign ?? 'Sessão aberta') : 'Pronto para assumir a posição?'}</h2>
          <p>{running ? 'Sua sessão continua aberta.' : 'Escolha o aeródromo, copie o ATIS pronto para o Aurora e controle com tudo à vista.'}</p>
          <div className="row">
            {running ? <button className="btn accent big" onClick={openSession}>Voltar para a sessão<ArrowRight size={18} /></button> : <>
              <button className="btn accent big" onClick={() => begin(false)}><Play size={18} />Começar a controlar</button>
              <button className="btn big" onClick={() => begin(true)}><GraduationCap size={18} />Treinar com simulador</button>
            </>}
          </div>
        </div>
        <Bay />
      </section>
      <div className="stats">
        {cards.map(({ icon: Icon, name, state, text }, i) => (
          <motion.section key={name} className={`card stat ${state}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 * i }}>
            <div className="stat-top"><span className="stat-icon"><Icon size={18} /></span><Light state={state} /></div>
            <b>{name}</b><small>{text}</small>
          </motion.section>
        ))}
      </div>
      <div className="two">
        <Card title="Antes de controlar">
          <ul className="todo">
            <li><Light state={aurora.state} /><span><b>Ligue o acesso no Aurora</b><small>{aurora.state === 'ok' ? 'Feito. O app lê o Aurora e não altera nada nele.' : 'Só na primeira vez: Settings, aba Other, 3rd Party Software Access em YES.'}</small></span></li>
            <li><Light state={s.settings.vid ? 'ok' : 'waiting'} /><span><b>Informe seu VID</b><small>{s.settings.vid ? 'Feito. O app confere se a posição está no seu nome.' : 'Fica em Configurações e nunca sai do seu PC.'}</small></span></li>
            <li><Light state="ok" /><span><b>Reserve pelo menos 30 minutos</b><small>É o tempo mínimo de conexão que a IVAO pede a controladores.</small></span></li>
          </ul>
        </Card>
        <Card title="Última sessão" tag={last?.demo ? <span className="tag wait">treino</span> : undefined}>
          {last ? <div className="last"><b className="mono">{last.callsign}</b>
            <dl><div><dt>Duração</dt><dd>{duration(last.endedAt - last.startedAt)}</dd></div><div><dt>Pousos</dt><dd>{last.landings}</dd></div><div><dt>Decolagens</dt><dd>{last.takeoffs}</dd></div></dl></div>
            : <p className="empty">O resumo da sua primeira sessão aparece aqui.</p>}
        </Card>
      </div>
    </Page>
  )
}

export const RELEASES = 'https://github.com/Bernardo-vignatti/atc-helper/releases'

/** Versão nova: o que mudou e o botão, sem tirar ninguém do caminho. */
function UpdateBanner({ s }: { s: ViewState }) {
  const { phase, version, progress, notes } = s.app.update
  if (!['available', 'downloading', 'ready'].includes(phase)) return null
  return (
    <motion.section className="card update" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
      <div className="card-head">
        <span><b>{phase === 'ready' ? `A versão ${version} está pronta` : `Versão ${version} disponível`}</b>
          <small>{phase === 'ready' ? (s.settings.autoUpdate ? 'Instala sozinha quando você sair do app. Se preferir, atualize agora.' : 'O app fecha, atualiza e abre de novo.') : phase === 'downloading' ? `Baixando em segundo plano, ${progress}%` : s.settings.autoUpdate ? 'O download começa quando a sessão terminar.' : 'Baixe quando quiser.'}</small></span>
        <span className="row">
          <a className="link" href={RELEASES} target="_blank" rel="noreferrer">Página da versão<ExternalLink size={13} /></a>
          {phase === 'available' && <button className="btn" onClick={() => void call('downloadUpdate')}><Download size={16} />Baixar</button>}
          {phase === 'ready' && <button className="btn accent" onClick={() => void call('installUpdate')}><Download size={16} />Atualizar agora</button>}
        </span>
      </div>
      {phase === 'downloading' && <i className="progress"><motion.i animate={{ width: `${progress}%` }} /></i>}
      {notes && <details><summary>O que mudou</summary><p className="notes">{notes}</p></details>}
    </motion.section>
  )
}

/** Strips chegando à baia. A última fica fora do alinhamento, como quem pede atenção. */
function Bay() {
  const strips = [['arr', 'GLO1432', 'SBCF', '4 min'], ['arr', 'TAM3390', 'SBPA', '8 min'], ['dep', 'AZU2714', 'SBCT', 'Táxi'], ['dep', 'DLH507', 'EDDF', '2:00']]
  return (
    <div className="hero-bay" aria-hidden>
      {strips.map(([kind, call, place, info], i) => (
        <motion.div key={call} className={`mini ${kind}`} initial={{ x: 240, opacity: 0 }} animate={{ x: i === 2 ? -18 : 0, opacity: 1 }} transition={{ delay: 0.12 + i * 0.09, type: 'spring', stiffness: 210, damping: 22 }}>
          <b>{call}</b><span>{place}</span><em>{info}</em>
        </motion.div>
      ))}
    </div>
  )
}
