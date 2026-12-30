/** Checks the running system from the outside: nginx, gateway, services, Kafka, WebSocket. node tools/e2e.mjs [baseUrl]
 *  Uses new traders and prices far from the market, and cancels what it leaves open. */
import { existsSync, readFileSync } from 'node:fs'
const base = (process.argv[2] ?? 'http://localhost:8070').replace(/\/$/, '')
let failed = 0
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(info)) }
const call = async (method, path, token, body) => { const r = await fetch(base + path, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }); const t = await r.text(); let j = null; try { j = JSON.parse(t) } catch { /* not JSON */ } return { status: r.status, body: j } }
const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const x = await f(); if (x || Date.now() > end) return x; await new Promise((r) => setTimeout(r, 100)) } }
const tag = Date.now().toString(36), password = `e2e-${crypto.randomUUID()}`
const trader = async (n) => { const username = `e2e_${n}_${tag}`; const r = await call('POST', '/api/auth/register', null, { username, password }); const l = await call('POST', '/api/auth/login', null, { username, password }); return l.body?.accessToken ?? l.body?.token ?? r.body?.token }
const [ann, bob] = await Promise.all([trader('ann'), trader('bob')])
check('two traders register and sign in', ann && bob, { ann: !!ann, bob: !!bob })
const seed = existsSync('.env') && readFileSync('.env', 'utf8').match(/^SEED_PASSWORD=(.+)$/m)?.[1]
if (seed) check('a demo user signs in', (await call('POST', '/api/auth/login', null, { username: 'demo_trader_1', password: seed })).status === 200)
const instruments = (await call('GET', '/api/instruments')).body
check('six instruments are listed', instruments?.length >= 6 && instruments.some((i) => i.symbol === 'CORK'), instruments)
check('the market has opening orders', (await until(async () => (await call('GET', '/api/orderbook/CORK')).body?.bids?.length > 0)) === true)

// Follow one instrument live
const live = [], ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws', ['v12.stomp']), frame = (c, h = {}) => ws.send(`${c}\n${Object.entries(h).map(([k, v]) => `${k}:${v}`).join('\n')}\n\n\0`)
await new Promise((ok, no) => { ws.onerror = () => no(new Error('WebSocket refused')); ws.onopen = () => frame('CONNECT', { 'accept-version': '1.2', host: 'orderbook' }); ws.onmessage = ({ data }) => { if (data.startsWith('CONNECTED')) { frame('SUBSCRIBE', { id: 'm', destination: '/topic/market/SALT' }); setTimeout(ok, 300) } else if (data.startsWith('MESSAGE')) { const j = JSON.parse(data.slice(data.indexOf('\n\n') + 2, data.lastIndexOf('\0'))); live.push(j) } } }).catch((e) => check('the live connection opens', false, e.message))

const order = (token, side, price, quantity, extra = {}) => call('POST', '/api/orders', token, { instrument: 'SALT', side, orderType: 'LIMIT', limitPrice: price, quantity, ...extra })
const ask = (await order(ann, 'SELL', 12.5, 40)).body
const best = (await call('GET', '/api/orderbook/SALT')).body
const bid = (await order(bob, 'BUY', 99, 40, { clientOrderId: `buy-${tag}` })).body
check('a buyer who pays enough is served', bid?.status === 'FILLED', bid)
check('repeating the same order changes nothing', (await order(bob, 'BUY', 99, 40, { clientOrderId: `buy-${tag}` })).body?.id === bid?.id)
check('the trade arrives over the live connection', await until(() => live.some((v) => v.trades.some((t) => t.buyOrderId === bid.id))), { messages: live.length })
check('and in the same message the day and both sides', live.length > 0 && live.every((v) => v.bids && v.asks && v.day), live[0])
check('the public book names nobody', !JSON.stringify([live, best]).toLowerCase().includes('trader'))
const low = (await order(ann, 'BUY', 1, 5)).body
check('the book shows a new order', await until(async () => (await call('GET', '/api/orderbook/SALT')).body.bids.some((o) => o.id === low.id)))
check('only its owner can cancel it', (await call('POST', `/api/orders/${low.id}/cancel`, bob)).status === 404)
const cancel = await call('POST', `/api/orders/${low.id}/cancel`, ann)
check('the owner cancels it', cancel?.body?.status === 'CANCELLED', cancel)
check('and it leaves the book', await until(async () => !(await call('GET', '/api/orderbook/SALT')).body.bids.some((o) => o.id === low.id)))
const offTick = await order(ann, 'BUY', 1.005, 5); check('a price between two steps is explained', offTick.status === 400 && JSON.stringify(offTick.body).includes('steps of 0.01'), offTick)
check('orders need a sign-in', (await order(null, 'BUY', 1, 1)).status === 401)
check('a made-up token is refused', (await order(`${ann.slice(0, -6)}AAAAAA`, 'BUY', 1, 1)).status === 401)
check('admin pages are closed to traders', (await call('GET', '/api/admin/summary', ann)).status === 403)
await call('POST', `/api/orders/${ask.id}/cancel`, ann)

// Money, guests, the chart and the desk
const guest = (await call('POST', '/api/auth/guest')).body?.token, purse = async (t) => (await call('GET', '/api/wallet', t)).body, asset = (w, a) => w.balances.find((b) => b.asset === a)
const start = await purse(guest); check('a guest starts with money and materials', Number(asset(start, 'CASH')?.available) === 50000 && start.balances.length === 7, start)
const waiting = (await call('POST', '/api/orders', guest, { instrument: 'SALT', side: 'BUY', orderType: 'LIMIT', limitPrice: 2, quantity: 100 })).body, held = asset(await purse(guest), 'CASH')
check('a waiting order sets its money aside', Number(held.reserved) === 200 && Number(held.available) === 49800, held)
const tooMuch = await call('POST', '/api/orders', guest, { instrument: 'MARBLE', side: 'BUY', orderType: 'LIMIT', limitPrice: 1, quantity: 60000 }); check('nobody spends more than they have', tooMuch.status === 400, tooMuch)
await call('POST', `/api/orders/${waiting.id}/cancel`, guest); check('and a cancelled order gives it back', Number(asset(await purse(guest), 'CASH').available) === 50000)
check('its story can be read', (await call('GET', `/api/orders/${waiting.id}/events`, guest)).body?.map((e) => e.eventType).join() === 'PLACED,CANCELLED')
const bars = (await call('GET', '/api/bars/SALT?size=10&count=20')).body; check('the chart has bars', bars?.length > 0 && bars.every((b) => b.low <= b.open && b.open <= b.high && b.low <= b.close && b.close <= b.high), bars?.[0])
check('all six markets come at once', (await call('GET', '/api/markets')).body?.length === 6)
if (seed) {
  const admin = (await call('POST', '/api/auth/login', null, { username: 'admin_demo', password: seed })).body?.token, halt = (halted, t = admin) => call('PUT', '/api/admin/instruments/COPPER', t, { halted })
  check('a trader cannot pause a market', (await halt(true, guest)).status === 403)
  await halt(true); const refused = await call('POST', '/api/orders', guest, { instrument: 'COPPER', side: 'BUY', orderType: 'LIMIT', limitPrice: 1, quantity: 1 }); await halt(false)
  check('a paused market takes no orders, and opens again', refused.status >= 400 && refused.status < 500 && (await call('GET', '/api/instruments')).body.find((i) => i.symbol === 'COPPER').halted === false, refused)
}
ws.close(); console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exit(failed ? 1 : 0)
