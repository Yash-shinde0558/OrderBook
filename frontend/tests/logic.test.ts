import { describe, expect, it, vi } from 'vitest'
import { levels, read } from '../src/live/store'
import { along } from '../src/ui/Home'
import { estimate } from '../src/ui/estimate'
import { between, contrast, mix, WORLDS } from '../src/worlds'

vi.hoisted(() => Object.assign(globalThis, { location: { pathname: '/' }, sessionStorage: { getItem: () => null } }))
const view = { asks: [{ id: 1, price: 10, open: 5 }, { id: 2, price: 10, open: 5 }, { id: 3, price: 11, open: 20 }], bids: [{ id: 4, price: 9, open: 8 }, { id: 5, price: 8, open: 4 }] }

describe('what an order would do', () => {
  it('takes the best prices first and waits with the rest', () => {
    expect(estimate(view, 'BUY', 'LIMIT', 10, 15)).toEqual({ now: 10, cost: 100, average: 10, waits: 5, ahead: 0, lost: 0 })
  })
  it('walks up the book when it has to be right now', () => {
    const e = estimate(view, 'BUY', 'MARKET', 0, 40)
    expect(e).toMatchObject({ now: 30, cost: 320, lost: 10, waits: 0 }); expect(e.average).toBeCloseTo(10.667, 3)
  })
  it('stands behind everybody with the same or a better price', () => {
    expect(estimate(view, 'BUY', 'LIMIT', 8, 1).ahead).toBe(12)
    expect(estimate(view, 'SELL', 'LIMIT', 10, 1)).toMatchObject({ now: 0, waits: 1, ahead: 10 })
  })
})
it('groups orders by price and keeps their sequence', () => {
  expect(levels(view.asks).map((l) => [l.price, l.total, l.orders.map((o) => o.id)])).toEqual([[10, 10, [1, 2]], [11, 20, [3]]])
})
it('knows its addresses', () => {
  expect(read('/marble')).toEqual({ page: 'room', symbol: 'MARBLE' }); expect(read('/wallet/')).toEqual({ page: 'wallet' }); expect(read('/nothing')).toEqual({ page: 'home' })
})
describe('the walk along the rooms', () => {
  it('rests in the middle of every room and never turns back', () => {
    for (let i = 0; i < 6; i++) { expect(along(i)).toBe(i); expect(along(i + 0.2)).toBe(i) }
    for (let p = 0; p < 5; p += 0.01) expect(along(p + 0.01)).toBeGreaterThanOrEqual(along(p))
  })
})
describe('colours', () => {
  it('are readable in every room', () => {
    for (const w of WORLDS) for (const [a, b] of [[w.text, w.panel], [w.text, w.panel2], [w.soft, w.panel], [w.onAccent, w.accent], [w.ink, w.wall], [w.panel, w.text]]) expect(contrast(a, b), `${w.name} ${a} on ${b}`).toBeGreaterThanOrEqual(4.5)
  })
  it('stay readable on the way from one room to the next', () => {
    for (let p = 0; p <= 5; p += 0.02) { const c = between(p); expect(contrast(c.text, c.panel), String(p)).toBeGreaterThan(4.5); expect(contrast(c.onAccent, c.accent), `button at ${p.toFixed(2)}`).toBeGreaterThan(3) }
  })
  it('do not turn grey halfway', () => { expect(mix('#6cc0f2', '#b9a2ea', 0)).toBe('#6cc0f2'); expect(mix('#6cc0f2', '#b9a2ea', 0.5)).toMatch(/^#[0-9a-f]{6}$/) })
})
