import { Moon, Sun } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import logo from '../../../../resources/logo.svg'
import type { Settings, ViewState } from '../../../shared/types.ts'
import { call } from '../lib.ts'
import { Light, Segments, Switch } from '../ui.tsx'
import { t } from '../../../shared/i18n.ts'

export const setSettings = (patch: Partial<Settings>) => call('updateSettings', patch)

export const LanguagePicker = ({ value, id }: { value: Settings['language']; id: string }) => (
  <Segments id={`lang-${id}`} value={value} options={[{ value: 'en', label: 'English' }, { value: 'pt', label: 'Português' }]} onChange={(language) => void setSettings({ language })} />
)

export function ThemePicker({ value }: { value: Settings['theme'] }) {
  const options = [{ id: 'night', name: t('Dark room'), hint: t('For night shifts'), icon: Moon }, { id: 'day', name: t('Bright room'), hint: t('The seafoam green of radar rooms'), icon: Sun }] as const
  return (
    <div className="themes" role="radiogroup" aria-label={t('Appearance')}>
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
    <label className="field"><span>{t('IVAO VID')}</span>
      <input className="mono vid" inputMode="numeric" maxLength={6} placeholder="000000" value={v} aria-invalid={!ok}
        onChange={(e) => { const n = e.target.value.replace(/\D/g, ''); set(n); if (n === '' || n.length === 6) onSave(n) }} />
      <small className={ok ? '' : 'bad'}>{ok ? t('Saved only on this computer.') : t('A VID has 6 digits.')}</small>
    </label>
  )
}

export function Onboarding({ s }: { s: ViewState }) {
  const [[step, dir], move] = useState([0, 1])
  const last = 3
  const finish = async (demo: boolean) => { await setSettings({ onboarded: true }); if (demo) await call('begin', true) }
  const aurora = s.links.aurora
  const pages = [
    <><h2>{t('Your session, in order')}</h2><p>{t('ATC-Helper sets up the position, checks the connection and shows arrivals, departures and alerts next to Aurora. Start with the language and the look.')}</p><LanguagePicker id="first" value={s.settings.language} /><ThemePicker value={s.settings.theme} /></>,
    <><h2>{t('Who is controlling?')}</h2><p>{t('With your VID, the app confirms on the network that the position is under your name. You can do this later.')}</p><VidField value={s.settings.vid} onSave={(vid) => void setSettings({ vid })} /></>,
    <><h2>{t('Connect Aurora to the app')}</h2><p>{t('It is an option in Aurora itself, and you do it only once.')}</p>
      <ol className="steps"><li>{t('Open Aurora and press')} <kbd>F7</kbd></li><li>{t('Go to the tab')} <b>Other</b></li><li>{t('Set')} <b>3rd Party Software Access</b> {t('to')} <b>YES</b></li></ol>
      <motion.div layout className={`detect ${aurora.state}`}><Light state={aurora.state === 'off' ? 'waiting' : aurora.state} /><span><b>{aurora.state === 'ok' ? t('Aurora found') : t('Looking for Aurora')}</b><small>{aurora.state === 'ok' ? t('All good. You can continue.') : t('This light turns on by itself. You can also continue and do it later.')}</small></span></motion.div></>,
    <><h2>{t('All set')}</h2><p>{t('Want to see the app working before you connect? Training creates make-believe traffic around Guarulhos.')}</p>
      <Switch label={t('Start with Windows')} hint={t('Stays hidden in the tray, by the clock')} on={s.settings.startWithWindows} onChange={(startWithWindows) => void setSettings({ startWithWindows })} />
      <Switch label={t('Alert sounds')} hint={t('Two short tones, higher in an emergency')} on={s.settings.sound} onChange={(sound) => void setSettings({ sound })} /></>,
  ]
  return (
    <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="wizard" role="dialog" aria-modal aria-label={t('First-time setup')} initial={{ y: 26, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 14, scale: 0.98 }}>
        <header><img src={logo} alt="" /><b>ATC-Helper</b><small>{t('{a} of {b}', { a: step + 1, b: last + 1 })}</small></header>
        <div className="wizard-body">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={step} initial={{ x: dir * 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: dir * -40, opacity: 0, transition: { duration: 0.12 } }}>{pages[step]}</motion.div>
          </AnimatePresence>
        </div>
        <footer>
          <button className="btn" style={{ visibility: step ? 'visible' : 'hidden' }} onClick={() => move([step - 1, -1])}>{t('Back')}</button>
          <span className="dots">{pages.map((_, i) => <motion.i key={i} animate={{ width: i === step ? 22 : 7 }} className={i === step ? 'on' : ''} />)}</span>
          {step < last ? <button className="btn accent" onClick={() => move([step + 1, 1])}>{t('Continue')}</button>
            : <span className="row"><button className="btn" onClick={() => void finish(true)}>{t('Try a training session')}</button><button className="btn accent" onClick={() => void finish(false)}>{t('Open the dashboard')}</button></span>}
        </footer>
      </motion.div>
    </motion.div>
  )
}
