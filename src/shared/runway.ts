import type { Runway, Wind } from './types.ts'

const rad = Math.PI / 180

export interface Components { head: number; cross: number; side: 'E' | 'D' | '' }

/** Componentes na cabeceira. Vento do METAR e rumo da pista são verdadeiros. `head` negativo é vento de cauda. */
export function windComponents(heading: number, wind: Wind | null, useGust = true): Components | null {
  if (!wind) return null
  const speed = useGust ? (wind.gust ?? wind.speed) : wind.speed
  if (speed === 0) return { head: 0, cross: 0, side: '' }
  if (wind.dir === null) return null
  const angle = (wind.dir - heading) * rad
  const cross = Math.round(speed * Math.sin(angle))
  return { head: Math.round(speed * Math.cos(angle)) + 0, cross: Math.abs(cross), side: cross === 0 ? '' : cross > 0 ? 'D' : 'E' }
}

/** Cabeceiras com mais vento de proa. Paralelas saem juntas. Vazio quando o vento não decide. */
export function suggestRunways(runways: Runway[], wind: Wind | null): string[] {
  if (!wind || wind.dir === null || wind.speed < 3) return []
  // Pistas curtas demais em relação à maior não entram na sugestão.
  const longest = Math.max(0, ...runways.map((r) => r.lengthFt))
  const usable = runways.filter((r) => r.lengthFt >= longest * 0.6)
  const scored = usable.map((r) => ({ r, head: windComponents(r.heading, wind)!.head })).sort((a, b) => b.head - a.head)
  const best = scored[0]
  if (!best || best.head <= 0) return []
  const number = best.r.id.slice(0, 2)
  return usable.filter((r) => r.id.slice(0, 2) === number || Math.abs(((r.heading - best.r.heading + 540) % 360) - 180) <= 5).map((r) => r.id).sort()
}
