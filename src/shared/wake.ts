/**
 * Intervalo entre decolagens da mesma pista, em segundos (PANS-ATM, cap. 5):
 * 2 minutos para L ou M atrás de H, e para L atrás de M.
 * Atrás de SUPER o app não sugere valor: ainda falta conferir a fonte oficial.
 */
export function departureWakeSeconds(leader: string, follower: string): number | null {
  if (leader === 'H' && (follower === 'M' || follower === 'L')) return 120
  if (leader === 'M' && follower === 'L') return 120
  return null
}
