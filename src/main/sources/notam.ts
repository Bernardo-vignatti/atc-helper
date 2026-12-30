import type { Notam } from '../../shared/types.ts'
import { cached, get } from './http.ts'
import { t } from '../../shared/i18n.ts'

const TTL = 15 * 60_000

interface IvaoNotam { id: number; name: string; description: string; startTime: string | null; endTime: string | null }

/** Network NOTAMs. Controllers must follow the ones IVAO publishes (regulation A.2.1.2). */
const ivao = cached(TTL, async (icao): Promise<Notam[]> => {
  const list = (await (await get(`https://api.ivao.aero/v2/airports/${icao}/notams/all`)).json()) as IvaoNotam[]
  const now = Date.now()
  return list
    .filter((n) => n.description && (!n.endTime || Date.parse(n.endTime) > now))
    .map((n) => ({ id: n.name || String(n.id), text: n.description.trim(), from: n.startTime, to: n.endTime, source: 'IVAO' }))
})

const field = (item: string, tag: string) =>
  new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`).exec(item)?.[1].trim() || null

export function parseAisweb(xml: string): Notam[] {
  return xml.split('<item').slice(1)
    .map((i) => ({ id: field(i, 'n') ?? field(i, 'id') ?? '', text: field(i, 'e') ?? '', from: field(i, 'b'), to: field(i, 'c'), source: 'DECEA' as const }))
    .filter((n) => n.text)
}

/** Real NOTAMs for Brazil. Each user brings their own free DECEA key. */
const aisweb = cached(TTL, async (key): Promise<Notam[]> => {
  const [icao, apiKey, apiPass] = key.split('\n')
  const q = new URLSearchParams({ apiKey, apiPass, area: 'notam', icaocode: icao })
  return parseAisweb(await (await get(`https://aisweb.decea.mil.br/api/?${q}`)).text())
})

export async function loadNotams(icao: string, key: { apiKey: string; apiPass: string } | null): Promise<{ notams: Notam[]; status: string }> {
  const brazil = /^S[BDIJNSW]/.test(icao)
  const [network, real] = await Promise.allSettled([ivao(icao), key && brazil ? aisweb([icao, key.apiKey, key.apiPass].join('\n')) : Promise.resolve([])])
  const status = [
    network.status === 'rejected' && t('IVAO NOTAMs unavailable'),
    real.status === 'rejected' && t('DECEA NOTAMs unavailable, check the key in Settings'),
    brazil && !key && t('Real NOTAMs for Brazil: add your AISWEB key in Settings'),
  ].filter(Boolean).join('. ')
  return { notams: [...(network.status === 'fulfilled' ? network.value : []), ...(real.status === 'fulfilled' ? real.value : [])], status }
}
