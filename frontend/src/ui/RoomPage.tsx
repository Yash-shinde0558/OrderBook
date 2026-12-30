import { useEffect, useState } from 'react'
import { call, type Mine, type View } from '../live/api'
import { change, go, levels, money, refreshMine, S, useStore } from '../live/store'
import { indexOf, WORLDS, type World } from '../worlds'
import { Change, when } from './bits'
import { Chart } from './Chart'
import { many, Ticket } from './Ticket'

function BookTable({ view }: { view: View | undefined }) {
  const hover = useStore((s) => s.hover), rows = (side: 'SELL' | 'BUY') => {
    const l = view ? levels(side === 'SELL' ? view.asks : view.bids).slice(0, 7) : [], most = Math.max(1, ...l.map((x) => x.total))
    return l.map((x) => { const k = `${side}:${x.price}`; return (
      <tr key={k} className={hover === k ? 'on' : ''} onPointerEnter={() => S().set({ hover: k })} onPointerLeave={() => S().set({ hover: null })}>
        <td><button onClick={() => S().set({ draft: { ...S().draft, type: 'LIMIT', price: x.price.toFixed(2) } })}>{money(x.price)}<span className="hidden">, use this price</span></button></td><td className="n"><i style={{ width: `${(x.total / most) * 100}%` }} /><span>{x.total}</span></td><td className="n">{x.orders.length}</td>
      </tr>) })
  }
  return (
    <div className="book">
      <table><caption>For sale</caption><thead><tr><th>Price</th><th className="n">Amount</th><th className="n">Orders</th></tr></thead><tbody>{rows('SELL')}</tbody></table>
      <table><caption>Wanted</caption><thead><tr><th>Price</th><th className="n">Amount</th><th className="n">Orders</th></tr></thead><tbody>{rows('BUY')}</tbody></table>
    </div>
  )
}
function TradeList({ view }: { view: View | undefined }) {
  return (
    <table className="tape"><thead><tr><th>Time</th><th className="n">Price</th><th className="n">Amount</th><th>Who moved</th></tr></thead>
      <tbody>{view?.trades.slice(0, 24).map((t) => <tr key={t.id}><td>{when(t.at)}</td><td className="n">{money(t.price)}</td><td className="n">{t.quantity}</td><td>{t.takerSide === 'BUY' ? 'a buyer' : t.takerSide === 'SELL' ? 'a seller' : ''}</td></tr>)}</tbody></table>
  )
}
export function OpenOrder({ o, w, name }: { o: Mine; w: World; name?: boolean }) {
  const [edit, setEdit] = useState(false), [price, setPrice] = useState(String(o.limitPrice)), [quantity, setQuantity] = useState(String(o.originalQty)), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(''); try { await f(); setEdit(false) } catch (e) { setError((e as Error).message) } finally { setBusy(false); void refreshMine() } }
  return (
    <li className="mine">
      <p><b>{o.side === 'BUY' ? 'Buying' : 'Selling'} {many(o.openQty, w)}{name ? ` of ${w.name.toLowerCase()}` : ''} at {money(o.limitPrice)}</b>{o.filledQty > 0 && <span>{o.filledQty} of {o.originalQty} done</span>}</p>
      {edit ? (
        <form onSubmit={(e) => { e.preventDefault(); void run(() => call('PUT', `/orders/${o.id}`, { newLimitPrice: Number(price), newQuantity: Number(quantity) })) }}>
          <label>Total<input inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ''))} /></label><label>Price<input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(',', '.'))} /></label>
          <button disabled={busy}>Save</button><button type="button" onClick={() => setEdit(false)}>Leave it</button>
        </form>
      ) : <div><button disabled={busy} onClick={() => setEdit(true)}>Change</button><button disabled={busy} onClick={() => run(() => call('POST', `/orders/${o.id}/cancel`))}>Cancel</button></div>}
      {error && <p className="problem" role="alert">{error}</p>}
    </li>
  )
}
const TABS = ['Chart', 'Book', 'Trades'] as const
let tab: (typeof TABS)[number] = 'Chart'

export function RoomPage({ symbol }: { symbol: string }) {
  const i = indexOf(symbol), w = WORLDS[i], view = useStore((s) => s.views[symbol]), open = useStore((s) => s.open), mine = open.filter((o) => o.instrument === symbol), [shown, show] = useState(tab), hover = useStore((s) => s.hover)
  useEffect(() => {
    const f = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (e.key === 'Escape') go('/'); else if (d && WORLDS[i + d] && !(e.target as HTMLElement).closest('input, [role=tab]')) go(`/${WORLDS[i + d].symbol.toLowerCase()}`) }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [i])
  const [side, price] = hover?.split(':') ?? [], level = view && hover ? levels(side === 'SELL' ? view.asks : view.bids).find((l) => l.price === Number(price)) : null
  return (
    <>
      <p className="pointed" aria-hidden>{level ? <>{side === 'SELL' ? 'For sale' : 'Wanted'}: {many(level.total, w)} at {money(level.price)}, in {level.orders.length === 1 ? 'one order' : `${level.orders.length} orders`}</> : 'Point at the table to see a price. Click to use it.'}</p>
      <div className="panel">
        <header><h1>{w.name}</h1><p className="last"><span>{money(view?.day.last)}</span><Change value={change(view)} /></p></header>
        <div className="tabs" role="tablist" aria-label="Market">{TABS.map((t) => <button key={t} role="tab" id={`tab-${t}`} aria-controls="market" aria-selected={shown === t} tabIndex={shown === t ? 0 : -1} onClick={() => { tab = t; show(t) }}
          onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { const n = TABS[(TABS.indexOf(t) + d + 3) % 3]; tab = n; show(n); document.getElementById(`tab-${n}`)?.focus() } }}>{t}</button>)}</div>
        <div className="market" id="market" role="tabpanel" aria-labelledby={`tab-${shown}`}>{shown === 'Chart' ? <Chart symbol={symbol} /> : shown === 'Book' ? <BookTable view={view} /> : <TradeList view={view} />}</div>
        <Ticket w={w} view={view} />
        {mine.length > 0 && <section><h2>Your orders here</h2><ul className="plainlist">{mine.map((o) => <OpenOrder key={o.id} o={o} w={w} />)}</ul></section>}
      </div>
    </>
  )
}
