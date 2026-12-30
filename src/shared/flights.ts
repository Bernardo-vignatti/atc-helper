import { distanceNm } from './geo.ts'
import type { Airport, Assigned, Flight, FlightKind, Phase } from './types.ts'

/** Only the whazzup fields the app uses. */
export interface RawPilot {
  callsign: string
  lastTrack?: {
    altitude: number; groundSpeed: number; heading: number; latitude: number; longitude: number
    onGround: boolean; state: string; transponder: number; arrivalDistance?: number | null; departureDistance?: number | null
  } | null
  flightPlan?: {
    departureId?: string | null; arrivalId?: string | null; alternativeId?: string | null; route?: string | null; remarks?: string | null
    level?: string | null; flightRules?: string | null; departureTime?: number | null; aircraftId?: string | null
    aircraft?: { icaoCode?: string | null; wakeTurbulence?: string | null } | null
  } | null
}

export interface AuroraDetail extends Assigned { assumedBy: string; nextStation: string; squawkSet: string; at: number }

const NEAR_NM = 5
const DEPARTURE_RANGE_NM = 60

function phaseOf(kind: FlightKind, gs: number, onGround: boolean, distance: number | null): Phase {
  if (onGround) {
    if (kind === 'arr') return 'landed'
    return gs < 3 ? 'parked' : gs < 40 ? 'taxi' : 'rolling'
  }
  if (kind === 'dep') return 'climb'
  if (kind === 'arr' && distance !== null) return distance <= 12 ? 'final' : distance <= 45 ? 'approach' : 'enroute'
  return 'enroute'
}

/**
 * Turns a pilot on the network into a flight that matters to the airports of the session.
 * Null when it does not (too far, already parked, another airport).
 */
export function toFlight(p: RawPilot, airports: Airport[], detail: AuroraDetail | undefined, inRange: Set<string>, horizonMin: number): Flight | null {
  const t = p.lastTrack
  if (!t || !p.callsign) return null
  const f = p.flightPlan
  const dep = f?.departureId ?? ''
  const arr = f?.arrivalId ?? ''
  const at = (a: Airport) => distanceNm(t.latitude, t.longitude, a.lat, a.lon)
  const gs = Math.max(0, Math.round(t.groundSpeed))

  let kind: FlightKind = 'other'
  let airport: Airport | null = null
  const from = airports.find((a) => a.icao === dep)
  const to = airports.find((a) => a.icao === arr)
  // A local flight (same airport) counts as a departure on the ground and as an arrival in the air.
  if (from && t.onGround && at(from) <= NEAR_NM) [kind, airport] = ['dep', from]
  else if (to) [kind, airport] = ['arr', to]
  else if (from && !t.onGround && at(from) <= DEPARTURE_RANGE_NM) [kind, airport] = ['dep', from]
  else if (!dep && !arr) {
    const near = airports.find((a) => at(a) <= NEAR_NM)
    if (near && t.onGround) [kind, airport] = ['dep', near]
  }
  if (from && to && from.icao === to.icao && t.onGround && gs < 40 && t.state === 'Landed') kind = 'arr'

  const distance = airport ? at(airport) : null
  let etaMin: number | null = null
  if (kind === 'arr' && distance !== null) {
    if (t.onGround) {
      // Still at the origin, or already parked at the destination.
      if (distance > NEAR_NM || gs < 3) return null
      etaMin = 0
    } else {
      etaMin = gs > 40 ? (distance / gs) * 60 : null
      if (etaMin === null || etaMin > horizonMin) return null
    }
  }
  if (kind === 'other' && (!inRange.has(p.callsign) || t.onGround)) return null

  return {
    callsign: p.callsign, kind, airport: airport?.icao ?? null, dep, arr, alternate: f?.alternativeId ?? '',
    type: f?.aircraft?.icaoCode ?? f?.aircraftId ?? '', wake: f?.aircraft?.wakeTurbulence ?? '',
    rules: f?.flightRules ?? '', level: f?.level ?? '', route: f?.route ?? '', remarks: f?.remarks ?? '',
    eobt: f?.departureTime ?? null, hasPlan: Boolean(f?.departureId || f?.arrivalId),
    lat: t.latitude, lon: t.longitude, altitude: t.altitude, gs, heading: t.heading, onGround: t.onGround,
    squawk: detail?.squawkSet || String(t.transponder).padStart(4, '0'),
    phase: phaseOf(kind, gs, t.onGround, distance), distance, etaMin,
    assigned: detail ? { squawk: detail.squawk, altitude: detail.altitude, speed: detail.speed, waypoint: detail.waypoint, gate: detail.gate } : null,
    assumedBy: detail?.assumedBy ?? '', nextStation: detail?.nextStation ?? '',
  }
}

const DEP_ORDER: Record<Phase, number> = { rolling: 0, taxi: 1, climb: 2, parked: 3, enroute: 4, approach: 5, final: 6, landed: 7 }

export const sortArrivals = (a: Flight, b: Flight) => (a.etaMin ?? 999) - (b.etaMin ?? 999) || a.callsign.localeCompare(b.callsign)
export const sortDepartures = (a: Flight, b: Flight) =>
  DEP_ORDER[a.phase] - DEP_ORDER[b.phase] || (a.eobt ?? 1e9) - (b.eobt ?? 1e9) || a.callsign.localeCompare(b.callsign)

export const PHASE_NAMES: Record<Phase, string> = {
  parked: 'Parked', taxi: 'Taxi', rolling: 'Rolling', climb: 'Climb', enroute: 'En route', approach: 'Approaching', final: 'Final', landed: 'Landed',
}
