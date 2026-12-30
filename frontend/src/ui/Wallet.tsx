import { euro, money, useStore } from '../live/store'
import { WORLDS } from '../worlds'
import { Link } from './bits'

export function Wallet() {
  const { who, wallet, views, instruments } = useStore()
  if (!who) return <section className="page"><h1>Wallet</h1><p>Come in to get €50,000 of play money and some of each material.</p><Link to="/enter" className="button">Come in</Link></section>
  if (!wallet) return <section className="page"><h1>Wallet</h1></section>
  const of = (a: string) => wallet.balances.find((b) => b.asset === a) ?? { available: 0, reserved: 0 }, price = (s: string) => views[s]?.day.last ?? instruments[s]?.referencePrice ?? 0
  const cash = of('CASH'), rows = WORLDS.map((w) => { const b = of(w.symbol), all = b.available + b.reserved; return { w, b, all, worth: all * price(w.symbol) } }), total = cash.available + cash.reserved + rows.reduce((a, r) => a + r.worth, 0), gain = total - wallet.openingValue
  return (
    <section className="wallet-page">
      <div className="holdings">
        {rows.map(({ w, b, all, worth }) => (
          <Link key={w.symbol} to={`/${w.symbol.toLowerCase()}`} className="holding"><h2>{w.name}</h2><p className="amount">{all.toLocaleString('en-GB')}</p><p>{all === 1 ? w.unit : w.units}, worth {euro(worth)}</p><p className="soft">{b.reserved ? `${b.reserved.toLocaleString('en-GB')} set aside for orders` : 'All of it is free'}</p></Link>
        ))}
      </div>
      <div className="sums">
        <div><h1>{euro(total)}</h1><p>Everything you have, at the last prices. {Math.abs(gain) < 0.005 ? 'That is what you started with.' : `That is ${euro(Math.abs(gain))} ${gain > 0 ? 'more' : 'less'} than you started with.`}</p></div>
        <div><p className="amount">{euro(cash.available)}</p><p>Money you can spend{cash.reserved ? `. Another ${euro(cash.reserved)} is set aside for the orders that want to buy.` : '.'}</p></div>
        <div className="shares" role="img" aria-label={`Shares: money ${Math.round(((cash.available + cash.reserved) / total) * 100)}%, ${rows.map((r) => `${r.w.name.toLowerCase()} ${Math.round((r.worth / total) * 100)}%`).join(', ')}`}>
          <span className="cash" style={{ flexGrow: cash.available + cash.reserved }}>Money</span>{rows.map((r) => <span key={r.w.symbol} title={`${r.w.name}: ${money(r.worth)}`} style={{ flexGrow: r.worth, background: r.w.wall, color: r.w.ink }} />)}
        </div>
      </div>
    </section>
  )
}
