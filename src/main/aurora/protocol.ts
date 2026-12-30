/**
 * Protocolo de terceiros do Aurora (TCP 1130, ASCII, CR/LF).
 * https://wiki.ivao.aero/en/home/devops/manuals/Aurora-3rd-parties-documentation
 *
 * Onde o Aurora real difere da documentação, segundo o projeto Aurora Flight Strips (MIT):
 * o plano traz regras antes do tipo, #CONN pode responder #CTRL, e frequências vêm sem o "1" (18200 = 118.200).
 */

/** Esta versão só lê. ZSTR apenas centraliza e seleciona o voo na tela do próprio controlador. */
export const ALLOWED = new Set(['CONN', 'TR', 'TRPOS', 'FP', 'SELTFC', 'ATIS', 'CTRL', 'CTRLRWY', 'METAR', 'ATC', 'ZSTR'])

/** Comandos cuja resposta pode chegar com outro código. */
const REPLY_ALIASES: Record<string, string[]> = { CONN: ['CTRL'], CTRLRWY: ['CTRL'], ZSTR: ['ZTR'] }
/** Comandos cuja resposta repete o indicativo pedido no primeiro campo. */
const ECHOES_ARG = new Set(['TRPOS', 'FP', 'ZSTR'])

export type Reply = { ok: true; fields: string[] } | { ok: false; error: string }

/** Interpreta uma linha como resposta ao comando pendente. Null quando a linha é de outra coisa. */
export function matchReply(command: string, arg: string | undefined, line: string): Reply | null {
  const [head, ...fields] = line.split(';')
  const code = head.slice(1).trim()
  if (head[0] === '$' || head[0] === '@') return code === command || code === 'ERR' ? { ok: false, error: fields.join(';') || code } : null
  if (head[0] !== '#') return null
  if (code !== command && !REPLY_ALIASES[command]?.includes(code)) return null
  if (arg && ECHOES_ARG.has(command) && fields[0] !== arg) return null
  return { ok: true, fields }
}

const clean = (v: string | undefined) => (v === undefined || v.trim() === '-' ? '' : v.trim())
const APPROACH: Record<string, string> = { '-1': 'APP', '-2': 'LND', '-3': 'GA' }

/** Campos do registro de posição, já sem comando e indicativo. */
export function parsePosition(f: string[]) {
  const spd = clean(f[10])
  return {
    squawkSet: /^[0-7]{4}$/.test(clean(f[6])) ? clean(f[6]) : '',
    squawk: /^[0-7]{4}$/.test(clean(f[7])) ? clean(f[7]) : '',
    waypoint: clean(f[8]),
    altitude: APPROACH[clean(f[9])] ?? clean(f[9]),
    speed: spd === '-1' ? 'FAS' : /^-\d+$/.test(spd) ? `M.${spd.slice(1)}` : spd,
    assumedBy: clean(f[11]),
    nextStation: clean(f[12]),
    gate: clean(f[20]) || clean(f[16]),
  }
}
