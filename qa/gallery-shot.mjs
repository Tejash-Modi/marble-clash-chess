// node qa/gallery-shot.mjs <out.png> [query string, e.g. "flip=1&only=knight"]
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'

const [out, query = ''] = process.argv.slice(2)
const server = await createServer({ server: { port: 5196, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--ignore-gpu-blocklist'],
  defaultViewport: { width: 1600, height: 800 },
})
const page = await browser.newPage()
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('[console]', m.text().slice(0, 300)))
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto(`http://localhost:5196/qa/gallery.html?${query}`)
await page.waitForFunction('window.__done === true', { timeout: 20000 })
await page.screenshot({ path: out })
const report = await page.evaluate(() => window.__report)
if (process.env.REPORT) console.log(JSON.stringify(report.filter((r) => r.side === 'white').map((r) => ({ type: r.type, tris: r.triangles, meshes: r.meshes, h: +r.height.toFixed(2), radius: +r.footprintRadius.toFixed(3) }))))
if (process.env.OFFENDERS) { const o = await page.evaluate(() => window.__offenders); for (const k of Object.keys(o).filter((k) => k.startsWith('white'))) console.log(k, JSON.stringify(o[k].filter((x) => x[1] > 0.45))) }
await browser.close()
await server.close()
