import { describe, expect, it } from 'vitest'
import { computeAlerts, wrongLevel, type AlertInput } from '../src/shared/alerts.ts'
import { cleanLevel, parseAtis, parseAuroraAtis } from '../src/shared/atis.ts'
import { atisOwner, buildCallsign, parseCallsign } from '../src/shared/callsign.ts'
import { computeChecks, type CheckInput } from '../src/shared/checks.ts'
import { toFlight, type RawPilot } from '../src/shared/flights.ts'
import { newestMetar, parseMetar } from '../src/shared/metar.ts'
import { suggestRunways, windComponents } from '../src/shared/runway.ts'
import { transitionLevel } from '../src/shared/transition.ts'
import type { Airport, Flight, Plan } from '../src/shared/types.ts'
import { Airports } from '../src/main/airports.ts'

const db = new Airports('resources/airports.json')
const gru = db.get('SBGR')!
const now = Date.UTC(2026, 11, 30, 1, 0)

describe('METAR', () => {
  it('reads wind, QNH and time', () => {
    const m = parseMetar('METAR SBGR 300000Z 09012G22KT 9999 25/24 Q1018', 'NOAA', now)!
    expect(m).toMatchObject({ icao: 'SBGR', group: '300000Z', qnh: 1018, wind: { dir: 90, speed: 12, gust: 22 } })
    expect(m.issuedAt).toBe(Date.UTC(2026, 11, 30, 0, 0))
  })
  it('converts MPS and inches, rounding the QNH down', () => {
    expect(parseMetar('UUEE 300000Z 27005MPS CAVOK Q1002', 'x', now)!.wind!.speed).toBe(10)
    expect(parseMetar('KMIA 300000Z 00000KT 10SM A2992 RMK Q0001', 'x', now)!.qnh).toBe(1013)
  })
  it('handles the turn of the month', () => {
    expect(parseMetar('SBGR 312300Z 00000KT', 'x', Date.UTC(2027, 0, 1, 0, 10))!.issuedAt).toBe(Date.UTC(2026, 11, 31, 23, 0))
  })
  it('keeps the newest observation and rejects text that is not a METAR', () => {
    const a = parseMetar('SBGR 300000Z 00000KT', 'IVAO', now), b = parseMetar('SBGR 300100Z 00000KT', 'NOAA', now)
    expect(newestMetar([a, null, b])!.source).toBe('NOAA')
    expect(parseMetar('No METAR available', 'x', now)).toBeNull()
  })
})

describe('runways', () => {
  const wind = (dir: number | null, speed: number) => ({ dir, speed, gust: null, variable: dir === null })
  it('suggests both parallels into the wind', () => {
    expect(suggestRunways(gru.runways, wind(90, 10))).toEqual(['10L', '10R'])
    expect(suggestRunways(gru.runways, wind(250, 10))).toEqual(['28L', '28R'])
  })
  it('does not choose with calm or variable wind', () => {
    expect(suggestRunways(gru.runways, wind(90, 2))).toEqual([])
    expect(suggestRunways(gru.runways, wind(null, 10))).toEqual([])
  })
  it('splits headwind, tailwind and crosswind side', () => {
    expect(windComponents(90, wind(270, 10))).toEqual({ head: -10, cross: 0, side: '' })
    expect(windComponents(360, wind(90, 10))).toEqual({ head: 0, cross: 10, side: 'R' })
  })
  it('includes airports listed with a one-digit runway', () => {
    expect(db.get('SBPV')!.runways.map((r) => r.id)).toEqual(['01', '19'])
  })
})

describe('transition level', () => {
  // Values seen in real network ATIS on 2026-12-30.
  it.each([['SBRJ', 7000, 1012, 'FL080', false], ['SBCF', 10000, 1020, 'FL105', true], ['SBPV', 10000, 1008, 'FL110', true]])('%s TA %i QNH %i', (icao, ta, qnh, value, estimated) => {
    expect(transitionLevel(icao as string, ta as number, qnh as number)).toEqual({ value, estimated })
  })
  it('does not answer outside Brazil or without a QNH', () => {
    expect(transitionLevel('EDDF', 5000, 1013)).toBeNull()
    expect(transitionLevel('SBRJ', 7000, null)).toBeNull()
  })
})

describe('callsign and ATIS', () => {
  it('builds and reads the callsign', () => {
    expect(parseCallsign('sbcf_x_twr')).toEqual({ prefix: 'SBCF', middle: 'X', position: 'TWR' })
    expect(buildCallsign('SBGR', '', 'TWR')).toBe('SBGR_TWR')
    expect(parseCallsign('GLO1432')).toBeNull()
  })
  it('gives the ATIS to the highest position', () => {
    expect(atisOwner('SBGR', 'SBGR_GND', ['SBGR_TWR', 'SBSP_TWR'])).toBe('SBGR_TWR')
    expect(atisOwner('SBGR', 'SBGR_GND', ['SBSP_TWR'])).toBe('SBGR_GND')
  })
  it('reads real network ATIS', () => {
    expect(parseAtis('Brasilia International Airport ATIS Information BRAVO recorded at 0005z SBBR 300000Z 14007KT CAVOK 27/16 Q1018 ARR RWY 11R 11L DEP RWY 11R 11L  RMK SIPO')).toEqual({ arr: ['11R', '11L'], dep: ['11R', '11L'], tl: '', ta: '', metarGroup: '300000Z', letter: 'B' })
    expect(parseAtis('X Information DELTA recorded at 0016z SBCF 300000Z ARR RWY 16 ILS X ILS Y DEP RWY 16 TL FL105 TA 10000ft RMK SBBH T/L - RWY 13')).toMatchObject({ arr: ['16'], dep: ['16'], tl: 'FL105', ta: '10000', letter: 'D' })
  })
  // Published on the network on 2026-12-31.
  it.each([
    ['HERE IS ATHINA ATIS AIRPORT INFORMATION INDIA RECORDED AT 0035z APPROACH TYPE ILS X LANDING RWY 03R TAKEOFF RWY 03R TRANSITION LEVEL 100 TRANSITION ALTITUDE 9000ft LGAV 310020Z 00000KT', { arr: ['03R'], dep: ['03R'], tl: 'FL100', ta: '9000', letter: 'I' }],
    ['Edinburgh INFORMATION CHARLIE TIME 0007Z RUNWAY IN USE 24 TL80 EGPH 302350Z 22007KT 190V250 9999', { arr: ['24'], dep: ['24'], tl: 'FL080', letter: 'C' }],
    ['Information ALPHA recorded at 2331z  ARR RWY 7 DEP RWY 7  CONFIRM ATIS INFO ALPHA', { arr: ['07'], dep: ['07'], letter: 'A' }],
    ['SKRG 310000Z 02004KT TL FL190 TA 18000ft RMK Incheon DEP RW __, ARR RW __.', { arr: [], dep: [], tl: 'FL190', ta: '18000' }],
  ])('reads other ways to write it: %s', (text, expected) => expect(parseAtis(text)).toMatchObject(expected))
  it('understands the level however it is typed', () => {
    expect(['95', '095', 'fl95', 'F095', ' FL095 '].map(cleanLevel)).toEqual(Array(5).fill('FL095'))
    expect(['', 'abc', '4500'].map(cleanLevel)).toEqual(['', 'ABC', '4500'])
  })
  it('reads Aurora\'s #ATIS record', () => {
    expect(parseAuroraAtis(['A', 'KPIT', '7', '28L 5', '18000', '180'])).toMatchObject({ arr: ['07'], dep: ['28L', '05'], tl: 'FL180' })
    expect(parseAuroraAtis(['A', 'SBGR', '10R', '10L', '8000', 'FL095'])).toMatchObject({ arr: ['10R'], dep: ['10L'], tl: 'FL095', ta: '8000', letter: 'A' })
    expect(parseAuroraAtis([''])).toBeNull()
  })
})

const pilot = (over: Partial<NonNullable<RawPilot['lastTrack']>>, plan: RawPilot['flightPlan'] = { departureId: 'SBPA', arrivalId: 'SBGR' }): RawPilot => ({
  callsign: 'TST1', lastTrack: { altitude: 5000, groundSpeed: 200, heading: 0, latitude: -23.9, longitude: -46.47, onGround: false, state: 'Approach', transponder: 21, ...over }, flightPlan: plan,
})
const view = (p: RawPilot, airports: Airport[] = [gru]) => toFlight(p, airports, undefined, new Set(), 60)

describe('flights', () => {
  it('works out arrival, distance and pads the squawk', () => {
    const f = view(pilot({}))!
    expect(f).toMatchObject({ kind: 'arr', phase: 'approach', squawk: '0021' })
    expect(f.distance).toBeCloseTo(28.1, 0)
    expect(f.etaMin).toBeCloseTo(8.4, 0)
  })
  it('hides who is on the ground at the origin, already parked or beyond the horizon', () => {
    expect(view(pilot({ onGround: true, groundSpeed: 0, latitude: -29.99, longitude: -51.17 }))).toBeNull()
    expect(view(pilot({ onGround: true, groundSpeed: 0, latitude: gru.lat, longitude: gru.lon }))).toBeNull()
    expect(view(pilot({ latitude: 0 }))).toBeNull()
  })
  it('tells the departure phases apart', () => {
    const at = { latitude: gru.lat, longitude: gru.lon }
    const plan = { departureId: 'SBGR', arrivalId: 'SBPA' }
    expect(view(pilot({ ...at, onGround: true, groundSpeed: 0 }, plan))!.phase).toBe('parked')
    expect(view(pilot({ ...at, onGround: true, groundSpeed: 15 }, plan))!.phase).toBe('taxi')
    expect(view(pilot({ ...at, onGround: true, groundSpeed: 90 }, plan))!.phase).toBe('rolling')
    expect(view(pilot(at, plan))!.phase).toBe('climb')
  })
  it('shows who is on the ground with no plan or a blank one, and skips pilots without a position', () => {
    expect(view(pilot({ latitude: gru.lat, longitude: gru.lon, onGround: true, groundSpeed: 0 }, null))).toMatchObject({ kind: 'dep', hasPlan: false })
    expect(view(pilot({ latitude: gru.lat, longitude: gru.lon, onGround: true, groundSpeed: 0 }, { departureId: '', arrivalId: '' }))).toMatchObject({ kind: 'dep', hasPlan: false })
    expect(view({ callsign: 'X', lastTrack: null })).toBeNull()
  })
})

const flight = (o: Partial<Flight>): Flight => ({ ...view(pilot({}))!, ...o })
const plan: Plan = { callsign: 'SBGR_TWR', position: 'TWR', airports: ['SBGR'], arr: ['10R'], dep: ['10L'], tl: 'FL095', ta: '8000', remarks: '' }
const alerts = (o: Partial<AlertInput>) => computeAlerts({ flights: [], airports: [gru], allAirports: db.get, metar: null, atis: null, ownsAtis: true, plan, me: 'SBGR_TWR', tailwindLimit: 5, levelCheck: true, now, ...o }).map((a) => a.id)
const assigned = (squawk: string) => ({ squawk, altitude: '', speed: '', waypoint: '', gate: '' })

describe('alerts', () => {
  it('puts emergencies first', () => {
    expect(alerts({ flights: [flight({ callsign: 'A', squawk: '4444' }), flight({ callsign: 'B', squawk: '4444' }), flight({ callsign: 'C', squawk: '7700' })] })).toEqual(['emg:C:7700', 'dup:4444:A+B'])
  })
  it('asks for the squawk only on my flights, and ignores general-use codes', () => {
    expect(alerts({ flights: [flight({ squawk: '2000', assumedBy: 'SBGR_TWR', assigned: assigned('4402') })] })).toEqual(['sqk:TST1:4402'])
    expect(alerts({ flights: [flight({ squawk: '2000', assumedBy: 'SBWT_APP', assigned: assigned('4402') }), flight({ callsign: 'Z', squawk: '2000' })] })).toEqual([])
  })
  it('warns about tailwind and an ATIS with an old METAR', () => {
    const metar = parseMetar('SBGR 300000Z 25012KT 9999 25/20 Q1015', 'x', now)
    expect(alerts({ metar })).toEqual(['tail:10R:300000Z'])
    const calm = parseMetar('SBGR 300000Z 00000KT Q1015', 'x', now)
    const atis = { arr: ['10R'], dep: ['10L'], tl: '', ta: '', letter: 'A', metarGroup: '292300Z' }
    expect(alerts({ metar: calm, atis })).toEqual(['atis:300000Z'])
    expect(alerts({ metar: calm, atis, ownsAtis: false })).toEqual([])
    // Aurora got the 01Z report first: the ATIS is right and the app is the one behind.
    expect(alerts({ metar: calm, atis: { ...atis, metarGroup: '300100Z' } })).toEqual([])
  })
  it('checks the level only when the track leaves no doubt', () => {
    const f = (level: string, rules = 'I') => flight({ level, rules })
    expect(wrongLevel(f('F360'), gru, db.get('SBSV'))).toBe(true)
    // Track close to north: magnetic variation could flip the result, so no warning.
    expect(wrongLevel(f('F360'), gru, db.get('EGLL'))).toBe(false)
    expect(wrongLevel(f('F360'), gru, db.get('SBPA'))).toBe(false)
    expect(wrongLevel(f('F350'), gru, db.get('SBSV'))).toBe(false)
    expect(wrongLevel(f('F360', 'V'), gru, db.get('EGLL'))).toBe(false)
    expect(wrongLevel(f('F360'), db.get('LFPG'), db.get('LEMD'))).toBe(false)
  })
})

describe('checks', () => {
  const ok: CheckInput = {
    plan, vid: '123456', aurora: { state: 'ok', detail: '' }, auroraCallsign: 'SBGR_TWR', network: { state: 'ok', detail: '' },
    online: [{ callsign: 'SBGR_TWR', vid: 123456, frequency: 118.4, atis: '', atisLetter: 'A' }],
    atis: { arr: ['10R'], dep: ['10L'], tl: 'FL095', ta: '8000', letter: 'A', metarGroup: '' },
  }
  const states = (o: Partial<CheckInput>) => computeChecks({ ...ok, ...o }).map((c) => c.state)
  it('passes when everything matches', () => expect(states({})).toEqual(['ok', 'ok', 'ok', 'ok']))
  it('points out a wrong callsign, VID or ATIS', () => {
    expect(states({ auroraCallsign: 'SBGR_GND' })[1]).toBe('problem')
    expect(states({ vid: '999999' })[2]).toBe('problem')
    const c = computeChecks({ ...ok, atis: { ...ok.atis!, arr: ['28L'] } })[3]
    expect(c).toMatchObject({ state: 'problem' })
    expect(c.detail).toContain('28L')
  })
  it('accepts a level and an altitude typed another way', () => expect(states({ plan: { ...plan, tl: '95', ta: '08000' } })[3]).toBe('ok'))
  it('waits for the network without calling it an error, and does not ask for an ATIS from who does not publish it', () => {
    expect(states({ online: [], atis: null })).toEqual(['ok', 'ok', 'waiting', 'waiting'])
    const gnd = { ...plan, callsign: 'SBGR_GND', position: 'GND' as const }
    expect(computeChecks({ ...ok, plan: gnd, auroraCallsign: 'SBGR_GND' })[3]).toMatchObject({ state: 'skip', detail: 'The ATIS belongs to SBGR_TWR' })
  })
})
