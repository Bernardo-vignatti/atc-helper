import { describe, expect, it } from 'vitest'
import { computeAlerts, wrongLevel, type AlertInput } from '../src/shared/alerts.ts'
import { parseAtis, parseAuroraAtis } from '../src/shared/atis.ts'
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
  it('lê vento, QNH e hora', () => {
    const m = parseMetar('METAR SBGR 300000Z 09012G22KT 9999 25/24 Q1018', 'NOAA', now)!
    expect(m).toMatchObject({ icao: 'SBGR', group: '300000Z', qnh: 1018, wind: { dir: 90, speed: 12, gust: 22 } })
    expect(m.issuedAt).toBe(Date.UTC(2026, 11, 30, 0, 0))
  })
  it('converte MPS e polegadas, com o QNH para baixo', () => {
    expect(parseMetar('UUEE 300000Z 27005MPS CAVOK Q1002', 'x', now)!.wind!.speed).toBe(10)
    expect(parseMetar('KMIA 300000Z 00000KT 10SM A2992 RMK Q0001', 'x', now)!.qnh).toBe(1013)
  })
  it('acerta a virada do mês', () => {
    expect(parseMetar('SBGR 312300Z 00000KT', 'x', Date.UTC(2027, 0, 1, 0, 10))!.issuedAt).toBe(Date.UTC(2026, 11, 31, 23, 0))
  })
  it('fica com a observação mais nova, e recusa texto que não é METAR', () => {
    const a = parseMetar('SBGR 300000Z 00000KT', 'IVAO', now), b = parseMetar('SBGR 300100Z 00000KT', 'NOAA', now)
    expect(newestMetar([a, null, b])!.source).toBe('NOAA')
    expect(parseMetar('No METAR available', 'x', now)).toBeNull()
  })
})

describe('pistas', () => {
  const wind = (dir: number | null, speed: number) => ({ dir, speed, gust: null, variable: dir === null })
  it('sugere as paralelas com vento de proa', () => {
    expect(suggestRunways(gru.runways, wind(90, 10))).toEqual(['10L', '10R'])
    expect(suggestRunways(gru.runways, wind(250, 10))).toEqual(['28L', '28R'])
  })
  it('não escolhe com vento calmo ou variável', () => {
    expect(suggestRunways(gru.runways, wind(90, 2))).toEqual([])
    expect(suggestRunways(gru.runways, wind(null, 10))).toEqual([])
  })
  it('separa proa, cauda e lado do través', () => {
    expect(windComponents(90, wind(270, 10))).toEqual({ head: -10, cross: 0, side: '' })
    expect(windComponents(360, wind(90, 10))).toEqual({ head: 0, cross: 10, side: 'D' })
  })
  it('inclui aeródromos cadastrados com pista de um dígito', () => {
    expect(db.get('SBPV')!.runways.map((r) => r.id)).toEqual(['01', '19'])
  })
})

describe('nível de transição', () => {
  // Valores vistos em ATIS reais da rede em 30/12/2026.
  it.each([['SBRJ', 7000, 1012, 'FL080', false], ['SBCF', 10000, 1020, 'FL105', true], ['SBPV', 10000, 1008, 'FL110', true]])('%s TA %i QNH %i', (icao, ta, qnh, value, estimated) => {
    expect(transitionLevel(icao as string, ta as number, qnh as number)).toEqual({ value, estimated })
  })
  it('não responde fora do Brasil nem sem QNH', () => {
    expect(transitionLevel('EDDF', 5000, 1013)).toBeNull()
    expect(transitionLevel('SBRJ', 7000, null)).toBeNull()
  })
})

describe('indicativo e ATIS', () => {
  it('monta e lê o indicativo', () => {
    expect(parseCallsign('sbcf_x_twr')).toEqual({ prefix: 'SBCF', middle: 'X', position: 'TWR' })
    expect(buildCallsign('SBGR', '', 'TWR')).toBe('SBGR_TWR')
    expect(parseCallsign('GLO1432')).toBeNull()
  })
  it('dá o ATIS à posição mais alta', () => {
    expect(atisOwner('SBGR', 'SBGR_GND', ['SBGR_TWR', 'SBSP_TWR'])).toBe('SBGR_TWR')
    expect(atisOwner('SBGR', 'SBGR_GND', ['SBSP_TWR'])).toBe('SBGR_GND')
  })
  it('lê ATIS reais da rede', () => {
    expect(parseAtis('Brasilia International Airport ATIS Information BRAVO recorded at 0005z SBBR 300000Z 14007KT CAVOK 27/16 Q1018 ARR RWY 11R 11L DEP RWY 11R 11L  RMK SIPO')).toEqual({ arr: ['11R', '11L'], dep: ['11R', '11L'], tl: '', ta: '', metarGroup: '300000Z', letter: 'B' })
    expect(parseAtis('X Information DELTA recorded at 0016z SBCF 300000Z ARR RWY 16 ILS X ILS Y DEP RWY 16 TL FL105 TA 10000ft RMK SBBH T/L - RWY 13')).toMatchObject({ arr: ['16'], dep: ['16'], tl: 'FL105', ta: '10000', letter: 'D' })
  })
  it('lê o registro #ATIS do Aurora', () => {
    expect(parseAuroraAtis(['A', 'SBGR', '10R', '10L', '8000', 'FL095'])).toMatchObject({ arr: ['10R'], dep: ['10L'], tl: 'FL095', ta: '8000', letter: 'A' })
    expect(parseAuroraAtis([''])).toBeNull()
  })
})

const pilot = (over: Partial<NonNullable<RawPilot['lastTrack']>>, plan: RawPilot['flightPlan'] = { departureId: 'SBPA', arrivalId: 'SBGR' }): RawPilot => ({
  callsign: 'TST1', lastTrack: { altitude: 5000, groundSpeed: 200, heading: 0, latitude: -23.9, longitude: -46.47, onGround: false, state: 'Approach', transponder: 21, ...over }, flightPlan: plan,
})
const view = (p: RawPilot, airports: Airport[] = [gru]) => toFlight(p, airports, undefined, new Set(), 60)

describe('voos', () => {
  it('calcula chegada, distância e completa o squawk', () => {
    const f = view(pilot({}))!
    expect(f).toMatchObject({ kind: 'arr', phase: 'approach', squawk: '0021' })
    expect(f.distance).toBeCloseTo(28.1, 0)
    expect(f.etaMin).toBeCloseTo(8.4, 0)
  })
  it('esconde quem está no solo na origem, já parou no pátio ou está além do horizonte', () => {
    expect(view(pilot({ onGround: true, groundSpeed: 0, latitude: -29.99, longitude: -51.17 }))).toBeNull()
    expect(view(pilot({ onGround: true, groundSpeed: 0, latitude: gru.lat, longitude: gru.lon }))).toBeNull()
    expect(view(pilot({ latitude: 0 }))).toBeNull()
  })
  it('separa as fases da saída', () => {
    const at = { latitude: gru.lat, longitude: gru.lon }
    const plan = { departureId: 'SBGR', arrivalId: 'SBPA' }
    expect(view(pilot({ ...at, onGround: true, groundSpeed: 0 }, plan))!.phase).toBe('parked')
    expect(view(pilot({ ...at, onGround: true, groundSpeed: 15 }, plan))!.phase).toBe('taxi')
    expect(view(pilot({ ...at, onGround: true, groundSpeed: 90 }, plan))!.phase).toBe('rolling')
    expect(view(pilot(at, plan))!.phase).toBe('climb')
  })
  it('mostra quem está no solo sem plano, e ignora piloto sem posição', () => {
    expect(view(pilot({ latitude: gru.lat, longitude: gru.lon, onGround: true, groundSpeed: 0 }, null))).toMatchObject({ kind: 'dep', hasPlan: false })
    expect(view({ callsign: 'X', lastTrack: null })).toBeNull()
  })
})

const flight = (o: Partial<Flight>): Flight => ({ ...view(pilot({}))!, ...o })
const plan: Plan = { callsign: 'SBGR_TWR', position: 'TWR', airports: ['SBGR'], arr: ['10R'], dep: ['10L'], tl: 'FL095', ta: '8000', remarks: '' }
const alerts = (o: Partial<AlertInput>) => computeAlerts({ flights: [], airports: [gru], allAirports: db.get, metar: null, atis: null, ownsAtis: true, plan, me: 'SBGR_TWR', tailwindLimit: 5, levelCheck: true, now, ...o }).map((a) => a.id)
const assigned = (squawk: string) => ({ squawk, altitude: '', speed: '', waypoint: '', gate: '' })

describe('avisos', () => {
  it('põe emergência primeiro', () => {
    expect(alerts({ flights: [flight({ callsign: 'A', squawk: '4444' }), flight({ callsign: 'B', squawk: '4444' }), flight({ callsign: 'C', squawk: '7700' })] })).toEqual(['emg:C:7700', 'dup:4444:A+B'])
  })
  it('cobra squawk só dos meus voos, e não repete aviso de código geral', () => {
    expect(alerts({ flights: [flight({ squawk: '2000', assumedBy: 'SBGR_TWR', assigned: assigned('4402') })] })).toEqual(['sqk:TST1:4402'])
    expect(alerts({ flights: [flight({ squawk: '2000', assumedBy: 'SBWT_APP', assigned: assigned('4402') }), flight({ callsign: 'Z', squawk: '2000' })] })).toEqual([])
  })
  it('avisa vento de cauda e ATIS com METAR antigo', () => {
    const metar = parseMetar('SBGR 300000Z 25012KT 9999 25/20 Q1015', 'x', now)
    expect(alerts({ metar })).toEqual(['tail:10R:300000Z'])
    const calm = parseMetar('SBGR 300000Z 00000KT Q1015', 'x', now)
    const atis = { arr: ['10R'], dep: ['10L'], tl: '', ta: '', letter: 'A', metarGroup: '292300Z' }
    expect(alerts({ metar: calm, atis })).toEqual(['atis:300000Z'])
    expect(alerts({ metar: calm, atis, ownsAtis: false })).toEqual([])
  })
  it('confere o nível só quando o rumo não deixa dúvida', () => {
    const f = (level: string, rules = 'I') => flight({ level, rules })
    expect(wrongLevel(f('F360'), gru, db.get('SBSV'))).toBe(true)
    // Rumo perto do norte: a declinação magnética poderia inverter o resultado, então não avisa.
    expect(wrongLevel(f('F360'), gru, db.get('EGLL'))).toBe(false)
    expect(wrongLevel(f('F360'), gru, db.get('SBPA'))).toBe(false)
    expect(wrongLevel(f('F350'), gru, db.get('SBSV'))).toBe(false)
    expect(wrongLevel(f('F360', 'V'), gru, db.get('EGLL'))).toBe(false)
    expect(wrongLevel(f('F360'), db.get('LFPG'), db.get('LEMD'))).toBe(false)
  })
})

describe('conferência', () => {
  const ok: CheckInput = {
    plan, vid: '123456', aurora: { state: 'ok', detail: '' }, auroraCallsign: 'SBGR_TWR', network: { state: 'ok', detail: '' },
    online: [{ callsign: 'SBGR_TWR', vid: 123456, frequency: 118.4, atis: '', atisLetter: 'A' }],
    atis: { arr: ['10R'], dep: ['10L'], tl: 'FL095', ta: '8000', letter: 'A', metarGroup: '' },
  }
  const states = (o: Partial<CheckInput>) => computeChecks({ ...ok, ...o }).map((c) => c.state)
  it('passa quando tudo confere', () => expect(states({})).toEqual(['ok', 'ok', 'ok', 'ok']))
  it('aponta indicativo, VID e ATIS errados', () => {
    expect(states({ auroraCallsign: 'SBGR_GND' })[1]).toBe('problem')
    expect(states({ vid: '999999' })[2]).toBe('problem')
    const c = computeChecks({ ...ok, atis: { ...ok.atis!, arr: ['28L'] } })[3]
    expect(c).toMatchObject({ state: 'problem' })
    expect(c.detail).toContain('28L')
  })
  it('espera a rede sem chamar de erro, e não cobra ATIS de quem não o publica', () => {
    expect(states({ online: [], atis: null })).toEqual(['ok', 'ok', 'waiting', 'waiting'])
    const gnd = { ...plan, callsign: 'SBGR_GND', position: 'GND' as const }
    expect(computeChecks({ ...ok, plan: gnd, auroraCallsign: 'SBGR_GND' })[3]).toMatchObject({ state: 'skip', detail: 'O ATIS é de SBGR_TWR' })
  })
})
