import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createUpdates, plainNotes, type UpdaterLike } from '../src/main/updates.ts'

function setup(o: { automatic?: boolean; busy?: boolean } = {}) {
  const env = { automatic: o.automatic ?? true, busy: o.busy ?? false }
  const u = Object.assign(new EventEmitter(), {
    autoDownload: true, autoInstallOnAppQuit: true,
    checkForUpdates: vi.fn(async () => { u.emit('update-available', { version: '0.2.0', releaseNotes: '<ul><li>One</li><li>Two</li></ul>' }) }),
    downloadUpdate: vi.fn(async () => { u.emit('download-progress', { percent: 41.6 }); u.emit('update-downloaded', { version: '0.2.0' }) }),
    quitAndInstall: vi.fn(),
  })
  const onReady = vi.fn()
  const updates = createUpdates({ updater: u as unknown as UpdaterLike, automatic: () => env.automatic, busy: () => env.busy, changed: () => {}, onReady })
  return { u, env, onReady, updates }
}

afterEach(() => { vi.useRealTimers() })

describe('updates', () => {
  it('downloads by itself and installs on quit', async () => {
    const { u, updates, onReady } = setup()
    await updates.check()
    expect(updates.state).toMatchObject({ phase: 'ready', version: '0.2.0', notes: '• One\n• Two' })
    expect(u.autoInstallOnAppQuit).toBe(true)
    expect(onReady).toHaveBeenCalledWith('0.2.0')
  })
  it('waits for the session to end', async () => {
    const { u, env, updates } = setup({ busy: true })
    await updates.check()
    await updates.tick()
    expect(u.downloadUpdate).not.toHaveBeenCalled()
    env.busy = false
    await updates.tick()
    expect(updates.state.phase).toBe('ready')
  })
  it('when off, only tells and follows the clicks', async () => {
    const { u, updates } = setup({ automatic: false })
    await updates.check()
    expect(updates.state.phase).toBe('available')
    updates.install(() => {})
    expect(u.quitAndInstall).not.toHaveBeenCalled()
    await updates.download()
    expect(u.autoInstallOnAppQuit).toBe(false)
    updates.install(() => {})
    expect(u.quitAndInstall).toHaveBeenCalledWith(true, true)
  })
  it('survives a network failure and tries again', async () => {
    const { u, updates } = setup()
    u.checkForUpdates.mockRejectedValueOnce(new Error('sem rede'))
    await updates.check()
    expect(updates.state.phase).toBe('error')
    await updates.check()
    expect(updates.state.phase).toBe('ready')
  })
  it('tries again by itself when the PC starts before the internet', async () => {
    vi.useFakeTimers()
    const { u, updates } = setup()
    u.checkForUpdates.mockRejectedValueOnce(new Error('offline'))
    await updates.check()
    await updates.tick()
    expect(updates.state.phase).toBe('error')
    vi.advanceTimersByTime(11 * 60_000)
    await updates.tick()
    expect(updates.state.phase).toBe('ready')
  })
  it('follows the setting until the last moment', async () => {
    const { u, env, updates } = setup()
    await updates.check()
    env.automatic = false
    await updates.tick()
    expect(u.autoInstallOnAppQuit).toBe(false)
  })
  it('leaves the install steps out of what is new', () => expect(plainNotes('<h2>What\'s new</h2><ul><li>One</li></ul><h2>Install</h2><ol><li>Download</li></ol>')).toBe("What's new\n• One"))
  it('cleans up the notes', () => expect(plainNotes('<h2>0.2</h2><p>A &amp; B<script>x</script></p>')).toBe('0.2\nA & Bx'))
})
