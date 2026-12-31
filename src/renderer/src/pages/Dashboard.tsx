import { ArrowRight, CloudSun, Download, ExternalLink, Globe, GraduationCap, Play, Radar, UserRound } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import type { LinkState, ViewState } from '../../../shared/types.ts'
import { call, duration, onPosition, utc } from '../lib.ts'
import { Card, Digits, Light, Page } from '../ui.tsx'
import { t } from '../../../shared/i18n.ts'

export const Clock = ({ now }: { now: number }) => <div className="clock"><span className="mono"><Digits>{utc(now)}</Digits></span><small>UTC</small></div>

export function Dashboard({ s, openSession }: { s: ViewState; openSession: () => void }) {
  const running = s.stage !== 'home'
  const { aurora, network } = s.links
  const begin = (demo: boolean) => void call('begin', demo)
  const cards: { icon: typeof Radar; name: string; state: LinkState; text: string }[] = [
    { icon: Radar, name: 'Aurora', state: aurora.state, text: aurora.state === 'off' ? t('closed or no access') : aurora.detail },
    { icon: Globe, name: t('IVAO network'), state: network.state, text: network.detail },
    { icon: UserRound, name: t('Your VID'), state: s.settings.vid ? 'ok' : 'waiting', text: s.settings.vid || t('not set yet') },
    { icon: CloudSun, name: t('Weather'), state: s.metar ? 'ok' : 'off', text: s.metar ? `${s.metar.icao}, via ${s.metar.source}` : t('shows up once you pick an airport') },
  ]
  const last = s.lastSummary
  return (
    <Page title={t('Dashboard')} subtitle={t('From setup to sign-off, next to Aurora.')} aside={<Clock now={s.now} />}>
      <AnimatePresence><UpdateBanner s={s} /></AnimatePresence>
      <section className="hero">
        <div className="hero-text">
          <h2>{running ? (s.plan?.callsign ?? t('Session open')) : t('Ready to take the position?')}</h2>
          <p>{running ? t('Your session is still open.') : t('Pick the airport, copy the ready-made ATIS into Aurora and control with everything in sight.')}</p>
          <div className="row">
            {running ? <button className="btn accent big" onClick={openSession}>{t('Back to the session')}<ArrowRight size={18} /></button> : <>
              <button className="btn accent big" onClick={() => begin(false)}><Play size={18} />{t('Start controlling')}</button>
              <button className="btn big" onClick={() => begin(true)}><GraduationCap size={18} />{t('Train with the simulator')}</button>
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
        <Card title={t('Before you control')}>
          <ul className="todo">
            <li><Light state={aurora.state} /><span><b>{t('Turn on access in Aurora')}</b><small>{aurora.state === 'ok' ? t('Done. The app reads Aurora and changes nothing in it.') : t('Only the first time: Settings, Other tab, 3rd Party Software Access set to YES.')}</small></span></li>
            <li><Light state={s.settings.vid ? 'ok' : 'waiting'} /><span><b>{t('Enter your VID')}</b><small>{s.settings.vid ? t('Done. The app checks that the position is under your name.') : t('It is in Settings and never leaves your PC.')}</small></span></li>
            <li><Light state="ok" /><span><b>{t('Set aside at least 30 minutes')}</b><small>{t('It is the minimum connection time IVAO asks of controllers.')}</small></span></li>
          </ul>
        </Card>
        <Card title={t('Last session')} tag={last?.demo ? <span className="tag wait">{t('training')}</span> : undefined}>
          {last ? <div className="last"><b className="mono">{last.callsign}</b>
            <dl><div><dt>{t('Duration')}</dt><dd>{duration(last.endedAt - last.startedAt)}</dd></div><div><dt>{t('Landings')}</dt><dd>{last.landings}</dd></div><div><dt>{t('Takeoffs')}</dt><dd>{last.takeoffs}</dd></div></dl></div>
            : <p className="empty">{t('Your first session will be summarized here.')}</p>}
        </Card>
      </div>
    </Page>
  )
}

export const RELEASES = 'https://github.com/Bernardo-vignatti/atc-helper/releases'

/** New version: what changed and the button, without getting in the way. */
function UpdateBanner({ s }: { s: ViewState }) {
  const { phase, version, progress, notes } = s.app.update
  if (!['available', 'downloading', 'ready'].includes(phase)) return null
  return (
    <motion.section className="card update" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
      <div className="card-head">
        <span><b>{phase === 'ready' ? t('Version {version} is ready', { version }) : t('Version {version} is available', { version })}</b>
          <small>{phase === 'ready' ? (s.settings.autoUpdate ? t('It installs by itself when you quit the app. You can also update now.') : t('The app closes, updates and opens again.')) : phase === 'downloading' ? t('Downloading in the background, {progress}%', { progress }) : s.settings.autoUpdate ? t('The download starts when your session ends.') : t('Download it whenever you want.')}</small></span>
        <span className="row">
          <a className="link" href={RELEASES} target="_blank" rel="noreferrer">{t('Release page')}<ExternalLink size={13} /></a>
          {phase === 'available' && <button className="btn" onClick={() => void call('downloadUpdate')}><Download size={16} />{t('Download')}</button>}
          {phase === 'ready' && !onPosition(s) && <button className="btn accent" onClick={() => void call('installUpdate')}><Download size={16} />{t('Update now')}</button>}
        </span>
      </div>
      {phase === 'downloading' && <i className="progress"><motion.i animate={{ width: `${progress}%` }} /></i>}
      {notes && <details><summary>{t("What's new")}</summary><p className="notes">{notes}</p></details>}
    </motion.section>
  )
}

/** Strips sliding into the bay. One sits out of line, like a flight that needs you. */
function Bay() {
  const strips = [['arr', 'GLO1432', 'SBCF', '4 min'], ['arr', 'TAM3390', 'SBPA', '8 min'], ['dep', 'AZU2714', 'SBCT', t('Taxi')], ['dep', 'DLH507', 'EDDF', '2:00']]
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
