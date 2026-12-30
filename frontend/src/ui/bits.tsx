import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { go } from '../live/store'

export function Link({ to, className, current, children }: { to: string; className?: string; current?: boolean; children: ReactNode }) {
  const click = (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(to) }
  return <a href={to} className={className} aria-current={current ? 'page' : undefined} onClick={click}>{children}</a>
}
/** Loads something and keeps what it had while loading again. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null; again: () => void } {
  const [s, set] = useState<{ data: T | null; error: string | null }>({ data: null, error: null }), [n, again] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { let on = true; load().then((data) => on && set({ data, error: null }), (e: Error) => on && set((o) => ({ ...o, error: e.message }))); return () => { on = false } }, [...deps, n])
  return { ...s, again: () => again((x) => x + 1) }
}
export const when = (iso: string) => { const d = new Date(iso), today = d.toDateString() === new Date().toDateString(); return d.toLocaleString('en-GB', today ? { hour: '2-digit', minute: '2-digit', second: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }
export function Change({ value }: { value: number | null }) {
  if (value === null) return null
  return <span className="change"><span aria-hidden>{value > 0.004 ? '▲' : value < -0.004 ? '▼' : '='}</span> {Math.abs(value).toFixed(2)}%<span className="hidden">{value > 0.004 ? ' up today' : value < -0.004 ? ' down today' : ' unchanged today'}</span></span>
}
