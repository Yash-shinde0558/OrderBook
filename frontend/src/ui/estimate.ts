import type { Order, Side, View } from '../live/api'

export interface Estimate { now: number; cost: number; average: number | null; waits: number; ahead: number; lost: number }
/** What an order would do to the book as it stands: what trades now, what waits, and how much is served before it. */
export function estimate(v: Pick<View, 'bids' | 'asks'>, side: Side, type: 'LIMIT' | 'MARKET', price: number, quantity: number): Estimate {
  const against = side === 'BUY' ? v.asks : v.bids, own = side === 'BUY' ? v.bids : v.asks, suits = (o: Order) => type === 'MARKET' || (side === 'BUY' ? o.price <= price : o.price >= price)
  let left = quantity, cost = 0
  for (const o of against) { if (!left || !suits(o)) break; const n = Math.min(left, o.open); left -= n; cost += n * o.price }
  const now = quantity - left
  return { now, cost, average: now ? cost / now : null, waits: type === 'LIMIT' ? left : 0, lost: type === 'MARKET' ? left : 0, ahead: type === 'LIMIT' && left ? own.filter((o) => (side === 'BUY' ? o.price >= price : o.price <= price)).reduce((a, o) => a + o.open, 0) : 0 }
}
