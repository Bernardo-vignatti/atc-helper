import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { createUpdates, plainNotes, type UpdaterLike } from '../src/main/updates.ts'

function setup(o: { automatic?: boolean; busy?: boolean } = {}) {
  const env = { automatic: o.automatic ?? true, busy: o.busy ?? false }
  const u = Object.assign(new EventEmitter(), {
    autoDownload: true, autoInstallOnAppQuit: true,
    checkForUpdates: vi.fn(async () => { u.emit('update-available', { version: '0.2.0', releaseNotes: '<ul><li>Uma</li><li>Duas</li></ul>' }) }),
    downloadUpdate: vi.fn(async () => { u.emit('download-progress', { percent: 41.6 }); u.emit('update-downloaded', { version: '0.2.0' }) }),
    quitAndInstall: vi.fn(),
  })
  const onReady = vi.fn()
  const updates = createUpdates({ updater: u as unknown as UpdaterLike, automatic: () => env.automatic, busy: () => env.busy, changed: () => {}, onReady })
  return { u, env, onReady, updates }
}

describe('atualização', () => {
  it('baixa sozinha e deixa para instalar ao fechar', async () => {
    const { u, updates, onReady } = setup()
    await updates.check()
    expect(updates.state).toMatchObject({ phase: 'ready', version: '0.2.0', notes: '• Uma\n• Duas' })
    expect(u.autoInstallOnAppQuit).toBe(true)
    expect(onReady).toHaveBeenCalledWith('0.2.0')
  })
  it('espera a sessão terminar', async () => {
    const { u, env, updates } = setup({ busy: true })
    await updates.check()
    await updates.tick()
    expect(u.downloadUpdate).not.toHaveBeenCalled()
    env.busy = false
    await updates.tick()
    expect(updates.state.phase).toBe('ready')
  })
  it('desligada, só avisa e obedece aos cliques', async () => {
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
  it('sobrevive a falha de rede e tenta de novo', async () => {
    const { u, updates } = setup()
    u.checkForUpdates.mockRejectedValueOnce(new Error('sem rede'))
    await updates.check()
    expect(updates.state.phase).toBe('error')
    await updates.check()
    expect(updates.state.phase).toBe('ready')
  })
  it('limpa as notas', () => expect(plainNotes('<h2>0.2</h2><p>A &amp; B<script>x</script></p>')).toBe('0.2\nA & Bx'))
})
