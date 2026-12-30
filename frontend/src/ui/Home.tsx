import { useEffect, useRef, useState } from 'react'
import { change, levels, money, useStore } from '../live/store'
import { rig } from '../scene/state'
import { WORLDS } from '../worlds'
import { Change, Link } from './bits'

/** Scrolling walks along the six rooms. Each room holds still for a moment before the next one comes. */
export const along = (p: number) => { const i = Math.floor(p), t = Math.min(1, Math.max(0, (p - i - 0.22) / 0.56)); return i + t * t * (3 - 2 * t) }
let left = 0 // where the visitor was, so that coming back from a room lands there

export function Home() {
  const [here, setHere] = useState(Math.round(rig.want)), track = useRef<HTMLDivElement>(null), views = useStore((s) => s.views), reduced = useStore((s) => s.reduced)
  useEffect(() => {
    const step = () => (track.current!.offsetHeight - innerHeight) / (WORLDS.length - 1)
    scrollTo({ top: Math.round(rig.want) * step() || left, behavior: 'instant' })
    const move = () => { left = scrollY; const p = Math.min(WORLDS.length - 1, Math.max(0, scrollY / step())); rig.want = along(p); setHere(Math.round(p)) }
    const key = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); scrollTo({ top: Math.min(5, Math.max(0, Math.round(scrollY / step()) + d)) * step(), behavior: reduced ? 'instant' : 'smooth' }) } }
    move(); addEventListener('scroll', move, { passive: true }); addEventListener('resize', move); addEventListener('keydown', key)
    return () => { removeEventListener('scroll', move); removeEventListener('resize', move); removeEventListener('keydown', key) }
  }, [reduced])
  const w = WORLDS[here], v = views[w.symbol], ask = v && levels(v.asks)[0], bid = v && levels(v.bids)[0]
  return (
    <div className="track" ref={track}>
      <section className="caption" aria-live="polite" key={w.symbol}>
        {here === 0 ? <h1>A small exchange for raw materials.</h1> : <h1>{w.name}</h1>}
        {here === 0 && <p>The blocks on the table are for sale. The tokens want to buy. When a price suits both, they change sides.</p>}
        <p className="big"><span>{money(v?.day.last)}</span> <Change value={change(v)} /></p>
        <p>{ask && bid ? <>One {w.unit} costs {money(ask.price)} now. If you sell one, you get {money(bid.price)}.</> : 'The market is opening.'}</p>
        <Link to={`/${w.symbol.toLowerCase()}`} className="button">Trade {w.name.toLowerCase()}</Link>
      </section>
    </div>
  )
}
