import { newestMetar, parseMetar } from '../../shared/metar.ts'
import type { Metar } from '../../shared/types.ts'
import { cached, get } from './http.ts'

const FIVE_MIN = 5 * 60_000

/** NOAA: observação real, sem chave. */
const awc = cached(FIVE_MIN, async (icao) => (await get(`https://aviationweather.gov/api/data/metar?ids=${icao}&format=raw`)).text())
const awcTaf = cached(6 * FIVE_MIN, async (icao) => (await get(`https://aviationweather.gov/api/data/taf?ids=${icao}&format=raw`)).text())

/** IVAO: é o METAR que os pilotos da rede recebem. A lista pública traz todos os aeródromos. */
const ivaoAll = cached(FIVE_MIN, async () =>
  new Map(((await (await get('https://api.ivao.aero/v2/airports/all/metar')).json()) as { airportIcao: string; metar: string }[]).map((m) => [m.airportIcao, m.metar])))
const ivaoTafAll = cached(6 * FIVE_MIN, async () =>
  new Map(((await (await get('https://api.ivao.aero/v2/airports/all/taf')).json()) as { airportIcao: string; taf: string }[]).map((m) => [m.airportIcao, m.taf])))

const quiet = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null)

/** Consulta as fontes em paralelo e fica com a observação mais recente. */
export async function loadMetar(icao: string, fromAurora: string | null): Promise<Metar | null> {
  const [real, network] = await Promise.all([quiet(awc(icao)), quiet(ivaoAll('all'))])
  const now = Date.now()
  const ivao = network?.get(icao)
  const line = real?.split('\n').find((l) => l.includes(icao))
  const list = [
    fromAurora ? parseMetar(fromAurora, 'Aurora', now) : null,
    ivao ? parseMetar(ivao, 'IVAO', now) : null,
    line ? parseMetar(line, 'NOAA', now) : null,
  ]
  return newestMetar(list.filter((m) => m?.icao === icao))
}

export async function loadTaf(icao: string): Promise<string> {
  const real = (await quiet(awcTaf(icao)))?.trim()
  const taf = real || (await quiet(ivaoTafAll('all')))?.get(icao) || ''
  return taf.replace(/\s+/g, ' ').trim()
}
