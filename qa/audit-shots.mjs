// Visual audit shots of the Classic scene: node qa/audit-shots.mjs [outDir]
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import fs from 'node:fs'

const out = process.argv[2] ?? path.join(process.cwd(), 'qa', 'screenshots')
fs.mkdirSync(out, { recursive: true })
const server = await createServer({ server: { port: 5205, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1500, height: 900 } })
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5205/#/play')
await new Promise((r) => setTimeout(r, 3500))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await page.addStyleTag({ content: '.app-header,.app-sidebar{display:none!important}.app-main{grid-template-columns:1fr!important}.viewport{border:0!important}' })
await page.setViewport({ width: 1400, height: 800 }); await wait(900)
const shot = async (name) => { await wait(600); await (await page.$('.viewport')).screenshot({ path: path.join(out, name + '.png') }); console.log(name) }
const cam = (pos, look, fov) => page.evaluate((pos, look, fov) => { const c = window.__asciiChess.camera; c.fov = fov; c.position.set(...pos); c.lookAt(...look); c.updateProjectionMatrix(); c.updateMatrixWorld() }, pos, look, fov)
await shot('audit-default')
await cam([0, 2.4, 9.6], [0, 0.9, 3.5], 26); await shot('audit-white-back-rank')
await cam([0, 3.0, -2.2], [0, 0.9, -3.5], 26)
await page.evaluate(() => { const c = window.__asciiChess.camera; c.position.set(0, 2.6, -9.6 + 8); c.lookAt(0, 0.9, -3.5) })
await shot('audit-black-from-front')
await cam([0, 6.5, 12.5], [0, 0.3, 2.5], 26); await shot('audit-pawns')
await browser.close(); await server.close()
