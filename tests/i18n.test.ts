import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { setLanguage, t } from '../src/shared/i18n.ts'
import { pt } from '../src/shared/pt.ts'

const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !/[\\/](pt|i18n)\.ts$/.test(f))
const code = files.map((f) => readFileSync(`src/${f}`, 'utf8')).join('\n')
const unquote = (s: string) => s.replace(/\\(.)/g, '$1')
const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort()

afterEach(() => setLanguage('en'))

describe('languages', () => {
  it('has Portuguese for every text in the code', () => {
    const used = [...code.matchAll(/\bt\((?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)].map((m) => unquote(m[1] ?? m[2]))
    expect(used.length).toBeGreaterThan(250)
    expect([...new Set(used)].filter((k) => !(k in pt))).toEqual([])
  })
  it('has no leftovers', () => {
    const plain = unquote(code)
    expect(Object.keys(pt).filter((k) => !plain.includes(`'${k}'`) && !plain.includes(`"${k}"`) && !plain.includes(`${k}: `))).toEqual([])
  })
  it('keeps the same blanks in both languages', () => {
    for (const [en, br] of Object.entries(pt)) expect(holes(br), en).toEqual(holes(en))
  })
  it('switches and fills the blanks', () => {
    expect(t('Connected as {callsign}', { callsign: 'SBGR_TWR' })).toBe('Connected as SBGR_TWR')
    setLanguage('pt')
    expect(t('Connected as {callsign}', { callsign: 'SBGR_TWR' })).toBe('Conectado como SBGR_TWR')
  })
})
