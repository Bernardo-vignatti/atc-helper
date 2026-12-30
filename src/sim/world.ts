import { bearing, distanceNm, project } from '../shared/geo.ts'
import type { Airport } from '../shared/types.ts'

interface SimFlight {
  callsign: string; dep: string; arr: string; type: string; wake: string; level: string; route: string; plan: boolean
  lat: number; lon: number; altitude: number; gs: number; heading: number; onGround: boolean; state: string
  squawk: string; assigned: string; mode: 'arr' | 'dep' | 'cross'; startAt: number; assumedBy: string; gate: string; waypoint: string; clearedAlt: string
}

/** Tráfego fictício em volta de um aeródromo, para treinar e testar sem Aurora e sem rede. */
export class World {
  readonly airport: Airport
  flights: SimFlight[] = []
  selected = ''
  station = ''
  atis: { arr: string[]; dep: string[]; tl: string; ta: string } | null = null
  private t = 0
  private readonly rwy: number
  private readonly vid: number

  constructor(airport: Airport, vid = 0) {
    this.airport = airport
    this.vid = vid || 100000
    this.rwy = airport.runways[0]?.heading ?? 90
    const { icao, lat, lon } = airport
    const base = { onGround: false, assumedBy: '', gate: '', waypoint: '', clearedAlt: '', plan: true, startAt: 0, route: 'DCT' }
    const arr = (callsign: string, dep: string, type: string, wake: string, brg: number, nm: number, altitude: number, gs: number, squawk: string, assigned = squawk) => {
      const [la, lo] = project(lat, lon, brg, nm)
      this.flights.push({ ...base, callsign, dep, arr: icao, type, wake, level: 'F360', lat: la, lon: lo, altitude, gs, heading: (brg + 180) % 360, state: nm > 45 ? 'En Route' : 'Approach', squawk, assigned, mode: 'arr' })
    }
    const dep = (callsign: string, dst: string, type: string, wake: string, level: string, startAt: number, squawk: string, gate: string, plan = true) => {
      const [la, lo] = project(lat, lon, this.rwy + 90, 0.5 + this.flights.length * 0.03)
      this.flights.push({ ...base, callsign, dep: icao, arr: dst, type, wake, level, lat: la, lon: lo, altitude: airport.elevation, gs: 0, heading: this.rwy, onGround: true, state: 'Boarding', squawk, assigned: squawk, mode: 'dep', startAt, gate, plan })
    }
    arr('GLO1432', 'SBCF', 'B738', 'M', this.rwy + 180, 9, 4200, 160, '4421')
    arr('TAM3390', 'SBPA', 'A20N', 'M', this.rwy + 175, 24, 8000, 230, '4430')
    arr('AZU4105', 'SBRF', 'E295', 'M', 40, 62, 21000, 390, '4417')
    arr('AAL995', 'KMIA', 'B77W', 'H', 330, 118, 37000, 475, '2000', '4402')
    arr('PTRVA', 'SBSJ', 'C208', 'L', 70, 41, 7500, 150, '4417')
    dep('GLO2077', 'SBPA', 'B38M', 'M', 'F360', 12, '4401', 'B07')
    dep('DLH507', 'EDDF', 'B748', 'H', 'F330', 45, '4405', 'C12')
    dep('TAM8084', 'EGLL', 'B789', 'H', 'F360', 100, '4406', 'C04')
    dep('AZU2714', 'SBCT', 'AT76', 'M', 'F180', 170, '4410', 'A03')
    dep('PRGHD', '', '', '', '', 9999, '2000', '', false)
    const [la, lo] = project(lat, lon, 200, 70)
    this.flights.push({ ...base, callsign: 'ARG1240', dep: 'SAEZ', arr: 'SBGL', type: 'B738', wake: 'M', level: 'F350', lat: la, lon: lo, altitude: 35000, gs: 455, heading: 35, state: 'En Route', squawk: '1534', assigned: '1534', mode: 'cross' })
  }

  /** O controlador fictício "conectou no Aurora". */
  connect(callsign: string, atis: World['atis']) {
    this.station = callsign
    this.atis = atis
    for (const f of this.flights) if (['GLO1432', 'TAM3390', 'AAL995', 'GLO2077', 'DLH507'].includes(f.callsign)) f.assumedBy = callsign
  }

  tick(seconds: number) {
    this.t += seconds
    const { lat, lon, elevation } = this.airport
    for (const f of this.flights) {
      if (f.mode === 'dep' && f.onGround) {
        const run = this.t - f.startAt
        if (run < 0) continue
        f.state = 'Departing'
        f.gs = run < 40 ? 15 : Math.min(150, 15 + (run - 40) * 9)
        if (f.gs < 150) { [f.lat, f.lon] = project(f.lat, f.lon, this.rwy, (f.gs / 3600) * seconds); continue }
        f.onGround = false
        f.state = 'Initial Climb'
      }
      if (f.onGround) { f.gs = Math.max(0, f.gs - 4 * seconds); if (f.gs === 0) f.state = 'On Blocks'; continue }
      if (f.mode === 'dep') { f.altitude += 35 * seconds; f.gs = Math.min(440, f.gs + 2 * seconds) }
      if (f.mode === 'arr') {
        f.heading = bearing(f.lat, f.lon, lat, lon)
        const left = distanceNm(f.lat, f.lon, lat, lon)
        const target = elevation + left * 320
        if (f.altitude > target) f.altitude = Math.max(target, f.altitude - 35 * seconds)
        if (left < 30) f.gs = Math.max(f.wake === 'L' ? 110 : 140, f.gs - seconds)
        if (left < 45) f.state = 'Approach'
        if (left < 0.6) { f.onGround = true; f.state = 'Landed'; f.altitude = elevation; f.gs = 60 }
      }
      ;[f.lat, f.lon] = project(f.lat, f.lon, f.heading, (f.gs / 3600) * seconds)
    }
    // Um imprevisto por treino: a chegada mais distante declara emergência aos 90 segundos.
    if (this.t >= 90) this.flights.find((f) => f.callsign === 'AZU4105')!.squawk = '7700'
  }

  private get letter() { return 'A' }
  metar(now = Date.now()) {
    const d = new Date(now)
    const p = (n: number) => String(n).padStart(2, '0')
    return `${this.airport.icao} ${p(d.getUTCDate())}${p(d.getUTCHours())}00Z ${String(Math.round(((this.rwy + 20) % 360) / 10) * 10).padStart(3, '0')}12KT 9999 FEW030 24/17 Q1017`
  }

  /** Mesmo formato do feed público da IVAO. */
  feed() {
    const a = this.atis
    const text = a ? `${this.airport.city} ATIS Information ALPHA recorded at 0000z ${this.metar()} ARR RWY ${a.arr.join(' ')} DEP RWY ${a.dep.join(' ')} ${a.tl ? `TL ${a.tl}` : ''} ${a.ta ? `TA ${a.ta}ft` : ''}` : ''
    return {
      updatedAt: new Date().toISOString(),
      clients: {
        pilots: this.flights.map((f) => ({
          callsign: f.callsign,
          lastTrack: { altitude: Math.round(f.altitude), groundSpeed: Math.round(f.gs), heading: Math.round(f.heading), latitude: f.lat, longitude: f.lon, onGround: f.onGround, state: f.state, transponder: Number(f.squawk) },
          flightPlan: f.plan ? { departureId: f.dep, arrivalId: f.arr, alternativeId: null, route: f.route, remarks: 'PBN/A1B1C1D1 OPR/SIMULADO', level: f.level, flightRules: 'I', departureTime: 0, aircraftId: f.type, aircraft: { icaoCode: f.type, wakeTurbulence: f.wake } } : null,
        })),
        atcs: this.station ? [{ callsign: this.station, userId: this.vid, atcSession: { frequency: 118.4 }, atis: { lines: ['voz.simulada', ...(text ? [text] : [])], revision: this.letter } }] : [],
      },
    }
  }

  /** Responde a uma linha do protocolo do Aurora. */
  answer(line: string): string {
    const [head, arg] = line.trim().split(';')
    const f = this.flights.find((x) => x.callsign === arg)
    switch (head) {
      case '#CONN': return `#CONN;${this.station}`
      case '#TR': return ['#TR', ...this.flights.map((x) => x.callsign)].join(';')
      case '#SELTFC': return `#SELTFC;${this.selected}`
      case '#ZSTR': if (!f) return '$ZSTR;Traffic not found'; this.selected = f.callsign; return `#ZTR;${arg}`
      case '#ATIS': return this.atis ? ['#ATIS', this.letter, this.airport.icao, this.atis.arr.join(' '), this.atis.dep.join(' '), this.atis.ta, this.atis.tl].join(';') : '$ATIS;No ATIS'
      case '#CTRL': return `#CTRL;${this.airport.icao}`
      case '#CTRLRWY': return `#CTRL;${this.airport.icao};${this.atis?.dep.join(':') ?? ''};${this.atis?.arr.join(':') ?? ''}`
      case '#ATC': return this.station ? `#ATC;${this.station}:18400` : '#ATC'
      case '#METAR': return `#METAR;${this.metar()}`
      case '#FP': return f?.plan ? ['#FP', f.callsign, f.dep, f.arr, '', '0000', f.type, f.wake, 'I', 'S', 'SDFGRW/S', f.level, 'N0450', '0600', '0100', f.route, ''].join(';') : '$FP;No flight plan'
      case '#TRPOS': return f ? ['#TRPOS', f.callsign, Math.round(f.heading), Math.round(f.heading), Math.round(f.altitude), Math.round(f.gs), f.lat.toFixed(5), f.lon.toFixed(5), f.squawk, f.assigned, f.waypoint, f.clearedAlt, '', f.assumedBy, '', f.onGround ? 1 : 0, this.selected === f.callsign ? 1 : 0, 0, f.gate, 'v', '', 0, f.gate].join(';') : '$TRPOS;Traffic not found'
      default: return `@ERR;Unknown command ${head}`
    }
  }
}
