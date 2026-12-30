import { ExternalLink, FolderOpen, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import type { ViewState } from '../../../shared/types.ts'
import { call, chime } from '../lib.ts'
import { Card, Light, Page, Slider, Switch } from '../ui.tsx'
import { RELEASES } from './Dashboard.tsx'
import { setSettings, ThemePicker, VidField } from './Onboarding.tsx'

const UPDATE_TEXT = { idle: 'Verifica sozinho ao abrir', checking: 'Procurando versão nova', current: 'Você está na versão mais recente', available: 'Há uma versão nova', downloading: 'Baixando a versão nova', ready: 'Versão nova baixada', error: 'Não foi possível verificar agora', unsupported: 'A atualização automática funciona só no app instalado' }

export function SettingsPage({ s }: { s: ViewState }) {
  const { settings, app } = s
  return (
    <Page title="Configurações" subtitle="As mudanças valem na hora.">
      <div className="two">
        <Card title="Aparência"><ThemePicker value={settings.theme} /></Card>
        <Card title="Você">
          <VidField value={settings.vid} onSave={(vid) => void setSettings({ vid })} />
          <Switch label="Abrir com o Windows" hint="Fica escondido na bandeja" on={settings.startWithWindows} onChange={(startWithWindows) => void setSettings({ startWithWindows })} />
        </Card>
        <Card title="Avisos">
          <Switch label="Sons de aviso" hint="Um toque por aviso novo" on={settings.sound} onChange={(sound) => { void setSettings({ sound }); if (sound) chime('soft') }} />
          <Switch label="Conferir nível de cruzeiro" hint="Par ou ímpar para o rumo, antes da decolagem" on={settings.levelCheck} onChange={(levelCheck) => void setSettings({ levelCheck })} />
          <Slider label="Avisar vento de cauda acima de" value={settings.tailwindLimit} min={0} max={15} unit="kt" onChange={(tailwindLimit) => void setSettings({ tailwindLimit })} />
          <Slider label="Mostrar chegadas até" value={settings.arrivalHorizonMin} min={15} max={180} step={15} unit="min" onChange={(arrivalHorizonMin) => void setSettings({ arrivalHorizonMin })} />
        </Card>
        <AuroraCard s={s} />
        <AiswebCard on={settings.hasAisweb} />
        <Card title="Sobre" tag={<span className="tag mono">{app.version}</span>}>
          <p className="help">{UPDATE_TEXT[app.update.phase]}{app.update.version && ['available', 'downloading', 'ready'].includes(app.update.phase) ? `: ${app.update.version}. Veja no painel.` : '.'}</p>
          <Switch label="Atualizar sozinho" hint="Baixa das releases do GitHub e instala ao fechar, nunca durante uma sessão" on={settings.autoUpdate} onChange={(autoUpdate) => void setSettings({ autoUpdate })} />
          <div className="row">
            <button className="btn" disabled={!['idle', 'current', 'error'].includes(app.update.phase)} onClick={() => void call('checkUpdate')}><RefreshCw size={15} />Procurar atualização</button>
            <button className="btn" onClick={() => void call('openData')}><FolderOpen size={15} />Pasta de dados</button>
            <a className="link" href={RELEASES} target="_blank" rel="noreferrer">Ver todas as versões<ExternalLink size={13} /></a>
          </div>
          <p className="note">Código aberto, licença MIT. Ferramenta não oficial, sem vínculo com a IVAO ou o DECEA. Só para simulação.</p>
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
        <label className="field"><span>Computador</span><input className="mono" value={host} onChange={(e) => setHost(e.target.value.trim())} /></label>
        <label className="field short"><span>Porta</span><input className="mono" value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))} /></label>
        <button className="btn" disabled={!valid || !dirty} onClick={() => void setSettings({ auroraHost: host, auroraPort: +port })}>Salvar</button>
      </div>
      <p className="note">Mude só se o Aurora estiver em outro PC da sua rede.</p>
    </Card>
  )
}

function AiswebCard({ on }: { on: boolean }) {
  const [key, setKey] = useState('')
  const [pass, setPass] = useState('')
  const [error, setError] = useState('')
  const save = async (k: string, p: string) => {
    const ok = await call('setAisweb', k, p)
    setError(ok ? '' : 'O Windows não liberou o cofre de senhas, então a chave não foi salva.')
    if (ok) { setKey(''); setPass(''); void call('refresh') }
  }
  return (
    <Card title="NOTAM reais do Brasil" tag={<span className={`tag ${on ? 'ok' : ''}`}>{on ? 'ativo' : 'opcional'}</span>}>
      <p className="help">O DECEA dá uma chave gratuita do AISWEB a cada pessoa. Ela fica cifrada no seu PC. Os NOTAM da IVAO aparecem sem chave.</p>
      {on ? <button className="btn" onClick={() => void save('', '')}>Remover a chave</button> : (
        <div className="row fields">
          <label className="field"><span>Chave</span><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
          <label className="field"><span>Senha</span><input type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
          <button className="btn" disabled={!key || !pass} onClick={() => void save(key, pass)}>Salvar</button>
        </div>
      )}
      {error && <p className="bad">{error}</p>}
      <a className="link" href="https://aisweb.decea.mil.br/?i=publicacoes&p=api" target="_blank" rel="noreferrer">Pedir a chave no AISWEB<ExternalLink size={13} /></a>
    </Card>
  )
}
