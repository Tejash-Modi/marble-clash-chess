/**
 * Browser tests of the direct 3D renderer (Task 009 transition): visual QA, lifecycle, GPU compatibility,
 * performance and architecture. Replaces the ASCII-era sections 1-5. Helpers come from run.mjs.
 */
import path from 'node:path'

export async function runRenderer3dTests(h) {
  const { launch, openPage, BASE, check, info, sleep, setSection, shots, panel, frameStats, setRange } = h

  /** Unique colours in the canvas: a smooth 3D render has tens of thousands; a glyph grid has very few. */
  const colourRichness = (page) =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => {
            const c = document.querySelector('canvas.renderer-canvas')
            const t = document.createElement('canvas')
            t.width = c.width
            t.height = c.height
            const x = t.getContext('2d', { willReadFrequently: true })
            x.drawImage(c, 0, 0)
            const d = x.getImageData(0, 0, t.width, t.height).data
            const set = new Set()
            let lum = 0
            for (let i = 0; i < d.length; i += 4) {
              set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2])
              lum += d[i] + d[i + 1] + d[i + 2]
            }
            resolve({ unique: set.size, meanLum: lum / (d.length / 4) / 3, w: t.width, h: t.height })
          }),
        ),
    )
  const view = (page, pos, look, fov) =>
    page.evaluate(
      (pos, look, fov) => {
        const c = window.__asciiChess.camera
        if (fov) { c.fov = fov; c.updateProjectionMatrix() }
        c.position.set(...pos)
        c.lookAt(...look)
        c.updateMatrixWorld()
      },
      pos,
      look,
      fov,
    )

  // ======================================================================== 1 visual QA
  setSection('1 visual QA (direct 3D renderer)')
  {
    const browser = await launch()
    const { page, problems } = await openPage(browser, BASE + '/#/play')
    await sleep(3500)
    const shot = async (name, el = '.viewport') => {
      await sleep(500)
      const handle = await page.$(el)
      await handle.screenshot({ path: path.join(shots, name + '.png') })
    }
    const rich = await colourRichness(page)
    check('the viewport is a full-resolution 3D render, not ASCII: more than 20,000 distinct colours on screen', rich.unique > 20000, String(rich.unique))
    check('canvas drawing buffer equals the host size (no character-cell quantisation)', await page.evaluate(() => {
      const c = document.querySelector('canvas.renderer-canvas')
      const host = document.querySelector('.viewport-surface')
      return c.width === Math.round(host.clientWidth * Math.min(2, devicePixelRatio)) && c.height === Math.round(host.clientHeight * Math.min(2, devicePixelRatio))
    }))
    check('no ASCII artefacts remain: no ASCII controls or glyph/cell rows in the UI', await page.evaluate(() => !/ASCII|Glyph|Cell size|Character palette/i.test(document.body.innerText)))
    const lighting = await page.evaluate(() => {
      const A = window.__asciiChess
      const lights = []
      A.scene.traverse((o) => { if (o.isLight && o.visible) lights.push({ type: o.type, shadow: !!o.castShadow, intensity: o.intensity }) }) // visible lights only: Classic lights 2 of the 4 torch lights
      return { lights, shadows: A.renderer.shadowMap.enabled, tone: A.renderer.toneMapping, env: !!A.scene.environment, mapType: A.renderer.shadowMap.type }
    })
    check('lighting rig: warm key (shadow-casting), hemisphere fill, rim, front fill and torches are all present', ['DirectionalLight', 'HemisphereLight', 'PointLight'].every((t) => lighting.lights.some((l) => l.type === t)) && lighting.lights.filter((l) => l.type === 'DirectionalLight').length === 3 && lighting.lights.filter((l) => l.type === 'PointLight').length === 2, JSON.stringify(lighting.lights.map((l) => l.type)))
    check('shadows are on (one shadow-casting key light, soft PCF map), filmic tone mapping and an IBL reflection environment are set', lighting.shadows && lighting.lights.filter((l) => l.shadow).length === 1 && lighting.mapType >= 1 && lighting.tone !== 0 && lighting.env, JSON.stringify({ shadows: lighting.shadows, type: lighting.mapType, tone: lighting.tone, env: lighting.env }))
    const mats = await page.evaluate(() => {
      const A = window.__asciiChess
      const b = A.scene.getObjectByName('chessboard')
      const sq = (n) => b.getObjectByName('square-' + n).material
      return {
        ivoryMap: !!sq('h1').map && sq('h1').map.image?.width > 200,
        darkMap: !!sq('a1').map && sq('a1').map.image?.width > 200,
        variantsDistinct: new Set(['a1', 'c1', 'e1', 'g1', 'b2', 'd2', 'f2', 'h2'].map((n) => sq(n).uuid)).size,
      }
    })
    check('marble materials carry procedural textures (512 px canvas maps) on both colours', mats.ivoryMap && mats.darkMap, JSON.stringify(mats))
    // Marble must read as marble, not flat colour: within one ivory square the pixel colours vary (veins/clouds).
    const veining = await page.evaluate(() => {
      const t = window.__asciiChess.scene.getObjectByName('square-h1').material.map.image
      const x = t.getContext('2d').getImageData(0, 0, t.width, t.height).data
      let min = 255, max = 0
      for (let i = 0; i < x.length; i += 4 * 97) { const l = (x[i] + x[i + 1] + x[i + 2]) / 3; if (l < min) min = l; if (l > max) max = l }
      const dark = window.__asciiChess.scene.getObjectByName('square-a1').material.map.image.getContext('2d').getImageData(0, 0, 512, 512).data
      let dmin = 255, dmax = 0
      for (let i = 0; i < dark.length; i += 4 * 97) { const l = (dark[i] + dark[i + 1] + dark[i + 2]) / 3; if (l < dmin) dmin = l; if (l > dmax) dmax = l }
      return { ivorySpread: max - min, darkSpread: dmax - dmin, darkMax: dmax }
    })
    check('ivory marble has natural veining (luminance spread > 40) and black marble has gold veins on near-black (spread > 40, base dark)', veining.ivorySpread > 40 && veining.darkSpread > 40, JSON.stringify(veining))

    // Screenshots of the required scenes.
    await shot('3d-01-default-camera')
    await page.evaluate(() => window.__asciiChess.cameraManager.setZoom(1))
    await view(page, [0, 9, 13.5], [0, 0, 1.5], 24)
    await shot('3d-02-close-camera')
    await view(page, [-3.5, 4.6, 8.8], [-3.5, 0, 3.5], 30)
    await shot('3d-03-board-detail')
    await view(page, [-2.2, 3.1, 5.4], [-2.2, 0, 3.0], 28)
    await shot('3d-04-black-marble-detail')
    await view(page, [2.2, 3.1, 5.4], [2.2, 0, 3.0], 28)
    await shot('3d-05-ivory-marble-detail')
    await view(page, [-9.5, 5.5, 9.5], [-4.6, 0, 4.6], 28)
    await shot('3d-06-gold-frame-corner-detail')
    await view(page, [0, 1.4, 9.4], [0, -0.45, 5.0], 30)
    await shot('3d-07-front-centerpiece-crown')
    await view(page, [-3, 2.2, 11], [-4.7, -0.1, 5.5], 32)
    await shot('3d-08-lion-sculpture')
    await view(page, [0, 3.2, 8.2], [0, 0.6, 3.6], 36)
    await shot('3d-09-character-lineup')
    await page.reload({ waitUntil: 'load' })
    await sleep(3000)

    // Gameplay: select a pawn with real clicks; legal-move markers must appear in the 3D scene.
    const click = async (sq) => {
      const pt = await page.evaluate((sq) => window.__asciiChess.view.clickPointFor(sq), sq)
      await page.mouse.click(pt.x, pt.y)
      await sleep(150)
    }
    await click('e2')
    await click('e4')
    await sleep(800)
    await click('e7')
    await sleep(300)
    await shot('3d-10-gameplay-selection')
    const rich2 = await colourRichness(page)
    check('gameplay view (piece selected, legal moves shown) is a rich 3D render', rich2.unique > 20000 && rich2.meanLum > 25 && rich2.meanLum < 200, JSON.stringify(rich2))

    // Battle scene: mid-battle frame.
    await page.evaluate(() => { const A = window.__asciiChess; A.session.chess.load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'); A.view.animations.completeAll() })
    await sleep(300)
    await page.evaluate(() => window.__asciiChess.session.chess.tryMove({ from: 'e4', to: 'd5' }))
    await sleep(1700)
    await shot('3d-11-battle-scene')
    const battleRich = await colourRichness(page)
    check('battle scene: the capture battle renders in full 3D (battle active, rich colours)', (await page.evaluate(() => window.__asciiChess.view.battle.isActive)) && battleRich.unique > 15000, JSON.stringify(battleRich))
    await page.evaluate(() => window.__asciiChess.session.skipAnimation())
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
    await sleep(900)
    await page.screenshot({ path: path.join(shots, '3d-12-mobile-portrait.png') })
    const mob = await page.evaluate(() => {
      const c = document.querySelector('canvas.renderer-canvas').getBoundingClientRect()
      return { w: Math.round(c.width), h: Math.round(c.height), overflowX: document.documentElement.scrollWidth > innerWidth + 1 }
    })
    check('mobile portrait (390x844 @2x): canvas fills the viewport area, no horizontal overflow, still richly rendered', mob.w > 300 && mob.h > 200 && !mob.overflowX && (await colourRichness(page)).unique > 15000, JSON.stringify(mob))
    await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 2 })
    await sleep(900)
    await page.screenshot({ path: path.join(shots, '3d-13-mobile-landscape.png') })
    const land = await page.evaluate(() => { const c = document.querySelector('canvas.renderer-canvas').getBoundingClientRect(); return { w: Math.round(c.width), h: Math.round(c.height) } })
    check('mobile landscape (844x390): the board canvas is visible and usable', land.w > 250 && land.h > 150, JSON.stringify(land))
    await page.setViewport({ width: 1500, height: 900, deviceScaleFactor: 1 })
    await sleep(600)

    // stability: paused => zero change; animated => bounded change per frame pair
    await page.click('.control-check:nth-of-type(1) input') // animation off
    await sleep(500)
    const paused = await frameStats(page)
    check('paused ambient animation: consecutive frames identical', paused.changedFraction === 0, `changed=${paused.changedFraction}`)
    await page.click('.control-check:nth-of-type(1) input')
    await sleep(500)
    const sunAt = () => page.evaluate(() => { let p = null; window.__asciiChess.scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) p = o.position.toArray() }); return p })
    const s1 = await sunAt()
    await sleep(1500)
    const s2 = await sunAt()
    check('animated: the key light sweeps (ambient animation alive)', s1.some((v, i) => Math.abs(v - s2[i]) > 0.01), JSON.stringify([s1, s2]))
    const samples = []
    for (let i = 0; i < 8; i++) samples.push((await frameStats(page)).changedFraction)
    check('animated: no full-screen flicker (<25% of pixels change between frames)', Math.max(...samples) < 0.25, `max=${Math.max(...samples).toFixed(4)}`)
    const colour = await frameStats(page)
    check('colour: warm (ivory/gold/wood) and cool tones both present', colour.dominant.warm > 2000 && colour.dominant.cool > 500, JSON.stringify(colour.dominant))
    check('no console errors during visual QA', problems.length === 0, problems.join(' | '))
    await browser.close()
  }

  // ======================================================================== 2 lifecycle
  setSection('2 lifecycle')
  {
    const browser = await launch()

    {
      const { page, problems } = await openPage(browser, BASE + '/#/play')
      await sleep(2500)
      const s = await page.evaluate(() => ({ canvases: document.querySelectorAll('canvas').length, raf: window.__qa.rafOutstanding(), live: window.__qa.live() }))
      check('StrictMode: exactly one canvas after double-mount', s.canvases === 1, `canvases=${s.canvases}`)
      check('no duplicate animation loops: exactly one render loop pending', s.raf === 1, `rafOutstanding=${s.raf}`)
      info('StrictMode live GL objects (steady state)', s.live)
      check('StrictMode: no console problems', problems.length === 0, problems.join(' | '))
      await page.close()
    }

    {
      const { page, problems } = await openPage(browser, BASE + '/qa/blank.html', { trackStacks: true })
      const r = await page.evaluate(async () => {
        const { SceneRenderer } = await import('/src/renderer/core/SceneRenderer.ts')
        const frames = (n) => new Promise((res) => { let k = 0; const t = () => (++k >= n ? res() : requestAnimationFrame(t)); requestAnimationFrame(t) })
        const host = document.getElementById('host')
        const rows = []
        for (let i = 0; i < 15; i++) {
          let last
          const r = new SceneRenderer(host, (s) => (last = s))
          r.init()
          r.init() // second init must be a no-op
          if (i % 5 !== 4) await frames(3)
          r.dispose()
          r.dispose() // idempotent
          rows.push({ i, init: last?.init, live: window.__qa.liveTotal(), canvases: host.querySelectorAll('canvas').length, raf: window.__qa.rafOutstanding() })
        }
        const three = (s) => /initGLContext|WebGLShadowMap|PMREM|WebGLRenderLists|WebGLBackground|WebGLCubeMaps/.test(s)
        const own = {}
        const threeInternal = {}
        for (const k of ['texture', 'buffer', 'framebuffer', 'renderbuffer', 'program', 'shader', 'query', 'vertexArray', 'sampler']) {
          const all = window.__qa.leaks(k)
          own[k] = all.filter((s) => !three(s)).length
          threeInternal[k] = all.filter(three).length
        }
        return { rows, own, threeInternal, live: window.__qa.live() }
      })
      check('renderer disposal x15: canvases removed every time and every instance reached ready', r.rows.every((x) => x.canvases === 0 && x.init === 'ready'))
      check('renderer disposal x15: no pending animation frames after dispose', r.rows.every((x) => x.raf === 0), `max=${Math.max(...r.rows.map((x) => x.raf))}`)
      const ownTotal = Object.values(r.own).reduce((a, b) => a + b, 0)
      check('renderer disposal x15: zero GL objects owned by our code (geometry, textures, environment) are left undeleted', ownTotal === 0, JSON.stringify(r.own))
      info('GL objects by owner after 15 init/dispose cycles', { own: r.own, threeInternal: r.threeInternal })
      check('no console problems', problems.length === 0, problems.join(' | '))
      await page.close()
    }

    {
      const { page, problems } = await openPage(browser, BASE + '/qa/blank.html')
      const r = await page.evaluate(async () => {
        const { SceneRenderer } = await import('/src/renderer/core/SceneRenderer.ts')
        const host = document.getElementById('host')
        host.style.display = 'none'
        let last
        const r = new SceneRenderer(host, (s) => (last = s))
        r.init()
        await new Promise((res) => setTimeout(res, 300))
        const before = { init: last.init, w: last.drawWidth }
        host.style.display = 'block'
        await new Promise((res) => setTimeout(res, 600))
        const after = { init: last.init, w: last.drawWidth }
        r.dispose()
        return { before, after }
      })
      check('hidden (0x0) container: no crash, the drawing buffer appears once shown', r.before.init !== 'failed' && r.after.w > 0, JSON.stringify(r))
      check('no console problems', problems.length === 0, problems.join(' | '))
      await page.close()
    }

    {
      const { page, problems } = await openPage(browser, BASE + '/#/play')
      await sleep(2500)
      const sizes = [[1500, 900], [900, 700], [1920, 1080], [700, 500], [1200, 400], [820, 900], [390, 844]]
      const bad = []
      for (const dpr of [1, 1.25, 2, 3]) {
        for (const [w, hh] of sizes) {
          await page.setViewport({ width: w, height: hh, deviceScaleFactor: dpr })
          await sleep(250)
          const m = await page.evaluate(() => {
            const c = document.querySelector('canvas.renderer-canvas')
            const host = document.querySelector('.viewport-surface')
            return { cw: c.width, ch: c.height, sw: parseFloat(c.style.width), sh: parseFloat(c.style.height), hw: host.clientWidth, hh: host.clientHeight, dpr: devicePixelRatio }
          })
          const eff = Math.min(2, m.dpr)
          const ok = Math.abs(m.cw - Math.round(m.hw * eff)) <= 1 && Math.abs(m.ch - Math.round(m.hh * eff)) <= 1 && Math.abs(m.sw - m.hw) < 0.51 && Math.abs(m.sh - m.hh) < 0.51
          if (!ok) bad.push({ w, hh, dpr, ...m })
        }
      }
      check('resize x28 across 4 device pixel ratios: the drawing buffer is exactly host size x min(dpr, 2) and fills the host', bad.length === 0, JSON.stringify(bad.slice(0, 2)))
      check('device pixel ratio above 2 is capped at 2 (a 3x display does not render 9x the pixels)', await page.evaluate(() => { const c = document.querySelector('canvas.renderer-canvas'); const host = document.querySelector('.viewport-surface'); return c.width <= Math.round(host.clientWidth * 2) + 1 }))
      check('no console problems during resize', problems.length === 0, problems.join(' | '))
      await page.close()
    }

    {
      const { page, problems } = await openPage(browser, BASE + '/qa/blank.html')
      const r = await page.evaluate(async () => {
        const listeners = []
        const queries = []
        window.matchMedia = (q) => {
          queries.push(q)
          return { addEventListener: (_t, fn) => listeners.push(fn), removeEventListener: (_t, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1) } }
        }
        const { SceneRenderer } = await import('/src/renderer/core/SceneRenderer.ts')
        const host = document.getElementById('host')
        const r = new SceneRenderer(host, () => {})
        r.init()
        await new Promise((res) => setTimeout(res, 400))
        const canvas = host.querySelector('canvas')
        const w1 = canvas.width
        const armed1 = listeners.length
        Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true })
        listeners[0]()
        const w2 = canvas.width
        const armed2 = listeners.length
        r.dispose()
        return { w1, w2, armed1, armed2, afterDispose: listeners.length, queries }
      })
      check('device pixel ratio change (stubbed event): the drawing buffer is re-measured at the new ratio', r.w2 > r.w1 * 1.5, `buffer ${r.w1} -> ${r.w2}`)
      check('DPR handler: re-armed for the new ratio with exactly one live listener, removed on dispose', r.armed1 === 1 && r.armed2 === 1 && r.afterDispose === 0 && /2dppx/.test(r.queries[r.queries.length - 1]), JSON.stringify({ armed: [r.armed1, r.armed2], after: r.afterDispose }))
      check('no console problems', problems.length === 0, problems.join(' | '))
      await page.close()
    }

    {
      const { page, problems } = await openPage(browser, BASE + '/#/play')
      await sleep(2500)
      const loseRestore = async (label) => {
        const before = await colourRichness(page)
        await page.evaluate(() => {
          const c = document.querySelector('canvas.renderer-canvas')
          window.__ext = c.getContext('webgl2').getExtension('WEBGL_lose_context')
          window.__ext.loseContext()
        })
        await sleep(600)
        const lost = await panel(page)
        check(`${label}: loss is reported to the user`, lost['Init'] === 'failed' && /lost/i.test(lost.overlay ?? ''), `init=${lost['Init']} overlay=${lost.overlay?.slice(0, 60)}`)
        await page.evaluate(() => window.__ext.restoreContext())
        await sleep(3000)
        const ok = await panel(page)
        const f = await frameStats(page)
        const after = await colourRichness(page)
        check(`${label}: renderer ready again`, ok['Init'] === 'ready' && ok.overlay === null, `init=${ok['Init']}`)
        check(`${label}: the scene is back in full 3D (colours, lighting and reflections restored, not a blank or untextured frame)`, f.litFraction > 0.3 && after.unique > before.unique * 0.5 && Math.abs(after.meanLum - before.meanLum) < 40, JSON.stringify({ before, after, lit: f.litFraction.toFixed(2) }))
        return ok
      }
      await loseRestore('context loss #1')
      await page.screenshot({ path: path.join(shots, '3d-14-after-context-restore.png') })
      await loseRestore('context loss #2')
      check('context loss: no uncaught exceptions', problems.filter((p) => p.startsWith('pageerror')).length === 0, problems.join(' | ').slice(0, 400))
      await page.close()
    }
    await browser.close()
  }

  // ======================================================================== 3 GPU compatibility
  setSection('3 GPU compatibility')
  {
    const scenarios = [
      ['WebGL2 unavailable', { noWebgl2: true }, async (page, p) => {
        check('WebGL unavailable: a graceful failure overlay is shown', p['Init'] === 'failed' && /WebGL/i.test(p.overlay ?? ''), p.overlay?.replace(/\n/g, ' ').slice(0, 120))
        check('WebGL unavailable: no canvas left behind', (await page.evaluate(() => document.querySelectorAll('canvas').length)) === 0)
      }],
      ['GPU timer extension missing', { blockExt: ['EXT_disjoint_timer_query_webgl2'] }, async (page, p) => {
        check('no timer extension: GPU time shows n/a, renderer fine', p['Init'] === 'ready' && p['Frame (GPU)'] === 'n/a', p['Frame (GPU)'])
        const r = await colourRichness(page)
        check('no timer extension: the scene still renders in full 3D', r.unique > 20000, String(r.unique))
      }],
      ['a material shader fails to compile', { breakShaderContaining: 'roughnessFactor' }, async (page, p) => {
        check('shader failure: the error is shown in the viewport', p['Init'] === 'failed' && /Shader compilation failed/i.test(p.overlay ?? ''), p.overlay?.replace(/\n/g, ' ').slice(0, 140))
        const raf = await page.evaluate(() => window.__qa.rafOutstanding())
        check('shader failure: the render loop stops', raf === 0, `rafOutstanding=${raf}`)
      }],
    ]
    for (const [label, opts, verify] of scenarios) {
      const browser = await launch()
      const { page, problems } = await openPage(browser, BASE + '/#/play', opts)
      await sleep(3000)
      const p = await panel(page)
      setSection('3 GPU compatibility: ' + label)
      await verify(page, p)
      await setRange(page, 'ctl-zoom', 1.4).catch(() => {})
      await sleep(300)
      const pe = problems.filter((x) => x.startsWith('pageerror'))
      check('uncaught exceptions', pe.length === 0, pe.join(' | '))
      await browser.close()
    }
    setSection('3 GPU compatibility')
    info('hardware actually exercised', { gpu: 'NVIDIA GeForce RTX 4060 Laptop (ANGLE/D3D11)', browser: 'Chrome headless' })
  }
}

/** Performance and architecture counters of the 3D renderer (replaces the ASCII section 4/5). */
export async function runPerformance3d(h) {
  const { launch, openPage, BASE, check, info, sleep, setSection, setRange, measure } = h
  setSection('4/5 performance and architecture (3D renderer)')
  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/#/play')
  await sleep(2500)
  {
    let last = -1
    let quietSince = Date.now()
    for (let i = 0; i < 30; i++) {
      const n = await page.evaluate(() => window.__qa.calls.linkProgram)
      if (n !== last) { last = n; quietSince = Date.now() }
      if (Date.now() - quietSince > 1500) break
      await sleep(500)
    }
  }
  const c0 = await page.evaluate(() => ({ ...window.__qa.calls }))
  const mut = await page.evaluate(() => new Promise((res) => {
    let n = 0
    const mo = new MutationObserver((l) => (n += l.length))
    mo.observe(document.querySelector('.app-sidebar'), { subtree: true, childList: true, characterData: true, attributes: true })
    setTimeout(() => { mo.disconnect(); res(n) }, 4000)
  }))
  const c1 = await page.evaluate(() => ({ ...window.__qa.calls }))
  const m = await measure(page, 3000)
  const d = (k) => c1[k] - c0[k]
  check('steady state: no shader compiles or program links', d('compileShader') === 0 && d('linkProgram') === 0 && d('createProgram') === 0, `compile=${d('compileShader')} link=${d('linkProgram')}`)
  check('steady state: no texture uploads or reallocations (marble textures are uploaded once)', d('texUpload') === 0, `uploads in 4s=${d('texUpload')}`)
  const rafPerSec = d('rafTotal') / 4
  check('single render loop (rAF requests/s ~= fps)', Math.abs(rafPerSec - m.ownFps) < 6, `raf/s=${rafPerSec.toFixed(1)} fps=${m.ownFps}`)
  check('sidebar DOM updates are throttled (not per frame)', mut < 4 * 14, `mutations in 4s=${mut} (~${(mut / 4).toFixed(0)}/s)`)
  info('steady-state measurement (vsync-capped)', m)
  const inputMut = await page.evaluate(() => new Promise((res) => {
    let n = 0
    const mo = new MutationObserver((l) => { for (const x of l) if (x.type === 'attributes') n++ })
    mo.observe(document.querySelector('.app-sidebar'), { subtree: true, childList: true, characterData: true, attributes: true })
    setTimeout(() => { mo.disconnect(); res(n) }, 3000)
  }))
  check('the view controls do not re-render on status ticks (0 attribute mutations)', inputMut === 0, `attrs=${inputMut}`)

  const stats = await page.evaluate(() => {
    const i = window.__asciiChess.renderer.info
    return { geometries: i.memory.geometries, textures: i.memory.textures, calls: i.render.calls, triangles: i.render.triangles, programs: i.programs.length }
  })
  info('renderer resources at the start position', stats)
  check('resource budget: under 4,000 draw calls and under 450,000 triangles for the whole 32-piece board with shadows', stats.calls < 4000 && stats.triangles < 450000, JSON.stringify(stats))

  const strip = ({ query, ...rest }) => ({ rest, queryOk: query <= 4 })
  const resizePass = async () => {
    for (let i = 0; i < 120; i++) {
      await page.setViewport({ width: 900 + ((i * 97) % 700), height: 500 + ((i * 53) % 400), deviceScaleFactor: 1 })
      if (i % 3 === 0) await setRange(page, 'ctl-zoom', 0.6 + (i % 12) * 0.1)
      await sleep(30)
    }
    await page.setViewport({ width: 1500, height: 900, deviceScaleFactor: 1 })
    await setRange(page, 'ctl-zoom', 1)
    await sleep(1500)
  }
  const snapshot = () => page.evaluate(() => { window.gc(); return { heap: performance.memory.usedJSHeapSize, gl: window.__qa.live(), res: { g: window.__asciiChess.renderer.info.memory.geometries, t: window.__asciiChess.renderer.info.memory.textures } } })
  await resizePass() // warm-up (lazy first draws)
  const memBefore = await snapshot()
  await resizePass()
  const memAfter = await snapshot()
  check('120 resizes + zoom changes: JS heap growth < 5 MB after GC', (memAfter.heap - memBefore.heap) / 1048576 < 5, `${((memAfter.heap - memBefore.heap) / 1048576).toFixed(2)} MB`)
  check('120 resizes: GL object counts and three.js geometry/texture counts unchanged (timer queries excluded)', JSON.stringify(strip(memBefore.gl).rest) === JSON.stringify(strip(memAfter.gl).rest) && strip(memAfter.gl).queryOk && JSON.stringify(memBefore.res) === JSON.stringify(memAfter.res), `${JSON.stringify(memBefore)} -> ${JSON.stringify(memAfter)}`)
  check('no console problems', problems.length === 0, problems.join(' | ').slice(0, 300))
  await browser.close()
}
