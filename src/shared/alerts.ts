import { bearing } from './geo.ts'
import { groupTime } from './metar.ts'
import { windComponents } from './runway.ts'
import type { Airport, Alert, AtisInfo, Flight, Metar, Plan, Severity } from './types.ts'
import { t } from './i18n.ts'

export interface AlertInput {
  flights: Flight[]
  airports: Airport[]
  allAirports?: (icao: string) => Airport | undefined
  metar: Metar | null
  atis: AtisInfo | null
  ownsAtis: boolean
  plan: Plan | null
  me: string
  tailwindLimit: number
  levelCheck: boolean
  now: number
}

const EMERGENCY: Record<string, [string, string]> = {
  '7700': ['emergency', 'Give priority and tell the neighboring positions'],
  '7600': ['radio failure', 'Try text contact and protect the filed route'],
  '7500': ['unlawful interference', 'Confirm by text and call a supervisor'],
}
/** General-use codes, which repeat without being a mistake. */
const SHARED = new Set(['0000', '1000', '1200', '2000', '7000', '7500', '7600', '7700'])
/** States that split levels north and south instead of east and west. */
const NORTH_SOUTH = /^(LF|LI|LE|LP|NZ)/
const RANK: Record<Severity, number> = { critical: 0, caution: 1, info: 2 }

/** Level parity for the track. Answers only when magnetic variation could not change the result. */
export function wrongLevel(f: Flight, from: Airport | undefined, to: Airport | undefined): boolean {
  const m = /^F(\d{3})$/.exec(f.level)
  if (!m || !from || !to || !/^[IY]/.test(f.rules) || NORTH_SOUTH.test(from.icao) || NORTH_SOUTH.test(to.icao)) return false
  const fl = +m[1]
  if (fl < 50 || fl > 410 || fl % 10 !== 0) return false
  const track = bearing(from.lat, from.lon, to.lat, to.lon)
  const margin = Math.min(Math.abs(track), Math.abs(track - 180), Math.abs(track - 360))
  if (margin < 30) return false
  const odd = (fl / 10) % 2 === 1
  return track < 180 ? !odd : odd
}

export function computeAlerts(i: AlertInput): Alert[] {
  const out: Alert[] = []
  const add = (severity: Severity, id: string, title: string, action: string, callsign?: string) => out.push({ severity, id, title, action, callsign })

  for (const f of i.flights) {
    const e = EMERGENCY[f.squawk]
    if (e) add('critical', `emg:${f.callsign}:${f.squawk}`, t('{callsign} squawking {code}, {what}', { callsign: f.callsign, code: f.squawk, what: t(e[0]) }), t(e[1]), f.callsign)

    const wanted = f.assigned?.squawk ?? ''
    const mine = Boolean(i.me) && f.assumedBy === i.me
    if (!e && mine && /^[0-7]{4}$/.test(wanted) && wanted !== '0000' && wanted !== f.squawk && f.phase !== 'parked')
      add('caution', `sqk:${f.callsign}:${wanted}`, t('{callsign} with squawk {code}', { callsign: f.callsign, code: f.squawk }), t('Ask for code {code}', { code: wanted }), f.callsign)

    if (f.kind === 'dep' && f.onGround) {
      if (!f.hasPlan) add('info', `fpl:${f.callsign}`, t('{callsign} has no flight plan', { callsign: f.callsign }), t('Ask for the plan before clearing it'), f.callsign)
      else if (i.levelCheck && i.allAirports && wrongLevel(f, i.allAirports(f.dep), i.allAirports(f.arr)))
        add('info', `lvl:${f.callsign}:${f.level}`, t('{callsign} filed {level}', { callsign: f.callsign, level: f.level.replace('F', 'FL') }), t('Check the level for the track of the route'), f.callsign)
    }
  }

  const byCode = new Map<string, Flight[]>()
  for (const f of i.flights) if (!SHARED.has(f.squawk) && f.phase !== 'parked') byCode.set(f.squawk, [...(byCode.get(f.squawk) ?? []), f])
  for (const [code, list] of byCode)
    if (list.length > 1) {
      const names = list.map((f) => f.callsign).sort()
      add('caution', `dup:${code}:${names.join('+')}`, t('Squawk {code} used twice', { code }), t('Change the code of {names}', { names: names.join(` ${t('or')} `) }), names[0])
    }

  const active = i.atis && (i.atis.arr.length || i.atis.dep.length) ? i.atis : i.plan
  const runways = [...new Set([...(active?.arr ?? []), ...(active?.dep ?? [])])]
  if (i.metar && i.metar.icao === i.airports[0]?.icao) {
    const worst = runways
      .map((id) => ({ id, c: windComponents(i.airports[0].runways.find((r) => r.id === id)?.heading ?? NaN, i.metar!.wind) }))
      .filter((x) => x.c && Number.isFinite(x.c.head))
      .sort((a, b) => a.c!.head - b.c!.head)[0]
    if (worst && -worst.c!.head > i.tailwindLimit)
      add('caution', `tail:${worst.id}:${i.metar.group}`, t('{kt} kt tailwind on runway {rwy}', { kt: -worst.c!.head, rwy: worst.id }), t('Consider changing the runway in use'))

    // The ATIS may also be ahead: Aurora can have a METAR that did not get here yet.
    const published = i.ownsAtis && i.atis?.metarGroup ? groupTime(i.atis.metarGroup, i.now) : null
    if (published !== null && i.metar.issuedAt !== null && published < i.metar.issuedAt && i.metar.issuedAt < i.now - 5 * 60_000)
      add('caution', `atis:${i.metar.group}`, t('ATIS has an old METAR'), t('Publish it again with METAR {group}', { group: i.metar.group }))
  }
  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.id.localeCompare(b.id))
}
