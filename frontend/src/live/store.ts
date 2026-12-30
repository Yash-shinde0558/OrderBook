import { create } from 'zustand'
import { WORLDS } from '../worlds'
import { call, session, type Instrument, type Mine, type Page, type Side, type Summary, type View, type Wallet } from './api'
import { listen } from './feed'

export type Place = { page: 'home' } | { page: 'room'; symbol: string } | { page: 'wallet' } | { page: 'orders' } | { page: 'desk' } | { page: 'enter' }
export function read(path: string): Place {
  const p = path.replace(/^\/|\/$/g, '').toLowerCase()
  if (WORLDS.some((w) => w.symbol.toLowerCase() === p)) return { page: 'room', symbol: p.toUpperCase() }
  return p === 'wallet' || p === 'orders' || p === 'desk' || p === 'enter' ? { page: p } : { page: 'home' }
}
export interface Draft { side: Side; type: 'LIMIT' | 'MARKET'; price: string; quantity: string }
interface S {
  place: Place; views: Record<string, View>; lines: Record<string, number[]>; instruments: Record<string, Instrument>
  live: boolean; loaded: boolean; down: string | null
  who: { name: string; admin: boolean } | null; wallet: Wallet | null; open: Mine[]
  draft: Draft
  /** Price level under the pointer, shared by the scene and the table. */
  hover: string | null
  reduced: boolean; webgl: boolean; tier: 'high' | 'low'
  set: (p: Partial<S>) => void
}
export const useStore = create<S>((set) => ({
  place: read(location.pathname), views: {}, lines: {}, instruments: {}, live: false, loaded: false, down: null, who: session.who(), wallet: null, open: [],
  draft: { side: 'BUY', type: 'LIMIT', price: '', quantity: '10' }, hover: null, reduced: false, webgl: true, tier: 'high', set: (p) => set(p),
}))
export const S = useStore.getState

export function go(path: string, replace = false) {
  if (path !== location.pathname) history[replace ? 'replaceState' : 'pushState'](null, '', path)
  S().set({ place: read(path), hover: null })
}
/** Everything that belongs to the person: read again after each thing they do, and when one of their orders moves. */
export async function refreshMine() {
  if (!session.token) { S().set({ who: null, wallet: null, open: [] }); return }
  try {
    const [wallet, orders] = await Promise.all([call<Wallet>('GET', '/wallet'), call<Page<Mine>>('GET', '/orders?size=100')])
    S().set({ who: session.who(), wallet, open: orders.content.filter((o) => o.status === 'NEW' || o.status === 'PARTIALLY_FILLED') })
  } catch { if (!session.token) S().set({ who: null, wallet: null, open: [] }) }
}
let asked = 0
const mineMoved = (v: View) => {
  const open = S().open.filter((o) => o.instrument === v.symbol)
  if (!open.length) return
  const seen = new Map([...v.bids, ...v.asks].map((o) => [o.id, o.open]))
  if (open.some((o) => seen.get(o.id) !== o.openQty) && Date.now() - asked > 400) { asked = Date.now(); void refreshMine() }
}
export async function load() {
  try {
    const [instruments, summaries, ...views] = await Promise.all([call<Instrument[]>('GET', '/instruments'), call<Summary[]>('GET', '/markets'), ...WORLDS.map((w) => call<View>('GET', `/orderbook/${w.symbol}`))])
    S().set({ instruments: Object.fromEntries(instruments.map((i) => [i.symbol, i])), lines: Object.fromEntries(summaries.map((s) => [s.symbol, s.line])), views: Object.fromEntries(views.map((v) => [v.symbol, v])), loaded: true, down: null })
  } catch (e) { S().set({ down: (e as Error).message }) }
}
export function start(): () => void {
  void load(); void refreshMine()
  const stop = listen((v) => { S().set({ views: { ...S().views, [v.symbol]: v } }); mineMoved(v) }, (live) => { if (live && !S().live && S().loaded) void load(); S().set({ live }) })
  // The house traders only work while somebody watches.
  const watch = () => { if (!document.hidden) void fetch('/api/presence', { method: 'POST' }).catch(() => {}) }
  watch()
  const t = setInterval(watch, 15000), back = () => { watch(); S().set({ place: read(location.pathname) }) }
  addEventListener('popstate', back); document.addEventListener('visibilitychange', watch)
  return () => { stop(); clearInterval(t); removeEventListener('popstate', back); document.removeEventListener('visibilitychange', watch) }
}
/** Orders at one price, in the sequence they are served. Best price first. */
export interface Level { price: number; orders: { id: number; open: number }[]; total: number }
export function levels(orders: { id: number; price: number; open: number }[]): Level[] {
  const out: Level[] = []
  for (const o of orders) { const l = out.at(-1); if (l && l.price === o.price) { l.orders.push(o); l.total += o.open } else out.push({ price: o.price, orders: [o], total: o.open }) }
  return out
}
export const money = (v: number | null | undefined, digits = 2) => (v == null ? 'none yet' : v.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }))
export const euro = (v: number) => `${v < 0 ? '−' : ''}€${money(Math.abs(v))}`
export const change = (v: View | undefined) => (v?.day.last != null && v.day.open ? (v.day.last / v.day.open - 1) * 100 : null)
