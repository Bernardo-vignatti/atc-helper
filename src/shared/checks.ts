import { sameRunways } from './atis.ts'
import { atisOwner } from './callsign.ts'
import type { AtisInfo, Check, Link, OnlineAtc, Plan } from './types.ts'

export interface CheckInput {
  plan: Plan
  vid: string
  aurora: Link
  auroraCallsign: string
  network: Link
  online: OnlineAtc[]
  atis: AtisInfo | null
}

export function computeChecks(i: CheckInput): Check[] {
  const { plan } = i
  const linked = i.aurora.state === 'ok'
  const seen = i.online.find((a) => a.callsign === plan.callsign)
  const checks: Check[] = [
    { id: 'aurora', label: 'Aurora respondendo', state: linked ? 'ok' : 'problem', detail: linked ? 'Conexão local ativa' : i.aurora.detail },
    !linked || !i.auroraCallsign
      ? { id: 'callsign', label: 'Indicativo no Aurora', state: 'waiting', detail: `Conecte no Aurora como ${plan.callsign}` }
      : i.auroraCallsign === plan.callsign
        ? { id: 'callsign', label: 'Indicativo no Aurora', state: 'ok', detail: plan.callsign }
        : { id: 'callsign', label: 'Indicativo no Aurora', state: 'problem', detail: `O Aurora está como ${i.auroraCallsign}, e você preparou ${plan.callsign}` },
  ]

  if (i.network.state === 'off') checks.push({ id: 'network', label: 'Visível na rede', state: 'problem', detail: i.network.detail })
  else if (!seen) checks.push({ id: 'network', label: 'Visível na rede', state: 'waiting', detail: 'A rede atualiza a cada 15 segundos' })
  else if (i.vid && String(seen.vid) !== i.vid)
    checks.push({ id: 'network', label: 'Visível na rede', state: 'problem', detail: `${plan.callsign} está com o VID ${seen.vid}, e o seu é ${i.vid}` })
  else checks.push({ id: 'network', label: 'Visível na rede', state: 'ok', detail: `VID ${seen.vid}${seen.frequency ? `, ${seen.frequency.toFixed(3)} MHz` : ''}` })

  const area = ['CTR', 'FSS'].includes(plan.position)
  const owner = area ? null : atisOwner(plan.airports[0] ?? '', plan.callsign, i.online.map((a) => a.callsign))
  if (area) checks.push({ id: 'atis', label: 'ATIS publicado', state: 'skip', detail: 'Confira só o texto: esta posição não informa pistas' })
  else if (owner !== plan.callsign) checks.push({ id: 'atis', label: 'ATIS publicado', state: 'skip', detail: owner ? `O ATIS é de ${owner}` : 'Outra posição publica o ATIS' })
  else if (!i.atis || (!i.atis.arr.length && !i.atis.dep.length))
    checks.push({ id: 'atis', label: 'ATIS publicado', state: 'waiting', detail: 'Preencha o ATIS no Aurora e clique em Send' })
  else {
    const wrong = [
      !sameRunways(i.atis.arr, plan.arr) && `pouso ${i.atis.arr.join(' ') || 'vazio'} (preparado ${plan.arr.join(' ')})`,
      !sameRunways(i.atis.dep, plan.dep) && `decolagem ${i.atis.dep.join(' ') || 'vazio'} (preparado ${plan.dep.join(' ')})`,
      plan.tl && i.atis.tl !== plan.tl && `TL ${i.atis.tl || 'vazio'} (preparado ${plan.tl})`,
      plan.ta && i.atis.ta !== plan.ta && `TA ${i.atis.ta || 'vazia'} (preparada ${plan.ta})`,
    ].filter(Boolean)
    checks.push(wrong.length
      ? { id: 'atis', label: 'ATIS publicado', state: 'problem', detail: `Diferente do preparado: ${wrong.join('; ')}` }
      : { id: 'atis', label: 'ATIS publicado', state: 'ok', detail: `${i.atis.letter ? `Informação ${i.atis.letter}, ` : ''}pistas e níveis conferem` })
  }
  return checks
}
