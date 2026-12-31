import { Download, House, Loader, Power, Radar, Settings2, TowerControl } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import logo from '../../../resources/logo.svg'
import { call, onPosition, useAppState, useSounds } from './lib.ts'
import { Control } from './pages/Control.tsx'
import { Dashboard } from './pages/Dashboard.tsx'
import { Onboarding } from './pages/Onboarding.tsx'
import { Session } from './pages/Session.tsx'
import { SettingsPage } from './pages/Settings.tsx'
import { Summary } from './pages/Summary.tsx'
import { Ask } from './ui.tsx'
import { setLanguage, t } from '../../shared/i18n.ts'

type Tab = 'home' | 'session' | 'settings'

export function App() {
  const s = useAppState()
  const [tab, setTab] = useState<Tab>('home')
  const [quitting, setQuitting] = useState(false)
  useSounds(s)
  const stage = s?.stage
  const theme = s?.settings.theme
  useEffect(() => { if (theme) document.documentElement.dataset.theme = theme }, [theme])
  // The session drives the screen: when it starts or ends, the tab follows.
  useEffect(() => { if (stage) setTab(stage === 'home' ? 'home' : 'session') }, [stage])
  const main = useRef<HTMLElement>(null)
  useEffect(() => { main.current?.scrollTo(0, 0) }, [tab, stage])
  if (!s) return null
  setLanguage(s.settings.language)
  document.documentElement.lang = s.settings.language === 'pt' ? 'pt-BR' : 'en'

  if (s.compact && s.stage === 'control') return <><div className="titlebar">{s.plan?.callsign}</div><main className="compact"><Control s={s} /></main></>

  const running = s.stage !== 'home'
  const slim = s.stage === 'control' && tab === 'session'
  const items: { id: Tab; label: string; icon: typeof House; dot?: boolean }[] = [
    { id: 'home', label: t('Dashboard'), icon: House },
    { id: 'session', label: s.stage === 'control' ? s.plan!.callsign : t('Session'), icon: s.stage === 'control' ? Radar : TowerControl, dot: s.alerts.length > 0 },
    { id: 'settings', label: t('Settings'), icon: Settings2 },
  ]
  const { update } = s.app
  return (
    <>
      <div className="titlebar">ATC-Helper{s.demo && <em>{t('Training: simulated traffic')}</em>}</div>
      <motion.aside className={`side ${slim ? 'slim' : ''}`} initial={false} animate={{ width: slim ? 68 : 236 }}>
        <div className="brand"><img src={logo} alt="" /><span><b>ATC-Helper</b><small>{t('next to Aurora')}</small></span></div>
        <nav>
          {items.map(({ id, label, icon: Icon, dot }) => (
            <button key={id} className={tab === id ? 'on' : ''} title={slim ? label : undefined} aria-label={label} aria-current={tab === id ? 'page' : undefined}
              onClick={() => { if (id === 'session' && !running) void call('begin', false); setTab(id) }}>
              {tab === id && <motion.i layoutId="nav" className="nav-on" />}
              <Icon size={19} /><span>{label}</span>{dot && tab !== id && <i className="nav-dot" />}
            </button>
          ))}
        </nav>
        <footer>
          {update.phase === 'downloading' && <span className="tag"><Loader size={14} className="spin" /><span>{t('Downloading {version}, {progress}%', { version: update.version, progress: update.progress })}</span></span>}
          {update.phase === 'ready' && !onPosition(s) && <button className="btn accent" title={t('Update to {version}', { version: update.version })} onClick={() => void call('installUpdate')}><Download size={16} /><span>{t('Update to {version}', { version: update.version })}</span></button>}
          <button className="btn quiet" aria-label={t('Quit ATC-Helper')} title={t('Close it for good. The X only hides it in the tray')} onClick={() => (onPosition(s) ? setQuitting(true) : void call('quit'))}><Power size={16} /><span>{t('Quit')}</span></button>
        </footer>
      </motion.aside>
      <main ref={main} className={slim ? 'wide' : ''}>
        <AnimatePresence mode="wait" initial={false}>
          {tab === 'settings' ? <SettingsPage key="settings" s={s} />
            : tab === 'home' || !running ? <Dashboard key="home" s={s} openSession={() => setTab('session')} />
              : s.stage === 'control' ? <Control key="control" s={s} />
                : s.stage === 'summary' ? <Summary key="summary" s={s} />
                  : <Session key="session" s={s} />}
        </AnimatePresence>
      </main>
      <AnimatePresence>
        {!s.settings.onboarded && <Onboarding key="first" s={s} />}
        {quitting && <Ask key="quit" title={t('Quit during the session?')} stay={t('Keep controlling')} action={t('Quit')} onStay={() => setQuitting(false)} onAction={() => void call('quit')}>
          <p>{t('The app stops following the traffic, and notes and timers are lost. To only hide the window, use the X.')}</p>
        </Ask>}
      </AnimatePresence>
    </>
  )
}
