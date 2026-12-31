import type { EventEmitter } from 'node:events'
import type { AppInfo } from '../shared/types.ts'

/** The part of electron-updater the app uses. */
export interface UpdaterLike extends EventEmitter {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  checkForUpdates: () => Promise<unknown>
  downloadUpdate: () => Promise<unknown>
  quitAndInstall: (silent: boolean, runAfter: boolean) => void
}

interface Options {
  /** Null outside the installed app, where there is nothing to update. */
  updater: UpdaterLike | null
  automatic: () => boolean
  /** Nothing is downloaded during a session, so it does not compete with voice. */
  busy: () => boolean
  changed: () => void
  onReady: (version: string) => void
}

/** GitHub sends the notes as HTML. Turns them into plain lines of text. */
export function plainNotes(notes: unknown): string {
  const html = Array.isArray(notes) ? notes.map((n) => n?.note ?? '').join('\n') : typeof notes === 'string' ? notes : ''
  return html
    // The steps to install are for who is not here yet.
    .replace(/<h\d[^>]*>\s*Install\s*<\/h\d>[\s\S]*$/i, '')
    .replace(/<li[^>]*>/gi, '\n• ').replace(/<\/?(p|h\d|ul|ol|div|br)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n').slice(0, 1500)
}

/** The PC may start before the internet does. */
const RETRY_MS = 10 * 60_000

/**
 * New versions come from the GitHub releases page. The app checks when it opens and every six hours,
 * downloads in the background, verifies the SHA-512 and installs on exit or on a click.
 */
export function createUpdates({ updater, automatic, busy, changed, onReady }: Options) {
  const state: AppInfo['update'] = { phase: updater ? 'idle' : 'unsupported', version: '', progress: 0, notes: '' }
  const set = (s: Partial<typeof state>) => { Object.assign(state, s); changed() }
  if (!updater) return { state, check: async () => {}, download: async () => {}, install: (_before: () => void) => {}, tick: async () => {} }

  updater.autoDownload = false
  updater.autoInstallOnAppQuit = false
  const download = async () => {
    if (state.phase !== 'available') return
    set({ phase: 'downloading', progress: 0 })
    await updater.downloadUpdate().catch(() => set({ phase: 'error' }))
  }
  updater.on('update-available', (i: { version: string; releaseNotes?: unknown }) => { set({ phase: 'available', version: i.version, notes: plainNotes(i.releaseNotes) }); void tick() })
  updater.on('update-not-available', () => set({ phase: 'current' }))
  updater.on('download-progress', (p: { percent: number }) => set({ progress: Math.round(p.percent) }))
  // The updater looks at this once when the download ends and again on quit. It follows the setting until then.
  const follow = () => { if (state.phase === 'ready') updater.autoInstallOnAppQuit = automatic() }
  updater.on('update-downloaded', (i: { version: string }) => { set({ phase: 'ready', version: i.version, progress: 100 }); updater.autoInstallOnAppQuit = true; queueMicrotask(follow); onReady(i.version) })
  updater.on('error', () => set({ phase: 'error' }))

  let checkedAt = 0
  const check = async () => {
    if (!['idle', 'current', 'error'].includes(state.phase)) return
    checkedAt = Date.now()
    set({ phase: 'checking' })
    await updater.checkForUpdates().catch(() => set({ phase: 'error' }))
  }
  /** Called from time to time and when a setting changes: downloads as soon as the session ends. */
  async function tick() {
    follow()
    if (state.phase === 'available' && automatic() && !busy()) await download()
    else if (state.phase === 'error' && Date.now() - checkedAt > RETRY_MS) await check()
  }

  return {
    state, check, download, tick,
    install(before: () => void) {
      if (state.phase !== 'ready') return
      before()
      updater!.quitAndInstall(true, true)
    },
  }
}
