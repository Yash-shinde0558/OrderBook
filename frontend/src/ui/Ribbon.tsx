import { change, money, S, useStore } from '../live/store'
import { WORLDS } from '../worlds'
import { Change, Link } from './bits'

/** The six markets, always at hand. On the home page it follows the scrolling. */
export function Ribbon() {
  const views = useStore((s) => s.views), place = useStore((s) => s.place), home = place.page === 'home'
  return (
    <nav className="ribbon" aria-label="Rooms">
      {WORLDS.map((w, i) => {
        const v = views[w.symbol], here = place.page === 'room' && place.symbol === w.symbol
        return (
          <Link key={w.symbol} to={`/${w.symbol.toLowerCase()}`} current={here} className="slab">
            <span className="paint" style={{ background: w.wall, color: w.ink }} data-i={i}>
              <b>{w.name}</b>
              <span className="price">{S().loaded ? money(v?.day.last) : ''}</span>
              <Change value={change(v)} />
              {home && <span className="go">Go in</span>}
            </span>
          </Link>
        )
      })}
    </nav>
  )
}
