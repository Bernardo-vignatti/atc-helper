import type { Position } from './types.ts'

export const POSITIONS: Position[] = ['DEL', 'GND', 'TWR', 'APP', 'DEP', 'CTR', 'FSS']
export const POSITION_NAMES: Record<Position, string> = {
  DEL: 'Autorização', GND: 'Solo', TWR: 'Torre', APP: 'Aproximação', DEP: 'Saída', CTR: 'Centro', FSS: 'Informação de voo',
}

export function parseCallsign(callsign: string): { prefix: string; middle: string; position: Position } | null {
  const m = /^([A-Z][A-Z0-9]{3})(?:_([A-Z0-9]{1,4}))?_(DEL|GND|TWR|APP|DEP|CTR|FSS)$/.exec(callsign.trim().toUpperCase())
  return m ? { prefix: m[1], middle: m[2] ?? '', position: m[3] as Position } : null
}

export const buildCallsign = (prefix: string, middle: string, position: Position) =>
  [prefix, middle, position].filter(Boolean).join('_').toUpperCase()

/** No Aurora só há um ATIS por aeródromo, e ele pertence à posição mais alta desta lista. */
const ATIS_ORDER: Position[] = ['TWR', 'APP', 'GND', 'DEL']

export function atisOwner(icao: string, mine: string, online: string[]): string | null {
  const all = [mine, ...online].filter((c) => c.startsWith(icao + '_') || c === mine)
  for (const pos of ATIS_ORDER) {
    const found = all.filter((c) => parseCallsign(c)?.position === pos)
    if (found.length) return found.includes(mine) ? mine : found[0]
  }
  return null
}
