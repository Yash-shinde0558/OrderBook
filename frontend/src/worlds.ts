/** One room for each material. The colours are the ones painted in studio/rooms.py; `ink` and `panel` are chosen for reading. */
export interface World {
  symbol: string; name: string; unit: string; units: string
  wall: string; sky: string; accent: string; onAccent: string
  /** Text straight on the wall. */
  ink: string
  /** Solid surfaces of the interface, and text on them. */
  panel: string; panel2: string; text: string; soft: string
}
export const WORLDS: readonly World[] = [
  { symbol: 'SALT', name: 'Salt', unit: 'sack', units: 'sacks', wall: '#6cc0f2', sky: '#e3f4ff', accent: '#d93a1c', onAccent: '#ffffff', ink: '#06283f', panel: '#e1f2fd', panel2: '#c4e4f9', text: '#06283f', soft: '#2c566f' },
  { symbol: 'CORK', name: 'Cork', unit: 'bale', units: 'bales', wall: '#b9a2ea', sky: '#efe7ff', accent: '#3b1a86', onAccent: '#ffffff', ink: '#220f4e', panel: '#eee7fd', panel2: '#d9ccf7', text: '#220f4e', soft: '#58437f' },
  { symbol: 'MARBLE', name: 'Marble', unit: 'slab', units: 'slabs', wall: '#7d1f4b', sky: '#f3c3d8', accent: '#dfe35a', onAccent: '#2b0a1b', ink: '#ffe4ef', panel: '#f8dce8', panel2: '#ecbfd2', text: '#3d0a24', soft: '#7a3355' },
  { symbol: 'WOOL', name: 'Wool', unit: 'fleece', units: 'fleeces', wall: '#f58a78', sky: '#ffe4db', accent: '#1c3fae', onAccent: '#ffffff', ink: '#46100a', panel: '#ffe3da', panel2: '#fbc8ba', text: '#46100a', soft: '#83392c' },
  { symbol: 'INDIGO', name: 'Indigo', unit: 'kilo', units: 'kilos', wall: '#ffb300', sky: '#fff1c4', accent: '#2a1bc0', onAccent: '#ffffff', ink: '#382100', panel: '#ffeab4', panel2: '#ffd873', text: '#382100', soft: '#6f4a00' },
  { symbol: 'COPPER', name: 'Copper', unit: 'plate', units: 'plates', wall: '#067a63', sky: '#c5f2e4', accent: '#ffb9c0', onAccent: '#03302a', ink: '#e2fff6', panel: '#cdf0e5', panel2: '#a4ddcc', text: '#03302a', soft: '#1f5e50' },
]
export const indexOf = (symbol: string) => WORLDS.findIndex((w) => w.symbol === symbol.toUpperCase())

const KEYS = ['wall', 'sky', 'accent', 'onAccent', 'ink', 'panel', 'panel2', 'text', 'soft'] as const
type Rgb = [number, number, number]
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), gam = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)
const rgb = (h: string): Rgb => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255)) as Rgb
/** Oklab, so that a blend between two rooms stays colourful instead of turning grey halfway. */
function lab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
function unlab([L, a, b]: Rgb): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
}
export function mix(a: string, b: string, t: number): string {
  if (t <= 0) return a
  if (t >= 1) return b
  const x = lab(rgb(a)), y = lab(rgb(b)), c = unlab(x.map((v, i) => v + (y[i] - v) * t) as Rgb)
  return '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, gam(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('')
}
/** Contrast between two colours, as WCAG defines it. */
export function contrast(a: string, b: string) {
  const l = (h: string) => { const [r, g, bl] = rgb(h); return 0.2126 * r + 0.7152 * g + 0.0722 * bl }, x = l(a), y = l(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
/** Colours of the place between two rooms. The change happens around the dividing wall, not all the way across a room. */
export function between(position: number) {
  const p = Math.min(WORLDS.length - 1, Math.max(0, position)), i = Math.min(WORLDS.length - 2, Math.floor(p)), t = Math.min(1, Math.max(0, (p - i - 0.36) / 0.28))
  const c = Object.fromEntries(KEYS.map((k) => [k, mix(WORLDS[i][k], WORLDS[i + 1][k], t)])) as Record<(typeof KEYS)[number], string>
  // Text on buttons goes from white to dark somewhere. It changes at once, where both can be read equally well.
  c.onAccent = contrast(WORLDS[i].onAccent, c.accent) >= contrast(WORLDS[i + 1].onAccent, c.accent) ? WORLDS[i].onAccent : WORLDS[i + 1].onAccent
  return c
}
let painted = -1
export function paint(position: number) {
  if (Math.abs(position - painted) < 0.002) return
  painted = position
  const c = between(position), s = document.documentElement.style
  for (const k of KEYS) s.setProperty(`--${k}`, c[k])
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', c.wall)
}
