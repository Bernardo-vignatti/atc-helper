import { bearing } from './geo.ts'
import { windComponents } from './runway.ts'
import type { Airport, Alert, AtisInfo, Flight, Metar, Plan, Severity } from './types.ts'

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
  '7700': ['emergência', 'Dê prioridade e avise as posições vizinhas'],
  '7600': ['falha de rádio', 'Tente contato por texto e proteja a rota do plano'],
  '7500': ['interferência ilícita', 'Confirme por texto e chame um supervisor'],
}
/** Códigos de uso geral, que se repetem sem ser erro. */
const SHARED = new Set(['0000', '1000', '1200', '2000', '7000', '7500', '7600', '7700'])
/** Estados que dividem os níveis entre norte e sul, e não entre leste e oeste. */
const NORTH_SOUTH = /^(LF|LI|LE|LP|NZ)/
const RANK: Record<Severity, number> = { critical: 0, caution: 1, info: 2 }

/** Paridade do nível para o rumo. Só responde quando a dúvida da declinação magnética não muda o resultado. */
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
    if (e) add('critical', `emg:${f.callsign}:${f.squawk}`, `${f.callsign} em ${f.squawk}, ${e[0]}`, e[1], f.callsign)

    const wanted = f.assigned?.squawk ?? ''
    const mine = Boolean(i.me) && f.assumedBy === i.me
    if (!e && mine && /^[0-7]{4}$/.test(wanted) && wanted !== '0000' && wanted !== f.squawk && f.phase !== 'parked')
      add('caution', `sqk:${f.callsign}:${wanted}`, `${f.callsign} com squawk ${f.squawk}`, `Peça o código ${wanted}`, f.callsign)

    if (f.kind === 'dep' && f.onGround) {
      if (!f.hasPlan) add('info', `fpl:${f.callsign}`, `${f.callsign} sem plano de voo`, 'Peça o plano antes de autorizar', f.callsign)
      else if (i.levelCheck && i.allAirports && wrongLevel(f, i.allAirports(f.dep), i.allAirports(f.arr)))
        add('info', `lvl:${f.callsign}:${f.level}`, `${f.callsign} pediu ${f.level.replace('F', 'FL')}`, 'Confira o nível para o rumo da rota', f.callsign)
    }
  }

  const byCode = new Map<string, Flight[]>()
  for (const f of i.flights) if (!SHARED.has(f.squawk) && f.phase !== 'parked') byCode.set(f.squawk, [...(byCode.get(f.squawk) ?? []), f])
  for (const [code, list] of byCode)
    if (list.length > 1) {
      const names = list.map((f) => f.callsign).sort()
      add('caution', `dup:${code}:${names.join('+')}`, `Squawk ${code} repetido`, `Troque o código de ${names.join(' ou ')}`, names[0])
    }

  const active = i.atis && (i.atis.arr.length || i.atis.dep.length) ? i.atis : i.plan
  const runways = [...new Set([...(active?.arr ?? []), ...(active?.dep ?? [])])]
  if (i.metar && i.metar.icao === i.airports[0]?.icao) {
    const worst = runways
      .map((id) => ({ id, c: windComponents(i.airports[0].runways.find((r) => r.id === id)?.heading ?? NaN, i.metar!.wind) }))
      .filter((x) => x.c && Number.isFinite(x.c.head))
      .sort((a, b) => a.c!.head - b.c!.head)[0]
    if (worst && -worst.c!.head > i.tailwindLimit)
      add('caution', `tail:${worst.id}:${i.metar.group}`, `${-worst.c!.head} kt de cauda na pista ${worst.id}`, 'Avalie trocar a pista em uso')

    if (i.ownsAtis && i.atis?.metarGroup && i.atis.metarGroup !== i.metar.group && (i.metar.issuedAt ?? 0) < i.now - 5 * 60_000)
      add('caution', `atis:${i.metar.group}`, 'ATIS com METAR antigo', `Publique de novo com o METAR ${i.metar.group}`)
  }
  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.id.localeCompare(b.id))
}
