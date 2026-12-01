// Cost of the two visual modes: node qa/perf-visual.mjs
// Frame limiter OFF, same machine, real renderer + GameView on the blank host. Per mode: idle (start position),
// mid-battle (Full), draw calls / triangles / geometries / textures, and the cost of switching modes.
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'

const server = await createServer({ server: { port: 5184, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new', args: ['--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: 1500, height: 900 },
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5184/qa/blank.html')
await page.addStyleTag({ content: '#host{width:1200px!important;height:855px!important}' })
const results = await page.evaluate(async () => {
  const { SceneRenderer } = await import('/src/renderer/core/SceneRenderer.ts')
  const { GameView } = await import('/src/game/GameView.ts')
  const { GameSession } = await import('/src/game/GameSession.ts')
  const { AnimationPreference } = await import('/src/game/AnimationPreference.ts')
  const host = document.getElementById('host')
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) } }
  const run = async (visual) => {
    let last
    const session = new GameSession(undefined, new AnimationPreference(mem()))
    const t0 = performance.now()
    const r = new SceneRenderer(host, (s) => (last = s), undefined, (ctx) => new GameView(ctx, session), visual)
    r.init()
    await sleep(2200)
    const buildMs = performance.now() - t0
    const A = window.__asciiChess
    const info = () => ({ geoms: A.renderer.info.memory.geometries, texs: A.renderer.info.memory.textures })
    const idle = { fps: last.fps, cpu: last.renderMs, gpu: last.gpuMs, calls: last.drawCalls, tris: last.triangles, quality: last.quality, ...info() }
    session.setAnimationMode('full')
    session.chess.load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
    A.view.animations.completeAll()
    await sleep(400)
    session.chess.tryMove({ from: 'e4', to: 'd5' })
    await sleep(2300)
    const battle = { fps: last.fps, cpu: last.renderMs, gpu: last.gpuMs, calls: last.drawCalls, tris: last.triangles }
    A.view.animations.completeAll()
    r.dispose()
    session.dispose()
    return { visual, buildMs: Math.round(buildMs), idle, battle }
  }
  const rounds = []
  for (let i = 0; i < 3; i++) for (const v of ['classic', 'premium']) rounds.push(await run(v))
  // cost of a live switch
  const session = new GameSession(undefined, new AnimationPreference(mem()))
  const r = new SceneRenderer(host, () => {}, undefined, (ctx) => new GameView(ctx, session), 'classic')
  r.init()
  await sleep(1500)
  const A = window.__asciiChess
  const switches = []
  for (let i = 0; i < 6; i++) {
    const t = performance.now()
    r.setVisualMode(i % 2 ? 'classic' : 'premium')
    const sync = performance.now() - t
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
    switches.push({ to: i % 2 ? 'classic' : 'premium', syncMs: +sync.toFixed(1), firstFramesMs: +(performance.now() - t).toFixed(1) })
  }
  const geomAfter = A.renderer.info.memory.geometries
  r.dispose(); session.dispose()
  return { rounds, switches, geomAfter }
})
const avg = (rs, path) => +(rs.reduce((a, r) => a + path(r), 0) / rs.length).toFixed(2)
for (const v of ['classic', 'premium']) {
  const rs = results.rounds.filter((r) => r.visual === v)
  console.log(v.padEnd(8), JSON.stringify({
    buildMs: avg(rs, (r) => r.buildMs),
    idle: { fps: avg(rs, (r) => r.idle.fps), cpuMs: avg(rs, (r) => r.idle.cpu), gpuMs: avg(rs, (r) => r.idle.gpu), calls: avg(rs, (r) => r.idle.calls), tris: avg(rs, (r) => r.idle.tris), geoms: rs[0].idle.geoms, texs: rs[0].idle.texs },
    battle: { fps: avg(rs, (r) => r.battle.fps), cpuMs: avg(rs, (r) => r.battle.cpu), gpuMs: avg(rs, (r) => r.battle.gpu), calls: avg(rs, (r) => r.battle.calls), tris: avg(rs, (r) => r.battle.tris) },
    quality: [...new Set(rs.map((r) => r.idle.quality))].join(),
    perRoundIdleFps: rs.map((r) => Math.round(r.idle.fps)),
  }))
}
console.log('switches', JSON.stringify(results.switches), 'geometries after', results.geomAfter)
await browser.close()
await server.close()
