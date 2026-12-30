import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { go, S, start, useStore } from './live/store'
import { rig } from './scene/state'
import { Desk } from './ui/Desk'
import { Enter } from './ui/Enter'
import { Home } from './ui/Home'
import { Orders } from './ui/Orders'
import { Ribbon } from './ui/Ribbon'
import { RoomPage } from './ui/RoomPage'
import { Wallet } from './ui/Wallet'
import { Link } from './ui/bits'
import { session } from './live/api'
import { indexOf, paint, WORLDS } from './worlds'

const Stage = lazy(() => import('./scene/Stage'))

/** The picture is an extra: if it fails, everything else keeps working and says so. */
class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  componentDidCatch() { S().set({ webgl: false }) }
  render() { return this.state.broken ? null : this.props.children }
}

function Top() {
  const who = useStore((s) => s.who), page = useStore((s) => s.place.page)
  return (
    <header className={`top ${page}`}>
      <Link to="/" className="mark">Six Rooms</Link>
      <nav aria-label="Main">
        {who && <><Link to="/wallet" current={page === 'wallet'}>Wallet</Link><Link to="/orders" current={page === 'orders'}>Orders</Link></>}
        {who?.admin && <Link to="/desk" current={page === 'desk'}>Desk</Link>}
        {who ? <button className="plain" title={`Signed in as ${who.name}`} onClick={() => { session.set(null); S().set({ who: null, wallet: null, open: [] }); go('/') }}>Sign out</button> : <Link to="/enter" current={page === 'enter'}>Sign in</Link>}
      </nav>
    </header>
  )
}

export default function App() {
  const place = useStore((s) => s.place), webgl = useStore((s) => s.webgl), down = useStore((s) => s.down), live = useStore((s) => s.live), loaded = useStore((s) => s.loaded), stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)'), set = () => S().set({ reduced: m.matches })
    set(); m.addEventListener('change', set)
    const stop = start()
    return () => { stop(); m.removeEventListener('change', set) }
  }, [])
  // The free part of the window belongs to the picture. Pages say which part that is by where they put `.stage-area`.
  useLayoutEffect(() => {
    const measure = () => { const r = stage.current?.getBoundingClientRect(); if (r?.width && r.height) rig.stage = { x: r.x, y: r.y, w: r.width, h: r.height } }
    measure(); const o = new ResizeObserver(measure); o.observe(stage.current!); addEventListener('resize', measure)
    return () => { o.disconnect(); removeEventListener('resize', measure) }
  }, [place])
  useEffect(() => {
    if (place.page === 'room') rig.want = indexOf(place.symbol)
    if (place.page !== 'home') scrollTo(0, 0)
    document.title = place.page === 'room' ? `${WORLDS[indexOf(place.symbol)].name}, Six Rooms` : place.page === 'home' ? 'Six Rooms' : `${place.page[0].toUpperCase()}${place.page.slice(1)}, Six Rooms`
  }, [place])
  // Without the picture nothing drives the colours, so they simply follow the place.
  useEffect(() => { if (webgl) return; const t = setInterval(() => { rig.at = rig.want; paint(rig.at) }, 100); return () => clearInterval(t) }, [webgl])
  return (
    <>
      <div className="behind">{webgl && <Safe><Suspense fallback={null}><Stage /></Suspense></Safe>}</div>
      <Top />
      <div ref={stage} className={`stage-area ${place.page}`} aria-hidden />
      <main className={place.page}>
        {place.page === 'home' && <Home />}
        {place.page === 'room' && <RoomPage key={place.symbol} symbol={place.symbol} />}
        {place.page === 'wallet' && <Wallet />}
        {place.page === 'orders' && <Orders />}
        {place.page === 'desk' && <Desk />}
        {place.page === 'enter' && <Enter />}
      </main>
      <Ribbon />
      <div className="notes" role="status">
        {down && <p>{down} <button onClick={() => location.reload()}>Try again</button></p>}
        {!down && loaded && !live && <p>The live connection dropped. Prices are standing still until it is back.</p>}
        {!webgl && <p>This browser could not draw the rooms. Everything else works.</p>}
      </div>
    </>
  )
}
