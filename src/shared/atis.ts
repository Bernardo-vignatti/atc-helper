import type { AtisInfo } from './types.ts'

const LETTERS = 'ALPHA BRAVO CHARLIE DELTA ECHO FOXTROT GOLF HOTEL INDIA JULIETT KILO LIMA MIKE NOVEMBER OSCAR PAPA QUEBEC ROMEO SIERRA TANGO UNIFORM VICTOR WHISKEY XRAY YANKEE ZULU'.split(' ')

/** Runway numbers in a piece of text. Some countries drop the zero: "7" is runway 07. */
const runwaysIn = (text: string) => (text.match(/\b\d{1,2}[LRC]?\b/g) ?? []).map((r) => (/^\d\D?$/.test(r) ? `0${r}` : r)).filter((r) => +r.slice(0, 2) >= 1 && +r.slice(0, 2) <= 36)

function runwaysAfter(text: string, label: string): string[] {
  const m = new RegExp(`\\b(?:${label})((?:(?:[ ,/&]+|[ ]AND[ ])\\d{1,2}[LRC]?\\b)+)`).exec(text)
  return m ? runwaysIn(m[1]) : []
}

/** Reads the ATIS text that Aurora publishes on the network. */
export function parseAtis(text: string, letter = ''): AtisInfo {
  const t = text.toUpperCase().replace(/\s+/g, ' ')
  const word = /\bINFORMATION ([A-Z]+) (?:RECORDED|TIME)\b/.exec(t)?.[1]
  const tl = /\b(?:TL|TRL|TRANSITION LEVEL) ?(?:FL ?)?(\d{2,3})\b/.exec(t)?.[1]
  // Aurora writes "ARR RWY", but some divisions publish a text of their own.
  const both = runwaysAfter(t, '(?:RWYS?|RUNWAYS?) IN USE')
  const arr = runwaysAfter(t, '(?:ARR|ARRIVAL|LANDING) (?:RWYS?|RUNWAYS?)')
  const dep = runwaysAfter(t, '(?:DEP|DEPARTURE|TAKE ?-?OFF) (?:RWYS?|RUNWAYS?)')
  return {
    arr: arr.length ? arr : both,
    dep: dep.length ? dep : both,
    tl: tl ? `FL${tl.padStart(3, '0')}` : '',
    ta: /\b(?:TA|TRANSITION ALTITUDE) ?(\d{4,5}) ?FT/.exec(t)?.[1] ?? '',
    metarGroup: /\b(\d{6}Z)\b/.exec(t)?.[1] ?? '',
    letter: (word && LETTERS.includes(word) ? word[0] : letter).toUpperCase(),
  }
}

/** Aurora's "#ATIS;ATIS;ICAO;arrRwy;depRwy;TRAltitude;TRLevel" record, without the command. */
export function parseAuroraAtis(f: string[]): AtisInfo | null {
  if (f.length < 6 || !/^[A-Z]{4}$/.test(f[1])) return null
  const rwys = (s: string) => runwaysIn(s.toUpperCase())
  const tl = /(\d{2,3})/.exec(f[5])?.[1]
  const own = /^[A-Z]$/i.test(f[0].trim()) ? { letter: f[0].trim().toUpperCase(), metarGroup: '' } : parseAtis(f[0])
  return { arr: rwys(f[2]), dep: rwys(f[3]), ta: /\d{4,5}/.exec(f[4])?.[0] ?? '', tl: tl ? `FL${tl.padStart(3, '0')}` : '', letter: own.letter, metarGroup: own.metarGroup }
}

/** "95", "095" and "fl95" are all FL095. Anything else stays as typed. */
export function cleanLevel(text: string): string {
  const m = /^(?:FL?)? ?(\d{2,3})$/.exec(text.trim().toUpperCase())
  return m ? `FL${m[1].padStart(3, '0')}` : text.trim().toUpperCase()
}

export const sameRunways = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join()
