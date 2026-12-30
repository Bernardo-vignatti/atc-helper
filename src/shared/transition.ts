/**
 * Transition level from Table 7 of ICA 100-37 (Brazil).
 * The published table covers a TA from 2000 to 9000 ft. Above that, the result follows the same
 * step and is flagged as estimated, so the controller checks the local manual.
 */
const BANDS: [number, number][] = [[942.2, 959.4], [959.5, 977.1], [977.2, 995.0], [995.1, 1013.2], [1013.3, 1031.6], [1031.7, 1050.3]]

export interface TransitionLevel { value: string; estimated: boolean }

export function transitionLevel(icao: string, taFt: number, qnh: number | null): TransitionLevel | null {
  if (!/^S[BDIJNSW]/.test(icao) || qnh === null) return null
  if (!Number.isInteger(taFt / 1000) || taFt < 2000 || taFt > 18000) return null
  const band = BANDS.findIndex(([lo, hi]) => qnh >= lo && qnh <= hi)
  if (band < 0) return null
  const fl = taFt / 100 + 25 - 5 * band
  return { value: `FL${String(fl).padStart(3, '0')}`, estimated: taFt > 9000 }
}
