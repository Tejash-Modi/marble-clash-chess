// Cost of the computer opponent: node qa/ai-perf.mjs
//  1. engine initialisation (cold worker -> ready)
//  2. search time per difficulty over three positions
//  3. rendering + main-thread impact while Stockfish thinks (Expert) vs idle, uncapped frame rate
//  4. worker memory (JS heap via CDP) and leak check across repeated games
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'

const server = await createServer({ server: { port: 5195, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new', args: ['--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: 1500, height: 900 },
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5195/qa/blank.html')
await page.addStyleTag({ content: '#host{width:1200px!important;height:855px!important}' })

const POSITIONS = {
  opening: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  middlegame: 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 0 9',
  endgame: '8/5pk1/6p1/3R4/8/6P1/5PK1/3r4 w - - 0 40',
}

const out = await page.evaluate(async (POSITIONS) => {
  const { StockfishEngine } = await import('/src/engine/ai/StockfishEngine.ts')
  const { createWorkerTransport } = await import('/src/engine/ai/StockfishWorker.ts')
  const { DIFFICULTIES } = await import('/src/engine/ai/AISettings.ts')
  const result = { init: [], search: {}, rendering: {}, mem: {} }

  for (let i = 0; i < 5; i++) {
    const e = new StockfishEngine(() => createWorkerTransport())
    const t = performance.now()
    await e.start()
    result.init.push(+(performance.now() - t).toFixed(1))
    e.dispose()
  }

  const engine = new StockfishEngine(() => createWorkerTransport())
  await engine.start()
  for (const d of DIFFICULTIES) {
    const times = []
    for (const [name, fen] of Object.entries(POSITIONS)) {
      for (let r = 0; r < 3; r++) {
        const t = performance.now()
        await engine.search({ fen, skillLevel: d.skillLevel, depth: d.depth, moveTimeMs: d.moveTimeMs, newGame: r === 0 })
        times.push({ name, ms: performance.now() - t })
      }
    }
    const ms = times.map((x) => x.ms)
    result.search[d.level] = { cap: d.moveTimeMs, depth: d.depth, skill: d.skillLevel, mean: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(0), min: +Math.min(...ms).toFixed(0), max: +Math.max(...ms).toFixed(0) }
  }
  engine.dispose()
  return result
}, POSITIONS)

// ---- rendering impact: real renderer + GameView + Stockfish player, uncapped
const render = await page.evaluate(async () => {
  const { SceneRenderer } = await import('/src/renderer/core/SceneRenderer.ts')
  const { GameView } = await import('/src/game/GameView.ts')
  const { GameSession } = await import('/src/game/GameSession.ts')
  const { AnimationPreference } = await import('/src/game/AnimationPreference.ts')
  const { createStockfishPlayer } = await import('/src/engine/ai/AIPlayer.ts')
  const host = document.getElementById('host')
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const mem = { get: () => ({ getItem: () => null, setItem: () => {} }) }
  let last
  const session = new GameSession(undefined, new AnimationPreference(mem.get()), createStockfishPlayer)
  const r = new SceneRenderer(host, (s) => (last = s), undefined, (ctx) => new GameView(ctx, session))
  r.init()
  await sleep(1800)
  session.setAnimationMode('off')
  const sample = async (ms) => {
    const gaps = []
    let prev = performance.now()
    let on = true
    const loop = (t) => { gaps.push(t - prev); prev = t; if (on) requestAnimationFrame(loop) }
    requestAnimationFrame(loop)
    await sleep(ms)
    on = false
    const g = gaps.slice(3).sort((a, b) => a - b)
    return { fps: last.fps, cpuMs: last.renderMs, gpuMs: last.gpuMs, frames: g.length, p50: +g[Math.floor(g.length / 2)].toFixed(1), p99: +g[Math.floor(g.length * 0.99)].toFixed(1), max: +g[g.length - 1].toFixed(1) }
  }
  const res = {}
  res.idle = await sample(2500)
  session.newGame('vs-computer', { humanColor: 'w', difficulty: 'expert' })
  session.chess.tryMove({ from: 'e2', to: 'e4' })
  await sleep(200) // engine initialising + searching
  const t0 = performance.now()
  let samples = 0
  while (session.getSnapshot().aiStatus !== 'idle' && performance.now() - t0 < 8000) { samples++; await sleep(5) }
  res.thinkingMs = +(performance.now() - t0 + 200).toFixed(0)
  // a long Expert search window: take a continuous sample during consecutive turns
  const turns = []
  for (const [from, to] of [['d2', 'd4'], ['g1', 'f3'], ['b1', 'c3']]) {
    const p = sample(3200)
    session.chess.tryMove({ from, to })
    turns.push(await p)
    while (session.getSnapshot().aiStatus !== 'idle') await sleep(20)
  }
  res.duringSearch = turns
  r.dispose()
  session.dispose()
  return res
})
out.rendering = render

// ---- worker memory + leak check across repeated games (real worker, CDP)
const client = await page.createCDPSession()
await page.evaluate(async () => {
  const { StockfishEngine } = await import('/src/engine/ai/StockfishEngine.ts')
  const { createWorkerTransport } = await import('/src/engine/ai/StockfishWorker.ts')
  window.__engine = new StockfishEngine(() => createWorkerTransport())
  await window.__engine.start()
  await window.__engine.search({ fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', skillLevel: 20, depth: 14, moveTimeMs: 800, newGame: true })
})
const workerMem = async () => {
  const w = page.workers()[0]
  if (!w) return null
  const c = w.client
  const h = await c.send('Runtime.getHeapUsage')
  return { usedMB: +(h.usedSize / 1048576).toFixed(2), totalMB: +(h.totalSize / 1048576).toFixed(2) }
}
const m0 = await workerMem()
const mainHeap = async () => (await client.send('Runtime.getHeapUsage')).usedSize / 1048576
const h0 = await mainHeap()
await page.evaluate(async () => {
  for (let g = 0; g < 25; g++) {
    await window.__engine.search({ fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', skillLevel: 10, depth: 8, moveTimeMs: 150, newGame: true })
    const p = window.__engine.search({ fen: 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 0 9', skillLevel: 10, depth: 8, moveTimeMs: 500 })
    await new Promise((r) => setTimeout(r, 20))
    window.__engine.cancel()
    await p.catch(() => {})
  }
})
const m1 = await workerMem()
const h1 = await mainHeap()
out.mem = { workerJsHeapAfterWarmup: m0, workerJsHeapAfter25GamesWithCancels: m1, mainHeapDeltaMB: +(h1 - h0).toFixed(2), workers: page.workers().length, wasmFileMB: 1.76, hashMB: 16 }
console.log(JSON.stringify(out, null, 1))
await browser.close()
await server.close()
