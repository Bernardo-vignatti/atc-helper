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

export class Store {
  private data: Saved
  private readonly file: string
  private readonly vault: Vault

  constructor(file: string, vault: Vault, firstRun: Partial<Settings> = {}) {
    this.file = file
    this.vault = vault
    this.data = structuredClone(DEFAULTS)
    Object.assign(this.data.settings, firstRun)
    if (existsSync(file)) {
      try {
        const saved = JSON.parse(readFileSync(file, 'utf8')) as Partial<Saved>
        this.data = { ...this.data, ...saved, settings: { ...this.data.settings, ...saved.settings } }
      } catch {
        // Corrupted file: keeps a copy and starts over with the defaults.
        renameSync(file, `${file}.corrupt`)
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

  private save() {
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, null, 2))
    renameSync(`${this.file}.tmp`, this.file)
  }
}
