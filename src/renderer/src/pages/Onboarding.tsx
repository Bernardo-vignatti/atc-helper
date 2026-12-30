import { Moon, Sun } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import logo from '../../../../resources/logo.svg'
import type { Settings, ViewState } from '../../../shared/types.ts'
import { call } from '../lib.ts'
import { Light, Switch } from '../ui.tsx'

export const setSettings = (patch: Partial<Settings>) => call('updateSettings', patch)

export function ThemePicker({ value }: { value: Settings['theme'] }) {
  const options = [{ id: 'night', name: 'Sala escura', hint: 'Para controlar à noite', icon: Moon }, { id: 'day', name: 'Sala clara', hint: 'Verde-água das salas de radar', icon: Sun }] as const
  return (
    <div className="themes" role="radiogroup" aria-label="Aparência">
      {options.map(({ id, name, hint, icon: Icon }) => (
        <motion.button key={id} type="button" role="radio" aria-checked={value === id} whileTap={{ scale: 0.97 }} className={value === id ? 'on' : ''} onClick={() => void setSettings({ theme: id })}>
          <span className={`theme-preview ${id}`}><i /><i /><i /></span>
          <span><b><Icon size={15} />{name}</b><small>{hint}</small></span>
        </motion.button>
      ))}
    </div>
  )
}

export function VidField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, set] = useState(value)
  const ok = v === '' || /^\d{6}$/.test(v)
  return (
    <label className="field"><span>VID da IVAO</span>
      <input className="mono vid" inputMode="numeric" maxLength={6} placeholder="000000" value={v} aria-invalid={!ok}
        onChange={(e) => { const n = e.target.value.replace(/\D/g, ''); set(n); if (n === '' || n.length === 6) onSave(n) }} />
      <small className={ok ? '' : 'bad'}>{ok ? 'Fica salvo só neste computador.' : 'O VID tem 6 números.'}</small>
    </label>
  )
}

export function Onboarding({ s }: { s: ViewState }) {
  const [[step, dir], move] = useState([0, 1])
  const last = 3
  const finish = async (demo: boolean) => { await setSettings({ onboarded: true }); if (demo) await call('begin', true) }
  const aurora = s.links.aurora
  const pages = [
    <><h2>Sua sessão, em ordem</h2><p>O ATC-Helper prepara a posição, confere a conexão e mostra chegadas, saídas e avisos ao lado do Aurora. Comece pela aparência.</p><ThemePicker value={s.settings.theme} /></>,
    <><h2>Quem está controlando?</h2><p>Com o seu VID, o app confirma na rede que a posição está no seu nome. Você pode deixar para depois.</p><VidField value={s.settings.vid} onSave={(vid) => void setSettings({ vid })} /></>,
    <><h2>Ligue o Aurora ao app</h2><p>É uma opção do próprio Aurora, e só precisa ser feita uma vez.</p>
      <ol className="steps"><li>Abra o Aurora e aperte <kbd>F7</kbd></li><li>Entre na aba <b>Other</b></li><li>Deixe <b>3rd Party Software Access</b> em <b>YES</b></li></ol>
      <motion.div layout className={`detect ${aurora.state}`}><Light state={aurora.state === 'off' ? 'waiting' : aurora.state} /><span><b>{aurora.state === 'ok' ? 'Aurora encontrado' : 'Procurando o Aurora'}</b><small>{aurora.state === 'ok' ? 'Tudo certo. Pode continuar.' : 'Esta luz acende sozinha. Se preferir, continue e faça depois.'}</small></span></motion.div></>,
    <><h2>Tudo pronto</h2><p>Quer ver o app funcionando antes de conectar? O treino cria um tráfego de mentira em Guarulhos.</p>
      <Switch label="Abrir com o Windows" hint="Fica escondido na bandeja, ao lado do relógio" on={s.settings.startWithWindows} onChange={(startWithWindows) => void setSettings({ startWithWindows })} />
      <Switch label="Sons de aviso" hint="Dois toques curtos, mais agudos em emergência" on={s.settings.sound} onChange={(sound) => void setSettings({ sound })} /></>,
  ]
  return (
    <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="wizard" role="dialog" aria-modal aria-label="Configuração inicial" initial={{ y: 26, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 14, scale: 0.98 }}>
        <header><img src={logo} alt="" /><b>ATC-Helper</b><small>{step + 1} de {last + 1}</small></header>
        <div className="wizard-body">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={step} initial={{ x: dir * 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: dir * -40, opacity: 0, transition: { duration: 0.12 } }}>{pages[step]}</motion.div>
          </AnimatePresence>
        </div>
        <footer>
          <button className="btn" style={{ visibility: step ? 'visible' : 'hidden' }} onClick={() => move([step - 1, -1])}>Voltar</button>
          <span className="dots">{pages.map((_, i) => <motion.i key={i} animate={{ width: i === step ? 22 : 7 }} className={i === step ? 'on' : ''} />)}</span>
          {step < last ? <button className="btn accent" onClick={() => move([step + 1, 1])}>Continuar</button>
            : <span className="row"><button className="btn" onClick={() => void finish(true)}>Fazer um treino</button><button className="btn accent" onClick={() => void finish(false)}>Abrir o painel</button></span>}
        </footer>
      </motion.div>
    </motion.div>
  )
}
