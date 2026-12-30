import { Download, House, Loader, Power, Radar, Settings2, TowerControl } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import logo from '../../../resources/logo.svg'
import { call, useAppState, useSounds } from './lib.ts'
import { Control } from './pages/Control.tsx'
import { Dashboard } from './pages/Dashboard.tsx'
import { Onboarding } from './pages/Onboarding.tsx'
import { Session } from './pages/Session.tsx'
import { SettingsPage } from './pages/Settings.tsx'
import { Summary } from './pages/Summary.tsx'

type Tab = 'home' | 'session' | 'settings'

export function App() {
  const s = useAppState()
  const [tab, setTab] = useState<Tab>('home')
  useSounds(s)
  const stage = s?.stage
  const theme = s?.settings.theme
  useEffect(() => { if (theme) document.documentElement.dataset.theme = theme }, [theme])
  // A sessão manda na tela: ao começar ou terminar, a aba acompanha.
  useEffect(() => { if (stage) setTab(stage === 'home' ? 'home' : 'session') }, [stage])
  const main = useRef<HTMLElement>(null)
  useEffect(() => { main.current?.scrollTo(0, 0) }, [tab, stage])
  if (!s) return null

  if (s.compact && s.stage === 'control') return <><div className="titlebar">{s.plan?.callsign}</div><main className="compact"><Control s={s} /></main></>

  const running = s.stage !== 'home'
  const slim = s.stage === 'control' && tab === 'session'
  const items: { id: Tab; label: string; icon: typeof House; dot?: boolean }[] = [
    { id: 'home', label: 'Painel', icon: House },
    { id: 'session', label: s.stage === 'control' ? s.plan!.callsign : 'Sessão', icon: s.stage === 'control' ? Radar : TowerControl, dot: s.alerts.length > 0 },
    { id: 'settings', label: 'Configurações', icon: Settings2 },
  ]
  const { update } = s.app
  return (
    <>
      <div className="titlebar">ATC-Helper{s.demo && <em>Treino: tráfego simulado</em>}</div>
      <motion.aside className={`side ${slim ? 'slim' : ''}`} initial={false} animate={{ width: slim ? 68 : 236 }}>
        <div className="brand"><img src={logo} alt="" /><span><b>ATC-Helper</b><small>ao lado do Aurora</small></span></div>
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
          {update.phase === 'downloading' && <span className="tag"><Loader size={14} className="spin" /><span>Baixando {update.version}, {update.progress}%</span></span>}
          {update.phase === 'ready' && !(s.stage === 'control' && !s.demo) && <button className="btn accent" title={`Atualizar para ${update.version}`} onClick={() => void call('installUpdate')}><Download size={16} /><span>Atualizar para {update.version}</span></button>}
          <button className="btn quiet" aria-label="Sair do ATC-Helper" title="Fechar de vez. O X só esconde na bandeja" onClick={() => void call('quit')}><Power size={16} /><span>Sair</span></button>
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
      <AnimatePresence>{!s.settings.onboarded && <Onboarding s={s} />}</AnimatePresence>
    </>
  )
}
