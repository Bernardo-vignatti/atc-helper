type Fetch = (url: string, init: RequestInit) => Promise<Response>
let request: Fetch = (url, init) => fetch(url, init)
/** The app uses Electron's network stack, which respects the Windows proxy. */
export const useFetch = (f: Fetch) => { request = f }

export async function get(url: string, timeoutMs = 15_000): Promise<Response> {
  const res = await request(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': 'ATC-Helper' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res
}

/** Keeps the result for a while. If the source goes down, returns the last good value. */
export function cached<T>(ttlMs: number, load: (key: string) => Promise<T>) {
  const hits = new Map<string, { at: number; value: T }>()
  const pending = new Map<string, Promise<T>>()
  return (key: string): Promise<T> => {
    const hit = hits.get(key)
    if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.value)
    const running = pending.get(key)
    if (running) return running
    const p = load(key)
      .then((value) => (hits.set(key, { at: Date.now(), value }), value))
      .catch((e) => { if (hit) return hit.value; throw e })
      .finally(() => pending.delete(key))
    pending.set(key, p)
    return p
  }
}
