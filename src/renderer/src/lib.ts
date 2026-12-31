import { useEffect, useRef, useState } from 'react'
import type { ViewState } from '../../shared/types.ts'

export const call = (action: string, ...args: unknown[]) => window.atc.call(action, ...args)

/** On position for real: nothing may close or update the app by surprise. */
export const onPosition = (s: ViewState) => !s.demo && (s.stage === 'verify' || s.stage === 'control')

export function useAppState(): ViewState | null {
  const [s, set] = useState<ViewState | null>(null)
  useEffect(() => { void window.atc.state().then(set); return window.atc.onState(set) }, [])
  return s
}

const two = (n: number) => String(n).padStart(2, '0')
export const utc = (ms: number, seconds = true) => { const d = new Date(ms); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}${seconds ? `:${two(d.getUTCSeconds())}` : ''}` }
export function countdown(ms: number) {
  const s = Math.abs(Math.ceil(ms / 1000))
  return `${ms < 0 && s > 0 ? '+' : ''}${Math.floor(s / 60)}:${two(s % 60)}`
}
export function duration(ms: number) {
  const m = Math.round(ms / 60_000)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${two(m % 60)} min`
}

let audio: AudioContext | null = null
/** Short tones. The low ones are a reminder, the high ones an emergency. */
export function chime(kind: 'soft' | 'urgent') {
  audio ??= new AudioContext()
  const tones = kind === 'urgent' ? [880, 660, 880] : [520, 660]
  tones.forEach((f, i) => {
    const o = audio!.createOscillator(), g = audio!.createGain(), t = audio!.currentTime + i * 0.16
    o.type = 'sine'
    o.frequency.value = f
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(kind === 'urgent' ? 0.22 : 0.12, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15)
    o.connect(g).connect(audio!.destination)
    o.start(t)
    o.stop(t + 0.16)
  })
}

/** Plays once per new alert and per finished timer. */
export function useSounds(s: ViewState | null) {
  const heard = useRef(new Set<string>())
  useEffect(() => {
    if (!s || s.stage !== 'control') { heard.current.clear(); return }
    let play: 'soft' | 'urgent' | null = null
    for (const a of s.alerts) if (a.severity !== 'info' && !heard.current.has(a.id + a.since)) { heard.current.add(a.id + a.since); play = a.severity === 'critical' ? 'urgent' : play ?? 'soft' }
    for (const t of s.timers) if (t.endsAt <= s.now && !heard.current.has(t.id)) { heard.current.add(t.id); play ??= 'soft' }
    if (play && s.settings.sound) chime(play)
  }, [s])
}
