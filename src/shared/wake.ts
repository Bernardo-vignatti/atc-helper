/**
 * Interval between departures from the same runway, in seconds (PANS-ATM, chapter 5):
 * 2 minutes for L or M behind H, and for L behind M.
 * Behind a SUPER the app suggests nothing: the official source is still to be checked.
 */
export function departureWakeSeconds(leader: string, follower: string): number | null {
  if (leader === 'H' && (follower === 'M' || follower === 'L')) return 120
  if (leader === 'M' && follower === 'L') return 120
  return null
}
