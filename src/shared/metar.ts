import type { Metar, Wind } from './types.ts'
import { t } from './i18n.ts'

const KT_PER_MPS = 1.943844

/** Time of a ddhhmmZ group, in the month closest to `now`. */
export function groupTime(group: string, now: number): number | null {
  const m = /^(\d{2})(\d{2})(\d{2})Z$/.exec(group)
  if (!m) return null
  const base = new Date(now)
  const candidates = [-1, 0, 1].map((d) => Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + d, +m[1], +m[2], +m[3]))
  return candidates.reduce((a, b) => (Math.abs(b - now) < Math.abs(a - now) ? b : a))
}

export function parseWind(raw: string): Wind | null {
  const m = /\b(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)\b/.exec(raw)
  if (!m) return null
  const k = m[4] === 'MPS' ? KT_PER_MPS : 1
  const speed = Math.round(+m[2] * k)
  return { dir: m[1] === 'VRB' ? null : +m[1], speed, gust: m[3] ? Math.round(+m[3] * k) : null, variable: m[1] === 'VRB' }
}

export function parseMetar(raw: string, source: string, now: number): Metar | null {
  const text = raw.replace(/\s+/g, ' ').replace(/^(METAR|SPECI)( COR)? /, '').replace(/=$/, '').trim()
  const head = /^([A-Z][A-Z0-9]{3}) (\d{6}Z)\b/.exec(text)
  if (!head) return null
  const body = text.split(' RMK')[0]
  const q = /\bQ(\d{4})\b/.exec(body)
  const a = /\bA(\d{4})\b/.exec(body)
  // The QNH given to aircraft is rounded down.
  const qnh = q ? +q[1] : a ? Math.floor((+a[1] / 100) * 33.8639) : null
  return { icao: head[1], raw: text, group: head[2], issuedAt: groupTime(head[2], now), wind: parseWind(body), qnh, source }
}

/** Among several sources, the newest observation wins. On a tie, the first in the list. */
export function newestMetar(list: (Metar | null)[]): Metar | null {
  return list.reduce<Metar | null>((best, m) => (m && (!best || (m.issuedAt ?? 0) > (best.issuedAt ?? 0)) ? m : best), null)
}

export function formatWind(w: Wind | null): string {
  if (!w) return '---'
  if (w.speed === 0) return t('Calm')
  const dir = w.dir === null ? 'VRB' : String(w.dir).padStart(3, '0') + '°'
  return `${dir} ${w.speed}${w.gust ? `G${w.gust}` : ''} kt`
}
