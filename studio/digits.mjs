/** Draws the numerals that are painted along the front of the tables: 0123456789. in eleven equal cells. Run here with the font as argument. */
import sharp from 'sharp'
import { readFileSync } from 'node:fs'
const { chromium } = await import(process.env.PW + '/index.mjs')
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1408, height: 160 } })
await p.setContent(`<style>@font-face{font-family:d;src:url(data:font/ttf;base64,${readFileSync(process.argv[2]).toString('base64')})}body{margin:0;background:#000;color:#fff;font:160px/160px d;display:grid;grid-template-columns:repeat(11,128px);text-align:center}</style>${[...'0123456789.'].map((c) => `<span>${c}</span>`).join('')}`)
await p.evaluate(() => document.fonts.ready); const png = await p.screenshot(); await b.close()
await sharp(png).greyscale().webp({ quality: 90 }).toFile('../frontend/public/rooms/digits.webp')
