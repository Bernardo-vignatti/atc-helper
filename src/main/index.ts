// Window, tray and lifecycle. The Engine is the one talking to Aurora and to the network.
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
import { t } from '../shared/i18n.ts'

const NAME = 'ATC-Helper'
const LINK_HOSTS = new Set(['webeye.ivao.aero', 'wiki.ivao.aero', 'wiki.br.ivao.aero', 'vectoratc.vercel.app', 'aisweb.decea.mil.br', 'github.com'])
const COMPACT = { width: 400, height: 760, min: [380, 480] }
/** Below this, the full screens do not fit. */
const FULL_MIN = [780, 480]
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
  try { if (statSync(log).size > 1e6) renameSync(log, `${log}.old`) } catch { /* not there yet */ }
  const note = (e: unknown) => { try { appendFileSync(log, `${new Date().toISOString()} ${e instanceof Error ? e.stack : String(e)}\n`) } catch { /* disk full */ } }
  process.on('uncaughtException', note)
  process.on('unhandledRejection', note)

  useFetch((url, init) => net.fetch(url, init))
  const store = new Store(join(data, 'atc-helper.json'), {
    encrypt: (s) => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(s).toString('base64') : null),
    decrypt: (s) => { try { return safeStorage.decryptString(Buffer.from(s, 'base64')) } catch { return null } },
  }, { language: app.getLocale().startsWith('pt') ? 'pt' : 'en' }, note)
  const engine = new Engine(store, new Airports(join(resources, 'airports.json')))
  // Without this, Chromium downloads a dictionary the app does not use.
  session.defaultSession.setSpellCheckerLanguages([])
  const inSession = () => ['verify', 'control'].includes(engine.state().stage) && !engine.state().demo
  const updates = createUpdates({
    updater: app.isPackaged && process.platform === 'win32' ? updater.autoUpdater : null,
    automatic: () => store.settings.autoUpdate,
    busy: inSession,
    changed: () => send(engine.state()),
    onReady: (version) => { if (!win?.isFocused()) notify(t('ATC-Helper {version} is ready', { version }), store.settings.autoUpdate ? t('It installs when you quit the app, or now from the dashboard.') : t('Open the dashboard to install it.')) },
  })
  const view = (s: AppState): ViewState => ({ ...s, app: { version: app.getVersion(), update: updates.state } })

  let win: BrowserWindow | null = null
  let quitting = false
  const send = (s: AppState) => { if (win && !win.isDestroyed()) win.webContents.send('state', view(s)) }

  // ---------- Window ----------

  const colors = () => COLORS[store.settings.theme]
  function open() {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
      return
    }
    win = new BrowserWindow({
      width: 1240, height: 800, minWidth: FULL_MIN[0], minHeight: FULL_MIN[1], show: false, title: NAME,
      backgroundColor: colors().color, icon: join(resources, 'icon.png'), autoHideMenuBar: true,
      titleBarStyle: 'hidden', titleBarOverlay: { ...colors(), height: 34 },
      webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false },
    })
    win.setMenu(null)
    win.once('ready-to-show', () => win?.show())
    // The window only shows its own interface. Known links open in the browser.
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
        notify(t('ATC-Helper is still running'), t('It stays by the clock and tells you if something needs you. To close it for good, use Quit in the icon menu.'))
      }
    })
    win.on('closed', () => { win = null })
    if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
    else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  }

  /** The window before the strip, to put it back the way it was. */
  let full: { bounds: Electron.Rectangle; maximized: boolean } | null = null
  function setCompact(on: boolean) {
    if (!win) return
    if (on && !full) {
      full = { bounds: win.getNormalBounds(), maximized: win.isMaximized() }
      const area = screen.getDisplayMatching(win.getBounds()).workArea
      // A maximized window ignores its size.
      if (win.isMaximized()) win.unmaximize()
      win.setMinimumSize(COMPACT.min[0], COMPACT.min[1])
      win.setBounds({ x: area.x + area.width - COMPACT.width, y: area.y, width: COMPACT.width, height: Math.min(area.height, COMPACT.height) })
    } else if (!on && full) {
      const { bounds, maximized } = full
      full = null
      if (win.isMaximized()) win.unmaximize()
      win.setBounds(bounds)
      win.setMinimumSize(FULL_MIN[0], FULL_MIN[1])
      if (maximized) win.maximize()
    }
    win.setAlwaysOnTop(on, 'floating')
  }

  // ---------- Tray and notifications ----------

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
    const status = s.stage === 'control' && s.plan ? (s.demo ? t('Controlling {callsign} (training)', { callsign: s.plan.callsign }) : t('Controlling {callsign}', { callsign: s.plan.callsign })) : s.links.aurora.state === 'ok' ? t('Aurora connected') : t('Waiting for Aurora')
    const alerts = critical ? t('In emergency: {n}', { n: critical }) : s.alerts.length ? t('Alerts: {n}', { n: s.alerts.length }) : t('No alerts')
    // Rebuilding the menu would close it in the user's face, so only when something changes.
    if (trayMenu === status + alerts) return
    trayMenu = status + alerts
    tray.setToolTip(`${NAME}: ${status}`)
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: t('Open ATC-Helper'), click: open },
      { type: 'separator' },
      { label: status, enabled: false },
      { label: alerts, enabled: false },
      { type: 'separator' },
      { label: t('Quit'), click: () => app.quit() },
    ]))
  }

  // With the window hidden or behind Aurora, what is urgent shows up as a notification.
  const told = new Set<string>()
  function announce(s: AppState) {
    if (s.stage !== 'control') { told.clear(); return }
    for (const a of s.alerts) if (a.severity === 'critical' && !told.has(a.id + a.since)) { told.add(a.id + a.since); if (!win?.isFocused()) notify(a.title, a.action) }
    for (const x of s.timers) if (x.endsAt <= s.now && !told.has(x.id)) { told.add(x.id); if (!win?.isFocused()) notify(t('Time is up'), x.label) }
  }

  engine.on('state', (s: AppState) => { send(s); updateTray(s); announce(s) })
  engine.on('compact', setCompact)

  // ---------- Window actions ----------

  function applyStartup() {
    if (app.isPackaged && process.platform === 'win32') app.setLoginItemSettings({ openAtLogin: store.settings.startWithWindows, name: NAME, args: ['--tray'] })
  }

  const appActions: Record<string, () => unknown> = {
    checkUpdate: () => updates.check(),
    downloadUpdate: () => updates.download(),
    installUpdate: () => { if (inSession()) throw new Error('End the session before updating'); updates.install(() => { quitting = true }) },
    openData: () => shell.openPath(data),
    quit: () => { setImmediate(() => app.quit()) },
  }
  const trusted = (e: Electron.IpcMainInvokeEvent) => { if (!win || e.senderFrame !== win.webContents.mainFrame) throw new Error('Origin not allowed') }
  ipcMain.handle('state', (e) => { trusted(e); return view(engine.state()) })
  ipcMain.handle('copy', (e, text: string) => { trusted(e); clipboard.writeText(String(text)) })
  ipcMain.handle('compact', (e, on: boolean) => { trusted(e); setCompact(Boolean(on)); engine.setCompact(Boolean(on)) })
  ipcMain.handle('call', async (e, action: string, ...args: unknown[]) => {
    trusted(e)
    if (Object.hasOwn(appActions, action)) return void (await appActions[action]())
    if (!(Engine.ACTIONS as readonly string[]).includes(action)) throw new Error(`Unknown action: ${action}`)
    const result = await (engine as unknown as Record<string, (...a: unknown[]) => unknown>)[action](...args)
    if (action === 'updateSettings') {
      applyStartup()
      void updates.tick()
      win?.setBackgroundColor(colors().color)
      if (process.platform === 'win32') win?.setTitleBarOverlay(colors())
    }
    return result
  })

  app.on('second-instance', open)
  app.on('window-all-closed', () => {}) // keeps running in the tray
  app.on('before-quit', () => { quitting = true; engine.stop() })

  setTimeout(() => void updates.check(), 8_000)
  setInterval(() => void updates.check(), 6 * 3_600_000)
  setInterval(() => void updates.tick(), 60_000)

  applyStartup()
  updateTray(engine.state())
  engine.start()
  // --bandeja is what version 1.0.0 registered to start with Windows.
  if (!process.argv.some((a) => a === '--tray' || a === '--bandeja')) open()
}
