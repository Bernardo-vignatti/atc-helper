import type { RawPilot } from '../../shared/flights.ts'
import type { OnlineAtc } from '../../shared/types.ts'
import { get } from './http.ts'

export interface NetworkFeed { pilots: RawPilot[]; atcs: OnlineAtc[]; updatedAt: number }

/** Limite do regulamento da IVAO (D.4.4): uma consulta a cada 15 segundos. */
export const MIN_INTERVAL_MS = 15_000
let last: { at: number; feed: Promise<NetworkFeed> } | null = null

/* eslint-disable @typescript-eslint/no-explicit-any */
export function normalizeFeed(data: any): NetworkFeed {
  if (!Array.isArray(data?.clients?.pilots) || !Array.isArray(data?.clients?.atcs)) throw new Error('Resposta inesperada da IVAO')
  return {
    pilots: data.clients.pilots,
    atcs: data.clients.atcs.filter((a: any) => a?.callsign).map((a: any) => ({
      callsign: a.callsign, vid: a.userId,
      frequency: typeof a.atcSession?.frequency === 'number' ? a.atcSession.frequency : null,
      // A primeira linha é só o endereço do servidor de voz.
      atis: Array.isArray(a.atis?.lines) ? a.atis.lines.slice(1).join(' ').trim() : '',
      atisLetter: a.atis?.revision ?? '',
    })),
    updatedAt: Date.parse(data.updatedAt) || Date.now(),
  }
}

export function fetchNetwork(): Promise<NetworkFeed> {
  if (last && Date.now() - last.at < MIN_INTERVAL_MS) return last.feed
  const feed = get('https://api.ivao.aero/v2/tracker/whazzup').then((r) => r.json()).then(normalizeFeed)
  last = { at: Date.now(), feed }
  return feed
}
