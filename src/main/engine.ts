import { EventEmitter } from 'node:events'
import { computeAlerts } from '../shared/alerts.ts'
import { parseAtis, parseAuroraAtis } from '../shared/atis.ts'
import { atisOwner, parseCallsign } from '../shared/callsign.ts'
import { computeChecks } from '../shared/checks.ts'
import { sortArrivals, sortDepartures, toFlight, type AuroraDetail, type RawPilot } from '../shared/flights.ts'
import type { Alert, AppState, AtisInfo, Flight, Link, LiveAlert, Metar, OnlineAtc, Plan, Settings, Stage } from '../shared/types.ts'
import { serveWorld } from '../sim/server.ts'
import { World } from '../sim/world.ts'
import type { Airports } from './airports.ts'
import { AuroraClient, LinkError } from './aurora/client.ts'
import { parsePosition } from './aurora/protocol.ts'
import { fetchNetwork, normalizeFeed, type NetworkFeed } from './sources/network.ts'
import { loadNotams } from './sources/notam.ts'
import { loadMetar, loadTaf } from './sources/weather.ts'
import { parseMetar } from '../shared/metar.ts'
import type { Store } from './store.ts'
import { setLanguage, t } from '../shared/i18n.ts'

/** Only the tests speed training up. */
const SIM_SPEED = Math.min(20, Math.max(1, Number(process.env.ATC_HELPER_SIM_SPEED) || 1))
const STALE_FEED_MS = 90_000
const STALE_DETAIL_MS = 60_000
/** One lost answer happens. This many in a row means Aurora froze with the port open. */
const FROZEN = 3
/** An alert gone for this long is over. If it comes back, it is news again, even if it had been dismissed. */
const ALERT_OVER_MS = 120_000

interface Poll { name: string; every: number; last: number; run: () => Promise<void> }

const freshSession = () => ({
  plan: null as Plan | null,
  startedAt: null as number | null,
  alerts: new Map<string, { since: number; seen: number; dismissed: boolean }>(),
  handled: new Set<string>(),
  ground: new Map<string, boolean>(),
  landings: 0, takeoffs: 0,
  notes: {} as Record<string, string>,
  timers: [] as AppState['timers'],
  metar: null as Metar | null, taf: '',
  notams: [] as AppState['notams'], notamStatus: '',
})

/** Merges Aurora, the IVAO network and the weather into one state. The interface only shows it. */
export class Engine extends EventEmitter {
  private readonly store: Store
  readonly airports: Airports
  private stage: Stage = 'home'
  private compact = false
  private s = freshSession()

  private aurora: AuroraClient | null = null
  private auroraReplies = false
  private auroraCallsign = ''
  private auroraAtis: AtisInfo | null = null
  private inRange = new Set<string>()
  private details = new Map<string, AuroraDetail>()
  private selected = ''
  private auroraSelected = ''
  private detailCursor = 0

  private pilots: RawPilot[] = []
  private online: OnlineAtc[] = []
  private feedAt = 0
  private feedError = ''

  private demo: { world: World; close: () => void; timer: NodeJS.Timeout } | null = null
  /** On from the click to the end of training, even while the simulator is still opening. */
  private training = false
  private demoTurn = 0
  private demoSteps: NodeJS.Timeout[] = []
  private polls: Poll[] = []
  private loops: NodeJS.Timeout[] = []
  private pushTimer: NodeJS.Timeout | null = null
  private generation = 0

  constructor(store: Store, airports: Airports) {
    super()
    this.store = store
    this.airports = airports
    setLanguage(store.settings.language)
  }

  start() {
    this.connectAurora(this.store.settings.auroraHost, this.store.settings.auroraPort)
    this.loops.push(setInterval(() => void this.refreshNetwork(), 5_000), setInterval(() => void this.refreshWeather(), 60_000), setInterval(() => this.changed(), 1_000))
    void this.refreshNetwork()
  }

  stop() {
    // Quitting in the middle of a session also counts as its end.
    if (this.stage === 'control') this.saveSummary()
    this.loops.forEach(clearInterval)
    this.loops = []
    if (this.pushTimer) clearTimeout(this.pushTimer)
    this.generation++
    this.aurora?.stop()
    this.endDemo()
  }

  // ---------- Aurora ----------

  private connectAurora(host: string, port: number) {
    this.aurora?.stop()
    this.auroraReplies = false
    this.auroraCallsign = ''
    this.auroraAtis = null
    this.inRange.clear()
    this.details.clear()
    this.selected = this.auroraSelected = ''
    const client = new AuroraClient({ host, port })
    this.aurora = client
    const generation = ++this.generation
    client.on('link', (up: boolean) => {
      if (!up) { this.auroraReplies = false; this.auroraCallsign = ''; this.auroraAtis = null }
      this.changed()
    })
    const ask = (name: string, every: number, run: (f: string[]) => void, failed?: () => void): Poll => ({
      name, every, last: 0,
      run: () => client.request(name).then((f) => { this.auroraReplies = true; run(f) }, (e: Error) => {
        // A refusal also proves there is an Aurora on the other side.
        if (!(e instanceof LinkError)) { this.auroraReplies = true; failed?.() }
      }),
    })
    const inSession = () => this.stage === 'verify' || this.stage === 'control'
    this.polls = [
      ask('CONN', 5_000, (f) => { this.auroraCallsign = parseCallsign(f[0] ?? '') ? f[0].trim().toUpperCase() : '' }, () => { this.auroraCallsign = '' }),
      ask('ATIS', 10_000, (f) => { this.auroraAtis = parseAuroraAtis(f) }, () => { this.auroraAtis = null }),
      ask('TR', 5_000, (f) => { this.inRange = new Set(f.map((x) => x.trim()).filter(Boolean)) }),
      ask('SELTFC', 1_000, (f) => this.follow((f[0] ?? '').trim()), () => this.follow('')),
      { name: 'TRPOS', every: 500, last: 0, run: () => this.nextDetail(client) },
    ]
    const loop = async () => {
      while (generation === this.generation) {
        const now = Date.now()
        const due = this.polls
          .filter((p) => now - p.last >= p.every && (p.name === 'CONN' || inSession()))
          .sort((a, b) => (now - b.last) / b.every - (now - a.last) / a.every)[0]
        if (due && client.connected) {
          due.last = now
          await due.run()
          this.changed()
        } else await new Promise((r) => setTimeout(r, 100))
      }
    }
    client.start()
    void loop()
  }

  /** Only a new click in Aurora moves the selection. The old answer must not undo a click made here. */
  private follow(callsign: string) {
    if (callsign === this.auroraSelected) return
    this.auroraSelected = this.selected = callsign
  }

  /** Asks for one label at a time: the selected flight comes back often, the others take turns. */
  private async nextDetail(client: AuroraClient) {
    const wanted = this.flights().filter((f) => this.inRange.has(f.callsign)).map((f) => f.callsign)
    const turn = this.detailCursor++
    const call = turn % 4 === 0 && this.selected ? this.selected : wanted[turn % Math.max(1, wanted.length)]
    if (!call || !/^[A-Z0-9_-]{1,16}$/.test(call)) return
    try {
      const f = await client.request('TRPOS', call)
      const { squawkSet, ...rest } = parsePosition(f.slice(1))
      this.details.set(call, { ...rest, squawkSet, at: Date.now() })
      const me = this.s.plan?.callsign
      if (me && rest.assumedBy === me && this.stage === 'control') this.s.handled.add(call)
    } catch {
      this.details.delete(call)
    }
  }

  // ---------- Network and weather ----------

  private async refreshNetwork() {
    if (this.training) return
    const every = this.stage === 'home' || this.stage === 'summary' ? 60_000 : 20_000
    if (Date.now() - this.feedAt < every && this.feedAt) return
    try {
      const feed = await fetchNetwork()
      if (!this.training) this.applyFeed(feed)
    } catch (e) {
      this.feedError = e instanceof Error ? e.message : String(e)
    }
    this.changed()
  }

  private applyFeed(feed: NetworkFeed) {
    this.pilots = feed.pilots
    this.online = feed.atcs
    this.feedAt = Date.now()
    this.feedError = ''
    if (this.stage !== 'control') return
    // Counts landings and takeoffs by the change between ground and air.
    for (const f of this.flights()) {
      const before = this.s.ground.get(f.callsign)
      if (before === true && !f.onGround) this.s.takeoffs++
      if (before === false && f.onGround) this.s.landings++
      this.s.ground.set(f.callsign, f.onGround)
    }
  }

  private async refreshWeather() {
    const icao = this.s.plan?.airports[0]
    if (!icao) return
    if (this.training) {
      if (!this.demo) return
      this.s.metar = parseMetar(this.demo.world.metar(), t('Simulator'), Date.now())
      this.s.notams = [{ id: t('TRAINING 1'), text: t('Fictional traffic. Nothing you see here is on the network.'), from: null, to: null, source: 'IVAO' }]
      return this.changed()
    }
    const session = this.s
    const fromAurora = this.auroraReplies ? await this.aurora!.request('METAR', icao).then((f) => f.join(' '), () => null) : null
    const [metar, taf, notam] = await Promise.all([loadMetar(icao, fromAurora), loadTaf(icao), loadNotams(icao, this.store.aisweb)])
    // The controller may have changed airports while the network was answering.
    if (this.s !== session || this.s.plan?.airports[0] !== icao) return
    Object.assign(this.s, { metar: metar ?? this.s.metar, taf, notams: notam.notams, notamStatus: notam.status })
    this.changed()
  }

  // ---------- State ----------

  private sessionAirports() {
    return (this.s.plan?.airports ?? []).map((i) => this.airports.get(i)).filter((a) => a !== undefined)
  }

  private flights(): Flight[] {
    const airports = this.sessionAirports()
    if (!this.s.plan) return []
    const now = Date.now()
    const list = this.pilots.flatMap((p) => {
      const d = this.details.get(p.callsign)
      return toFlight(p, airports, d && now - d.at < STALE_DETAIL_MS ? d : undefined, this.inRange, this.store.settings.arrivalHorizonMin) ?? []
    })
    return [...list.filter((f) => f.kind === 'arr').sort(sortArrivals), ...list.filter((f) => f.kind === 'dep').sort(sortDepartures), ...list.filter((f) => f.kind === 'other')]
  }

  private links(): { aurora: Link; network: Link } {
    const a = this.aurora
    const aurora: Link = !a?.connected
      ? { state: 'off', detail: t('Open Aurora and turn on Settings > Other > 3rd Party Software Access') }
      : this.auroraReplies && a.silent < FROZEN ? { state: 'ok', detail: this.auroraCallsign ? t('Connected as {callsign}', { callsign: this.auroraCallsign }) : t('Open, not on the network yet') }
        : { state: 'waiting', detail: t('Port open, waiting for Aurora to answer') }
    const age = Date.now() - this.feedAt
    const network: Link = this.demo ? { state: 'ok', detail: t('Simulated traffic') }
      : this.feedAt && age < STALE_FEED_MS ? { state: 'ok', detail: t('{pilots} pilots and {atc} controllers online', { pilots: this.pilots.length, atc: this.online.length }) }
        : this.feedError ? { state: 'off', detail: t('No answer from IVAO. Check your internet') }
          : { state: 'waiting', detail: t('Getting the network traffic') }
    return { aurora, network }
  }

  /** Keeps track of each alert, to know when it started and whether it was dismissed. */
  private live(alerts: Alert[], now: number): LiveAlert[] {
    const known = this.s.alerts
    for (const { id } of alerts) {
      const a = known.get(id)
      if (a) a.seen = now
      else known.set(id, { since: now, seen: now, dismissed: false })
    }
    for (const [id, a] of known) if (now - a.seen > ALERT_OVER_MS) known.delete(id)
    return alerts.flatMap((a) => { const k = known.get(a.id)!; return k.dismissed ? [] : [{ ...a, since: k.since }] })
  }

  private atis(): AtisInfo | null {
    const plan = this.s.plan
    if (!plan) return null
    const icao = plan.airports[0] ?? ''
    const owner = atisOwner(icao, plan.callsign, this.online.map((a) => a.callsign))
    const seen = this.online.find((a) => a.callsign === owner)
    const network = seen?.atis ? parseAtis(seen.atis, seen.atisLetter) : null
    // Aurora answers right away; the network fills in what it does not report.
    if (owner === plan.callsign && this.auroraAtis) return { ...this.auroraAtis, letter: this.auroraAtis.letter || network?.letter || '', metarGroup: this.auroraAtis.metarGroup || network?.metarGroup || '' }
    return network
  }

  state(): AppState {
    const settings = this.store.settings
    const plan = this.s.plan
    const flights = this.stage === 'control' || this.stage === 'verify' ? this.flights() : []
    const links = this.links()
    const atis = this.atis()
    const now = Date.now()
    const owns = plan ? atisOwner(plan.airports[0] ?? '', plan.callsign, this.online.map((a) => a.callsign)) === plan.callsign : false
    const alerts = plan && this.stage === 'control'
      ? this.live(computeAlerts({ flights, airports: this.sessionAirports(), allAirports: this.airports.get, metar: this.s.metar, atis, ownsAtis: owns, plan, me: plan.callsign, tailwindLimit: settings.tailwindLimit, levelCheck: settings.levelCheck, now }), now)
      : []
    return {
      now, stage: this.stage, demo: this.training, compact: this.compact, settings, links, auroraCallsign: this.auroraCallsign,
      plan, startedAt: this.s.startedAt, airports: this.sessionAirports(), metar: this.s.metar, taf: this.s.taf,
      notams: this.s.notams, notamStatus: this.s.notamStatus,
      checks: plan ? computeChecks({ plan, vid: this.demo ? '' : settings.vid, aurora: links.aurora, auroraCallsign: this.auroraCallsign, network: links.network, online: this.online, atis }) : [],
      flights, selected: this.selected, alerts, timers: this.s.timers, notes: this.s.notes,
      onlineAtc: this.online.filter((a) => plan && (plan.airports.some((i) => a.callsign.startsWith(i)) || a.callsign.slice(0, 2) === plan.callsign.slice(0, 2)) && parseCallsign(a.callsign)),
      atis, lastSummary: this.store.lastSummary,
    }
  }

  private changed() {
    if (this.pushTimer) return
    this.pushTimer = setTimeout(() => { this.pushTimer = null; this.emit('state', this.state()) }, 100)
  }

  // ---------- Interface actions ----------

  /** Names the interface may call. */
  static readonly ACTIONS = ['begin', 'go', 'search', 'savePlan', 'preview', 'enterControl', 'finish', 'goHome', 'select', 'dismiss', 'addTimer', 'removeTimer', 'note', 'updateSettings', 'setAisweb', 'refresh'] as const

  async begin(demo: boolean) {
    this.s = freshSession()
    if (demo) {
      this.training = true
      if (!this.demo) await this.startDemo(this.airports.get('SBGR')!)
      // Cancelled while the simulator was opening.
      if (!this.training) return
    } else this.endDemo(true)
    this.stage = 'prepare'
    this.changed()
  }

  go(stage: Stage) {
    const allowed: Stage[] = this.s.plan ? ['prepare', 'package', 'verify'] : ['prepare']
    if (!allowed.includes(stage) || this.stage === 'control') return
    this.stage = stage
    if (stage === 'verify') {
      void this.refreshNetwork()
      // In training, "connecting" happens by itself, with the delay of a real connection.
      const plan = this.s.plan!
      const demo = this.demo
      if (demo) {
        this.demoSteps.forEach(clearTimeout)
        this.demoSteps = [setTimeout(() => {
          demo.world.atis = { arr: plan.arr, dep: plan.dep, tl: plan.tl, ta: plan.ta }
          const next = this.polls.find((p) => p.name === 'ATIS')
          if (next) next.last = 0
        }, 5_000)]
        if (demo.world.station !== plan.callsign) this.demoSteps.push(setTimeout(() => demo.world.connect(plan.callsign, null), 2_500))
      }
    }
    this.changed()
  }

  search(query: string) { return this.airports.search(String(query)) }

  /** Keeps what is being typed, so another tab does not lose it, and gets the weather for a new airport. */
  async preview(plan: Plan) {
    if (this.stage !== 'prepare') return
    const changedAirport = this.s.plan?.airports[0] !== plan.airports[0]
    this.s.plan = plan
    if (changedAirport) {
      Object.assign(this.s, { metar: null, taf: '', notams: [], notamStatus: '' })
      const airport = this.airports.get(plan.airports[0])
      if (this.training && airport && airport.icao !== this.demo?.world.airport.icao) await this.startDemo(airport)
      await this.refreshWeather()
    }
    this.changed()
  }

  savePlan(plan: Plan) {
    // A late answer from a screen that is closing must not bring the plan back.
    if (!['prepare', 'package', 'verify'].includes(this.stage)) return
    if (!parseCallsign(plan.callsign)) throw new Error('Invalid callsign')
    this.s.plan = plan
    const icao = plan.airports[0]
    if (icao && /^\d{4,5}$/.test(plan.ta) && this.store.settings.transitionAltitude[icao] !== plan.ta) this.store.update({ transitionAltitude: { ...this.store.settings.transitionAltitude, [icao]: plan.ta } })
    this.changed()
  }

  enterControl() {
    if (!this.s.plan) return
    this.stage = 'control'
    this.s.startedAt ??= Date.now()
    this.feedAt = this.training ? this.feedAt : 0
    void this.refreshNetwork()
    this.changed()
  }

  private saveSummary() {
    const { plan, startedAt, landings, takeoffs, handled } = this.s
    if (plan && startedAt) this.store.setSummary({ callsign: plan.callsign, startedAt, endedAt: Date.now(), landings, takeoffs, handled: [...handled], demo: this.training })
  }

  finish() {
    if (this.stage !== 'control') return
    this.saveSummary()
    this.compact = false
    this.emit('compact', false)
    this.stage = 'summary'
    this.changed()
  }

  goHome() {
    this.s = freshSession()
    this.endDemo(true)
    this.stage = 'home'
    this.changed()
  }

  setCompact(on: boolean) { this.compact = on; this.changed() }

  /** Shows the flight on the Aurora screen. Only the controller's own view changes. */
  async select(callsign: string) {
    await this.aurora?.request('ZSTR', String(callsign))
    this.selected = String(callsign)
    this.changed()
  }

  dismiss(id: string) {
    const alert = this.s.alerts.get(String(id))
    if (alert) alert.dismissed = true
    this.changed()
  }

  addTimer(label: string, seconds: number, callsign?: string, wake = false) {
    const s = Math.min(3600, Math.max(5, Math.round(Number(seconds) || 0)))
    this.s.timers.push({ id: crypto.randomUUID(), label: String(label).slice(0, 60), endsAt: Date.now() + s * 1000, callsign, wake: Boolean(wake) })
    this.changed()
  }
  removeTimer(id: string) { this.s.timers = this.s.timers.filter((t) => t.id !== id); this.changed() }
  note(callsign: string, text: string) {
    if (text) this.s.notes[callsign] = String(text).slice(0, 200)
    else delete this.s.notes[callsign]
    this.changed()
  }

  updateSettings(patch: Partial<Settings>) {
    const before = this.store.settings
    this.store.update(patch)
    const after = this.store.settings
    if (before.language !== after.language) { setLanguage(after.language); void this.refreshWeather() }
    if (!this.training && (before.auroraHost !== after.auroraHost || before.auroraPort !== after.auroraPort)) this.connectAurora(after.auroraHost, after.auroraPort)
    this.changed()
  }
  setAisweb(apiKey: string, apiPass: string) {
    const saved = this.store.setAisweb(String(apiKey).trim(), String(apiPass).trim())
    this.changed()
    return saved
  }
  refresh() { void this.refreshWeather(); void this.refreshNetwork() }

  // ---------- Training ----------

  private async startDemo(airport: NonNullable<ReturnType<Airports['get']>>) {
    this.closeDemo()
    const turn = this.demoTurn
    const world = new World(airport, Number(this.store.settings.vid))
    const { port, close } = await serveWorld(world)
    // Another airport was picked, or the training was cancelled, while this one was opening.
    if (turn !== this.demoTurn) return close()
    const feed = () => this.applyFeed(normalizeFeed(world.feed()))
    this.demo = { world, close, timer: setInterval(() => { world.tick(SIM_SPEED); feed(); this.changed() }, 1_000) }
    feed()
    this.connectAurora('127.0.0.1', port)
  }

  private closeDemo() {
    this.demoTurn++
    this.demoSteps.forEach(clearTimeout)
    this.demoSteps = []
    if (!this.demo) return
    clearInterval(this.demo.timer)
    this.demo.close()
    this.demo = null
    this.pilots = []
    this.online = []
    this.feedAt = 0
  }

  private endDemo(reconnect = false) {
    if (!this.training) return
    this.training = false
    this.closeDemo()
    if (reconnect) {
      this.connectAurora(this.store.settings.auroraHost, this.store.settings.auroraPort)
      void this.refreshNetwork()
    }
  }
}
