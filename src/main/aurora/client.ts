import { EventEmitter } from 'node:events'
import { createConnection, type Socket } from 'node:net'
import { ALLOWED, matchReply } from './protocol.ts'

/** Aurora is closed or silent, as opposed to answering with a refusal. */
export class LinkError extends Error {}

interface Job { command: string; arg?: string; resolve: (f: string[]) => void; reject: (e: Error) => void }

export interface ClientOptions { host: string; port: number; minGapMs?: number; timeoutMs?: number; reconnectMs?: number }

/**
 * One command at a time and four per second at most. Aurora does not number its answers, and too many
 * commands have been reported to drop the network connection in another project.
 */
export class AuroraClient extends EventEmitter {
  connected = false
  lastError = ''
  /** Commands in a row without an answer. */
  silent = 0
  private socket: Socket | null = null
  private buffer = ''
  private queue: Job[] = []
  private current: { job: Job; timer: NodeJS.Timeout } | null = null
  private lastSend = 0
  private pumpTimer: NodeJS.Timeout | null = null
  private reconnectTimer: NodeJS.Timeout | null = null
  private closed = true
  private readonly o: Required<ClientOptions>

  constructor(o: ClientOptions) {
    super()
    this.o = { minGapMs: 250, timeoutMs: 5000, reconnectMs: 3000, ...o }
  }

  start() {
    this.closed = false
    this.open()
  }

  stop() {
    this.closed = true
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    if (this.pumpTimer) clearTimeout(this.pumpTimer)
    this.reconnectTimer = this.pumpTimer = null
    this.drop('Connection closed')
  }

  request(command: string, arg?: string): Promise<string[]> {
    if (!ALLOWED.has(command)) return Promise.reject(new Error(`Command ${command} is not allowed in this version`))
    if (arg !== undefined && !/^[A-Z0-9_-]{1,16}$/.test(arg)) return Promise.reject(new Error('Invalid argument'))
    if (!this.connected) return Promise.reject(new LinkError('Aurora disconnected'))
    return new Promise((resolve, reject) => {
      this.queue.push({ command, arg, resolve, reject })
      this.pump()
    })
  }

  private open() {
    const socket = createConnection({ host: this.o.host, port: this.o.port })
    this.socket = socket
    socket.setEncoding('latin1')
    socket.on('connect', () => {
      this.connected = true
      this.lastError = ''
      this.silent = 0
      this.emit('link', true)
    })
    socket.on('data', (chunk) => this.receive(String(chunk)))
    socket.on('error', (e: NodeJS.ErrnoException) => { this.lastError = e.code ?? e.message })
    socket.on('close', () => {
      if (this.socket !== socket) return
      this.drop('Aurora disconnected')
      if (!this.closed) this.reconnectTimer = setTimeout(() => this.open(), this.o.reconnectMs)
    })
  }

  private drop(reason: string) {
    const socket = this.socket
    this.socket = null
    socket?.destroy()
    this.buffer = ''
    const pending = [...(this.current ? [this.current.job] : []), ...this.queue]
    if (this.current) clearTimeout(this.current.timer)
    this.current = null
    this.queue = []
    for (const j of pending) j.reject(new LinkError(reason))
    this.connected = false
    this.emit('link', false)
  }

  private pump() {
    if (this.current || this.pumpTimer || !this.queue.length || !this.connected) return
    const wait = this.lastSend + this.o.minGapMs - Date.now()
    if (wait > 0) {
      this.pumpTimer = setTimeout(() => { this.pumpTimer = null; this.pump() }, wait)
      return
    }
    const job = this.queue.shift()!
    this.lastSend = Date.now()
    const timer = setTimeout(() => {
      this.current = null
      this.silent++
      job.reject(new LinkError(`Aurora did not answer ${job.command}`))
      this.pump()
    }, this.o.timeoutMs)
    this.current = { job, timer }
    this.socket!.write(`#${job.command}${job.arg ? `;${job.arg}` : ''}\r\n`)
  }

  private receive(chunk: string) {
    this.buffer += chunk
    const lines = this.buffer.split(/\r?\n/)
    this.buffer = lines.pop() ?? ''
    // No line break, no packet: keeps this from growing forever if the port belongs to another program.
    if (this.buffer.length > 1_000_000) this.buffer = ''
    for (const line of lines) {
      if (!this.current || !line) continue
      const { job, timer } = this.current
      const reply = matchReply(job.command, job.arg, line)
      if (!reply) continue
      clearTimeout(timer)
      this.current = null
      this.silent = 0
      if (reply.ok) job.resolve(reply.fields)
      else job.reject(new Error(reply.error))
      this.pump()
    }
  }
}
