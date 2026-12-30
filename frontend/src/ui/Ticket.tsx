import { useEffect, useRef, useState, type FormEvent } from 'react'
import { call, type Mine, type Page, type Side, type View } from '../live/api'
import { euro, money, refreshMine, S, useStore, type Draft } from '../live/store'
import type { World } from '../worlds'
import { enterAsGuest } from './Enter'
import { estimate } from './estimate'

interface MyTrade { price: number; quantity: number; buyOrderId: number; sellOrderId: number }
export const many = (n: number, w: World) => `${n.toLocaleString('en-GB')} ${n === 1 ? w.unit : w.units}`

/** What became of an order, in a sentence. */
async function outcome(o: Mine, w: World) {
  const did = o.side === 'BUY' ? 'Bought' : 'Sold'
  let s = ''
  if (o.filledQty) {
    const mine = (await call<Page<MyTrade>>('GET', `/trades/mine?instrument=${o.instrument}&size=100`)).content.filter((t) => t.buyOrderId === o.id || t.sellOrderId === o.id), q = mine.reduce((a, t) => a + t.quantity, 0), sum = mine.reduce((a, t) => a + t.quantity * t.price, 0)
    s = `${did} ${many(o.filledQty, w)}${q ? ` at ${money(sum / q)} each` : ''}. `
  }
  if (o.status === 'NEW' || o.status === 'PARTIALLY_FILLED') s += `${many(o.openQty, w)} ${o.openQty === 1 ? 'waits' : 'wait'} on the table with a white pin.`
  if (o.cancelReason === 'NO_LIQUIDITY') s += `Nobody ${o.side === 'BUY' ? 'was selling' : 'was buying'} the other ${o.originalQty - o.filledQty}, so that part was cancelled.`
  if (o.cancelReason === 'SELF_TRADE') s += 'The rest was cancelled, because it would have traded with your own order.'
  return s
}

export function Ticket({ w, view }: { w: World; view: View | undefined }) {
  const { draft, who, wallet, instruments } = useStore(), [busy, setBusy] = useState(false), [note, setNote] = useState<{ ok: boolean; text: string } | null>(null), key = useRef<string | null>(null)
  const halted = instruments[w.symbol]?.halted, tick = instruments[w.symbol]?.tickSize ?? 0.01, set = (p: Partial<Draft>) => { key.current = null; S().set({ draft: { ...S().draft, ...p } }) }
  const best = (side: Side) => (side === 'BUY' ? view?.asks[0]?.price : view?.bids[0]?.price) ?? instruments[w.symbol]?.referencePrice
  // A price from another room means nothing here. While the field is untouched it follows the best price.
  useEffect(() => { S().set({ draft: { ...S().draft, price: '' } }); setNote(null) }, [w.symbol])
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, select')) return; if (e.key === 'b') set({ side: 'BUY', price: '' }); if (e.key === 's') set({ side: 'SELL', price: '' }) }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
  const buy = draft.side === 'BUY', quantity = Math.max(0, Math.floor(Number(draft.quantity) || 0)), shown = draft.price || best(draft.side)?.toFixed(2) || '', price = Number(shown) || 0, e = view && quantity ? estimate(view, draft.side, draft.type, price, quantity) : null
  const free = wallet?.balances.find((b) => b.asset === (buy ? 'CASH' : w.symbol))?.available ?? 0, each = draft.type === 'MARKET' ? (e?.average ?? best('BUY') ?? 0) : price, most = buy ? (each ? Math.floor(free / each) : 0) : Math.floor(free)
  const need = !buy ? quantity : draft.type === 'LIMIT' ? price * quantity : (e?.cost ?? 0), short = !!who && !!wallet && need > free + 1e-9
  const step = (n: number) => set({ price: Math.max(tick, Math.round((price + n * tick) / tick) * tick).toFixed(2) })
  const submit = async (ev: FormEvent) => {
    ev.preventDefault(); setBusy(true); setNote(null)
    // The same key goes with a second try, so a lost answer never places the order twice.
    key.current ??= crypto.randomUUID()
    try {
      const o = await call<Mine>('POST', '/orders', { clientOrderId: key.current, instrument: w.symbol, side: draft.side, orderType: draft.type, limitPrice: draft.type === 'LIMIT' ? price : null, quantity })
      key.current = null; setNote({ ok: true, text: await outcome(o, w) }); void refreshMine()
    } catch (x) { setNote({ ok: false, text: (x as Error).message }) } finally { setBusy(false) }
  }
  if (halted) return <section className="ticket"><h2>Trading is paused</h2><p>The desk has paused {w.name.toLowerCase()} for the moment. Waiting orders keep their place, and you can still cancel yours.</p></section>
  return (
    <form className="ticket" onSubmit={submit}>
      <fieldset className="sides"><legend className="hidden">What do you want to do?</legend>
        {(['BUY', 'SELL'] as const).map((s) => <label key={s} className={draft.side === s ? 'on' : ''}><input type="radio" name="side" checked={draft.side === s} onChange={() => set({ side: s, price: '' })} />{s === 'BUY' ? 'Buy' : 'Sell'}</label>)}
      </fieldset>
      <fieldset className="types"><legend className="hidden">How?</legend>
        <label className={draft.type === 'LIMIT' ? 'on' : ''}><input type="radio" name="type" checked={draft.type === 'LIMIT'} onChange={() => set({ type: 'LIMIT' })} />At my price</label>
        <label className={draft.type === 'MARKET' ? 'on' : ''}><input type="radio" name="type" checked={draft.type === 'MARKET'} onChange={() => set({ type: 'MARKET' })} />Right now</label>
      </fieldset>
      <div className="fields">
        <label className="field">How many {w.units}<input inputMode="numeric" value={draft.quantity} onChange={(x) => set({ quantity: x.target.value.replace(/\D/g, '').slice(0, 7) })} /></label>
        {draft.type === 'LIMIT' && (
          <div className="field"><label htmlFor="price">Price for one, in euros</label>
            <span className="stepper"><button type="button" aria-label="Lower price" onClick={() => step(-1)}>−</button><input id="price" inputMode="decimal" value={shown} onChange={(x) => set({ price: x.target.value.replace(',', '.').replace(/[^\d.]/g, '') })} onKeyDown={(x) => { if (x.key === 'ArrowUp' || x.key === 'ArrowDown') { x.preventDefault(); step(x.key === 'ArrowUp' ? 1 : -1) } }} /><button type="button" aria-label="Higher price" onClick={() => step(1)}>+</button></span>
          </div>
        )}
      </div>
      {who && most > 0 && <div className="parts" role="group" aria-label={`Part of what you can ${buy ? 'buy' : 'sell'}`}>{([['A quarter', 0.25], ['Half', 0.5], ['All I can', 1]] as const).map(([t, f]) => <button type="button" key={t} onClick={() => set({ quantity: String(Math.max(1, Math.floor(most * f))) })}>{t}</button>)}</div>}
      <p className="forecast">
        {e ? <>
          {e.now > 0 && <>{e.waits || e.lost ? many(e.now, w) : 'All of it'} would trade now at about {money(e.average)}. </>}
          {e.waits > 0 && <>{e.now ? `${e.waits.toLocaleString('en-GB')} would wait` : 'It would wait'}{e.ahead ? `, behind ${many(e.ahead, w)}` : ', first in line'}. </>}
          {e.lost > 0 && <>There is nobody for the other {e.lost.toLocaleString('en-GB')} right now, so that part would be cancelled. </>}
          {buy ? `It costs ${draft.type === 'LIMIT' ? 'at most ' : 'about '}${euro(need)}. ` : ''}
          {short && <b>{buy ? `You have ${euro(free)} free, so that is too much.` : `You have ${many(free, w)} free, so that is too many.`}</b>}
        </> : 'Say how many, and you see here what would happen.'}
      </p>
      {who ? <button className="button wide" disabled={busy || short || !quantity || (draft.type === 'LIMIT' && !price)}>{buy ? 'Buy' : 'Sell'} {quantity ? many(quantity, w) : ''}</button>
        : <button type="button" className="button wide" disabled={busy} onClick={() => { setBusy(true); enterAsGuest().catch((x: Error) => setNote({ ok: false, text: x.message })).finally(() => setBusy(false)) }}>Start as a guest to trade</button>}
      {who && wallet && !short && <p className="free">You have {buy ? euro(free) : many(free, w)} free.</p>}
      <div role="status" aria-live="polite">{note && <p className={note.ok ? 'done' : 'problem'}>{note.text}</p>}</div>
    </form>
  )
}
