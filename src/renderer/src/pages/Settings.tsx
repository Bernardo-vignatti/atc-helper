import { ExternalLink, FolderOpen, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import type { ViewState } from '../../../shared/types.ts'
import { call, chime } from '../lib.ts'
import { Card, Light, Page, Slider, Switch } from '../ui.tsx'
import { RELEASES } from './Dashboard.tsx'
import { LanguagePicker, setSettings, ThemePicker, VidField } from './Onboarding.tsx'
import { t } from '../../../shared/i18n.ts'

const updateText = () => ({ idle: t('Checks by itself when it opens'), checking: t('Looking for a new version'), current: t('You have the latest version'), available: t('There is a new version'), downloading: t('Downloading the new version'), ready: t('New version downloaded'), error: t('Could not check right now'), unsupported: t('Automatic updates only work in the installed app') })

export function SettingsPage({ s }: { s: ViewState }) {
  const { settings, app } = s
  return (
    <Page title={t('Settings')} subtitle={t('Changes apply right away.')}>
      <div className="two">
        <Card title={t('Language and appearance')}><LanguagePicker id="settings" value={settings.language} /><ThemePicker value={settings.theme} /></Card>
        <Card title={t('You')}>
          <VidField value={settings.vid} onSave={(vid) => void setSettings({ vid })} />
          <Switch label={t('Start with Windows')} hint={t('Stays hidden in the tray')} on={settings.startWithWindows} onChange={(startWithWindows) => void setSettings({ startWithWindows })} />
        </Card>
        <Card title={t('Alerts')}>
          <Switch label={t('Alert sounds')} hint={t('One tone per new alert')} on={settings.sound} onChange={(sound) => { void setSettings({ sound }); if (sound) chime('soft') }} />
          <Switch label={t('Check the cruise level')} hint={t('Even or odd for the track, before takeoff')} on={settings.levelCheck} onChange={(levelCheck) => void setSettings({ levelCheck })} />
          <Slider label={t('Warn about tailwind above')} value={settings.tailwindLimit} min={0} max={15} unit="kt" onChange={(tailwindLimit) => void setSettings({ tailwindLimit })} />
          <Slider label={t('Show arrivals up to')} value={settings.arrivalHorizonMin} min={15} max={180} step={15} unit="min" onChange={(arrivalHorizonMin) => void setSettings({ arrivalHorizonMin })} />
        </Card>
        <AuroraCard s={s} />
        <AiswebCard on={settings.hasAisweb} />
        <Card title={t('About')} tag={<span className="tag mono">{app.version}</span>}>
          <p className="help">{updateText()[app.update.phase]}{app.update.version && ['available', 'downloading', 'ready'].includes(app.update.phase) ? `: ${app.update.version}. ${t('See the dashboard.')}` : '.'}</p>
          <Switch label={t('Update by itself')} hint={t('Downloads from the GitHub releases and installs on exit, never during a session')} on={settings.autoUpdate} onChange={(autoUpdate) => void setSettings({ autoUpdate })} />
          <div className="row">
            <button className="btn" disabled={!['idle', 'current', 'error'].includes(app.update.phase)} onClick={() => void call('checkUpdate')}><RefreshCw size={15} />{t('Check for updates')}</button>
            <button className="btn" onClick={() => void call('openData')}><FolderOpen size={15} />{t('Data folder')}</button>
            <a className="link" href={RELEASES} target="_blank" rel="noreferrer">{t('See all versions')}<ExternalLink size={13} /></a>
          </div>
          <p className="note">{t('Open source, MIT license. Unofficial tool, not affiliated with IVAO or DECEA. For simulation only.')}</p>
        </Card>
      </div>
    </Page>
  )
}

function AuroraCard({ s }: { s: ViewState }) {
  const [host, setHost] = useState(s.settings.auroraHost)
  const [port, setPort] = useState(String(s.settings.auroraPort))
  const valid = /^[a-z0-9.-]+$/i.test(host) && +port > 0 && +port < 65536
  const dirty = host !== s.settings.auroraHost || +port !== s.settings.auroraPort
  return (
    <Card title="Aurora" tag={<span className="row"><Light state={s.links.aurora.state} /></span>}>
      <p className="help">{s.links.aurora.detail}.</p>
      <div className="row fields">
        <label className="field"><span>{t('Computer')}</span><input className="mono" value={host} onChange={(e) => setHost(e.target.value.trim())} /></label>
        <label className="field short"><span>{t('Port')}</span><input className="mono" value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))} /></label>
        <button className="btn" disabled={!valid || !dirty} onClick={() => void setSettings({ auroraHost: host, auroraPort: +port })}>{t('Save')}</button>
      </div>
      <p className="note">{t('Change it only if Aurora runs on another PC in your network.')}</p>
    </Card>
  )
}

function AiswebCard({ on }: { on: boolean }) {
  const [key, setKey] = useState('')
  const [pass, setPass] = useState('')
  const [error, setError] = useState('')
  const save = async (k: string, p: string) => {
    const ok = await call('setAisweb', k, p)
    setError(ok ? '' : t('Windows did not open its password vault, so the key was not saved.'))
    if (ok) { setKey(''); setPass(''); void call('refresh') }
  }
  return (
    <Card title={t('Real NOTAMs for Brazil')} tag={<span className={`tag ${on ? 'ok' : ''}`}>{on ? t('active') : t('optional')}</span>}>
      <p className="help">{t('DECEA gives everyone a free AISWEB key. It is stored encrypted on your PC. IVAO NOTAMs show up without a key.')}</p>
      {on ? <button className="btn" onClick={() => void save('', '')}>{t('Remove the key')}</button> : (
        <div className="row fields">
          <label className="field"><span>{t('Key')}</span><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
          <label className="field"><span>{t('Password')}</span><input type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
          <button className="btn" disabled={!key || !pass} onClick={() => void save(key, pass)}>{t('Save')}</button>
        </div>
      )}
      {error && <p className="bad">{error}</p>}
      <a className="link" href="https://aisweb.decea.mil.br/?i=publicacoes&p=api" target="_blank" rel="noreferrer">{t('Get a key from AISWEB')}<ExternalLink size={13} /></a>
    </Card>
  )
}
