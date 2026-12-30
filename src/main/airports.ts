import { readFileSync } from 'node:fs'
import type { Airport, Runway } from '../shared/types.ts'

type RawRunway = [string, number, string, number, number, 0 | 1]
type Raw = [string, string, string, string, number, number, number, RawRunway[]]

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()

export class Airports {
  private readonly index: { a: Airport; city: string; name: string }[]
  private readonly byIcao: Map<string, Airport>

  constructor(file: string) {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Raw[]
    this.byIcao = new Map(raw.map(([icao, name, city, country, lat, lon, elevation, rw]) => [icao, {
      icao, name, city, country, lat, lon, elevation,
      runways: rw.flatMap(([le, leH, he, heH, lengthFt, exact]): Runway[] => [
        { id: le, heading: leH, lengthFt, exact: Boolean(exact) }, { id: he, heading: heH, lengthFt, exact: Boolean(exact) },
      ]),
    }]))
    this.index = [...this.byIcao.values()].map((a) => ({ a, city: plain(a.city), name: plain(a.name) }))
  }

  get = (icao: string): Airport | undefined => this.byIcao.get(icao.toUpperCase())

  search(query: string, limit = 6): Airport[] {
    const q = plain(query.trim())
    if (q.length < 2) return []
    const out: { a: Airport; rank: number }[] = []
    for (const { a, city, name } of this.index) {
      const rank = a.icao === q ? 0 : a.icao.startsWith(q) ? 1 : city.startsWith(q) ? 2 : name.includes(q) ? 3 : 9
      if (rank < 9) out.push({ a, rank })
    }
    const size = (a: Airport) => Math.max(...a.runways.map((r) => r.lengthFt))
    return out.sort((x, y) => x.rank - y.rank || size(y.a) - size(x.a)).slice(0, limit).map((x) => x.a)
  }
}
