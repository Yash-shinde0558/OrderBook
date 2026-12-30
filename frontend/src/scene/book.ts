import * as THREE from 'three'
import type { View } from '../live/api'
import { levels, type Draft } from '../live/store'
import { boxGeometry, contactMaterial, figures, TOKEN, tokenGeometry } from './pieces'
import { TABLE, type Kit } from './rooms'

export const COLUMNS = 9, FIRST = 0.62, PITCH = 0.47
const ROWS = 5, DEPTH = 0.45, TOP = TABLE.top, TOKENS = 1500, BLOCKS = 110, FLYERS = 40, CRUMBS = 180
const columnX = (side: number, level: number) => side * (FIRST + level * PITCH)
const rowZ = (row: number) => -(TABLE.front + 0.34 + row * DEPTH)
const outBounce = (t: number) => { const n = 7.5625, d = 2.75; return t < 1 / d ? n * t * t : t < 2 / d ? n * (t -= 1.5 / d) * t + 0.75 : t < 2.5 / d ? n * (t -= 2.25 / d) * t + 0.9375 : n * (t -= 2.625 / d) * t + 0.984375 }
const clamp = THREE.MathUtils.clamp, near = (a: number, b: number, speed: number, dt: number) => a + (b - a) * (1 - Math.exp(-speed * dt))

interface Piece { id: number; ask: boolean; key: string; x: number; z: number; h: number; tx: number; tz: number; th: number; lift: number; born: number; gone: number; traded: boolean; turn: number; mine: boolean }
interface Flyer { ask: boolean; a: THREE.Vector3; b: THREE.Vector3; t0: number; h: number; spin: number; burst: boolean }
interface Crumb { p: THREE.Vector3; v: THREE.Vector3; t0: number; s: number; r: number }

/** The orders of one instrument, as things on a table. Blocks of the material are for sale, stacks of tokens want to buy. */
export class Book {
  readonly group = new THREE.Group()
  private readonly blocks: THREE.InstancedMesh; private readonly tokens: THREE.InstancedMesh; private readonly contacts: THREE.InstancedMesh
  private readonly pins: THREE.InstancedMesh; private readonly stems: THREE.InstancedMesh; private readonly ghost: THREE.Mesh; private readonly ghostStack: THREE.Mesh
  private readonly ruler: ReturnType<typeof figures>
  private readonly pieces = new Map<string, Piece>(); private flyers: Flyer[] = []; private crumbs: Crumb[] = []
  private lot = 0; private lastTrade = 0; private now = 0; private view: View | null = null
  private columns: { key: string; x: number; price: string; quantity: string }[] = []
  private readonly m = new THREE.Matrix4(); private readonly q = new THREE.Quaternion(); private readonly e = new THREE.Euler(); private readonly p = new THREE.Vector3(); private readonly s = new THREE.Vector3()

  constructor(kit: Kit, picture: THREE.Texture, high: boolean) {
    const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number, cast = true) => { const i = new THREE.InstancedMesh(g, m, n); i.count = 0; i.castShadow = i.receiveShadow = cast; i.frustumCulled = false; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(i); return i }
    this.blocks = many(boxGeometry(), kit.block, BLOCKS + FLYERS + CRUMBS); this.tokens = many(tokenGeometry(high ? 40 : 22), kit.token, TOKENS + FLYERS)
    this.contacts = many(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), contactMaterial(), 100, false); this.contacts.renderOrder = 1
    const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25, envMap: kit.token.envMap })
    this.pins = many(new THREE.SphereGeometry(0.062, 20, 14), white, 40); this.stems = many(new THREE.CylinderGeometry(0.011, 0.011, 0.22, 8), white, 40)
    const ghost = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false })
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1, 0.38), ghost); this.ghostStack = new THREE.Mesh(new THREE.CylinderGeometry(TOKEN.r, TOKEN.r, 1, 32), ghost); this.group.add(this.ghost, this.ghostStack)
    this.ruler = figures(picture, kit.letter, 420); this.ruler.mesh.position.z = -TABLE.front + 0.006; this.ruler.mesh.renderOrder = 2; this.group.add(this.ruler.mesh)
  }
  dispose() { this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() }) }
  height(open: number) { return clamp(0.1 + 0.42 * Math.sqrt(open / this.lot), 0.12, 1.65) }

  update(v: View, mine: Set<number>, reduced: boolean) {
    if (v === this.view) return
    const first = !this.view; this.view = v
    if (!this.lot) { const q = [...v.asks, ...v.bids].map((o) => o.open).sort((a, b) => a - b); this.lot = Math.max(1, q[q.length >> 1] ?? 10) }
    const fresh = first ? [] : v.trades.filter((t) => t.id > this.lastTrade), filled = new Set(fresh.flatMap((t) => [t.buyOrderId, t.sellOrderId]))
    this.lastTrade = Math.max(this.lastTrade, v.trades[0]?.id ?? 0)
    const seen = new Set<string>(); this.columns = []
    for (const ask of [false, true]) {
      const side = ask ? 1 : -1
      levels(ask ? v.asks : v.bids).slice(0, COLUMNS).forEach((l, i) => {
        const key = `${ask ? 'SELL' : 'BUY'}:${l.price}`, x = columnX(side, i)
        this.columns.push({ key, x, price: l.price.toFixed(2), quantity: String(l.total) })
        l.orders.slice(0, ROWS).forEach((o, r) => {
          // What does not fit at the back of the queue is shown as one thing.
          const rest = r === ROWS - 1 && l.orders.length > ROWS, open = rest ? l.orders.slice(ROWS - 1).reduce((a, b) => a + b.open, 0) : o.open, id = rest ? `${key}+` : String(o.id), th = this.height(open)
          seen.add(id)
          const known = this.pieces.get(id)
          if (known && !known.gone) Object.assign(known, { tx: x, tz: rowZ(r), th, key, mine: mine.has(o.id) })
          else this.pieces.set(id, { id: o.id, ask, key, x, z: rowZ(r), h: th, tx: x, tz: rowZ(r), th, lift: 0, born: reduced ? -10 : this.now + (first ? 0.15 + i * 0.07 + r * 0.05 : 0), gone: 0, traded: false, turn: (((o.id * 2654435761) >>> 0) / 4294967296 - 0.5) * 0.09, mine: mine.has(o.id) })
        })
      })
    }
    if (!reduced) for (const t of fresh.slice(0, 4)) this.swap(this.find(t.sellOrderId), this.find(t.buyOrderId), this.height(t.quantity))
    for (const [id, p] of this.pieces) if (!seen.has(id) && !p.gone) { p.gone = this.now || 0.001; p.traded = filled.has(p.id); if (reduced) this.pieces.delete(id) }
  }
  private find(id: number) { return this.pieces.get(String(id)) }
  /** A trade: material goes to the buyer, tokens go to the seller. They pass each other over the gap. */
  private swap(seller: Piece | undefined, buyer: Piece | undefined, h: number) {
    if (this.flyers.length > FLYERS - 6) return
    const from = (p: Piece | undefined, side: number) => new THREE.Vector3(p?.x ?? side * FIRST, TOP + (p ? p.h * 0.7 : 0.25), p?.z ?? rowZ(0)), a = from(seller, 1), b = from(buyer, -1), size = Math.min(0.42, h)
    this.flyers.push({ ask: true, a, b: b.clone().setX(b.x - 0.05), t0: this.now, h: size, spin: (Math.random() - 0.5) * 5, burst: false })
    const n = clamp(Math.round(size / TOKEN.pitch), 2, 5)
    for (let k = 0; k < n; k++) this.flyers.push({ ask: false, a: b.clone().add(new THREE.Vector3(0, k * TOKEN.pitch, 0.05)), b: a.clone().add(new THREE.Vector3(0, k * 0.05, 0.12)), t0: this.now + k * 0.055, h: 0, spin: 4 + Math.random() * 5, burst: true })
  }
  private crumble(at: THREE.Vector3) {
    for (let k = 0; k < 16 && this.crumbs.length < CRUMBS; k++) { const a = Math.random() * 6.283, v = 0.4 + Math.random() * 1.3; this.crumbs.push({ p: at.clone(), v: new THREE.Vector3(Math.cos(a) * v, 0.6 + Math.random() * 2, Math.sin(a) * v * 0.7), t0: this.now, s: 0.018 + Math.random() ** 3 * 0.06, r: Math.random() * 9 }) }
  }
  private put(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) {
    mesh.setMatrixAt(i, this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s.set(sx, sy, sz)))
  }

  tick(step: number, hover: string | null, draft: Draft | null) {
    const dt = Math.min(step, 0.05); this.now += dt
    const t = this.now; let blocks = 0, tokens = 0, contacts = 0, pins = 0
    for (const [id, p] of this.pieces) {
      if (t < p.born) continue
      let y = 0, h: number
      p.x = near(p.x, p.tx, 7, dt); p.z = near(p.z, p.tz, 7, dt); p.lift = near(p.lift, p.key === hover ? 0.09 : 0, 14, dt)
      if (p.gone) {
        const k = (t - p.gone) / (p.traded ? 0.3 : 0.55)
        if (k >= 1) { this.pieces.delete(id); continue }
        if (p.traded) h = p.h * (1 - k); else { h = p.h; y = -(h + 0.02) * k * k }
      } else h = p.h = near(p.h, p.th, 9, dt)
      const age = t - p.born
      if (p.ask) { if (age < 0.6) y += 3.4 * (1 - outBounce(clamp(age / 0.6, 0, 1))); if (blocks < BLOCKS && h > 0.02) this.put(this.blocks, blocks++, p.x, TOP + y + p.lift + h / 2, p.z, 0.38, h, 0.38, 0, p.turn, 0) }
      else {
        const n = Math.max(1, Math.round(h / TOKEN.pitch))
        for (let k = 0; k < n && tokens < TOKENS; k++) {
          const fall = age - k * 0.022
          if (fall < 0) break
          const w = Math.sin((p.id % 97) * 3.1 + k * 12.9898) * 0.009
          this.put(this.tokens, tokens++, p.x + w, TOP + y + p.lift + k * TOKEN.pitch + (fall < 0.45 ? 3.2 * (1 - outBounce(fall / 0.45)) : 0), p.z + w * 0.8, 1, 1, 1)
        }
      }
      if (y > -0.05 && contacts < 100) { const near = clamp(1 - y, 0, 1); this.put(this.contacts, contacts++, p.x, TOP + 0.004 + contacts * 0.00001, p.z, 0.66 * near, 1, 0.66 * near) }
      if (p.mine && !p.gone && pins < 40) { const at = TOP + y + p.lift + h; this.put(this.stems, pins, p.x, at + 0.1, p.z, 1, 1, 1); this.put(this.pins, pins++, p.x, at + 0.24, p.z, 1, 1, 1) }
    }
    this.flyers = this.flyers.filter((f) => {
      const k = (t - f.t0) / 0.72
      if (k < 0) return true
      if (k >= 1) return false
      const e = k * k * (3 - 2 * k), x = THREE.MathUtils.lerp(f.a.x, f.b.x, e), y = THREE.MathUtils.lerp(f.a.y, f.b.y, e) + (f.ask ? 1.25 : 0.75) * 4 * k * (1 - k), z = THREE.MathUtils.lerp(f.a.z, f.b.z, e) + (f.ask ? 0 : 0.35) * 4 * k * (1 - k), s = Math.min(1, (1 - k) * 6, k * 10)
      if (f.ask) { if (!f.burst && k > 0.42) { f.burst = true; this.crumble(new THREE.Vector3(x, y, z)) } this.put(this.blocks, blocks++, x, y, z, 0.34 * s, f.h * s, 0.34 * s, f.spin * k, f.spin * k * 0.7, 0) }
      else this.put(this.tokens, tokens++, x, y, z, s, s, s, f.spin * k, 0, f.spin * k * 0.6)
      return true
    })
    this.crumbs = this.crumbs.filter((c) => {
      const age = t - c.t0
      if (age > 1.1) return false
      c.v.y -= 7 * dt; c.p.addScaledVector(c.v, dt)
      if (c.p.y < TOP + c.s / 2 && Math.abs(c.p.x) < TABLE.half && c.p.z < -TABLE.front && c.p.z > -TABLE.back) { c.p.y = TOP + c.s / 2; c.v.set(c.v.x * 0.5, Math.abs(c.v.y) * 0.3, c.v.z * 0.5) }
      const s = c.s * Math.min(1, (1.1 - age) * 4); this.put(this.blocks, blocks++, c.p.x, c.p.y, c.p.z, s, s, s, c.r + c.v.x, c.r, 0)
      return true
    })
    for (const [m, n] of [[this.blocks, blocks], [this.tokens, tokens], [this.contacts, contacts], [this.pins, pins], [this.stems, pins]] as const) { m.count = n; m.instanceMatrix.needsUpdate = true }
    this.ruler.begin()
    for (const c of this.columns) {
      const on = !hover || hover === c.key ? 1 : 0.42, units = [...c.price].reduce((a, ch) => a + (ch === '.' ? 0.55 : 1), 0), h = Math.min(0.19, 0.42 / (units * 0.52))
      this.ruler.write(c.price, c.x, TOP - 0.17, h, on); this.ruler.write(c.quantity, c.x, TOP - 0.17 - h * 1.25, h * 0.8, on * 0.62)
    }
    this.ruler.end(); this.preview(draft, t)
  }
  /** Where the order being written would go. */
  private preview(d: Draft | null, t: number) {
    this.ghost.visible = this.ghostStack.visible = false
    const quantity = Number(d?.quantity), price = Number(d?.price)
    if (!d || !this.view || !(quantity > 0)) return
    const ask = d.side === 'SELL', side = ask ? 1 : -1, own = levels(ask ? this.view.asks : this.view.bids), better = (a: number, b: number) => (ask ? a < b : a > b), other = (ask ? this.view.bids : this.view.asks)[0]?.price
    const h = this.height(quantity), mesh = ask ? this.ghost : this.ghostStack; let x: number, z = rowZ(0)
    if (d.type === 'MARKET' || !(price > 0) || (other !== undefined && (ask ? price <= other : price >= other))) x = 0
    else {
      const i = own.findIndex((l) => !better(l.price, price)), at = i < 0 ? own.length : i
      if (at >= COLUMNS) return
      if (own[at]?.price === price) { x = columnX(side, at); z = rowZ(Math.min(ROWS, own[at].orders.length)) } else x = at ? columnX(side, at - 0.5) : side * (FIRST - 0.3)
    }
    mesh.visible = true; mesh.scale.y = h; mesh.position.set(x, TOP + h / 2 + 0.12 + Math.sin(t * 2.6) * 0.03, z)
  }
}
