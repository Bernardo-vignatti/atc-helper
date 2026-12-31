import { cleanLevel, sameRunways } from './atis.ts'
import { atisOwner } from './callsign.ts'
import type { AtisInfo, Check, Link, OnlineAtc, Plan } from './types.ts'
import { t } from './i18n.ts'

export interface CheckInput {
  plan: Plan
  vid: string
  aurora: Link
  auroraCallsign: string
  network: Link
  online: OnlineAtc[]
  atis: AtisInfo | null
}

const differs = (what: string, published: string, planned: string) => t('{what} {published} (planned {planned})', { what, published: published || t('empty'), planned })

export function computeChecks(i: CheckInput): Check[] {
  const { plan } = i
  const linked = i.aurora.state === 'ok'
  const seen = i.online.find((a) => a.callsign === plan.callsign)
  const checks: Check[] = [
    { id: 'aurora', label: t('Aurora answering'), state: linked ? 'ok' : 'problem', detail: linked ? t('Local connection active') : i.aurora.detail },
    !linked || !i.auroraCallsign
      ? { id: 'callsign', label: t('Callsign in Aurora'), state: 'waiting', detail: t('Connect in Aurora as {callsign}', { callsign: plan.callsign }) }
      : i.auroraCallsign === plan.callsign
        ? { id: 'callsign', label: t('Callsign in Aurora'), state: 'ok', detail: plan.callsign }
        : { id: 'callsign', label: t('Callsign in Aurora'), state: 'problem', detail: t('Aurora is on as {a}, and you prepared {b}', { a: i.auroraCallsign, b: plan.callsign }) },
  ]

  if (i.network.state === 'off') checks.push({ id: 'network', label: t('Visible on the network'), state: 'problem', detail: i.network.detail })
  else if (!seen) checks.push({ id: 'network', label: t('Visible on the network'), state: 'waiting', detail: t('The network updates every 15 seconds') })
  else if (i.vid && String(seen.vid) !== i.vid)
    checks.push({ id: 'network', label: t('Visible on the network'), state: 'problem', detail: t('{callsign} is under VID {a}, and yours is {b}', { callsign: plan.callsign, a: seen.vid, b: i.vid }) })
  else checks.push({ id: 'network', label: t('Visible on the network'), state: 'ok', detail: `VID ${seen.vid}${seen.frequency ? `, ${seen.frequency.toFixed(3)} MHz` : ''}` })

  const area = ['CTR', 'FSS'].includes(plan.position)
  const owner = area ? null : atisOwner(plan.airports[0] ?? '', plan.callsign, i.online.map((a) => a.callsign))
  if (area) checks.push({ id: 'atis', label: t('ATIS published'), state: 'skip', detail: t('Check only the text: this position does not report runways') })
  else if (owner !== plan.callsign) checks.push({ id: 'atis', label: t('ATIS published'), state: 'skip', detail: owner ? t('The ATIS belongs to {owner}', { owner }) : t('Another position publishes the ATIS') })
  else if (!i.atis || (!i.atis.arr.length && !i.atis.dep.length))
    checks.push({ id: 'atis', label: t('ATIS published'), state: 'waiting', detail: t('Fill in the ATIS in Aurora and click Send') })
  else {
    const wrong = [
      !sameRunways(i.atis.arr, plan.arr) && differs(t('landing'), i.atis.arr.join(' '), plan.arr.join(' ')),
      !sameRunways(i.atis.dep, plan.dep) && differs(t('takeoff'), i.atis.dep.join(' '), plan.dep.join(' ')),
      plan.tl && i.atis.tl !== cleanLevel(plan.tl) && differs('TL', i.atis.tl, plan.tl),
      plan.ta && Number(i.atis.ta) !== Number(plan.ta) && differs('TA', i.atis.ta, plan.ta),
    ].filter(Boolean)
    checks.push(wrong.length
      ? { id: 'atis', label: t('ATIS published'), state: 'problem', detail: t('Different from the plan: {list}', { list: wrong.join('; ') }) }
      : { id: 'atis', label: t('ATIS published'), state: 'ok', detail: i.atis.letter ? t('Information {letter}, runways and levels match', { letter: i.atis.letter }) : t('Runways and levels match') })
  }
  return checks
}
