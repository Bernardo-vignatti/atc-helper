import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Settings, Summary } from '../shared/types.ts'

export interface Vault { encrypt: (s: string) => string | null; decrypt: (s: string) => string | null }

interface Saved { settings: Omit<Settings, 'hasAisweb'>; aisweb: string | null; lastSummary: Summary | null }

const DEFAULTS: Saved = {
  settings: {
    vid: '', language: 'en', theme: 'night', sound: true, tailwindLimit: 5, arrivalHorizonMin: 60, levelCheck: true,
    startWithWindows: true, autoUpdate: true, onboarded: false, trayHintShown: false,
    auroraHost: '127.0.0.1', auroraPort: 1130, templates: {}, transitionAltitude: {},
  },
  aisweb: null, lastSummary: null,
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown) => typeof v === 'string'
const between = (a: number, b: number) => (v: unknown) => typeof v === 'number' && v >= a && v <= b
/** Settings that need more than the right type. */
const RULES: Partial<Record<keyof Settings, (v: unknown) => boolean>> = {
  language: (v) => v === 'en' || v === 'pt', theme: (v) => v === 'night' || v === 'day',
  tailwindLimit: between(0, 100), arrivalHorizonMin: between(1, 1440), auroraPort: between(1, 65535),
  transitionAltitude: (v) => isObject(v) && Object.values(v).every(isText),
  templates: (v) => isObject(v) && Object.values(v).every((l) => Array.isArray(l) && l.every((m) => isObject(m) && isText(m.name) && isText(m.text))),
}
const isSummary = (v: unknown) => isObject(v) && isText(v.callsign) && Array.isArray(v.handled) && ['startedAt', 'endedAt', 'landings', 'takeoffs'].every((k) => typeof v[k] === 'number')

export class Store {
  private data: Saved
  private readonly file: string
  private readonly vault: Vault
  private readonly failed: (e: unknown) => void

  constructor(file: string, vault: Vault, firstRun: Partial<Settings> = {}, failed: (e: unknown) => void = () => {}) {
    this.failed = failed
    this.file = file
    this.vault = vault
    this.data = structuredClone(DEFAULTS)
    Object.assign(this.data.settings, firstRun)
    if (existsSync(file)) {
      try {
        const saved = JSON.parse(readFileSync(file, 'utf8')) as unknown
        if (!isObject(saved)) throw new Error('Not a settings file')
        // One bad value goes back to the default, and the rest is kept.
        const good = Object.entries(isObject(saved.settings) ? saved.settings : {}).filter(([k, v]) => {
          const start = DEFAULTS.settings[k as keyof Saved['settings']]
          return start !== undefined && typeof v === typeof start && (RULES[k as keyof Settings]?.(v) ?? true)
        })
        Object.assign(this.data.settings, Object.fromEntries(good))
        if (isText(saved.aisweb)) this.data.aisweb = saved.aisweb as string
        if (isSummary(saved.lastSummary)) this.data.lastSummary = saved.lastSummary as unknown as Summary
      } catch {
        // Corrupted file: keeps a copy and starts over with the defaults.
        try { renameSync(file, `${file}.corrupt`) } catch { /* in use by another program: it is replaced on the next save */ }
      }
    }
  }

  get settings(): Settings { return { ...this.data.settings, hasAisweb: this.data.aisweb !== null } }
  get lastSummary() { return this.data.lastSummary }

  update(patch: Partial<Settings>) {
    const { hasAisweb: _ignored, ...rest } = patch
    this.data.settings = { ...this.data.settings, ...rest }
    this.save()
  }

  setSummary(s: Summary) { this.data.lastSummary = s; this.save() }

  /** False when the system has no vault: the key is never written in plain text. */
  setAisweb(apiKey: string, apiPass: string): boolean {
    if (!apiKey || !apiPass) { this.data.aisweb = null; this.save(); return true }
    const secret = this.vault.encrypt(JSON.stringify({ apiKey, apiPass }))
    if (!secret) return false
    this.data.aisweb = secret
    this.save()
    return true
  }

  get aisweb(): { apiKey: string; apiPass: string } | null {
    const plain = this.data.aisweb && this.vault.decrypt(this.data.aisweb)
    return plain ? JSON.parse(plain) : null
  }

  /** A full disk or an antivirus holding the file must not stop a session: the app goes on, and the next change saves again. */
  private save() {
    const text = JSON.stringify(this.data, null, 2)
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(`${this.file}.tmp`, text)
      renameSync(`${this.file}.tmp`, this.file)
    } catch (e) {
      try { writeFileSync(this.file, text) } catch { this.failed(e) }
    }
  }
}
