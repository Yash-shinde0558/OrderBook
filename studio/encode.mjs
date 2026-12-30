/** Turns what studio/rooms.py baked into what the site loads. Run here: node encode.mjs [names] */
import { execFileSync } from 'node:child_process'
import sharp from 'sharp'
import { readdirSync, statSync } from 'node:fs'
const src = '../render/rooms/', out = '../frontend/public/rooms/'
const only = process.argv.slice(2)
for (const f of readdirSync(src)) {
  if (only.length && !only.some((n) => f.includes(n))) continue
  const n = f.replace(/\.\w+$/, '')
  if (f.startsWith('tile-')) { if (n.endsWith('rough') && !n.includes('copper')) continue; await sharp(src + f).resize(512).webp({ quality: n.endsWith('normal') ? 90 : 84, smartSubsample: true }).toFile(`${out}${n}.webp`) }
  else if (f.endsWith('.png')) await sharp(src + f).webp({ quality: 88, effort: 6, smartSubsample: true }).toFile(`${out}${n}.webp`)
  else execFileSync('npx', ['gltf-transform', 'optimize', src + f, out + f, '--compress', 'meshopt', '--flatten', 'false', '--join', 'false', '--simplify', 'false', '--palette', 'false', '--instance', 'false', '--weld', 'true'], { stdio: 'ignore' })
}
const all = readdirSync(out).map((f) => [f, statSync(out + f).size]); console.log(all.length, 'files,', (all.reduce((a, [, s]) => a + s, 0) / 1e6).toFixed(2), 'MB'); console.log(all.sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f, s]) => `${f} ${(s / 1024) | 0}K`).join(', '))
