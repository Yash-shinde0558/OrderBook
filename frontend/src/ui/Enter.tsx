import { useState, type FormEvent } from 'react'
import { call, session } from '../live/api'
import { go, refreshMine, S, useStore } from '../live/store'
import { rig } from '../scene/state'
import { WORLDS } from '../worlds'

export async function enterAsGuest() {
  const g = await call<{ token: string }>('POST', '/auth/guest'); session.set(g.token); S().set({ who: session.who() }); await refreshMine()
}
export function Enter() {
  const [make, setMake] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), who = useStore((s) => s.who)
  const inside = () => go(`/${WORLDS[Math.round(rig.want)].symbol.toLowerCase()}`)
  const run = async (f: () => Promise<void>) => { setBusy(true); setError(''); try { await f(); inside() } catch (e) { setError((e as Error).message) } finally { setBusy(false) } }
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const d = new FormData(e.currentTarget), body = { username: String(d.get('username')).trim(), password: String(d.get('password')) }
    void run(async () => {
      if (make) await call('POST', '/auth/register', body)
      const r = await call<{ token: string }>('POST', '/auth/login', body); session.set(r.token); S().set({ who: session.who() }); await refreshMine()
    })
  }
  if (who) return <section className="sheet"><h1>You are in</h1><p>You are signed in as {who.name}.</p><button className="button wide" onClick={inside}>Go to the tables</button></section>
  return (
    <section className="sheet">
      <h1>Come in</h1>
      <p>Everybody starts with €50,000 of play money and some of each material. Nothing here is real money.</p>
      <button className="button wide" disabled={busy} onClick={() => run(enterAsGuest)}>Start as a guest</button>
      <form onSubmit={submit}>
        <h2>{make ? 'Create an account' : 'Sign in'}</h2>
        <label>Name<input name="username" autoComplete="username" required minLength={3} maxLength={60} /></label>
        <label>Password<input name="password" type="password" autoComplete={make ? 'new-password' : 'current-password'} required minLength={8} /></label>
        {error && <p className="problem" role="alert">{error}</p>}
        <div className="row"><button className="button second" disabled={busy}>{make ? 'Create account' : 'Sign in'}</button><button type="button" className="plain" onClick={() => { setMake(!make); setError('') }}>{make ? 'I have an account' : 'I am new here'}</button></div>
      </form>
    </section>
  )
}
