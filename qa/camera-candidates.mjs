// Compares gameplay camera compositions: node qa/camera-candidates.mjs [outDir]
// For each candidate: screenshot + how much of every pawn is visible, how much of the viewport the board fills.
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import fs from 'node:fs'

const out = process.argv[2] ?? path.join(process.cwd(), 'qa', 'screenshots')
fs.mkdirSync(out, { recursive: true })
const server = await createServer({ server: { port: 5206, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1500, height: 900 } })
const page = await browser.newPage()
await page.goto('http://localhost:5206/#/play')
await new Promise((r) => setTimeout(r, 3500))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
if (!process.env.KEEPUI) await page.addStyleTag({ content: '.app-header,.app-sidebar{display:none!important}.app-main{grid-template-columns:1fr!important}.viewport{border:0!important}' })
await page.setViewport(process.env.KEEPUI ? { width: 1500, height: 900 } : { width: 1400, height: 800 }); await wait(900)
const CANDIDATES = JSON.parse(process.argv[3] ?? JSON.stringify([
  { name: 'A-current', elevationDeg: 38, fovDeg: 16 },
  { name: 'B-higher', elevationDeg: 44, fovDeg: 22 },
  { name: 'C-high-wide', elevationDeg: 48, fovDeg: 26 },
  { name: 'D-dramatic', elevationDeg: 42, fovDeg: 30 },
]))
for (const c of CANDIDATES) {
  const m = await page.evaluate((c) => {
    const A = window.__asciiChess
    A.cameraManager.configure({ elevationDeg: c.elevationDeg, fovDeg: c.fovDeg, fill: 0.95 })
    A.camera.updateMatrixWorld(true)
    A.view.picker.refresh()
    const THREE_V = A.camera.position.constructor
    const vis = { white: [], black: [] }
    for (const piece of A.pieces.children) {
      if (piece.pieceType !== 'pawn') continue
      let seen = 0
      const heights = [0.25, 0.5, 0.75, 1.0]
      for (const h of heights) {
        const p = new THREE_V(piece.position.x, h, piece.position.z)
        if (A.view.picker.isVisible(p, 0.3)) seen++
      }
      vis[piece.side].push(seen / heights.length)
    }
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
    const corners = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([x, z]) => new THREE_V(x, 0, z).project(A.camera))
    const xs = corners.map((p) => p.x), ys = corners.map((p) => p.y)
    const widthFrac = (Math.max(...xs) - Math.min(...xs)) / 2
    const heightFrac = (Math.max(...ys) - Math.min(...ys)) / 2
    const near = corners[2], far = corners[3]
    const farW = Math.abs(corners[1].x - corners[0].x), nearW = Math.abs(corners[2].x - corners[3].x)
    return { whitePawnVisible: +mean(vis.white).toFixed(2), blackPawnVisible: +mean(vis.black).toFixed(2), boardWidthFrac: +widthFrac.toFixed(2), boardHeightFrac: +heightFrac.toFixed(2), farOverNear: +(farW / nearW).toFixed(2), dist: +A.camera.position.length().toFixed(1), unused: near && far ? 0 : 1 }
  }, c)
  console.log(c.name.padEnd(12), JSON.stringify(m))
  await wait(700)
  await (await page.$('.viewport')).screenshot({ path: path.join(out, `camera-${c.name}.png`) })
}
await browser.close(); await server.close()
