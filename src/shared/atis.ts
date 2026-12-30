import type { AtisInfo } from './types.ts'

const LETTERS = 'ALPHA BRAVO CHARLIE DELTA ECHO FOXTROT GOLF HOTEL INDIA JULIETT KILO LIMA MIKE NOVEMBER OSCAR PAPA QUEBEC ROMEO SIERRA TANGO UNIFORM VICTOR WHISKEY XRAY YANKEE ZULU'.split(' ')

function runwaysAfter(text: string, label: 'ARR' | 'DEP'): string[] {
  const m = new RegExp(`\\b${label} RWY((?:[ ,/]+\\d{2}[LRC]?\\b)+)`).exec(text)
  return m ? m[1].split(/[ ,/]+/).filter(Boolean) : []
}

/** Reads the ATIS text that Aurora publishes on the network. */
export function parseAtis(text: string, letter = ''): AtisInfo {
  const t = text.toUpperCase().replace(/\s+/g, ' ')
  const word = /\bINFORMATION ([A-Z]+) RECORDED/.exec(t)?.[1]
  const tl = /\bTL (?:FL)?(\d{2,3})\b/.exec(t)?.[1]
  return {
    arr: runwaysAfter(t, 'ARR'),
    dep: runwaysAfter(t, 'DEP'),
    tl: tl ? `FL${tl.padStart(3, '0')}` : '',
    ta: /\bTA (\d{4,5})\s?FT/.exec(t)?.[1] ?? '',
    metarGroup: /\b(\d{6}Z)\b/.exec(t)?.[1] ?? '',
    letter: (word && LETTERS.includes(word) ? word[0] : letter).toUpperCase(),
  }
}

/** Aurora's "#ATIS;ATIS;ICAO;arrRwy;depRwy;TRAltitude;TRLevel" record, without the command. */
export function parseAuroraAtis(f: string[]): AtisInfo | null {
  if (f.length < 6 || !/^[A-Z]{4}$/.test(f[1])) return null
  const rwys = (s: string) => s.toUpperCase().match(/\d{2}[LRC]?/g) ?? []
  const tl = /(\d{2,3})/.exec(f[5])?.[1]
  const own = /^[A-Z]$/i.test(f[0].trim()) ? { letter: f[0].trim().toUpperCase(), metarGroup: '' } : parseAtis(f[0])
  return { arr: rwys(f[2]), dep: rwys(f[3]), ta: /\d{4,5}/.exec(f[4])?.[0] ?? '', tl: tl ? `FL${tl.padStart(3, '0')}` : '', letter: own.letter, metarGroup: own.metarGroup }
}

export const sameRunways = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join()
