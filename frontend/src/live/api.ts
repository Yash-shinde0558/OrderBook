export interface Order { id: number; price: number; open: number }
export interface Trade { id: number; price: number; quantity: number; buyOrderId: number; sellOrderId: number; takerSide: 'BUY' | 'SELL' | null; at: string }
export interface Day { last: number | null; open: number | null; high: number | null; low: number | null; volume: number; trades: number }
export interface View { symbol: string; bids: Order[]; asks: Order[]; trades: Trade[]; day: Day }
export interface Summary { symbol: string; bid: number | null; ask: number | null; day: Day; line: number[] }
export interface Bar { firstTrade: number; open: number; high: number; low: number; close: number; volume: number; from: string; to: string }
export interface Instrument { symbol: string; name: string; unit: string; tickSize: number; referencePrice: number; halted: boolean }
export interface Balance { asset: string; available: number; reserved: number }
export interface Wallet { openingValue: number; balances: Balance[] }
export type Side = 'BUY' | 'SELL'
export interface Mine {
  id: number; instrument: string; side: Side; orderType: 'LIMIT' | 'MARKET'; limitPrice: number | null; originalQty: number; openQty: number; filledQty: number
  status: 'NEW' | 'PARTIALLY_FILLED' | 'FILLED' | 'CANCELLED' | 'REJECTED'; cancelReason: 'REQUESTED' | 'NO_LIQUIDITY' | 'SELF_TRADE' | null; createdAt: string; updatedAt: string
}
export interface Event { eventType: string; message: string; createdAt: string }
export interface Page<T> { content: T[]; page: number; size: number; totalElements: number; totalPages: number }

export class Problem extends Error { constructor(readonly status: number, message: string) { super(message) } }
const KEY = 'six-rooms-token'
let token = sessionStorage.getItem(KEY)
export const session = {
  get token() { return token },
  set(t: string | null) { token = t; if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY) },
  /** What the token says about its owner. The server decides; this only chooses what to show. */
  who(): { name: string; admin: boolean } | null {
    try {
      const p = JSON.parse(atob(token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp: number; username: string; roles: string[] }
      return p.exp * 1000 > Date.now() ? { name: p.username, admin: p.roles.includes('ROLE_ADMIN') } : null
    } catch { return null }
  },
}
export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(`/api${path}`, { method, headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) }, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch { throw new Problem(0, 'The exchange cannot be reached. Check your connection and try again.') }
  if (r.ok) return (r.status === 204 ? undefined : await r.json()) as T
  const p = (await r.json().catch(() => ({}))) as { message?: string; detail?: string }
  if (r.status === 401 && token) session.set(null)
  throw new Problem(r.status, r.status === 429 ? 'Too many tries at once. Wait a minute and try again.' : r.status === 401 ? (path === '/auth/login' ? 'The name or the password is wrong.' : 'Sign in again to carry on.') : p.message ?? p.detail ?? (r.status >= 500 ? 'Something failed on our side. Try again in a moment.' : 'That did not work.'))
}
