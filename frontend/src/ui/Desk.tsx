import { useState } from 'react'
import { call, type Instrument } from '../live/api'
import { S, useStore } from '../live/store'
import { WORLDS } from '../worlds'
import { Link, useLoad } from './bits'

interface Summary { totalOrders: number; openOrders: number; filledOrders: number; cancelledOrders: number; totalTrades: number; filledRatePercent: number; cancelRatePercent: number; instruments: { instrument: string; orders: number; trades: number; openQuantity: number }[] }
interface Status { [k: string]: { name: string; status: string } | string }

export function Desk() {
  const who = useStore((s) => s.who), instruments = useStore((s) => s.instruments), [error, setError] = useState(''), [busy, setBusy] = useState('')
  const sum = useLoad(() => (who?.admin ? call<Summary>('GET', '/admin/summary') : Promise.resolve(null)), [who?.admin]), sys = useLoad(() => (who?.admin ? call<Status>('GET', '/system/status') : Promise.resolve(null)), [who?.admin])
  if (!who?.admin) return <section className="page"><h1>Desk</h1><p>This part is for the people who run the exchange.</p><Link to="/enter" className="button">Sign in</Link></section>
  const halt = async (symbol: string, halted: boolean) => {
    setBusy(symbol); setError('')
    try { const i = await call<Instrument>('PUT', `/admin/instruments/${symbol}`, { halted }); S().set({ instruments: { ...S().instruments, [symbol]: { ...S().instruments[symbol], ...i } } }) } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const d = sum.data, n = (v: number) => v.toLocaleString('en-GB')
  return (
    <section className="page">
      <h1>Desk</h1>
      {(sum.error ?? sys.error ?? error) && <p className="problem" role="alert">{sum.error ?? sys.error ?? error}</p>}
      {d && <p className="lead">{n(d.totalOrders)} orders and {n(d.totalTrades)} trades are on record. {n(d.openOrders)} orders are waiting now. {Math.round(d.filledRatePercent)}% were filled and {Math.round(d.cancelRatePercent)}% were cancelled. <button className="plain" onClick={sum.again}>Count again</button></p>}
      <table className="list"><thead><tr><th>Room</th><th className="n">Orders</th><th className="n">Trades</th><th className="n">Waiting amount</th><th>Trading</th></tr></thead><tbody>
        {WORLDS.map((w) => { const r = d?.instruments.find((x) => x.instrument === w.symbol), off = instruments[w.symbol]?.halted; return (
          <tr key={w.symbol}><td data-label="Room"><i className="chip" style={{ background: w.wall }} />{w.name}</td><td className="n" data-label="Orders">{n(r?.orders ?? 0)}</td><td className="n" data-label="Trades">{n(r?.trades ?? 0)}</td><td className="n" data-label="Waiting">{n(r?.openQuantity ?? 0)}</td>
            <td data-label="Trading"><span>{off ? 'Paused' : 'Open'}</span> <button className="plain" disabled={busy === w.symbol} onClick={() => halt(w.symbol, !off)}>{off ? 'Open again' : 'Pause'}</button></td></tr>) })}
      </tbody></table>
      {sys.data && <><h2>Services</h2><ul className="plainlist services">{Object.values(sys.data).filter((x) => typeof x === 'object').map((x) => <li key={x.name}><b>{x.name}</b> {x.status === 'UP' ? 'is running' : `reports ${x.status}`}</li>)}</ul></>}
    </section>
  )
}
