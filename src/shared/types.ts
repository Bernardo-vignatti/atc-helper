import type { Language } from './i18n.ts'

export type Position = 'DEL' | 'GND' | 'TWR' | 'APP' | 'DEP' | 'CTR' | 'FSS'

export interface Runway { id: string; heading: number; lengthFt: number; exact: boolean }
export interface Airport {
  icao: string; name: string; city: string; country: string
  lat: number; lon: number; elevation: number; runways: Runway[]
}

export interface Assigned { squawk: string; altitude: string; speed: string; waypoint: string; gate: string }

export type FlightKind = 'arr' | 'dep' | 'other'
export type Phase = 'parked' | 'taxi' | 'rolling' | 'climb' | 'enroute' | 'approach' | 'final' | 'landed'

export interface Flight {
  callsign: string
  kind: FlightKind
  airport: string | null
  dep: string; arr: string; alternate: string
  type: string; wake: string; rules: string; level: string; route: string; remarks: string
  eobt: number | null
  hasPlan: boolean
  lat: number; lon: number
  altitude: number; gs: number; heading: number; onGround: boolean
  squawk: string
  phase: Phase
  /** NM to the related airport. */
  distance: number | null
  etaMin: number | null
  assigned: Assigned | null
  assumedBy: string
  nextStation: string
}

export interface OnlineAtc { callsign: string; vid: number; frequency: number | null; atis: string; atisLetter: string }

export interface Wind { dir: number | null; speed: number; gust: number | null; variable: boolean }
export interface Metar { icao: string; raw: string; group: string; issuedAt: number | null; wind: Wind | null; qnh: number | null; source: string }
export interface Notam { id: string; text: string; from: string | null; to: string | null; source: 'IVAO' | 'DECEA' }

export interface AtisInfo { arr: string[]; dep: string[]; tl: string; ta: string; metarGroup: string; letter: string }

export interface Plan {
  callsign: string
  position: Position
  airports: string[]
  arr: string[]; dep: string[]
  tl: string; ta: string
  remarks: string
  /** What the person set by hand. The rest keeps following the weather. */
  byHand?: { runways: boolean; tl: boolean }
  /** Fields already copied to Aurora, as "field=value": a new value has to be copied again. */
  copied?: string[]
}

export type LinkState = 'ok' | 'waiting' | 'off'
export interface Link { state: LinkState; detail: string }

export type CheckState = 'ok' | 'waiting' | 'problem' | 'skip'
export interface Check { id: string; label: string; state: CheckState; detail: string }

export type Severity = 'critical' | 'caution' | 'info'
export interface Alert { id: string; severity: Severity; title: string; action: string; callsign?: string }

/** An alert on screen. `since` changes when the same problem goes away and comes back. */
export type LiveAlert = Alert & { since: number }

export interface Timer { id: string; label: string; endsAt: number; callsign?: string; wake?: boolean }

export type Stage = 'home' | 'prepare' | 'package' | 'verify' | 'control' | 'summary'

export interface Summary { callsign: string; startedAt: number; endedAt: number; landings: number; takeoffs: number; handled: string[]; demo: boolean }

export interface Settings {
  vid: string
  language: Language
  theme: 'night' | 'day'
  sound: boolean
  tailwindLimit: number
  arrivalHorizonMin: number
  levelCheck: boolean
  startWithWindows: boolean
  autoUpdate: boolean
  onboarded: boolean
  trayHintShown: boolean
  auroraHost: string
  auroraPort: number
  hasAisweb: boolean
  templates: Record<string, { name: string; text: string }[]>
  transitionAltitude: Record<string, string>
}

export type UpdatePhase = 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'error' | 'unsupported'
export interface AppInfo { version: string; update: { phase: UpdatePhase; version: string; progress: number; notes: string } }

/** What the window receives: the engine state plus the app's own data. */
export type ViewState = AppState & { app: AppInfo }

export interface AppState {
  now: number
  stage: Stage
  demo: boolean
  compact: boolean
  settings: Settings
  links: { aurora: Link; network: Link }
  auroraCallsign: string
  plan: Plan | null
  startedAt: number | null
  airports: Airport[]
  metar: Metar | null
  taf: string
  notams: Notam[]
  notamStatus: string
  checks: Check[]
  flights: Flight[]
  selected: string
  alerts: LiveAlert[]
  timers: Timer[]
  notes: Record<string, string>
  onlineAtc: OnlineAtc[]
  atis: AtisInfo | null
  lastSummary: Summary | null
}
