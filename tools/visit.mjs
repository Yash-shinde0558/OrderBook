/** Does what a visitor does, with mouse and keyboard, in Chrome or in Safari's engine, and tries the unhappy paths too.
 *  PW=path/to/playwright-core AXE=path/to/axe.min.js node tools/visit.mjs chrome|webkit */
import { readFileSync } from 'node:fs'
const { chromium, webkit } = await import(process.env.PW + '/index.mjs'), [, , eng] = process.argv, base = process.env.BASE ?? 'http://localhost:8070'
const b = eng === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), log = []; let bad = 0
const check = (n, ok, i = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(i)?.slice(0, 200)) }
const open = async (o = {}, path = '/') => { const p = await (await b.newContext({ viewport: { width: 1440, height: 860 }, ...o })).newPage(); p.on('pageerror', (e) => log.push(e.message)); await p.goto(base + path); return p }
const p = await open({}, '/cork'); await p.waitForTimeout(3500)
await p.mouse.move(700, 520); await p.waitForTimeout(400); let said = await p.locator('.pointed').innerText(); check('pointing at the table names a price', /bales at \d/.test(said), said)
const wanted = said.match(/at ([\d.]+)/)?.[1]; await p.mouse.click(700, 520); await p.waitForTimeout(200); check('a click takes that price', (await p.locator('#price').inputValue()) === wanted, [wanted, await p.locator('#price').inputValue()])
await p.mouse.move(700, 100); await p.keyboard.press('s'); check('S means sell', await p.locator('input[name=side]').nth(1).isChecked()); await p.keyboard.press('b'); check('B means buy', await p.locator('input[name=side]').nth(0).isChecked())
await p.getByRole('tab', { name: 'Chart' }).focus(); await p.keyboard.press('ArrowRight'); check('arrow keys move between the tabs', (await p.locator('.book tbody tr').count()) > 6); await p.locator('h1').click()
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(200); check('the right arrow goes to the next room', p.url().endsWith('/marble'), p.url()); await p.goBack(); await p.waitForTimeout(200); check('back returns', p.url().endsWith('/cork') && (await p.locator('h1').innerText()) === 'Cork')
await p.keyboard.press('Escape'); await p.waitForTimeout(400); check('escape leaves the room, and home remembers it', new URL(p.url()).pathname === '/' && (await p.locator('h1').innerText()) === 'Cork', await p.locator('h1').innerText())
await p.goto(base + '/salt'); await p.getByRole('button', { name: 'Start as a guest to trade' }).click(); await p.getByText('You have €50,000.00 free').waitFor({ timeout: 5000 })
await p.getByLabel(/^How many/).fill('99999'); check('too much is said before it is sent', await p.locator('.forecast b').isVisible() && await p.locator('.ticket button.wide').isDisabled())
await p.getByLabel(/^How many/).fill('20'); await p.locator('#price').fill('11.00'); await p.locator('.ticket button.wide').click(); await p.getByText('with a white pin').waitFor({ timeout: 5000 }); const mine = p.locator('.mine'); await mine.waitFor({ timeout: 4000 }); check('a waiting order is listed', await mine.count() === 1)
await mine.getByRole('button', { name: 'Change' }).click(); await mine.getByLabel('Price').fill('11.10'); await mine.getByRole('button', { name: 'Save' }).click(); await p.getByText('Buying 20 sacks at 11.10').waitFor({ timeout: 5000 }); check('it can be changed', true)
await mine.getByRole('button', { name: 'Cancel' }).click(); await p.waitForTimeout(700); check('and cancelled', await mine.count() === 0)
const axe = process.env.AXE
if (axe && eng !== 'webkit') for (const path of ['/', '/marble', '/wallet', '/orders']) { await p.goto(base + path); await p.waitForTimeout(1800); await p.evaluate(readFileSync(axe, 'utf8')); const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((x) => [x.id, x.nodes.length, x.nodes[0].html.slice(0, 90)])); check(`no accessibility problems on ${path}`, !v.length, v) }
const q = await open({ reducedMotion: 'reduce' }, '/'); await q.waitForTimeout(2500); check('works with reduced motion', await q.locator('canvas').isVisible()); await q.close()
const c = await b.newContext({ viewport: { width: 1280, height: 800 } }), r = await c.newPage(); await r.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a) } }); await r.goto(base + '/wool'); await r.waitForTimeout(2500)
check('without 3D it says so and still trades', await r.getByText('could not draw the rooms').isVisible() && await r.locator('.ticket').isVisible(), await r.locator('.notes').innerText().catch(() => 'nothing'))
console.log(log.length ? 'page errors: ' + [...new Set(log)].slice(0, 3).join(' | ') : 'no page errors', bad ? `${bad} failed` : 'all passed'); await b.close(); process.exit(bad || log.length ? 1 : 0)
