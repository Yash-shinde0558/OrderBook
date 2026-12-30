import { useState } from 'react'
import { call, type Event, type Mine, type Page } from '../live/api'
import { money, useStore } from '../live/store'
import { indexOf, WORLDS } from '../worlds'
import { Link, useLoad, when } from './bits'
import { OpenOrder } from './RoomPage'
import { many } from './Ticket'

const state = (o: Mine) => {
  const rest = o.originalQty - o.filledQty
  if (o.status === 'FILLED') return 'Done'
  if (o.status === 'NEW') return 'Waiting'
  if (o.status === 'PARTIALLY_FILLED') return `${o.filledQty} done, ${o.openQty} waiting`
  const why = o.cancelReason === 'NO_LIQUIDITY' ? 'nobody was there' : o.cancelReason === 'SELF_TRADE' ? 'it met your own order' : 'by you'
  return o.filledQty ? `${o.filledQty} done, ${rest} cancelled, ${why}` : `Cancelled, ${why}`
}
function Story({ o }: { o: Mine }) {
  const { data, error } = useLoad(() => call<Event[]>('GET', `/orders/${o.id}/events`), [o.id, o.updatedAt])
  if (error) return <p className="problem">{error}</p>
  return <ol className="story">{data?.map((e, i) => <li key={i}><time dateTime={e.createdAt}>{when(e.createdAt)}</time><span>{e.message}</span></li>)}</ol>
}
export function Orders() {
  const who = useStore((s) => s.who), open = useStore((s) => s.open), [room, setRoom] = useState(''), [status, setStatus] = useState(''), [page, setPage] = useState(0), [told, tell] = useState<number | null>(null)
  const { data, error } = useLoad(() => (who ? call<Page<Mine>>('GET', `/orders?page=${page}&size=12${room && `&instrument=${room}`}${status && `&status=${status}`}`) : Promise.resolve({ content: [], page: 0, size: 0, totalElements: 0, totalPages: 0 })), [who?.name, room, status, page, open])
  if (!who) return <section className="page"><h1>Orders</h1><p>Your orders are listed here once you have placed one.</p><Link to="/enter" className="button">Come in</Link></section>
  return (
    <section className="page">
      <h1>Orders</h1>
      {open.length > 0 && <><h2>On the tables now</h2><ul className="plainlist cards">{open.map((o) => <OpenOrder key={o.id} o={o} w={WORLDS[indexOf(o.instrument)]} name />)}</ul></>}
      <div className="filters"><h2>All of them</h2>
        <label>Room<select value={room} onChange={(e) => { setRoom(e.target.value); setPage(0) }}><option value="">Every room</option>{WORLDS.map((w) => <option key={w.symbol} value={w.symbol}>{w.name}</option>)}</select></label>
        <label>State<select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}><option value="">Any</option><option value="NEW">Waiting</option><option value="PARTIALLY_FILLED">Partly done</option><option value="FILLED">Done</option><option value="CANCELLED">Cancelled</option></select></label>
      </div>
      {error && <p className="problem" role="alert">{error}</p>}
      {data && !data.content.length && <p>{room || status ? 'Nothing matches. Try another room or state.' : 'You have not placed an order yet. Go into a room to place the first one.'}</p>}
      {!!data?.content.length && (
        <table className="list"><thead><tr><th>When</th><th>What</th><th className="n">Price</th><th>What became of it</th><th><span className="hidden">More</span></th></tr></thead>
          {data.content.map((o) => { const w = WORLDS[indexOf(o.instrument)]; return (
            <tbody key={o.id}><tr>
              <td data-label="When">{when(o.createdAt)}</td><td data-label="What"><i className="chip" style={{ background: w.wall }} />{o.side === 'BUY' ? 'Buy' : 'Sell'} {many(o.originalQty, w)} of {w.name.toLowerCase()}</td><td data-label="Price" className="n">{o.orderType === 'MARKET' ? 'best at the time' : money(o.limitPrice)}</td><td data-label="Became">{state(o)}</td>
              <td><button className="plain" aria-expanded={told === o.id} onClick={() => tell(told === o.id ? null : o.id)}>{told === o.id ? 'Less' : 'Its story'}</button></td>
            </tr>{told === o.id && <tr className="more"><td colSpan={5}><Story o={o} /></td></tr>}</tbody>) })}
        </table>
      )}
      {data && data.totalPages > 1 && <nav className="pages" aria-label="Pages"><button disabled={!page} onClick={() => setPage(page - 1)}>Newer</button><span>Page {page + 1} of {data.totalPages}</span><button disabled={page + 1 >= data.totalPages} onClick={() => setPage(page + 1)}>Older</button></nav>}
    </section>
  )
}
