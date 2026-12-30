// Janela, bandeja e ciclo de vida. Quem conversa com o Aurora e com a rede é o Engine.
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'
import updater from 'electron-updater'
import { app, BrowserWindow, clipboard, ipcMain, Menu, nativeImage, net, Notification, safeStorage, screen, shell, Tray, session } from 'electron'
import type { AppState, ViewState } from '../shared/types.ts'
import { Airports } from './airports.ts'
import { Engine } from './engine.ts'
import { Store } from './store.ts'
import { useFetch } from './sources/http.ts'
import { createUpdates } from './updates.ts'

const NAME = 'ATC-Helper'
const LINK_HOSTS = new Set(['webeye.ivao.aero', 'wiki.ivao.aero', 'wiki.br.ivao.aero', 'vectoratc.vercel.app', 'aisweb.decea.mil.br', 'github.com'])
const COMPACT = { width: 400, height: 760 }
const COLORS = { night: { color: '#121b18', symbolColor: '#98aba2' }, day: { color: '#a9c5b9', symbolColor: '#17231f' } }

app.setName(NAME)
app.setAppUserModelId('br.vignatti.atchelper')
if (process.env.ATC_HELPER_DATA) app.setPath('userData', process.env.ATC_HELPER_DATA)
if (!app.requestSingleInstanceLock()) app.quit()
else void app.whenReady().then(main)

function main() {
  const resources = app.isPackaged ? join(process.resourcesPath, 'resources') : join(app.getAppPath(), 'resources')
  const data = app.getPath('userData')
  const log = join(data, 'atc-helper.log')
  mkdirSync(data, { recursive: true })
  try { if (statSync(log).size > 1e6) renameSync(log, `${log}.antigo`) } catch { /* ainda não existe */ }
  const note = (e: unknown) => { try { appendFileSync(log, `${new Date().toISOString()} ${e instanceof Error ? e.stack : String(e)}\n`) } catch { /* disco cheio */ } }
  process.on('uncaughtException', note)
  process.on('unhandledRejection', note)

  useFetch((url, init) => net.fetch(url, init))
  const store = new Store(join(data, 'atc-helper.json'), {
    encrypt: (s) => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(s).toString('base64') : null),
    decrypt: (s) => { try { return safeStorage.decryptString(Buffer.from(s, 'base64')) } catch { return null } },
  })
  const engine = new Engine(store, new Airports(join(resources, 'airports.json')))
  // Sem isto o Chromium baixa um dicionário que o app não usa.
  session.defaultSession.setSpellCheckerLanguages([])
  const inSession = () => ['verify', 'control'].includes(engine.state().stage) && !engine.state().demo
  const updates = createUpdates({
    updater: app.isPackaged && process.platform === 'win32' ? updater.autoUpdater : null,
    automatic: () => store.settings.autoUpdate,
    busy: inSession,
    changed: () => send(engine.state()),
    onReady: (version) => { if (!win?.isFocused()) notify(`ATC-Helper ${version} pronto`, store.settings.autoUpdate ? 'A instalação acontece quando você fechar o app, ou agora pelo painel.' : 'Abra o painel para instalar.') },
  })
  const view = (s: AppState): ViewState => ({ ...s, app: { version: app.getVersion(), update: updates.state } })

  let win: BrowserWindow | null = null
  let quitting = false
  const send = (s: AppState) => { if (win && !win.isDestroyed()) win.webContents.send('state', view(s)) }

  // ---------- Janela ----------

  const colors = () => COLORS[store.settings.theme]
  function open() {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
      return
    }
    win = new BrowserWindow({
      width: 1240, height: 800, minWidth: 380, minHeight: 480, show: false, title: NAME,
      backgroundColor: colors().color, icon: join(resources, 'icon.png'), autoHideMenuBar: true,
      titleBarStyle: 'hidden', titleBarOverlay: { ...colors(), height: 34 },
      webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false },
    })
    win.setMenu(null)
    win.once('ready-to-show', () => win?.show())
    // A janela só mostra a própria interface. Links conhecidos abrem no navegador.
    win.webContents.setWindowOpenHandler(({ url }) => {
      const u = URL.parse(url)
      if (u?.protocol === 'https:' && LINK_HOSTS.has(u.hostname)) void shell.openExternal(url)
      return { action: 'deny' }
    })
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.session.setPermissionRequestHandler((_, __, done) => done(false))
    win.on('close', (e) => {
      if (quitting) return
      e.preventDefault()
      win?.hide()
      if (!store.settings.trayHintShown) {
        store.update({ trayHintShown: true })
        notify('O ATC-Helper continua aberto', 'Ele fica ao lado do relógio e avisa se algo precisar de você. Para fechar de vez, use Sair no menu do ícone.')
      }
    })
    win.on('closed', () => { win = null })
    if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
    else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  }

  let full: Electron.Rectangle | null = null
  function setCompact(on: boolean) {
    if (!win) return
    if (on && !full) {
      full = win.getBounds()
      const area = screen.getDisplayMatching(full).workArea
      win.setBounds({ x: area.x + area.width - COMPACT.width, y: area.y, width: COMPACT.width, height: Math.min(area.height, COMPACT.height) })
    } else if (!on && full) {
      win.setBounds(full)
      full = null
    }
    win.setAlwaysOnTop(on, 'floating')
  }

  // ---------- Bandeja e notificações ----------

  function notify(title: string, body: string) {
    if (!Notification.isSupported()) return
    const n = new Notification({ title, body, icon: join(resources, 'icon.png') })
    n.on('click', open)
    n.show()
  }

  const tray = new Tray(nativeImage.createFromPath(join(resources, 'tray.png')))
  tray.on('click', open)
  let trayMenu = ''
  function updateTray(s: AppState) {
    const critical = s.alerts.filter((a) => a.severity === 'critical').length
    const status = s.stage === 'control' && s.plan ? `Controlando ${s.plan.callsign}${s.demo ? ' (treino)' : ''}` : s.links.aurora.state === 'ok' ? 'Aurora conectado' : 'Esperando o Aurora'
    const alerts = critical ? `${critical} em emergência` : s.alerts.length ? `${s.alerts.length} avisos` : 'Nenhum aviso'
    // Refazer o menu fecharia ele na cara do usuário, então só quando algo muda.
    if (trayMenu === status + alerts) return
    trayMenu = status + alerts
    tray.setToolTip(`${NAME}: ${status}`)
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Abrir o ATC-Helper', click: open },
      { type: 'separator' },
      { label: status, enabled: false },
      { label: alerts, enabled: false },
      { type: 'separator' },
      { label: 'Sair', click: () => app.quit() },
    ]))
  }

  // Com a janela escondida ou atrás do Aurora, o que é urgente aparece como notificação.
  const told = new Set<string>()
  function announce(s: AppState) {
    if (s.stage !== 'control') { told.clear(); return }
    for (const a of s.alerts) if (a.severity === 'critical' && !told.has(a.id)) { told.add(a.id); if (!win?.isFocused()) notify(a.title, a.action) }
    for (const t of s.timers) if (t.endsAt <= s.now && !told.has(t.id)) { told.add(t.id); if (!win?.isFocused()) notify('Tempo encerrado', t.label) }
  }

  engine.on('state', (s: AppState) => { send(s); updateTray(s); announce(s) })
  engine.on('compact', setCompact)

  // ---------- Ações da janela ----------

  function applyStartup() {
    if (app.isPackaged && process.platform === 'win32') app.setLoginItemSettings({ openAtLogin: store.settings.startWithWindows, name: NAME, args: ['--bandeja'] })
  }

  const appActions: Record<string, () => unknown> = {
    checkUpdate: () => updates.check(),
    downloadUpdate: () => updates.download(),
    installUpdate: () => { if (inSession()) throw new Error('Encerre a sessão antes de atualizar'); updates.install(() => { quitting = true }) },
    openData: () => shell.openPath(data),
    quit: () => { setImmediate(() => app.quit()) },
  }
  const trusted = (e: Electron.IpcMainInvokeEvent) => { if (!win || e.senderFrame !== win.webContents.mainFrame) throw new Error('Origem não permitida') }
  ipcMain.handle('state', (e) => { trusted(e); return view(engine.state()) })
  ipcMain.handle('copy', (e, text: string) => { trusted(e); clipboard.writeText(String(text)) })
  ipcMain.handle('compact', (e, on: boolean) => { trusted(e); setCompact(Boolean(on)); engine.setCompact(Boolean(on)) })
  ipcMain.handle('call', async (e, action: string, ...args: unknown[]) => {
    trusted(e)
    if (Object.hasOwn(appActions, action)) return void (await appActions[action]())
    if (!(Engine.ACTIONS as readonly string[]).includes(action)) throw new Error(`Ação desconhecida: ${action}`)
    const result = await (engine as unknown as Record<string, (...a: unknown[]) => unknown>)[action](...args)
    if (action === 'updateSettings') {
      applyStartup()
      if (process.platform === 'win32') win?.setTitleBarOverlay(colors())
    }
    return result
  })

  app.on('second-instance', open)
  app.on('window-all-closed', () => {}) // continua na bandeja
  app.on('before-quit', () => { quitting = true; engine.stop() })

  setTimeout(() => void updates.check(), 8_000)
  setInterval(() => void updates.check(), 6 * 3_600_000)
  setInterval(() => void updates.tick(), 60_000)

  applyStartup()
  updateTray(engine.state())
  engine.start()
  if (!process.argv.includes('--bandeja')) open()
}
