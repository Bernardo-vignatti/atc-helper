import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Socket } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Airports } from '../src/main/airports.ts'
import { Engine } from '../src/main/engine.ts'
import { useFetch } from '../src/main/sources/http.ts'
import { Store } from '../src/main/store.ts'
import type { Plan } from '../src/shared/types.ts'

vi.setConfig({ testTimeout: 30_000 })
const db = new Airports('resources/airports.json')
const vault = { encrypt: () => null, decrypt: () => null }
const cleanup: (() => void)[] = []
let dir: string
let file: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'atc-engine-'))
  file = join(dir, 'atc-helper.json')
  useFetch(() => Promise.reject(new Error('offline')))
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
})
afterEach(() => {
  cleanup.splice(0).forEach((f) => f())
  vi.useRealTimers()
  rmSync(dir, { recursive: true, force: true })
})

/** Moves the clock quickly, leaving a real millisecond for the sockets. A timer would take 15 ms on Windows. */
async function pass(ms: number) {
  for (let i = 0; i < ms; i += 50) {
    await vi.advanceTimersByTimeAsync(50)
    const start = performance.now()
    do await new Promise((r) => setImmediate(r)); while (performance.now() - start < 1)
  }
}
function open(port = 1) {
  const store = new Store(file, vault)
  store.update({ auroraPort: port })
  const engine = new Engine(store, db)
  cleanup.push(() => engine.stop())
  engine.start()
  return { engine, store }
}
const plan = (o: Partial<Plan> = {}): Plan => ({ callsign: 'SBGR_TWR', position: 'TWR', airports: ['SBGR'], arr: ['10R'], dep: ['10L'], tl: 'FL085', ta: '8000', remarks: '', ...o })
async function train(engine: Engine, p = plan()) {
  await engine.begin(true)
  await engine.preview(p)
  engine.savePlan(p)
  engine.go('verify')
}
const check = (e: Engine, id: string) => e.state().checks.find((c) => c.id === id)

/** An Aurora that does what the test wants. */
async function aurora() {
  const a = { station: 'SBGR_TWR', selected: '', mute: false, port: 0 }
  const sockets = new Set<Socket>()
  const server = createServer((s) => {
    sockets.add(s)
    s.on('error', () => {})
    s.on('data', (d) => {
      if (a.mute) return
      for (const line of String(d).split('\r\n').filter(Boolean)) {
        const [head, arg] = line.split(';')
        s.write(`${head === '#CONN' ? `#CONN;${a.station}` : head === '#SELTFC' ? `#SELTFC;${a.selected}` : head === '#ZSTR' ? `#ZTR;${arg}` : head === '#TR' ? '#TR;AAA;BBB' : `$${head.slice(1)};no`}\r\n`)
      }
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  a.port = (server.address() as AddressInfo).port
  cleanup.push(() => { for (const s of sockets) s.destroy(); server.close() })
  return a
}

describe('training', () => {
  it('connects by itself and follows a plan changed later', async () => {
    const { engine } = open()
    await train(engine)
    await pass(8_000)
    expect(check(engine, 'atis')!.state).toBe('ok')
    engine.go('prepare')
    engine.savePlan(plan({ ta: '6000', tl: 'FL065' }))
    engine.go('verify')
    await pass(1_000)
    expect(check(engine, 'atis')!.state).toBe('problem')
    await pass(6_000)
    expect(check(engine, 'atis')!.state).toBe('ok')
  })
  it('opens one simulator, whatever the clicks', async () => {
    const { engine } = open()
    await Promise.all([engine.begin(true), engine.begin(true)])
    await engine.preview(plan({ airports: ['SBSP'], callsign: 'SBSP_TWR' }))
    expect(engine.state()).toMatchObject({ demo: true, stage: 'prepare' })
    expect(engine.state().metar!.icao).toBe('SBSP')
    engine.goHome()
    await pass(200)
    expect(engine.state()).toMatchObject({ demo: false, stage: 'home', plan: null })
  })
  it('ignores what arrives after a cancel', async () => {
    const { engine } = open()
    await train(engine)
    engine.goHome()
    engine.savePlan(plan())
    await engine.preview(plan())
    await pass(6_000)
    expect(engine.state()).toMatchObject({ stage: 'home', plan: null, auroraCallsign: '' })
  })
  it('counts landings and takeoffs and keeps the summary when the app quits', async () => {
    const { engine } = open()
    await train(engine)
    engine.enterControl()
    await pass(150_000)
    engine.stop()
    const { lastSummary } = JSON.parse(readFileSync(file, 'utf8'))
    expect(lastSummary).toMatchObject({ callsign: 'SBGR_TWR', demo: true })
    expect(lastSummary.takeoffs).toBeGreaterThanOrEqual(2)
  })
})

describe('alerts on screen', () => {
  it('a dismissed alert stays away, and counts as new if the problem comes back later', async () => {
    const { engine } = open()
    await train(engine)
    engine.enterControl()
    await pass(1_500)
    const id = 'dup:4417:AZU4105+PTRVA'
    const seen = () => engine.state().alerts.find((a) => a.id === id)
    const first = seen()!.since
    engine.dismiss(id)
    await pass(3_000)
    expect(seen()).toBeUndefined()
    const world = (engine as unknown as { demo: { world: import('../src/sim/world.ts').World } }).demo.world
    const ptrva = world.flights.find((f) => f.callsign === 'PTRVA')!
    ptrva.squawk = '4499'
    await pass(5_000)
    ptrva.squawk = '4417'
    await pass(5_000)
    expect(seen(), 'a short gap is the same problem').toBeUndefined()
    ptrva.squawk = '4499'
    await pass(135_000)
    ptrva.squawk = '4417'
    world.flights.find((f) => f.callsign === 'AZU4105')!.squawk = '4417'
    ;(world as unknown as { t: number }).t = 0
    await pass(5_000)
    expect(seen()!.since).toBeGreaterThan(first)
  })
})

describe('Aurora', () => {
  it('a click here is not undone by the old selection in Aurora', async () => {
    const a = await aurora()
    const { engine } = open(a.port)
    await engine.begin(false)
    engine.savePlan(plan())
    engine.go('verify')
    a.selected = 'AAA'
    await pass(3_000)
    expect(engine.state().selected).toBe('AAA')
    const click = engine.select('BBB')
    await pass(3_000)
    await click
    expect(engine.state().selected).toBe('BBB')
    a.selected = 'CCC'
    await pass(3_000)
    expect(engine.state().selected).toBe('CCC')
  })
  it('notices when it freezes with the port open, and when it is back', async () => {
    const a = await aurora()
    const { engine } = open(a.port)
    await pass(1_500)
    expect(engine.state().links.aurora.state).toBe('ok')
    a.mute = true
    await pass(28_000)
    expect(engine.state().links.aurora.state).toBe('waiting')
    a.mute = false
    await pass(6_000)
    expect(engine.state().links.aurora.state).toBe('ok')
  })
})

describe('saved data', () => {
  const load = (text: string) => { writeFileSync(file, text); return new Store(file, vault, { language: 'pt' }) }
  it('replaces only the bad values', () => {
    const s = load(JSON.stringify({ settings: { onboarded: true, vid: '123456', theme: 'pink', language: 'fr', auroraPort: 'abc', templates: null, transitionAltitude: { SBGR: '8000' } }, lastSummary: { callsign: 1 } }))
    expect(s.settings).toMatchObject({ onboarded: true, vid: '123456', theme: 'night', language: 'pt', auroraPort: 1130, templates: {}, transitionAltitude: { SBGR: '8000' } })
    expect(s.lastSummary).toBeNull()
  })
  it.each(['', 'null', '[]', '{"settings":', '\0\0\0'])('starts over from a broken file (%j) and keeps a copy', (text) => {
    expect(load(text).settings.onboarded).toBe(false)
    expect(readFileSync(`${file}.corrupt`, 'utf8')).toBe(text)
  })
  it('a disk that refuses to save does not stop the session', () => {
    writeFileSync(join(dir, 'blocked'), '')
    const failed = vi.fn()
    const s = new Store(join(dir, 'blocked', 'atc-helper.json'), vault, {}, failed)
    s.update({ vid: '654321' })
    expect(s.settings.vid).toBe('654321')
    expect(failed).toHaveBeenCalled()
  })
})
