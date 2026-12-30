import { createServer, type Server } from 'node:net'
import type { AddressInfo } from 'node:net'
import type { World } from './world.ts'

/** Fake Aurora: accepts local connections and answers for the simulated world. */
export function serveWorld(world: World, port = 0): Promise<{ port: number; server: Server; close: () => void }> {
  const sockets = new Set<import('node:net').Socket>()
  const server = createServer((s) => {
    sockets.add(s)
    let buffer = ''
    s.setEncoding('latin1')
    s.on('data', (c) => {
      const lines = (buffer + c).split(/\r?\n/)
      buffer = lines.pop() ?? ''
      for (const l of lines) if (l) s.write(world.answer(l) + '\r\n')
    })
    s.on('error', () => {})
    s.on('close', () => sockets.delete(s))
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () =>
      resolve({ port: (server.address() as AddressInfo).port, server, close: () => { server.close(); for (const s of sockets) s.destroy() } }))
  })
}
