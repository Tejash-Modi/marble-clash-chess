// Screenshots of the 3D renderer: node qa/shot3d.mjs [outDir]
// Writes the default view plus close-ups (camera moved directly; the gameplay camera is only re-placed on zoom/resize).
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import fs from 'node:fs'

const out = process.argv[2] ?? path.join(process.cwd(), 'qa', 'screenshots')
fs.mkdirSync(out, { recursive: true })
const server = await createServer({ server: { port: 5188, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1500, height: 900 },
})
const page = await browser.newPage()
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[console]', m.text().slice(0, 300)) })
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5188/#/play')
await new Promise((r) => setTimeout(r, 3500))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const shot = async (name) => { await wait(400); await page.screenshot({ path: path.join(out, name + '.png') }); console.log(name) }
const view = (pos, look, fov) => page.evaluate((pos, look, fov) => {
  const c = window.__asciiChess.camera
  c.fov = fov ?? c.fov; c.updateProjectionMatrix()
  c.position.set(...pos); c.lookAt(...look); c.updateMatrixWorld()
}, pos, look, fov)
const only = process.argv[3]
await shot('3d-default')
if (only !== 'default') {
  await view([-3.5, 5.2, 9], [-3.5, 0, 3.5], 30); await shot('3d-black-marble-detail')
  await view([3.5, 5.2, 9], [3.5, 0, 3.5], 30); await shot('3d-ivory-marble-detail')
  await view([-3, 2.2, 11], [-4.4, -0.3, 5.2], 32); await shot('3d-lion-left')
  await view([0, 1.4, 9.4], [0, -0.45, 5.0], 30); await shot('3d-front-centerpiece')
  await view([-9.5, 5.5, 9.5], [-4.6, 0, 4.6], 28); await shot('3d-corner-detail')
  await view([0, 3.2, 8.2], [0, 0.6, 3.6], 36); await shot('3d-character-lineup')
}
await browser.close()
await server.close()
