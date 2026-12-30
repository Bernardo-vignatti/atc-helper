// Atualização de verdade contra uma release falsa: acha, baixa, confere o SHA-512 e recusa arquivo adulterado.
// Roda dentro do Electron: electron e2e/update.mjs
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from 'electron'
import electronUpdater from 'electron-updater'
import { createUpdates } from '../src/main/updates.ts'

const data = mkdtempSync(join(tmpdir(), 'atc-update-'))
app.setPath('userData', data)
setTimeout(() => { console.error('Tempo esgotado'); app.exit(1) }, 40_000)
app.whenReady().then(run).then(() => { console.log('Atualização: acha, baixa, confere e recusa arquivo adulterado'); app.exit(0) }, (e) => { console.error(e); app.exit(1) })

async function run() {
  const setup = randomBytes(3_000_000)
  const sha512 = createHash('sha512').update(setup).digest('base64')
  let tampered = false
  const server = createServer((q, r) => {
    if (q.url.startsWith('/latest')) return r.end(`version: 999.0.0\npath: Setup.exe\nsha512: ${sha512}\nfiles:\n  - url: Setup.exe\n    sha512: ${sha512}\n    size: ${setup.length}\nreleaseNotes: "<p>Teste</p>"\n`)
    if (q.url.startsWith('/Setup.exe')) return r.end(tampered ? randomBytes(setup.length) : setup)
    r.statusCode = 404
    r.end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${server.address().port}`
  writeFileSync(join(data, 'app-update.yml'), `provider: generic\nurl: ${url}\nupdaterCacheDirName: ${data.split(/[\\/]/).pop()}\n`)

  const attempt = async () => {
    const u = new electronUpdater.NsisUpdater({ provider: 'generic', url })
    u.forceDevUpdateConfig = true
    u.updateConfigPath = join(data, 'app-update.yml')
    u.logger = null
    u.disableDifferentialDownload = true
    let file = ''
    u.on('update-downloaded', (i) => { file = i.downloadedFile })
    const updates = createUpdates({ updater: u, automatic: () => true, busy: () => false, changed: () => {}, onReady: () => {} })
    await updates.check()
    for (let i = 0; i < 100 && !['ready', 'error'].includes(updates.state.phase); i++) await new Promise((r) => setTimeout(r, 100))
    return { ...updates.state, file }
  }
  tampered = true
  assert.equal((await attempt()).phase, 'error', 'arquivo adulterado precisa ser recusado')
  tampered = false
  const good = await attempt()
  assert.equal(good.phase, 'ready')
  assert.equal(good.version, '999.0.0')
  assert.equal(good.notes, 'Teste')
  assert.deepEqual(readFileSync(good.file), setup)
  server.close()
}
