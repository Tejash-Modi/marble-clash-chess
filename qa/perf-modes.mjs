// Cost of the three animation modes: node qa/perf-modes.mjs
//
// Frame limiter OFF, one browser, same scene (the full 32-character board), measured per mode:
//   idle   no animation running (the baseline)
//   off    a capture resolved immediately, then the same idle period
//   reduced / full   MID-battle windows (camera close, flash, fighters animating)
// plus the cost of the animation layer itself (AnimationManager.update, measured in-page with
// performance.now around the real call, per frame) and the work done by a capture in each mode.
// Rounds are interleaved to average out machine noise (this machine is shared with other apps).
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'

const server = await createServer({ server: { port: 5183, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
  defaultViewport: { width: 1500, height: 900 },
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5183/qa/blank.html')
await page.addStyleTag({ content: '#host{width:1200px!important;height:855px!important}' })

const results = await page.evaluate(async () => {
  const { SceneRenderer } = await import('/src/renderer/core/SceneRenderer.ts')
  const { GameView } = await import('/src/game/GameView.ts')
  const { GameSession } = await import('/src/game/GameSession.ts')
  const { AnimationPreference } = await import('/src/game/AnimationPreference.ts')
  const host = document.getElementById('host')
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const memoryStore = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) } }

  const run = async (variant) => {
    let last
    const session = new GameSession(undefined, new AnimationPreference(memoryStore()))
    const r = new SceneRenderer(host, (s) => (last = s), undefined, (ctx) => new GameView(ctx, session))
    r.init()
    await sleep(1500)
    const A = window.__asciiChess
    const view = A.view
    // time the animation layer per frame
    let updateMs = 0
    let updateCalls = 0
    let busyCalls = 0
    const orig = view.animations.update.bind(view.animations)
    view.animations.update = (dt) => {
      const t0 = performance.now()
      orig(dt)
      updateMs += performance.now() - t0
      updateCalls++
      if (view.animations.busy) busyCalls++
    }
    const mode = variant === 'idle' ? 'off' : variant
    session.setAnimationMode(mode)
    for (const m of [['e2', 'e4'], ['d7', 'd5']]) { session.chess.tryMove({ from: m[0], to: m[1] }); view.animations.completeAll() }
    await sleep(500)
    updateMs = 0; updateCalls = 0; busyCalls = 0
    const battlesBefore = view.battle.battlesStarted
    const t0 = performance.now()
    session.chess.tryMove({ from: 'e4', to: 'd5' }) // the capture
    if (variant === 'full') { await sleep(2600) } // the latest 0.5 s stats window lies inside the 3.1 s battle
    else if (variant === 'reduced') { await sleep(950) } // the latest 0.5 s stats window then lies inside the ~1.15 s battle
    else await sleep(2600)
    const out = {
      fps: last.fps, cpuMs: last.renderMs, gpuMs: last.gpuMs, calls: last.drawCalls, tris: last.triangles, geoms: A.renderer.info.memory.geometries, texs: A.renderer.info.memory.textures,
      updateUsPerFrame: updateCalls ? (updateMs / updateCalls) * 1000 : 0,
      busyFrames: busyCalls,
      battles: view.battle.battlesStarted - battlesBefore,
      busyAtSample: view.animations.busy,
      captureMs: performance.now() - t0,
    }
    r.dispose()
    return out
  }
  const rounds = { idle: [], off: [], reduced: [], full: [] }
  for (let i = 0; i < 3; i++) for (const v of ['idle', 'off', 'reduced', 'full']) rounds[v].push(await run(v))
  return rounds
})
const avg = (xs, k) => +(xs.reduce((a, x) => a + x[k], 0) / xs.length).toFixed(3)
for (const [v, rs] of Object.entries(results)) {
  console.log(
    v.padEnd(8),
    JSON.stringify({
      fps: avg(rs, 'fps'), cpuMs: avg(rs, 'cpuMs'), gpuMs: avg(rs, 'gpuMs'), calls: avg(rs, 'calls'), tris: avg(rs, 'tris'), geoms: avg(rs, 'geoms'), texs: avg(rs, 'texs'),
      animUpdateUsPerFrame: avg(rs, 'updateUsPerFrame'), animatedFrames: avg(rs, 'busyFrames'), battles: avg(rs, 'battles'),
      rounds: rs.map((r) => `${r.fps.toFixed(0)}fps/${r.cpuMs.toFixed(1)}ms`),
    }),
  )
}
await browser.close()
await server.close()
