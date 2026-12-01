// Isolates what the game layer costs per frame: node qa/perf-compare.mjs
// Same scene (board + 32 characters), measured with the frame limiter off:
//   A  renderer only (no GameView)           - the Task 004 situation
//   B  renderer + GameView, idle              - Task 005/006 at rest
//   C  renderer + GameView, piece selected + pointer hovering
//   D  renderer + GameView, a capture BATTLE in progress (close camera, flash, fighters animating)
// Each variant runs 3 rounds, interleaved, to average out machine noise.
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'

const server = await createServer({ server: { port: 5194, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
  defaultViewport: { width: 1500, height: 900 },
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5194/qa/blank.html')
await page.addStyleTag({ content: '#host{width:1200px!important;height:855px!important}' })

const results = await page.evaluate(async () => {
  const { SceneRenderer } = await import('/src/renderer/core/SceneRenderer.ts')
  const { GameView } = await import('/src/game/GameView.ts')
  const { GameSession } = await import('/src/game/GameSession.ts')
  const host = document.getElementById('host')
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const run = async (variant) => {
    let last
    const session = new GameSession()
    const ext = variant === 'A' ? undefined : (ctx) => new GameView(ctx, session)
    const r = new SceneRenderer(host, (s) => (last = s), undefined, ext)
    r.init()
    await sleep(1500)
    if (variant === 'C') {
      session.clickSquare('e2')
      const canvas = host.querySelector('canvas')
      const b = canvas.getBoundingClientRect()
      const t0 = performance.now()
      const mover = setInterval(() => canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: b.left + 300 + ((performance.now() - t0) / 3) % 400, clientY: b.top + 400, bubbles: true })), 4)
      await sleep(3000)
      clearInterval(mover)
    } else if (variant === 'D') {
      // Full board (32 characters, like A/B/C): 1.e4 d5 2.exd5, then sample inside the battle.
      const A = window.__asciiChess
      for (const m of [['e2', 'e4'], ['d7', 'd5']]) { session.chess.tryMove({ from: m[0], to: m[1] }); A.view.animations.completeAll() }
      await sleep(500)
      session.chess.tryMove({ from: 'e4', to: 'd5' })
      await sleep(2600) // the latest 0.5 s stats window lies fully inside the 3.1 s battle
    } else {
      await sleep(3000)
    }
    const out = { fps: last.fps, cpuMs: last.renderMs, gpuMs: last.gpuMs }
    r.dispose()
    return out
  }
  const rounds = { A: [], B: [], C: [], D: [] }
  for (let i = 0; i < 3; i++) for (const v of ['A', 'B', 'C', 'D']) rounds[v].push(await run(v))
  return rounds
})
const avg = (xs, k) => +(xs.reduce((a, x) => a + x[k], 0) / xs.length).toFixed(2)
for (const [v, rs] of Object.entries(results)) {
  console.log(v, JSON.stringify({ fps: avg(rs, 'fps'), cpuMs: avg(rs, 'cpuMs'), gpuMs: avg(rs, 'gpuMs'), rounds: rs.map((r) => `${r.fps.toFixed(0)}fps/${r.cpuMs.toFixed(1)}ms`) }))
}
await browser.close()
await server.close()
