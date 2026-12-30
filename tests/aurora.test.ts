import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { Airports } from '../src/main/airports.ts'
import { AuroraClient } from '../src/main/aurora/client.ts'
import { matchReply, parsePosition } from '../src/main/aurora/protocol.ts'
import { normalizeFeed } from '../src/main/sources/network.ts'
import { parseAisweb } from '../src/main/sources/notam.ts'
import { serveWorld } from '../src/sim/server.ts'
import { World } from '../src/sim/world.ts'

const gru = new Airports('resources/airports.json').get('SBGR')!
const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((f) => f()))

const link = (c: AuroraClient, up = true) => new Promise<void>((r) => { const f = (v: boolean) => { if (v === up) { c.off('link', f); r() } }; c.on('link', f) })
async function open(port: number, o = {}) {
  const c = new AuroraClient({ host: '127.0.0.1', port, minGapMs: 20, timeoutMs: 200, reconnectMs: 50, ...o })
  cleanup.push(() => c.stop())
  const up = link(c)
  c.start()
  await up
  return c
}

describe('protocolo', () => {
  it('casa a resposta certa', () => {
    expect(matchReply('CONN', undefined, '#CTRL;SBGR_TWR')).toEqual({ ok: true, fields: ['SBGR_TWR'] })
    expect(matchReply('TRPOS', 'AAA', '#TRPOS;BBB;1')).toBeNull()
    expect(matchReply('TR', undefined, '@ERR;x')).toEqual({ ok: false, error: 'x' })
    expect(matchReply('TR', undefined, '$FP;atrasado')).toBeNull()
  })
  it('traduz os valores especiais da etiqueta', () => {
    const f = Array(21).fill('')
    Object.assign(f, { 6: '2000', 7: '4402', 9: '-1', 10: '-80', 11: 'SBGR_TWR', 16: 'B07', 20: '-' })
    expect(parsePosition(f)).toMatchObject({ squawkSet: '2000', squawk: '4402', altitude: 'APP', speed: 'M.80', assumedBy: 'SBGR_TWR', gate: 'B07' })
  })
})

describe('cliente', () => {
  it('conversa com o simulador', async () => {
    const world = new World(gru)
    world.connect('SBGR_TWR', { arr: ['10R'], dep: ['10L'], tl: 'FL095', ta: '8000' })
    const s = await serveWorld(world)
    cleanup.push(s.close)
    const c = await open(s.port)
    expect(await c.request('CONN')).toEqual(['SBGR_TWR'])
    expect((await c.request('TR')).length).toBe(11)
    expect(parsePosition((await c.request('TRPOS', 'AAL995')).slice(1))).toMatchObject({ squawk: '4402', squawkSet: '2000' })
    await expect(c.request('TRPOS', 'NADA')).rejects.toThrow('not found')
  })
  it('nunca envia comando que altera o voo', async () => {
    const s = await serveWorld(new World(gru))
    cleanup.push(s.close)
    const c = await open(s.port)
    for (const cmd of ['TRAS', 'TRTR', 'TRRE', 'LBALT', 'LBSQK', 'MSGFR', 'MSGPM']) await expect(c.request(cmd, 'GLO1432')).rejects.toThrow('não é permitido')
    await expect(c.request('TRPOS', 'A;B\r\n#TRAS')).rejects.toThrow('inválido')
  })
  it('respeita o intervalo mínimo mesmo com muitos pedidos', async () => {
    const at: number[] = []
    const server = createServer((s) => s.on('data', () => { at.push(Date.now()); s.write('#TR;A\r\n') }))
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    cleanup.push(() => server.close())
    const c = await open((server.address() as AddressInfo).port, { minGapMs: 60 })
    await Promise.all(Array.from({ length: 5 }, () => c.request('TR')))
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(55)
  })
  it('sobrevive a silêncio, resposta partida e queda', async () => {
    let mode = 'mute'
    const sockets: import('node:net').Socket[] = []
    const server = createServer((s) => { sockets.push(s); s.on('error', () => {}); s.on('data', () => { if (mode === 'split') { s.write('#TR;AB'); setTimeout(() => s.write('C;DEF\r\n'), 20) } }) })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    cleanup.push(() => server.close())
    const c = await open((server.address() as AddressInfo).port)
    await expect(c.request('TR')).rejects.toThrow('não respondeu')
    mode = 'split'
    expect(await c.request('TR')).toEqual(['ABC', 'DEF'])
    mode = 'mute'
    const back = link(c, false).then(() => link(c))
    const lost = expect(c.request('TR')).rejects.toThrow('desconectado')
    setTimeout(() => sockets[0].destroy(), 30)
    await lost
    await back
    expect(c.connected).toBe(true)
  })
})

describe('fontes', () => {
  it('recusa um feed quebrado', () => expect(() => normalizeFeed({ error: 1 })).toThrow('inesperada'))
  it('lê o NOTAM do AISWEB', () => {
    expect(parseAisweb('<notam><item id="1"><n>F0001/26</n><b>2612300000</b><c>PERM</c><e><![CDATA[RWY 10R/28L FECHADA]]></e></item></notam>')).toEqual([{ id: 'F0001/26', text: 'RWY 10R/28L FECHADA', from: '2612300000', to: 'PERM', source: 'DECEA' }])
  })
})
