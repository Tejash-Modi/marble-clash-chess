/**
 * Renderer QA harness (Task 002.1). Run with: npm run qa
 * Needs Chrome (CHROME_PATH env var overrides the default Windows location).
 * Starts the Vite dev server itself, drives real Chrome, writes
 * qa/results.json and qa/screenshots/*.png.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import { instrument } from './instrument.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const shots = path.join(here, 'screenshots')
fs.mkdirSync(shots, { recursive: true })

const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const PORT = 5199
const BASE = `http://localhost:${PORT}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const results = []
let section = ''
function check(name, pass, detail = '') {
  results.push({ section, name, pass: !!pass, detail: String(detail) })
  console.log(`${pass ? 'PASS' : 'FAIL'}  [${section}] ${name}${detail ? '  -> ' + detail : ''}`)
}
function info(name, detail) {
  results.push({ section, name, pass: null, detail: JSON.stringify(detail) })
  console.log(`INFO  [${section}] ${name}: ${JSON.stringify(detail)}`)
}

const server = await createServer({ root, server: { port: PORT, strictPort: true }, logLevel: 'error' })
await server.listen()

async function launch(extraArgs = []) {
  return puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--ignore-gpu-blocklist', '--enable-webgl', '--js-flags=--expose-gc', ...extraArgs],
    defaultViewport: { width: 1500, height: 900 },
  })
}

/** Opens a page with instrumentation; collects console problems. */
async function openPage(browser, url, opts = {}) {
  const page = await browser.newPage()
  const problems = []
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text().slice(0, 240)}`)
  })
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message))
  await page.evaluateOnNewDocument(instrument, opts)
  await page.goto(url, { waitUntil: 'load' })
  return { page, problems }
}

const panel = (page) =>
  page.evaluate(() => {
    const out = {}
    for (const row of document.querySelectorAll('.panel-row')) {
      const [k, ...v] = row.innerText.split('\n').filter(Boolean)
      out[k] = v.join(' ')
    }
    out.overlay = document.querySelector('.viewport-overlay')?.innerText ?? null
    return out
  })

const setRange = (page, id, v) =>
  page.evaluate(
    (id, v) => {
      const el = document.getElementById(id)
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v))
      el.dispatchEvent(new Event('input', { bubbles: true }))
    },
    id,
    v,
  )

/** Pixel stats of the 3D canvas for the frame about to be presented. */
const frameStats = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const c = document.querySelector('canvas.renderer-canvas')
        const grab = () =>
          new Promise((r) =>
            requestAnimationFrame(() => {
              const t = document.createElement('canvas')
              t.width = c.width
              t.height = c.height
              const x = t.getContext('2d', { willReadFrequently: true })
              x.drawImage(c, 0, 0)
              r(x.getImageData(0, 0, t.width, t.height).data)
            }),
          )
        grab().then(async (a) => {
          const b = await grab()
          let changed = 0
          let lit = 0
          const dom = { red: 0, green: 0, blue: 0, yellow: 0, purple: 0, grey: 0, warm: 0, cool: 0 }
          for (let i = 0; i < a.length; i += 4) {
            if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 48) changed++
            const r = a[i], g = a[i + 1], bl = a[i + 2]
            const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl)
            if (mx < 90) continue
            lit++
            if (r > bl * 1.25) dom.warm++
            if (bl > r * 1.05) dom.cool++
            if (mx - mn < 0.3 * mx) dom.grey++
            else if (r > g * 1.4 && r > bl * 1.4 && g > bl * 1.3) dom.yellow++
            else if (r > g * 1.6 && r > bl * 1.6) dom.red++
            else if (g > r * 1.15 && g > bl * 0.95) dom.green++
            else if (bl > r * 1.1 && bl > g * 1.1) dom.blue++
            else if (r > g * 1.2 && bl > g * 1.2) dom.purple++
          }
          const n = a.length / 4
          resolve({ pixels: n, changedFraction: changed / n, litFraction: lit / n, dominant: dom })
        })
      }),
  )

async function measure(page, ms = 3000) {
  const own = await page.evaluate(
    (ms) =>
      new Promise((res) => {
        let n = 0
        const t0 = performance.now()
        const tick = (t) => {
          n++
          if (t - t0 < ms) requestAnimationFrame(tick)
          else res((n * 1000) / (t - t0))
        }
        requestAnimationFrame(tick)
      }),
    ms,
  )
  const p = await panel(page)
  return { ownFps: +own.toFixed(1), panelFps: p['FPS'], cpu: p['Frame (CPU)'], gpu: p['Frame (GPU)'] }
}

// ---------------------------------------------------------------------------
const { runChessRuleTests } = await import('./chess-rules.mjs')
await runChessRuleTests(server, check, info, (name) => {
  section = name
})
const { runAnimationTests } = await import('./animation-tests.mjs')
await runAnimationTests(server, check, info, (name) => {
  section = name
})
const { runTask8NodeTests } = await import('./task8-tests.mjs')
await runTask8NodeTests(server, check, info, (name) => {
  section = name
})
for (const [file, fn] of [['task9-tests.mjs', 'runTask9NodeTests'], ['task10-tests.mjs', 'runBoardTests'], ['task11-tests.mjs', 'runSiteNodeTests'], ['task12-tests.mjs', 'runClassicPolishTests'], ['premium-board-tests.mjs', 'runPremiumBoardTests'], ['premium-king-tests.mjs', 'runPremiumKingTests']]) {
  const mod = await import('./' + file)
  await mod[fn](server, check, info, (name) => {
    section = name
  })
}

// ---------------------------------------------------------------------------
{
  const { runRenderer3dTests } = await import('./render3d-tests.mjs')
  await runRenderer3dTests({ launch, openPage, BASE, check, info, sleep, setSection: (n) => (section = n), shots, panel, frameStats, setRange })
}

// ---------------------------------------------------------------------------
section = '6 board model (task 003)'
{
  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/qa/blank.html')
  const r = await page.evaluate(async () => {
    const C = await import('/src/renderer/board/BoardCoordinates.ts')
    const { Chessboard } = await import('/src/renderer/board/Chessboard.ts')
    const { CameraManager } = await import('/src/renderer/scene/CameraManager.ts')
    // Reuse the app's own three.js instance via the objects it creates (a bare import('three') does not resolve in a page).
    const Vector3 = C.squareToWorld('a1').constructor
    const boxOf = (obj) => {
      obj.updateMatrixWorld(true)
      let box = null
      obj.traverse((o) => {
        if (!o.geometry || o.isInstancedMesh) return
        o.geometry.computeBoundingBox()
        const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)
        box = box ? box.union(b) : b
      })
      return box
    }
    const out = {}
    const board = new Chessboard()

    // 64 squares, naming, uniqueness
    const meshes = board.children.filter((o) => o.name.startsWith('square-'))
    out.squareCount = meshes.length
    out.uniqueNames = new Set(meshes.map((m) => m.name)).size
    out.namesMatchAll = C.ALL_SQUARES.every((s) => meshes.some((m) => m.name === 'square-' + s && m.userData.square === s))

    // colour pattern
    out.a1Dark = C.isDarkSquare('a1')
    out.h1Dark = C.isDarkSquare('h1')
    out.a8Dark = C.isDarkSquare('a8')
    out.h8Dark = C.isDarkSquare('h8')
    out.darkCount = C.ALL_SQUARES.filter((s) => C.isDarkSquare(s)).length
    let alternates = true
    for (let f = 0; f < 8; f++) {
      for (let k = 0; k < 8; k++) {
        const here = C.isDarkSquare({ file: f, rank: k })
        if (f < 7 && here === C.isDarkSquare({ file: f + 1, rank: k })) alternates = false
        if (k < 7 && here === C.isDarkSquare({ file: f, rank: k + 1 })) alternates = false
      }
    }
    out.alternates = alternates
    // Marble squares carry a texture: use the mean luminance of the texture image (0-1), else the flat colour.
    const texLum = (img) => { const d = img.getContext('2d').getImageData(0, 0, img.width, img.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return s / (d.length / 4) / 255 }
    const lum = (m) => (m.material.map ? texLum(m.material.map.image) : 0.2126 * m.material.color.r + 0.7152 * m.material.color.g + 0.0722 * m.material.color.b)
    out.darkMax = Math.max(...meshes.filter((m) => m.userData.dark).map(lum))
    out.lightMin = Math.min(...meshes.filter((m) => !m.userData.dark).map(lum))

    // orientation and coordinates
    const p = (s) => C.squareToWorld(s).toArray()
    out.a1 = p('a1')
    out.h1 = p('h1')
    out.a8 = p('a8')
    out.h8 = p('h8')
    out.e4 = p('e4')
    out.meshPositionsMatch = meshes.every((m) => m.position.distanceTo(C.squareToWorld(m.userData.square)) < 1e-9)

    // round trip, including near-corner points of every square
    let roundTripBad = 0
    for (const s of C.ALL_SQUARES) {
      const c = C.squareToWorld(s)
      if (C.worldToSquare(c.x, c.z) !== s) roundTripBad++
      for (const [dx, dz] of [[-0.49, -0.49], [0.49, -0.49], [-0.49, 0.49], [0.49, 0.49]]) {
        if (C.worldToSquare(c.x + dx, c.z + dz) !== s) roundTripBad++
      }
    }
    out.roundTripBad = roundTripBad
    out.offBoard = [[4.01, 0], [-4.01, 0], [0, 4.01], [0, -4.0], [0, -4.5], [9, 9]].map(([x, z]) => C.worldToSquare(x, z))
    out.parse = [C.parseSquare('e4'), C.parseSquare('E4'), C.parseSquare('i1'), C.parseSquare('a9'), C.parseSquare('')]
    out.bounds = C.BOARD_BOUNDS

    // square geometry: unit size, top face at y = 0
    let sizeBad = 0
    for (const m of meshes) {
      const b = boxOf(m)
      const sz = b.getSize(new Vector3())
      if (Math.abs(sz.x - 1) > 1e-6 || Math.abs(sz.z - 1) > 1e-6 || Math.abs(b.max.y) > 1e-6) sizeBad++
    }
    out.sizeBad = sizeBad
    const whole = boxOf(board)
    out.wholeMinMax = [whole.min.x, whole.max.x, whole.min.z, whole.max.z].map((v) => +v.toFixed(3))
    const frame = boxOf(board.getObjectByName('frame-inner'))
    out.frameHoleOk = frame.min.x < -4 && frame.max.x > 4
    out.apiSquareMesh = board.getSquareMesh('e4').name
    out.apiValid = [board.isValidSquare('e4'), board.isValidSquare('z9')]
    board.dispose()

    // camera framing across aspect ratios and zoom
    const cm = new CameraManager()
    const frameCorners = []
    for (const x of [-4.7, 4.7]) {
      for (const z of [-4.7, 4.7]) {
        frameCorners.push(new Vector3(x, -0.6, z))
        frameCorners.push(new Vector3(x, 1.3, z))
      }
    }
    const surface = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([x, z]) => new Vector3(x, 0, z))
    const ndcBox = (pts) => {
      let minX = 9, maxX = -9, minY = 9, maxY = -9
      for (const q of pts) {
        const v = q.clone().project(cm.camera)
        minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x)
        minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y)
      }
      return { w: (maxX - minX) / 2, h: (maxY - minY) / 2, minX, maxX, minY, maxY }
    }
    out.framing = {}
    for (const [label, w, h] of [['16:9', 1600, 900], ['4:3', 1200, 900], ['1:1', 900, 900], ['21:9', 2100, 900], ['9:16', 540, 960], ['default 1197x854', 1197, 854]]) {
      cm.setViewport(w, h)
      cm.setZoom(1)
      const f = ndcBox(frameCorners)
      const s = ndcBox(surface)
      out.framing[label] = {
        frameInside: Math.max(Math.abs(f.minX), Math.abs(f.maxX), Math.abs(f.minY), Math.abs(f.maxY)) <= 1,
        surfaceFill: +Math.max(s.w, s.h).toFixed(3),
        cameraZ: +cm.camera.position.z.toFixed(2),
      }
    }
    cm.setViewport(1197, 854)
    out.elevationDeg = +((Math.atan2(cm.camera.position.y, cm.camera.position.z) * 180) / Math.PI).toFixed(2)
    out.centred = Math.abs(cm.camera.position.x) < 1e-9
    out.zoomCentre = [0.5, 1, 2.5].map((z) => {
      cm.setZoom(z)
      const v = new Vector3(0, 0, 0).project(cm.camera)
      return [+v.x.toFixed(4), +v.y.toFixed(4)]
    })
    return out
  })

  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9)
  const fillDefault = r.framing['default 1197x854']
  check('64 individual square meshes, unique names, all a1..h8', r.squareCount === 64 && r.uniqueNames === 64 && r.namesMatchAll, `count=${r.squareCount} unique=${r.uniqueNames}`)
  check('colour pattern: a1 dark, h1 light, a8 light, h8 dark', r.a1Dark && !r.h1Dark && !r.a8Dark && r.h8Dark)
  check('colour pattern: 32 dark squares, every neighbour alternates', r.darkCount === 32 && r.alternates)
  check('materials: every dark square is darker than every light square', r.darkMax < r.lightMin, `darkMax=${r.darkMax.toFixed(3)} lightMin=${r.lightMin.toFixed(3)}`)
  check('orientation: a1 near-left, h1 near-right, a8 far-left, h8 far-right (+Z = White/near)',
    near(r.a1, [-3.5, 0, 3.5]) && near(r.h1, [3.5, 0, 3.5]) && near(r.a8, [-3.5, 0, -3.5]) && near(r.h8, [3.5, 0, -3.5]), JSON.stringify({ a1: r.a1, h8: r.h8 }))
  check('e4 centre = (0.5, 0, 0.5)', near(r.e4, [0.5, 0, 0.5]), JSON.stringify(r.e4))
  check('square mesh positions equal squareToWorld for all 64', r.meshPositionsMatch)
  check('world <-> square round trip exact for all 64 (centres + 4 near-corners each = 320 points)', r.roundTripBad === 0, `bad=${r.roundTripBad}`)
  check('off-board points map to null', r.offBoard.every((v) => v === null), JSON.stringify(r.offBoard))
  check('parseSquare accepts e4/E4 and rejects i1, a9, empty', r.parse[0]?.file === 4 && r.parse[0]?.rank === 3 && r.parse[1]?.file === 4 && r.parse[2] === null && r.parse[3] === null && r.parse[4] === null)
  check('bounds are [-4,4] x [-4,4] at y=0', r.bounds.minX === -4 && r.bounds.maxX === 4 && r.bounds.minZ === -4 && r.bounds.maxZ === 4 && r.bounds.y === 0, JSON.stringify(r.bounds))
  check('every square is 1x1 with its top face at y=0', r.sizeBad === 0, `bad=${r.sizeBad}`)
  check('board structure symmetric about origin; frame encloses the playing area', Math.abs(r.wholeMinMax[0] + r.wholeMinMax[1]) < 1e-6 && Math.abs(r.wholeMinMax[2] + r.wholeMinMax[3]) < 1e-6 && r.frameHoleOk, JSON.stringify(r.wholeMinMax))
  check('Chessboard API: getSquareMesh / isValidSquare', r.apiSquareMesh === 'square-e4' && r.apiValid[0] === true && r.apiValid[1] === false)
  check('camera: frame + finials fully inside view at every aspect ratio at zoom 1', Object.values(r.framing).every((f) => f.frameInside), JSON.stringify(r.framing))
  check('camera: playing surface fills >= 55% of the limiting viewport dimension (default viewport; the ornate frame, spires and lions are all kept in view)', fillDefault.surfaceFill >= 0.55, `fill=${fillDefault.surfaceFill}`)
  check('camera: centred, elevated three-quarter view from the near (White) side', r.centred && r.elevationDeg > 30 && r.elevationDeg <= 55 && fillDefault.cameraZ > 0, `elevation=${r.elevationDeg} deg`)
  check('camera: zoom 0.5x..2.5x keeps the board centred on screen', r.zoomCentre.every(([x, y]) => Math.abs(x) < 1e-3 && Math.abs(y) < 1e-3), JSON.stringify(r.zoomCentre))
  info('board model measurements', { framing: r.framing, elevationDeg: r.elevationDeg, wholeMinMax: r.wholeMinMax })
  check('no console problems', problems.length === 0, problems.join(' | '))
  await browser.close()
}

// ---------------------------------------------------------------------------
section = '7 characters (task 004)'
{
  // Source scan: nothing in the pieces code may load or reference external assets.
  const piecesDir = path.join(root, 'src', 'renderer', 'pieces')
  const files = []
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(p)
      else files.push(p)
    }
  }
  walk(piecesDir)
  const banned = /GLTFLoader|OBJLoader|FBXLoader|TextureLoader|ImageLoader|ImageBitmapLoader|new Image\(|fetch\(|\.glb|\.gltf|\.obj['"]|\.png|\.jpe?g|\.webp|\.svg|\.mp4|import\.meta\.glob/
  const hits = files.filter((f) => /\.(ts|tsx|js)$/.test(f) && banned.test(fs.readFileSync(f, 'utf8')))
  check('no asset loaders, image/model file references or fetches in src/renderer/pieces', hits.length === 0, hits.join(', '))
  const nonCode = files.filter((f) => !/\.(ts|tsx)$/.test(f))
  check('pieces directory contains only TypeScript source (no image/model files)', nonCode.length === 0, nonCode.join(', '))
  check('all six model files exist', ['King', 'Queen', 'Rook', 'Bishop', 'Knight', 'Pawn'].every((n) => fs.existsSync(path.join(piecesDir, 'models', `${n}Model.ts`))))

  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/qa/blank.html')
  const r = await page.evaluate(async () => {
    const C = await import('/src/renderer/board/BoardCoordinates.ts')
    const { PieceSet } = await import('/src/renderer/pieces/PieceSet.ts')
    const { PieceFactory } = await import('/src/renderer/pieces/PieceFactory.ts')
    const { STARTING_POSITION } = await import('/src/renderer/pieces/StartingPosition.ts')
    const { PIECE_TYPES, SIDES, MAX_FOOTPRINT_RADIUS } = await import('/src/renderer/pieces/PieceTypes.ts')
    const out = { maxRadius: MAX_FOOTPRINT_RADIUS }

    // ---- starting position data
    out.total = STARTING_POSITION.length
    out.unique = new Set(STARTING_POSITION.map((p) => p.square)).size
    const count = (side, type) => STARTING_POSITION.filter((p) => p.side === side && p.type === type).length
    out.counts = Object.fromEntries(SIDES.map((s) => [s, Object.fromEntries(PIECE_TYPES.map((t) => [t, count(s, t)]))]))
    const at = (sq) => STARTING_POSITION.find((p) => p.square === sq)
    const backRank = (side, rank) => 'abcdefgh'.split('').map((f) => at(f + rank)?.type + ':' + at(f + rank)?.side)
    out.whiteBack = backRank('white', 1)
    out.blackBack = backRank('black', 8)
    out.whitePawns = 'abcdefgh'.split('').every((f) => at(f + '2')?.type === 'pawn' && at(f + '2')?.side === 'white')
    out.blackPawns = 'abcdefgh'.split('').every((f) => at(f + '7')?.type === 'pawn' && at(f + '7')?.side === 'black')
    out.queenSquares = { white: C.isDarkSquare('d1'), black: C.isDarkSquare('d8') }

    // ---- placed on the board
    const set = new PieceSet()
    out.count = set.count
    out.placementBad = set.pieces.filter((p) => {
      const c = C.squareToWorld(p.square)
      return p.position.distanceTo(c) > 1e-9 || p.userData.pieceType !== p.pieceType || p.userData.side !== p.side || p.position.y !== 0
    }).length
    out.facingBad = set.pieces.filter((p) => {
      const f = p.facing
      if (p.pieceType === 'knight') return !(p.side === 'white' ? f.z < 0 : f.z > 0) // still faces its enemy
      return Math.abs(f.x) > 1e-9 || (p.side === 'white' ? f.z > -0.999 : f.z < 0.999)
    }).map((p) => p.name + '@' + p.square)
    const knights = set.pieces.filter((p) => p.pieceType === 'knight')
    out.knightFacingX = knights.map((k) => ({ sq: k.square, x: +k.facing.x.toFixed(2) }))
    out.knightsFaceCentre = knights.every((k) => (C.parseSquare(k.square).file < 4 ? k.facing.x > 0.3 : k.facing.x < -0.3))

    // ---- fit inside squares (precise world bounds, any yaw)
    let worst = 0
    let overhang = []
    for (const p of set.pieces) {
      const b = p.getWorldBounds()
      b.setFromObject(p, true)
      const c = C.squareToWorld(p.square)
      const dx = Math.max(Math.abs(b.min.x - c.x), Math.abs(b.max.x - c.x))
      const dz = Math.max(Math.abs(b.min.z - c.z), Math.abs(b.max.z - c.z))
      worst = Math.max(worst, dx, dz)
      if (dx > 0.5 || dz > 0.5) overhang.push(p.name + '@' + p.square)
    }
    out.worstHalfExtent = +worst.toFixed(3)
    out.overhang = overhang

    // ---- per-type stats, faction parity, hierarchy
    const f = new PieceFactory()
    const required = {
      king: ['head', 'torso', 'armL', 'armR', 'legL', 'legR', 'weapon', 'cape'],
      queen: ['head', 'torso', 'armL', 'armR', 'weapon', 'cape'],
      rook: ['head', 'torso', 'armL', 'armR', 'legL', 'legR', 'weapon', 'shield'],
      bishop: ['head', 'torso', 'armL', 'armR', 'weapon'],
      knight: ['horse', 'horseBody', 'horseNeck', 'horseHead', 'horseTail', 'horseMane', 'legFL', 'legFR', 'legBL', 'legBR', 'rider', 'head', 'torso', 'armL', 'armR', 'legL', 'legR', 'weapon', 'shield', 'cape'],
      pawn: ['head', 'torso', 'armL', 'armR', 'legL', 'legR', 'weapon', 'shield'],
    }
    out.types = {}
    for (const type of PIECE_TYPES) {
      const w = f.create(type, 'white')
      const b = f.create(type, 'black')
      const ws = w.stats.bounds.getSize(w.stats.bounds.min.clone())
      const bs = b.stats.bounds.getSize(b.stats.bounds.min.clone())
      out.types[type] = {
        triangles: w.stats.triangles,
        meshes: w.stats.meshes,
        height: +w.stats.height.toFixed(2),
        radius: +w.stats.footprintRadius.toFixed(3),
        sameShape: w.stats.triangles === b.stats.triangles && Math.abs(ws.x - bs.x) + Math.abs(ws.y - bs.y) + Math.abs(ws.z - bs.z) < 1e-9,
        missingParts: required[type].filter((n) => !w.parts.has(n)),
        parts: w.parts.size,
        meta: [w.userData.pieceType, w.userData.side, b.userData.side],
        originOnGround: Math.abs(w.stats.bounds.min.y) < 0.06,
      }
    }
    out.heights = Object.fromEntries(Object.entries(out.types).map(([k, v]) => [k, v.height]))

    // ---- budgets and sharing
    let tris = 0
    for (const p of set.pieces) tris += p.stats.triangles
    out.totalTriangles = tris
    const materials = new Set()
    const geometries = new Set()
    let meshCount = 0
    let mapped = 0
    set.traverse((o) => {
      if (!o.isMesh) return
      if (o.parent?.name === 'chessboard') return
      meshCount++
      geometries.add(o.geometry)
      const m = o.material
      materials.add(m)
      if (m.map || m.normalMap || m.roughnessMap || m.metalnessMap || m.alphaMap || m.bumpMap || m.emissiveMap || m.aoMap) mapped++
    })
    out.meshCount = meshCount
    out.uniqueMaterials = materials.size
    out.uniqueGeometries = geometries.size
    out.mappedMaterials = mapped
    out.sharedGeometryCacheSize = set.factory.geometries.size

    // ---- hierarchy is separable: moving a part moves only that part
    const king = set.getPieceAt('e1')
    const sword = king.getPart('weapon')
    const before = king.getPart('head').getWorldPosition(king.position.clone()).toArray()
    king.getPart('armR').rotation.x += 0.8
    king.updateMatrixWorld(true)
    const after = king.getPart('head').getWorldPosition(king.position.clone()).toArray()
    out.headStaysWhenArmMoves = before.every((v, i) => Math.abs(v - after[i]) < 1e-9)
    out.swordIsChildOfArm = (() => { let o = sword; while (o) { if (o.name === 'armR') return true; o = o.parent } return false })()
    out.capeIsOwnGroup = king.getPart('cape').isGroup === true
    f.dispose()
    set.dispose()
    return out
  })

  check('starting position has 32 pieces on 32 distinct squares', r.total === 32 && r.unique === 32, `total=${r.total} unique=${r.unique}`)
  const want = { king: 1, queen: 1, rook: 2, bishop: 2, knight: 2, pawn: 8 }
  check('each side has 1 king, 1 queen, 2 rooks, 2 bishops, 2 knights, 8 pawns', ['white', 'black'].every((s) => Object.entries(want).every(([t, n]) => r.counts[s][t] === n)), JSON.stringify(r.counts))
  const order = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook']
  check('White back rank on rank 1 is R N B Q K B N R (a1..h1)', JSON.stringify(r.whiteBack) === JSON.stringify(order.map((t) => t + ':white')), r.whiteBack.join(' '))
  check('Black back rank on rank 8 is R N B Q K B N R (a8..h8)', JSON.stringify(r.blackBack) === JSON.stringify(order.map((t) => t + ':black')), r.blackBack.join(' '))
  check('White pawns on rank 2, Black pawns on rank 7', r.whitePawns && r.blackPawns)
  check('queens stand on their own colour (white queen d1 light, black queen d8 dark)', r.queenSquares.white === false && r.queenSquares.black === true, JSON.stringify(r.queenSquares))
  check('PieceSet places 32 characters at the exact square centres, y=0, with metadata', r.count === 32 && r.placementBad === 0, `count=${r.count} bad=${r.placementBad}`)
  check('facing: White faces Black (-Z), Black faces White (+Z); knights turned but still facing their enemy', r.facingBad.length === 0, r.facingBad.join(', '))
  check('both knights of each side turn towards the board centre', r.knightsFaceCentre, JSON.stringify(r.knightFacingX))
  check('every character fits inside its own square (precise world bounds, all 32)', r.overhang.length === 0, `worst half-extent=${r.worstHalfExtent} overhang=${r.overhang.join(',')}`)
  const types = Object.entries(r.types)
  check(`every model stays within footprint radius ${r.maxRadius} (any yaw)`, types.every(([, v]) => v.radius <= r.maxRadius + 0.0005), types.map(([k, v]) => `${k}=${v.radius}`).join(' '))
  check('White and Black silhouettes are identical (same triangles and bounds per type)', types.every(([, v]) => v.sameShape))
  check('animation-ready hierarchy: required separate parts exist for every type', types.every(([, v]) => v.missingParts.length === 0), types.map(([k, v]) => v.missingParts.length ? `${k}:${v.missingParts}` : '').filter(Boolean).join(' '))
  check('piece metadata: type and side recorded', types.every(([k, v]) => v.meta[0] === k && v.meta[1] === 'white' && v.meta[2] === 'black'))
  check('origin at the feet / mount hooves (lowest point at y ~ 0)', types.every(([, v]) => v.originOnGround))
  check('parts are not merged: every character has many separate meshes', types.every(([, v]) => v.meshes >= 30), types.map(([k, v]) => `${k}=${v.meshes}`).join(' '))
  check('triangle budget: each character <= 6000 triangles, 32 on the board <= 140000 (smoothed for full-resolution rendering)', types.every(([, v]) => v.triangles <= 6000) && r.totalTriangles <= 140000, `total=${r.totalTriangles} ` + types.map(([k, v]) => `${k}=${v.triangles}`).join(' '))
  const h = r.heights
  check('size order: pawn shortest, rook next, king tallest of all six, king taller than queen', h.pawn < h.rook && h.rook < Math.min(h.queen, h.bishop, h.knight, h.king) && h.king > Math.max(h.queen, h.bishop, h.knight), JSON.stringify(h))
  check('materials shared across the 32 pieces (<= 26 unique)', r.uniqueMaterials <= 26, `unique=${r.uniqueMaterials} over ${r.meshCount} meshes`)
  check('geometry shared between pieces (unique buffers well below mesh count)', r.uniqueGeometries < r.meshCount / 3, `unique=${r.uniqueGeometries} meshes=${r.meshCount}`)
  check('no texture maps on any piece material (procedural colour only)', r.mappedMaterials === 0, `mapped=${r.mappedMaterials}`)
  check('moving the king\'s arm moves only the arm (head and cape are independent groups)', r.headStaysWhenArmMoves && r.swordIsChildOfArm && r.capeIsOwnGroup)
  info('character stats', { types: r.types, totalTriangles: r.totalTriangles, uniqueMaterials: r.uniqueMaterials, uniqueGeometries: r.uniqueGeometries, meshes: r.meshCount })
  check('no console problems', problems.length === 0, problems.join(' | '))
  await browser.close()
}

// ---------------------------------------------------------------------------
section = '9 playable game (real mouse clicks, real buttons)'
{
  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/#/play')
  await sleep(2500)

  const idle = () => page.waitForFunction(() => !window.__asciiChess.view.animations.busy, { timeout: 10000 })
  const snap = () =>
    page.evaluate(() => {
      const A = window.__asciiChess
      const s = A.session.getSnapshot()
      return {
        fen: s.chess.fen, turn: s.chess.turn, selected: s.selected, targets: s.targets.map((t) => t.square + (t.capture ? 'x' : '')).sort(),
        pending: s.pendingPromotion, locked: s.inputLocked, san: s.chess.history.map((m) => m.san), over: s.chess.result.over, check: s.chess.inCheck,
        models: A.pieces.count, created: A.pieces.createdCount, inSync: A.view.synchronizer.isInSync(), rebuilds: A.view.synchronizer.rebuilds,
        hl: { selected: A.view.highlights.squares('selected'), selectedHalo: A.view.highlights.squares('selectedHalo'), moves: [...A.view.highlights.squares('move'), ...A.view.highlights.squares('pinHead')], capture: A.view.highlights.squares('capture'), check: A.view.highlights.squares('check'), visible: A.view.highlights.visibleCount },
      }
    })
  const clickSq = async (sq) => {
    const p = await page.evaluate((s) => window.__asciiChess.view.clickPointFor(s), sq)
    if (!p) throw new Error(`no clickable pixel for ${sq}`)
    await page.mouse.click(p.x, p.y)
  }
  const model = (id) =>
    page.evaluate((id) => {
      const m = window.__asciiChess.pieces.getById(id)
      return m ? { square: m.square, type: m.pieceType, side: m.side, x: m.position.x, y: m.position.y, z: m.position.z } : null
    }, id)
  const button = async (text) => {
    const ok = await page.evaluate((text) => {
      const b = [...document.querySelectorAll('.game-body button')].find((x) => x.textContent.trim() === text)
      if (!b || b.disabled) return false
      b.click()
      return true
    }, text)
    if (!ok) throw new Error(`button "${text}" missing or disabled`)
  }
  const status = () => page.$eval('.game-status', (e) => e.textContent)
  const moves = () => page.$$eval('.move-list li', (els) => els.map((e) => e.textContent))
  const play = async (...ms) => {
    for (const [from, to, promotion] of ms) {
      await page.evaluate((m) => window.__asciiChess.session.chess.tryMove(m), { from, to, promotion })
      await page.evaluate(() => window.__asciiChess.view.animations.completeAll())
    }
  }
  const shot = async (name) => {
    await sleep(700)
    await (await page.$('.viewport')).screenshot({ path: path.join(shots, name + '.png') })
  }
  const startIds = await page.evaluate(() => window.__asciiChess.pieces.ids.slice().sort())

  // ---- initial
  let s = await snap()
  check('app starts with the standard position and 32 characters, in sync with chess.js', s.fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w') && s.models === 32 && s.inSync && s.created === 32)
  check('32 unique stable ids at the start (e.g. white-pawn-e2)', startIds.length === 32 && new Set(startIds).size === 32 && startIds.includes('white-pawn-e2') && startIds.includes('black-knight-g8'))
  check('panel shows "White to move"', (await status()) === 'White to move', await status())
  check('the 3D viewport contains only the canvas (no overlay UI over the game world)', await page.evaluate(() => document.querySelector('.viewport-surface').children.length === 1 && document.querySelector('.viewport-surface').firstElementChild.tagName === 'CANVAS' && document.querySelectorAll('.viewport > *').length === 1))
  check('both game modes are offered and enabled (Two players, Play the computer)', await page.$$eval('#game-mode option', (o) => o.some((x) => x.value === 'vs-computer' && !x.disabled) && o.some((x) => x.value === 'local' && !x.disabled)))

  // ---- selection by real click
  const before = await frameStats(page)
  await clickSq('e2')
  s = await snap()
  check('clicking the e2 pawn selects it', s.selected === 'e2', JSON.stringify(s.selected))
  check('legal destinations e3 and e4 marked (disc or pin); selected square framed with a halo above the piece', JSON.stringify(s.hl.moves.sort()) === '["e3","e4"]' && s.hl.selected.join() === 'e2' && s.hl.selectedHalo.join() === 'e2' && s.hl.capture.length === 0, JSON.stringify(s.hl))
  const after = await frameStats(page)
  check('highlights reach the screen through the 3D renderer (green marker pixels increase)', after.dominant.green > before.dominant.green + 150, `green ${before.dominant.green} -> ${after.dominant.green}`)
  await shot('15-game-selected-e2')

  // ---- illegal clicks
  await clickSq('e5').catch(() => {})
  s = await snap()
  check('clicking an illegal destination (e5) makes no move and deselects', s.selected === null && s.san.length === 0 && s.hl.visible === 0, JSON.stringify(s))
  await clickSq('e7')
  s = await snap()
  check("cannot select the opponent's pawn (e7) on White's turn", s.selected === null)
  await clickSq('e2')
  await clickSq('e2')
  s = await snap()
  check('clicking the selected piece again deselects and clears highlights', s.selected === null && s.hl.visible === 0)

  // ---- move with animation
  await clickSq('e2')
  await clickSq('e4')
  await sleep(110)
  const mid = await model('white-pawn-e2')
  const midSnap = await snap()
  check('animation: the pawn is mid-flight (not teleported): between e2 (z=2.5) and e4 (z=0.5), input locked', mid.z < 2.45 && mid.z > 0.55 && midSnap.locked && midSnap.fen.includes('4P3'), JSON.stringify({ z: +mid.z.toFixed(2), locked: midSnap.locked }))
  await clickSq('d7').catch(() => {})
  check('clicks are ignored while a move is animating', (await snap()).selected === null)
  await idle()
  s = await snap()
  const pawn = await model('white-pawn-e2')
  check('after the animation the pawn stands exactly on e4 (same id white-pawn-e2)', pawn.square === 'e4' && Math.abs(pawn.x - 0.5) < 1e-9 && Math.abs(pawn.z - 0.5) < 1e-9 && pawn.y === 0, JSON.stringify(pawn))
  check('chess.js agrees: FEN, SAN e4, Black to move; models in sync; nothing rebuilt', s.san.join() === 'e4' && s.turn === 'b' && s.inSync && s.created === 32 && s.rebuilds === 0 && s.hl.visible === 0, JSON.stringify({ san: s.san, created: s.created }))
  check('panel updated: "Black to move" and the move list shows 1. e4', (await status()) === 'Black to move' && (await moves())[0].includes('e4'), `${await status()} ${await moves()}`)

  // ---- opponent piece cannot be moved out of turn; capture highlighting
  await clickSq('e4')
  check("White's pawn cannot be selected on Black's turn", (await snap()).selected === null)
  await clickSq('d7')
  await clickSq('d5')
  await idle()
  await clickSq('e4')
  s = await snap()
  check('capture destination highlighted differently: d5 is a capture (red), e5 a plain move (green)', s.hl.capture.join() === 'd5' && s.hl.moves.join() === 'e5' && JSON.stringify(s.targets) === '["d5x","e5"]', JSON.stringify(s.hl))
  await shot('16-game-capture-highlight')
  await clickSq('d5')
  await sleep(120)
  check('during a capture the captured model is still present until the mover arrives', (await model('black-pawn-d7')) !== null)
  await idle()
  s = await snap()
  check('capture: black-pawn-d7 model removed, 31 characters, white-pawn-e2 now on d5, in sync', (await model('black-pawn-d7')) === null && s.models === 31 && (await model('white-pawn-e2')).square === 'd5' && s.inSync, JSON.stringify({ models: s.models }))
  check('no model was rebuilt for any ordinary move or capture so far (created still 32)', s.created === 32 && s.rebuilds === 0, `created=${s.created}`)
  check('history shows e4 d5 / exd5', JSON.stringify(s.san) === '["e4","d5","exd5"]', s.san.join(' '))

  // ---- undo of a capture restores the captured model
  await button('Undo')
  s = await snap()
  const restored = await model('black-pawn-d7')
  check('undo (button) restores the captured pawn model on d5 with its original id', restored && restored.square === 'd5' && s.models === 32 && s.inSync && s.san.join() === 'e4,d5', JSON.stringify(restored))
  await button('Undo'); await button('Undo')
  s = await snap()
  check('undo x3 returns to the starting position and the original 32 ids', s.fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w') && s.inSync && JSON.stringify(await page.evaluate(() => window.__asciiChess.pieces.ids.slice().sort())) === JSON.stringify(startIds))
  check('undo is disabled at the start', await page.$$eval('.game-body button', (b) => b.find((x) => x.textContent === 'Undo').disabled))

  // ---- checkmate (scholar's mate), finishing with real clicks including a capture click
  await play(['e2', 'e4'], ['e7', 'e5'], ['f1', 'c4'], ['b8', 'c6'], ['d1', 'h5'], ['g8', 'f6'])
  await clickSq('h5')
  await clickSq('f7')
  await idle()
  s = await snap()
  check('checkmate: Qxf7# played with clicks; game over, result in panel', s.over && s.check && s.san[6] === 'Qxf7#' && (await status()) === 'Checkmate. White wins.', `${s.san[6]} / ${await status()}`)
  check('checked king highlighted in the 3D scene (e8); captured f7 pawn gone', s.hl.check.join() === 'e8' && (await model('black-pawn-f7')) === null && s.models === 31 && s.inSync)
  check('move list shows 4 scoresheet rows', (await moves()).length === 4, (await moves()).join(' | '))
  await clickSq('a2').catch(() => {})
  check('no moves possible after checkmate', (await snap()).selected === null)
  await shot('17-game-checkmate')
  await button('Undo')
  s = await snap()
  const f7 = await model('black-pawn-f7')
  check('undo of the mating capture restores f7 pawn and the queen on h5; game continues', f7 && f7.square === 'f7' && (await model('white-queen-d1')).square === 'h5' && !s.over && s.inSync && (await status()) === 'White to move', await status())

  // ---- restart
  await button('Restart')
  s = await snap()
  check('restart: starting position, 32 characters, ids as at the start, empty move list', s.fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w') && s.models === 32 && s.inSync && (await moves())[0] === 'No moves yet' && JSON.stringify(await page.evaluate(() => window.__asciiChess.pieces.ids.slice().sort())) === JSON.stringify(startIds))

  // ---- castling
  await play(['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'], ['b8', 'c6'], ['f1', 'c4'], ['f8', 'c5'])
  await clickSq('e1')
  s = await snap()
  check('king selected: castling destination g1 offered', s.selected === 'e1' && s.targets.includes('g1'), s.targets.join())
  await clickSq('g1')
  await idle()
  const king = await model('white-king-e1')
  const rook = await model('white-rook-h1')
  s = await snap()
  check('castling: king e1->g1 and rook h1->f1 both move (ids white-king-e1, white-rook-h1); SAN O-O', king.square === 'g1' && rook.square === 'f1' && s.san[6] === 'O-O' && s.inSync, JSON.stringify({ king: king.square, rook: rook.square, san: s.san[6] }))

  // ---- en passant
  await button('Restart')
  await play(['e2', 'e4'], ['a7', 'a6'], ['e4', 'e5'], ['d7', 'd5'])
  await clickSq('e5')
  s = await snap()
  check('en passant offered and highlighted as a capture (d6)', s.hl.capture.join() === 'd6', JSON.stringify(s.hl))
  await clickSq('d6')
  await idle()
  s = await snap()
  check('en passant: the pawn that moved d7-d5 (black-pawn-d7) is removed from d5; capturer stands on d6', (await model('black-pawn-d7')) === null && (await model('white-pawn-e2')).square === 'd6' && s.models === 31 && s.inSync, JSON.stringify(s.san))

  // ---- promotion via the HTML control
  await page.evaluate(() => window.__asciiChess.session.chess.load('8/P6k/8/8/8/8/8/K7 w - - 0 1'))
  s = await snap()
  check('loading a position reconciles the scene incrementally (3 characters, same ids kept)', s.models === 3 && s.inSync && (await model('white-pawn-a7')) !== null)
  const createdBefore = s.created
  await clickSq('a7')
  await clickSq('a8')
  s = await snap()
  const promoButtons = await page.$$eval('.promotion-buttons button', (b) => b.map((x) => x.textContent))
  check('promotion: the choice appears in the HTML panel (Queen, Rook, Bishop, Knight, Cancel); no move yet', s.pending?.to === 'a8' && s.san.length === 0 && JSON.stringify(promoButtons) === '["Queen","Rook","Bishop","Knight","Cancel"]', JSON.stringify(promoButtons))
  await clickSq('a1').catch(() => {})
  check('board clicks are ignored while the choice is pending', (await snap()).pending !== null)
  await shot('18-game-promotion-choice')
  await button('Knight')
  await idle()
  s = await snap()
  const promoted = await model('white-pawn-a7')
  check('promotion to Knight: the model on a8 is now a knight and KEEPS the pawn\'s id', promoted.square === 'a8' && promoted.type === 'knight' && promoted.side === 'white' && s.san[0].startsWith('a8=N') && s.inSync, JSON.stringify(promoted))
  check('only the promoted model was created (no wholesale rebuild)', s.created === createdBefore + 1, `created ${createdBefore} -> ${s.created}`)
  await button('Undo')
  s = await snap()
  const back = await model('white-pawn-a7')
  check('undo restores the original pawn model on a7 (same id, type pawn)', back.square === 'a7' && back.type === 'pawn' && s.inSync && s.models === 3, JSON.stringify(back))

  // ---- stalemate and draw display
  await page.evaluate(() => window.__asciiChess.session.chess.load('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))
  check('stalemate shown in the panel', (await status()).startsWith('Stalemate'), await status())
  await page.evaluate(() => window.__asciiChess.session.chess.load('k7/8/8/8/8/8/8/K7 w - - 0 1'))
  check('draw (insufficient material) shown in the panel', (await status()).startsWith('Draw by insufficient material'), await status())
  await button('Restart')

  // ---- check indicator on the live board
  await play(['e2', 'e4'], ['f7', 'f6'], ['d1', 'h5'])
  s = await snap()
  check('check: panel says Black is in check and the king square is highlighted', (await status()) === 'Black is in check' && s.hl.check.join() === 'e8', await status())

  // ---- overall
  const rebuilds = (await snap()).rebuilds
  check('synchronizer safety net never had to rebuild identity during the whole game session', rebuilds === 0, `rebuilds=${rebuilds}`)
  check('no console problems during play', problems.length === 0, problems.join(' | ').slice(0, 400))
  await browser.close()
}

// ---------------------------------------------------------------------------
section = '10 hover, highlights and status feedback (task 006)'
{
  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/#/play')
  await sleep(2500)
  await page.click('input[type=checkbox]') // pause ambient animation so frame diffs show only our feedback
  await sleep(300)

  const state = () =>
    page.evaluate(() => {
      const A = window.__asciiChess
      const s = A.session.getSnapshot()
      const h = A.view.hover.current
      return { revision: s.revision, fen: s.chess.fen, selected: s.selected, hover: h ? `${h.square}:${h.kind}` : null, cursor: document.querySelector('canvas.renderer-canvas').style.cursor, resolves: A.view.hoverResolves, raf: window.__qa.rafOutstanding(), hlVisible: A.view.highlights.visibleCount }
    })
  const frames = (n = 3) => page.evaluate((n) => new Promise((res) => { let k = 0; const t = () => (++k >= n ? res() : requestAnimationFrame(t)); requestAnimationFrame(t) }), n)
  const pointAt = (sq) => page.evaluate((sq) => window.__asciiChess.view.clickPointFor(sq), sq)
  const hoverSq = async (sq) => {
    const p = await pointAt(sq)
    if (!p) throw new Error('no pixel for ' + sq)
    await page.mouse.move(p.x, p.y)
    await frames(3)
  }
  /** Frame pixels of the 3D canvas for the frame about to be presented. */
  const grab = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              const c = document.querySelector('canvas.renderer-canvas')
              const t = document.createElement('canvas')
              t.width = c.width
              t.height = c.height
              const x = t.getContext('2d', { willReadFrequently: true })
              x.drawImage(c, 0, 0)
              window.__lastGrab = x.getImageData(0, 0, t.width, t.height).data
              resolve(true)
            })
          }),
        ),
    )
  const grabAs = async (name) => {
    await grab()
    await page.evaluate((n) => { (window.__grabs ??= {})[n] = window.__lastGrab }, name)
  }
  const changedPixels = (a, b, region) =>
    page.evaluate(
      (a, b, region) => {
        const A = window.__grabs[a]
        const B = window.__grabs[b]
        const c = document.querySelector('canvas.renderer-canvas')
        const w = c.width
        const [x0, y0, x1, y1] = region ?? [0, 0, w, c.height]
        let n = 0
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4
          if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 48) n++
        }
        return n
      },
      a, b, region ?? null,
    )
  const squareRegion = (sq) =>
    page.evaluate((sq) => {
      const A = window.__asciiChess
      const p = A.screenOf(sq, 0)
      const r = document.querySelector('canvas.renderer-canvas').getBoundingClientRect()
      const cx = Math.round(p.x - r.left)
      const cy = Math.round(p.y - r.top)
      return [Math.max(0, cx - 80), Math.max(0, cy - 60), cx + 80, cy + 40]
    }, sq)

  // ---------------------------------------------------------------- hover
  let s0 = await state()
  await grabAs('base')
  await hoverSq('e4')
  let s = await state()
  check('hovering an empty square: hover is that square, kind "square"', s.hover === 'e4:square', s.hover)
  check('hovering changes neither selection, FEN nor the session revision (no game-state change)', s.selected === null && s.fen === s0.fen && s.revision === s0.revision && s.hlVisible === 0, JSON.stringify({ sel: s.selected, rev: [s0.revision, s.revision] }))
  await grabAs('hover-e4')
  const region = await squareRegion('e4')
  const hoverPx = await changedPixels('base', 'hover-e4', region)
  check('hover on an empty square is visible in the 3D render (pixels change around the square)', hoverPx > 150, `changed=${hoverPx}`)
  check('hovering an empty square gives no pointer cursor (nothing to do there)', s.cursor === '', `cursor="${s.cursor}"`)

  await hoverSq('e2')
  s = await state()
  check('hovering a piece: hover is its square, kind "piece"; own movable piece gets the pointer cursor', s.hover === 'e2:piece' && s.cursor === 'pointer', JSON.stringify({ h: s.hover, c: s.cursor }))
  await grabAs('hover-e2')
  const e2px = await changedPixels('base', 'hover-e2', await squareRegion('e2'))
  check('hover on a piece is visible in the 3D render', e2px > 150, `changed=${e2px}`)
  await hoverSq('e7')
  s = await state()
  check("hovering the opponent's piece shows hover but no pointer cursor", s.hover === 'e7:piece' && s.cursor === '', JSON.stringify({ h: s.hover, c: s.cursor }))
  check('moving between objects updates the hover without changing the game', s.selected === null && s.revision === s0.revision)

  // leaving
  await page.mouse.move(1400, 400) // over the side panel: pointer leaves the canvas
  await frames(3)
  s = await state()
  check('pointer leaving the canvas clears hover and the cursor', s.hover === null && s.cursor === '', JSON.stringify(s.hover))
  await grabAs('after-leave')
  const leftover = await changedPixels('base', 'after-leave')
  check('hover is gone from the render too (frame equals the un-hovered baseline)', leftover < 30, `changed=${leftover}`)
  await hoverSq('e4')
  const canvasBox = await page.$eval('canvas.renderer-canvas', (c) => { const r = c.getBoundingClientRect(); return { x: r.left, y: r.top } })
  await page.mouse.move(canvasBox.x + 6, canvasBox.y + 6) // a corner of the viewport: inside the canvas but not on the board
  await frames(3)
  check('hovering the canvas off the board (hall background) clears hover', (await state()).hover === null)

  // -------------------------------------------------- no React work on move
  const panelMutations = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const panel = document.querySelector('.game-panel')
        let n = 0
        const mo = new MutationObserver((l) => (n += l.length))
        mo.observe(panel, { subtree: true, childList: true, characterData: true, attributes: true })
        window.__moveStart = { resolves: window.__asciiChess.view.hoverResolves, raf: window.__qa.calls.rafTotal, rev: window.__asciiChess.session.getSnapshot().revision }
        window.__mo = { mo, get n() { return n } }
        resolve(true)
      }),
  )
  void panelMutations
  const squares = ['a2', 'b3', 'c4', 'd5', 'e6', 'f5', 'g4', 'h3', 'e4', 'd3', 'c2', 'b1']
  const pts = []
  for (const sq of squares) pts.push(await pointAt(sq))
  let moveEvents = 0
  for (let rep = 0; rep < 12; rep++) {
    for (const p of pts) {
      if (!p) continue
      await page.mouse.move(p.x, p.y)
      moveEvents++
    }
  }
  await frames(3)
  const mv = await page.evaluate(() => {
    const A = window.__asciiChess
    const out = { mutations: window.__mo.n, resolves: A.view.hoverResolves - window.__moveStart.resolves, frames: window.__qa.calls.rafTotal - window.__moveStart.raf, rev: A.session.getSnapshot().revision - window.__moveStart.rev }
    window.__mo.mo.disconnect()
    return out
  })
  check('pointer movement causes zero React/DOM updates in the game panel', mv.mutations === 0 && mv.rev === 0, JSON.stringify(mv))
  const burst = await page.evaluate(async () => {
    const A = window.__asciiChess
    const canvas = document.querySelector('canvas.renderer-canvas')
    const r = canvas.getBoundingClientRect()
    const frames = (n) => new Promise((res) => { let k = 0; const t = () => (++k >= n ? res() : requestAnimationFrame(t)); requestAnimationFrame(t) })
    await frames(2)
    const r0 = A.view.hoverResolves
    const f0 = window.__qa.calls.rafTotal
    // 200 pointer events dispatched back to back inside ONE task, i.e. within a single frame
    for (let i = 0; i < 200; i++) canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 200 + i * 2, clientY: r.top + 300 + (i % 7), bubbles: true }))
    await frames(3)
    return { events: 200, resolves: A.view.hoverResolves - r0, frames: window.__qa.calls.rafTotal - f0 }
  })
  check('hover is resolved once per frame, not once per pointer event: 200 events in one frame cost at most a couple of raycasts', burst.resolves >= 1 && burst.resolves <= 3, JSON.stringify(burst))
  check('no extra render loop was added (still exactly one pending animation frame)', (await state()).raf === 1, `raf=${(await state()).raf}`)

  // --------------------------------------------- raycast exclusion & priority
  const ray = await page.evaluate(async () => {
    const A = window.__asciiChess
    const C = await import('/src/renderer/board/BoardCoordinates.ts')
    const out = {}
    // Sparse position (two kings, one pawn) so nothing hides the squares under test.
    A.session.chess.load('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')
    A.view.animations.completeAll()
    const picker = A.view.picker
    const V3 = C.squareToWorld('a1').constructor
    const ndcOf = (v) => { const p = v.clone().project(picker.camera); return [p.x, p.y] }

    // 1. A pixel on the hover ring: the whole scene WOULD hit it, the picker must not.
    A.view.hover.show({ square: 'd4', kind: 'square' })
    A.scene.updateMatrixWorld(true) // three refreshes world matrices during render; refresh them before casting by hand
    const ringPt = new V3(-0.5 + 0.46, 0.14, 0.5)
    const [rx, ry] = ndcOf(ringPt)
    picker.raycaster.setFromCamera({ x: rx, y: ry }, picker.camera)
    const sceneHit = picker.raycaster.intersectObject(A.scene, true)[0]
    out.hoverHitBySceneRay = sceneHit?.object.name ?? null
    out.pickedAtRing = picker.pickDetailed(rx, ry)
    out.hoverInTargets = picker.targets.some((t) => t === A.view.hover.group || A.view.hover.group.parent === t)

    // 2. Same for a highlight (selected frame).
    A.session.clickSquare('e2')
    A.scene.updateMatrixWorld(true)
    const sel = A.view.highlights.meshes('selected')[0]
    const selPt = new V3(0.5 + 0.4, 0.07, 2.5)
    const [sx, sy] = ndcOf(selPt)
    picker.raycaster.setFromCamera({ x: sx, y: sy }, picker.camera)
    out.highlightHitBySceneRay = picker.raycaster.intersectObject(A.scene, true).some((h) => h.object.name.startsWith('highlight-'))
    out.pickedAtHighlight = picker.pickDetailed(sx, sy)
    out.selectedMeshExists = !!sel
    A.session.clearSelection()
    A.view.hover.clear()

    // 3. Priority: piece -> board square -> ground plane.
    const king = C.squareToWorld('e1', 1.6, new V3())
    const [kx, ky] = ndcOf(king)
    const kingPick = picker.pickDetailed(kx, ky)
    picker.raycaster.setFromCamera({ x: kx, y: ky }, picker.camera)
    const groundPoint = picker.raycaster.ray.intersectPlane(picker.ground, new V3())
    out.kingPick = kingPick
    out.groundSquareUnderKingPixel = groundPoint ? C.worldToSquare(groundPoint.x, groundPoint.z) : null
    const empty = C.squareToWorld('d4', 0, new V3())
    const [ex, ey] = ndcOf(empty)
    out.emptyPick = picker.pickDetailed(ex, ey)
    const frame = new V3(0, 0.1, 4.55)
    const [fx, fy] = ndcOf(frame)
    out.framePick = picker.pickDetailed(fx, fy)
    out.farPick = picker.pickDetailed(0.99, 0.99)
    return out
  })
  check('a scene-wide ray DOES hit the hover ring (so exclusion is meaningful) but the picker ignores it', ray.hoverHitBySceneRay === 'hover-square' && ray.pickedAtRing?.square === 'd4' && ray.pickedAtRing?.kind === 'square' && !ray.hoverInTargets, JSON.stringify({ hit: ray.hoverHitBySceneRay, pick: ray.pickedAtRing }))
  check('highlight geometry is hit by a scene-wide ray but never by the picker', ray.selectedMeshExists && ray.highlightHitBySceneRay && !!ray.pickedAtHighlight, JSON.stringify({ hit: ray.highlightHitBySceneRay, pick: ray.pickedAtHighlight }))
  check('click priority 1: a tall piece (king, hit high on its body) resolves to its own square even though the ground under that pixel is a different square', ray.kingPick?.square === 'e1' && ray.kingPick.kind === 'piece' && ray.groundSquareUnderKingPixel !== 'e1', JSON.stringify({ pick: ray.kingPick, ground: ray.groundSquareUnderKingPixel }))
  check('click priority 2: an empty square resolves through its board-square mesh', ray.emptyPick?.square === 'd4' && ray.emptyPick.kind === 'square', JSON.stringify(ray.emptyPick))
  check('click priority 3: the frame / far background resolve to nothing (off the board)', ray.framePick === null && ray.farPick === null, JSON.stringify({ frame: ray.framePick, far: ray.farPick }))

  // ------------------------------------- highlight visibility in the output
  await page.mouse.move(1400, 400)
  const vis = await page.evaluate(async () => {
    const A = window.__asciiChess
    const s = A.session
    const frames = (n) => new Promise((res) => { let k = 0; const t = () => (++k >= n ? res() : requestAnimationFrame(t)); requestAnimationFrame(t) })
    const take = async () => {
      await frames(3)
      return new Promise((r) => requestAnimationFrame(() => {
        const c = document.querySelector('canvas.renderer-canvas')
        const t = document.createElement('canvas'); t.width = c.width; t.height = c.height
        const x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0)
        r(x.getImageData(0, 0, t.width, t.height).data)
      }))
    }
    const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 48) n++; return n }
    const reset = async () => { s.restart(); A.view.animations.completeAll(); s.clearSelection(); await frames(2) }
    const out = {}
    await reset()
    let base = await take()
    s.clickSquare('e2')
    out.select = diff(base, await take())
    out.selectHaloY = A.view.highlights.meshes('selectedHalo')[0]?.position.y
    out.pawnHeight = A.pieces.getPieceAt('e2').stats.height
    // the 50 degree camera shows e3/e4 over the front rank, so pins are tested where a tall queen really hides c3
    A.session.clearSelection(); A.session.chess.load('rnbqkbnr/pppppppp/8/8/8/8/PPQPPPPP/RNB1KBNR w KQkq - 0 1'); A.view.animations.completeAll(); await frames(2)
    s.clickSquare('b1')
    out.pins = A.view.highlights.squares('pinHead')
    // every pin head must itself be unobstructed (that is why it exists)
    out.pinsVisible = A.view.highlights.meshes('pinHead').every((m) => A.view.picker.isVisible(m.position.clone().setY(m.position.y + 0.3), 0.25))
    out.ringMax = Math.max(...['selected', 'capture', 'check', 'move'].flatMap((k) => A.view.highlights.meshes(k).map((m) => { m.geometry.computeBoundingBox(); return m.position.y + m.geometry.boundingBox.max.y })), 0)

    await reset()
    for (const m of [['e2', 'e4'], ['d7', 'd5']]) { s.chess.tryMove({ from: m[0], to: m[1] }); A.view.animations.completeAll() }
    s.clearSelection()
    base = await take()
    s.clickSquare('e4')
    out.capture = diff(base, await take())
    const ch = A.view.highlights.meshes('captureHalo')[0]
    out.captureHaloY = ch?.position.y
    out.targetHeight = A.pieces.getPieceAt('d5').stats.height
    out.captureHalos = A.view.highlights.squares('captureHalo')

    await reset()
    for (const m of [['e2', 'e4'], ['f7', 'f6']]) { s.chess.tryMove({ from: m[0], to: m[1] }); A.view.animations.completeAll() }
    s.chess.tryMove({ from: 'd1', to: 'h5' }); A.view.animations.completeAll(); s.clearSelection()
    const withCheck = await take()
    A.view.highlights.group.visible = false
    const noHl = await take()
    A.view.highlights.group.visible = true
    out.check = diff(noHl, withCheck)
    out.checkHaloY = A.view.highlights.meshes('checkHalo')[0]?.position.y
    out.kingHeight = A.pieces.getPieceAt('e8').stats.height
    await reset()
    return out
  })
  const before = { select: 1881, capture: 3640, check: 813 } // Task 005 baseline, measured by qa/highlight-metrics.mjs
  check('selected-piece indicators are >= 1.4x more visible than Task 005 in the 3D render', vis.select >= before.select * 1.4, `${before.select} -> ${vis.select} changed pixels`)
  check('capture indicators are >= 1.4x more visible than Task 005', vis.capture >= before.capture * 1.4, `${before.capture} -> ${vis.capture}`)
  check('check indicator is >= 1.4x more visible than Task 005', vis.check >= before.check * 1.4, `${before.check} -> ${vis.check}`)
  check('halo floats clearly above the selected piece\'s head (never in front of its body)', vis.selectHaloY - 0.06 > vis.pawnHeight, `halo y=${vis.selectHaloY?.toFixed(2)} pawn h=${vis.pawnHeight.toFixed(2)}`)
  check('capture halo floats above the target character; check halo above the king', vis.captureHaloY - 0.06 > vis.targetHeight && vis.captureHalos.join() === 'd5' && vis.checkHaloY - 0.06 > vis.kingHeight, `capture ${vis.captureHaloY?.toFixed(2)}>${vis.targetHeight.toFixed(2)}, check ${vis.checkHaloY?.toFixed(2)}>${vis.kingHeight.toFixed(2)}`)
  check('ground frames and discs stay low (<= 0.15 tall) so they cannot cover character bodies', vis.ringMax <= 0.15, `max=${vis.ringMax.toFixed(3)}`)
  check('destinations hidden behind a character get a pin, and each pin head is itself unobstructed', vis.pins.length >= 1 && vis.pinsVisible, `pins=${vis.pins.join()}`)

  // --------------------------------------------------------- status feedback
  const banner = () => page.evaluate(() => { const b = document.querySelector('.game-banner'); const cs = getComputedStyle(b); return { kind: b.dataset.kind, cls: b.className, text: b.textContent, border: cs.borderLeftColor, bg: cs.backgroundColor, dot: getComputedStyle(b.querySelector('.turn-dot')).display } })
  const doMoves = (...ms) => page.evaluate((ms) => { for (const [from, to] of ms) { window.__asciiChess.session.chess.tryMove({ from, to }); window.__asciiChess.view.animations.completeAll() } }, ms)
  await page.evaluate(() => window.__asciiChess.session.restart())
  let b = await banner()
  check('turn banner: "White to move" with a visible side marker (white dot)', b.kind === 'turn' && /White to move/i.test(b.text) && b.cls.includes('side-w') && b.dot !== 'none', JSON.stringify(b))
  await doMoves(['e2', 'e4'])
  b = await banner()
  check('turn banner flips to Black (dark dot) after a move', /Black to move/i.test(b.text) && b.cls.includes('side-b'), b.text)
  check('"Last move" line describes the move in words', (await page.$eval('.game-body', (e) => e.textContent)).includes('Last move: White Pawn to e4'))
  await doMoves(['f7', 'f6'], ['d1', 'h5'])
  b = await banner()
  check('check: red alert banner reading "Black is in check" with an instruction', b.kind === 'check' && /Black is in check/.test(b.text) && /must save the king/.test(b.text) && /rgb\(248, 81, 73\)/.test(b.border), JSON.stringify({ k: b.kind, border: b.border }))
  await (await page.$('.game-panel')).screenshot({ path: path.join(shots, 'panel-check.png') })
  await page.evaluate(() => window.__asciiChess.session.restart())
  await doMoves(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
  b = await banner()
  check('checkmate: red result banner with winner and an explanation; no turn dot', b.kind === 'mate' && /Checkmate\. Black wins\./.test(b.text) && /cannot escape/.test(b.text) && b.dot === 'none', b.text)
  await (await page.$('.game-panel')).screenshot({ path: path.join(shots, 'panel-checkmate.png') })
  check('after game over the panel tells the player what they can do (Undo / Restart / New game)', (await page.$eval('.game-body', (e) => e.textContent)).includes('Game over. Undo a move, Restart, or start a New game.'))
  check('Undo and Restart remain available after the game ends', await page.$$eval('.game-buttons button', (bs) => bs.every((x) => !x.disabled)))
  await page.evaluate(() => window.__asciiChess.session.chess.load('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))
  b = await banner()
  check('stalemate: amber draw banner "Stalemate" with a plain-language reason', b.kind === 'draw' && /Stalemate/.test(b.text) && /not in check/.test(b.text), b.text)
  await page.evaluate(() => window.__asciiChess.session.chess.load('k7/8/8/8/8/8/8/K7 w - - 0 1'))
  b = await banner()
  check('draw: "Draw by insufficient material" with an explanation', b.kind === 'draw' && /Draw by insufficient material/.test(b.text) && /enough pieces/.test(b.text), b.text)
  await page.evaluate(() => { const s = window.__asciiChess.session; s.restart(); for (const m of [['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3']]) { s.chess.tryMove({ from: m[0], to: m[1] }) } window.__asciiChess.view.animations.completeAll() })
  const rowState = await page.evaluate(() => { const li = document.querySelector('.move-list li.is-last'); return { row: li?.textContent, current: li?.querySelector('.is-current')?.textContent, count: document.querySelectorAll('.move-list li').length } })
  check('move history marks the latest row and the latest ply (2. Nf3 is current) and has 2 rows', rowState.count === 2 && rowState.current === 'Nf3' && rowState.row.includes('Nf3'), JSON.stringify(rowState))

  // keyboard-accessible promotion
  await page.evaluate(() => window.__asciiChess.session.chess.load('8/P6k/8/8/8/8/8/K7 w - - 0 1'))
  await page.evaluate(() => { const s = window.__asciiChess.session; s.clickSquare('a7'); s.clickSquare('a8') })
  await sleep(100)
  const focus = await page.evaluate(() => ({ active: document.activeElement?.textContent, pending: !!window.__asciiChess.session.getSnapshot().pendingPromotion }))
  check('promotion chooser appears and takes keyboard focus on "Queen"', focus.pending && focus.active === 'Queen', JSON.stringify(focus))
  await (await page.$('.game-panel')).screenshot({ path: path.join(shots, 'panel-promotion.png') })
  await page.keyboard.press('Tab')
  check('Tab moves through the promotion options', (await page.evaluate(() => document.activeElement?.textContent)) === 'Rook')
  await page.keyboard.press('Escape')
  await sleep(100)
  check('Escape cancels the promotion; the pawn stays selected and nothing moved', await page.evaluate(() => { const s = window.__asciiChess.session.getSnapshot(); return !s.pendingPromotion && s.selected === 'a7' && s.chess.history.length === 0 }))
  await page.evaluate(() => { const s = window.__asciiChess.session; s.clickSquare('a8') })
  await sleep(100)
  await page.keyboard.press('Enter') // activates the focused Queen button
  await page.waitForFunction(() => !window.__asciiChess.view.animations.busy, { timeout: 8000 })
  check('Enter on the focused option promotes (Queen, by keyboard alone)', await page.evaluate(() => window.__asciiChess.session.getSnapshot().chess.history[0]?.promotion === 'q'))
  await page.evaluate(() => window.__asciiChess.session.restart())

  check('no console problems during hover / feedback tests', problems.length === 0, problems.join(' | ').slice(0, 300))
  await browser.close()
}

// ---------------------------------------------------------------------------
section = '10b game view lifecycle: hover + highlight disposal'
{
  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/qa/blank.html', { trackStacks: true })
  const r = await page.evaluate(async () => {
    const { SceneRenderer } = await import('/src/renderer/core/SceneRenderer.ts')
    const { GameView } = await import('/src/game/GameView.ts')
    const { GameSession } = await import('/src/game/GameSession.ts')
    const frames = (n) => new Promise((res) => { let k = 0; const t = () => (++k >= n ? res() : requestAnimationFrame(t)); requestAnimationFrame(t) })
    const host = document.getElementById('host')
    const session = new GameSession()
    const rows = []
    for (let i = 0; i < 10; i++) {
      const r = new SceneRenderer(host, () => {}, undefined, (ctx) => new GameView(ctx, session))
      r.init()
      await frames(3)
      const view = window.__asciiChess?.view
      // force every kind of feedback to be built and uploaded to the GPU
      session.clickSquare('e2')
      view?.hover.show({ square: 'd4', kind: 'square' })
      await frames(3)
      session.clearSelection()
      session.chess.tryMove({ from: 'e2', to: 'e4' }); view?.animations.completeAll()
      session.chess.tryMove({ from: 'd7', to: 'd5' }); view?.animations.completeAll()
      session.clickSquare('e4')
      await frames(3)
      session.clearSelection()
      // A real capture battle, advanced to the impact flash and rendered, so the flash geometry is uploaded to the GPU.
      session.chess.tryMove({ from: 'e4', to: 'd5' })
      const seq = view?.animations.running[0]?.animator
      seq?.seek(1.65)
      await frames(3)
      const burstShown = !!view?.battle.burst.visible
      const hasHooks = !!view
      const hoverParentBefore = !!view?.hover.group.parent
      r.dispose()
      rows.push({ i, hasHooks, burstShown, battleDone: view?.battle.isActive === false, hoverAttached: hoverParentBefore, hoverDetached: view?.hover.group.parent === null, hlDetached: view?.highlights.group.parent === null, hook: window.__asciiChess === undefined, raf: window.__qa.rafOutstanding(), canvases: host.querySelectorAll('canvas').length, locked: session.getSnapshot().inputLocked, cursor: host.style.cursor })
      session.restart()
    }
    const three = (s) => /initGLContext|WebGLShadowMap|PMREM|WebGLBackground|WebGLCubeMaps/.test(s)
    const own = {}
    for (const k of ['texture', 'buffer', 'framebuffer', 'renderbuffer', 'program', 'shader', 'query', 'vertexArray', 'sampler']) own[k] = window.__qa.leaks(k).filter((s) => !three(s)).length
    return { rows, own }
  })
  check('10 renderer+GameView cycles with hover, selection, pins, halos and a REAL capture battle (impact flash rendered): every cycle had a live view and a visible flash', r.rows.every((x) => x.hasHooks && x.hoverAttached && x.burstShown))
  check('on dispose: hover and highlight groups are detached, the dev hook removed, no pending frames, no canvas left', r.rows.every((x) => x.hoverDetached && x.hlDetached && x.hook && x.raf === 0 && x.canvases === 0), JSON.stringify(r.rows[0]))
  check('on dispose the session is never left input-locked', r.rows.every((x) => !x.locked))
  const ownTotal = Object.values(r.own).reduce((a, b) => a + b, 0)
  check('zero GL objects owned by our code left undeleted after 10 cycles (hover/highlight buffers freed)', ownTotal === 0, JSON.stringify(r.own))
  check('no console problems', problems.length === 0, problems.join(' | ').slice(0, 300))
  await browser.close()
}

// ---------------------------------------------------------------------------
section = '12 capture battles (real browser, real clicks and buttons)'
{
  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/#/play')
  await sleep(2500)

  const idle = () => page.waitForFunction(() => !window.__asciiChess.view.animations.busy, { timeout: 15000 })
  const reached = (label) => page.waitForFunction((l) => window.__asciiChess.view.battle.lastLog.includes(l), { timeout: 15000, polling: 16 }, label)
  const snap = () =>
    page.evaluate(() => {
      const A = window.__asciiChess
      const s = A.session.getSnapshot()
      return {
        fen: s.chess.fen, san: s.chess.history.map((m) => m.san), selected: s.selected, locked: s.inputLocked, models: A.pieces.count,
        created: A.pieces.createdCount, inSync: A.view.synchronizer.isInSync(), rebuilds: A.view.synchronizer.rebuilds, recoveries: A.view.synchronizer.recoveries,
        busy: A.view.animations.busy, failures: A.view.animations.failures, battles: A.view.battle.battlesStarted, active: A.view.battle.isActive,
        burst: A.view.battle.burst.visible, log: A.view.battle.lastLog.join('>'), styles: A.view.battle.lastStyles, geoms: A.pieces.factory.geometries.size,
      }
    })
  const cam = () => page.evaluate(() => { const A = window.__asciiChess; const c = A.camera; return { p: c.position.toArray(), q: c.quaternion.toArray(), fov: c.fov, ov: A.cameraManager.overrideDistance } })
  const sameCam = (a, b) => a.p.every((v, i) => Math.abs(v - b.p[i]) < 1e-6) && a.q.every((v, i) => Math.abs(v - b.q[i]) < 1e-6) && a.fov === b.fov && a.ov === null
  const camDist = (a, b) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2])
  const model = (id) => page.evaluate((id) => { const m = window.__asciiChess.pieces.getById(id); return m ? { square: m.square, type: m.pieceType, visible: m.visible, rotX: m.model.rotation.x, scaleY: m.model.scale.y } : null }, id)
  const clickSq = async (sq) => {
    const p = await page.evaluate((s) => window.__asciiChess.view.clickPointFor(s), sq)
    if (!p) throw new Error(`no clickable pixel for ${sq}`)
    await page.mouse.click(p.x, p.y)
  }
  const button = (text) => page.evaluate((text) => { const b = [...document.querySelectorAll('.game-body button')].find((x) => x.textContent.trim() === text); if (!b || b.disabled) return false; b.click(); return true }, text)
  const load = async (fen) => {
    await page.evaluate((fen) => { window.__asciiChess.session.chess.load(fen); window.__asciiChess.view.animations.completeAll() }, fen)
    await sleep(250)
  }
  const tryMove = (from, to, promotion) => page.evaluate((m) => window.__asciiChess.session.chess.tryMove(m).ok, { from, to, promotion })
  const glCounts = () => page.evaluate(() => { const l = window.__qa.live(); delete l.query; return JSON.stringify(l) })

  // ============================================================ A. pawn capture by real clicks
  await clickSq('e2'); await clickSq('e4'); await idle()
  await clickSq('d7'); await clickSq('d5'); await idle()
  const home = await cam()
  const homeSnap = await snap()
  check('before any capture the gameplay camera is the 28 degree classic lens, override-free', home.fov === 28 && home.ov === null, JSON.stringify({ fov: home.fov, ov: home.ov }))
  const gl0 = await glCounts()
  await clickSq('e4')
  await clickSq('d5')
  let s = await snap()
  check('a capture starts a battle: input locked, battle active, sequence running, chess result already final', s.locked && s.active && s.busy && s.san.at(-1) === 'exd5' && s.battles === homeSnap.battles + 1, JSON.stringify({ locked: s.locked, active: s.active, san: s.san.at(-1) }))
  await reached('strike')
  await sleep(40)
  const midCam = await cam()
  check('mid-battle the camera has moved close to the fight (wide 30 degree lens, far from the gameplay pose)', camDist(midCam, home) > 8 && midCam.fov > 24 && midCam.ov !== null && midCam.ov < 8, `moved=${camDist(midCam, home).toFixed(1)} fov=${midCam.fov} dist=${midCam.ov?.toFixed(1)}`)
  const blocked = await page.evaluate(() => ['a2', 'b2', 'e1', 'd7', 'g1'].map((q) => window.__asciiChess.session.clickSquare(q)))
  await page.mouse.click(600, 500)
  const during = await snap()
  check('input is blocked during the battle: every board click is ignored, nothing selected, no extra move', blocked.every((r) => r === 'ignored') && during.selected === null && during.san.length === s.san.length, JSON.stringify(blocked))
  check('the panel says a battle is in progress and offers Skip battle, and Undo / Restart stay available (they skip the animation too)', await page.evaluate(() => document.querySelector('.game-body').textContent.includes('Battle in progress') && !!document.querySelector('.skip-battle') && [...document.querySelectorAll('.game-buttons button')].every((b) => !b.disabled)))
  await idle()
  s = await snap()
  const endCam = await cam()
  check('phases ran in order: camera-in, approach, anticipation, strike, impact, defeat, shrink, camera-out', ['camera-in', 'approach', 'anticipation', 'strike', 'impact', 'defeat', 'shrink', 'camera-out'].every((l, i, a) => i === 0 || s.log.split('>').indexOf(l) > s.log.split('>').indexOf(a[i - 1])), s.log)
  check('after the battle the camera is back at the EXACT gameplay pose (position, rotation, lens, no override)', sameCam(endCam, home), JSON.stringify({ moved: camDist(endCam, home), fov: endCam.fov, ov: endCam.ov }))
  check('captured pawn removed exactly once; attacker (white-pawn-e2) stands on d5 upright; chess and scene agree', (await model('black-pawn-d7')) === null && (await model('white-pawn-e2')).square === 'd5' && Math.abs((await model('white-pawn-e2')).rotX) < 1e-9 && s.models === 31 && s.inSync && s.rebuilds === 0 && s.recoveries === 0 && s.failures === 0, JSON.stringify({ models: s.models }))
  check('input unlocked, flash hidden, battle inactive', !s.locked && !s.burst && !s.active && !s.busy)
  check('NO model was recreated and NO geometry added by the battle (shared geometry and materials reused)', s.created === homeSnap.created && s.geoms === homeSnap.geoms, `created ${homeSnap.created}->${s.created} geoms ${homeSnap.geoms}->${s.geoms}`)
  check('styles used: pawn attacker "sword chop", pawn defender "fall flat"', s.styles.attack === 'sword chop' && s.styles.defeat === 'fall flat', JSON.stringify(s.styles))
  await glCounts()
  // second battle: GPU resource counts must be identical (first one uploaded the flash geometry lazily)
  await page.evaluate(() => window.__asciiChess.session.restart())
  await clickSq('e2'); await clickSq('e4'); await idle(); await clickSq('d7'); await clickSq('d5'); await idle(); await clickSq('e4'); await clickSq('d5'); await idle()
  const gl2 = await glCounts()
  // variants and last-move frames upload their geometry lazily on first use, so steady state is compared from the 2nd to the 3rd battle
  await page.evaluate(() => window.__asciiChess.session.restart())
  await clickSq('e2'); await clickSq('e4'); await idle(); await clickSq('d7'); await clickSq('d5'); await idle(); await clickSq('e4'); await clickSq('d5'); await idle()
  const gl3 = await glCounts()
  check('GPU object counts are identical after the 2nd and 3rd battle (no per-battle allocation)', gl2 === gl3, `${gl2} vs ${gl3}`)
  void gl0

  // ============================================================ B. all six attackers: distinct, visible
  const SETUPS = {
    pawn: { fen: '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', mv: ['e4', 'd5'], attacker: 'white-pawn-e4', defender: 'black-pawn-d5', style: 'sword chop', defeat: 'fall flat' },
    knight: { fen: '4k3/8/8/3p4/8/4N3/8/4K3 w - - 0 1', mv: ['e3', 'd5'], attacker: 'white-knight-e3', defender: 'black-pawn-d5', style: 'lance charge', defeat: 'fall flat' },
    bishop: { fen: '4k3/8/8/3n4/8/1B6/8/4K3 w - - 0 1', mv: ['b3', 'd5'], attacker: 'white-bishop-b3', defender: 'black-knight-d5', style: 'staff sweep', defeat: 'rear and topple' },
    rook: { fen: '4k3/8/8/3b4/8/8/8/3RK3 w - - 0 1', mv: ['d1', 'd5'], attacker: 'white-rook-d1', defender: 'black-bishop-d5', style: 'hammer slam', defeat: 'kneel and slump' },
    queen: { fen: '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1', mv: ['d1', 'd5'], attacker: 'white-queen-d1', defender: 'black-rook-d5', style: 'spinning staff thrust', defeat: 'crumble' },
    king: { fen: '8/8/8/3q4/4K3/8/8/7k w - - 0 1', mv: ['e4', 'd5'], attacker: 'white-king-e4', defender: 'black-queen-d5', style: 'decisive greatsword blow', defeat: 'twirl and fall' },
  }
  const attackSigs = new Map()
  const defeatSigs = new Map()
  const timing = {}
  for (const [type, c] of Object.entries(SETUPS)) {
    await load(c.fen)
    const homeT = await cam()
    const before = await snap()
    const t0 = Date.now()
    // One in-page animation-frame loop: trigger the capture, then track the PEAK pose change of the attacker
    // while it winds up and strikes, and of the defender while it is defeated (frame by frame, not one instant).
    const m = await page.evaluate(
      (c) =>
        new Promise((resolve) => {
          const A = window.__asciiChess
          const grab = (id) => {
            const p = A.pieces.getById(id)
            const parts = {}
            for (const [n, o] of p.parts) parts[n] = [o.rotation.x, o.rotation.y, o.rotation.z]
            return { parts, pos: p.position.toArray() }
          }
          const delta = (id, rest) => {
            const p = A.pieces.getById(id)
            if (!p) return null
            const named = []
            let rot = 0
            for (const [n, o] of p.parts) {
              const r = rest.parts[n]
              const d = [o.rotation.x - r[0], o.rotation.y - r[1], o.rotation.z - r[2]]
              if (d.some((v) => Math.abs(v) > 0.2)) named.push([n, ...d.map((v) => Math.round(v * 10) / 10)])
              rot += Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2])
            }
            const mo = p.model
            const axes = [Math.abs(mo.rotation.x), Math.abs(mo.rotation.y), Math.abs(mo.rotation.z), Math.abs(mo.scale.x - 1), Math.abs(mo.scale.y - 1)]
            const body = axes.reduce((x, y) => x + y, 0) + Math.abs(mo.position.y)
            const moved = Math.hypot(p.position.x - rest.pos[0], p.position.z - rest.pos[2])
            return { rot, body, moved, score: rot + body, sig: JSON.stringify(named) + '|' + axes.map((v) => Math.round(v * 2) / 2).join(','), axes: axes.map((v) => Math.round(v * 2) / 2).join(',') }
          }
          const restA = grab(c.attacker)
          const restD = grab(c.defender)
          let atk = { score: -1 }
          let def = { body: -1 }
          let defStart = null
          let defEnd = null
          A.session.chess.tryMove({ from: c.mv[0], to: c.mv[1] })
          const tick = (now) => {
            const log = A.view.battle.lastLog
            if (log.includes('anticipation') && !log.includes('impact')) {
              const d = delta(c.attacker, restA)
              if (d && d.score > atk.score) atk = d
            }
            if (log.includes('defeat') && !log.includes('shrink')) {
              const d = delta(c.defender, restD)
              defStart ??= now
              defEnd = now
              if (d && d.body > def.body) def = d
            }
            if (!A.view.animations.busy) return resolve({ atk, def, defDur: defEnd - defStart })
            requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        }),
      c,
    )
    await idle()
    timing[type] = +((Date.now() - t0) / 1000).toFixed(1)
    attackSigs.set(type, m.atk)
    defeatSigs.set(c.defender.split('-')[1], { ...m.def, key: m.def.axes + '|' + Math.round(m.defDur / 150), dur: m.defDur })
    const after = await snap()
    const ok = after.styles.attack === c.style && after.styles.defeat === c.defeat
    const attackerEnd = await model(c.attacker)
    check(`${type} attacks "${c.style}" and its victim (${c.defender.split('-')[1]}) falls "${c.defeat}"; the attacker ends on d5, the victim is gone, everything in sync, camera restored`,
      ok && attackerEnd.square === 'd5' && (await model(c.defender)) === null && after.inSync && after.failures === before.failures && after.battles === before.battles + 1 && sameCam(await cam(), homeT) && !after.locked,
      JSON.stringify({ styles: after.styles, end: attackerEnd, sync: after.inSync }))
    check(`${type}: visible motion at the attack (peak pose change ${m.atk.score.toFixed(1)} rad-units, walked ${m.atk.moved.toFixed(2)} m) and at the defeat (peak body change ${m.def.body.toFixed(1)} over ${(m.defDur / 1000).toFixed(2)} s)`, m.atk.score > 1.0 && m.atk.moved > 0.2 && m.def.body > 0.4 && m.defDur > 300, JSON.stringify({ atk: m.atk.score, moved: m.atk.moved, def: m.def.body, dur: m.defDur }))
  }
  const aSet = new Set([...attackSigs.values()].map((v) => v.sig))
  const dSet = new Set([...defeatSigs.values()].map((v) => v.key))
  check('the six attack poses at their peak are pairwise different (not one animation on six models)', aSet.size === 6, [...attackSigs.entries()].map(([k, v]) => `${k}:${v.sig}`).join('  '))
  check('the five reachable defeats (pawn, knight, bishop, rook, queen; a king can never be captured) are pairwise different (peak body pose and duration)', defeatSigs.size === 5 && dSet.size === 5, [...defeatSigs.entries()].map(([k, v]) => `${k}:${v.key}`).join('  '))
  info('battle wall-clock duration by attacker (s)', timing)
  check('battle durations are sensible (2.5 s to 5 s) and the heavy characters take longer than the quick ones', Object.values(timing).every((t) => t > 2.5 && t < 5) && timing.rook > timing.queen && timing.king > timing.knight, JSON.stringify(timing))

  // ============================================================ C. camera transition is smooth
  await load(SETUPS.rook.fen)
  const camHome = await cam()
  await tryMove('d1', 'd5')
  const samples = []
  const t1 = Date.now()
  while (await page.evaluate(() => window.__asciiChess.view.animations.busy)) {
    samples.push({ t: Date.now() - t1, ...(await cam()) })
    await sleep(40)
  }
  const dists = samples.map((x) => camDist(x, camHome))
  const peak = Math.max(...dists)
  const peakAt = dists.indexOf(peak)
  const steps = dists.slice(1).map((d, i) => Math.abs(d - dists[i]))
  const rising = dists.slice(0, peakAt + 1).every((d, i, a) => i === 0 || d >= a[i - 1] - 0.5)
  const falling = dists.slice(peakAt).every((d, i, a) => i === 0 || d <= a[i - 1] + 0.5)
  check('camera: leaves the gameplay pose, reaches the battle framing, then returns (rises then falls)', peak > 8 && rising && falling && dists.at(-1) < 3, `peak=${peak.toFixed(1)} samples=${samples.length}`)
  check('camera: no jump between consecutive 40 ms samples (smooth, time-eased motion)', Math.max(...steps) < peak * 0.35, `maxStep=${Math.max(...steps).toFixed(2)} peak=${peak.toFixed(1)}`)
  check('camera: stays above the tallest piece (2.14 m) on the whole path', samples.every((x) => x.p[1] > 2.5), `min y=${Math.min(...samples.map((x) => x.p[1])).toFixed(2)}`)
  check('camera: lens widens then narrows back; ends exactly at gameplay pose', samples.some((x) => Math.abs(x.fov - camHome.fov) > 1) && sameCam(await cam(), camHome))

  // ============================================================ D. Restart during a battle
  await page.evaluate(() => window.__asciiChess.session.restart())
  await clickSq('e2'); await clickSq('e4'); await idle(); await clickSq('d7'); await clickSq('d5'); await idle()
  const homeR = await cam()
  await clickSq('e4'); await clickSq('d5')
  await reached('anticipation')
  await sleep(200)
  const mid = await snap()
  check('restart test setup: a battle is genuinely in progress', mid.busy && mid.active && mid.locked)
  const clicked = await button('Restart')
  s = await snap()
  check('RESTART during a battle: the button works; the animation is skipped at once; board is the starting position with 32 characters', clicked && !s.busy && !s.active && !s.locked && s.fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w') && s.models === 32 && s.inSync, JSON.stringify({ busy: s.busy, models: s.models }))
  check('RESTART during a battle: camera exactly home, flash hidden, no failure or recovery was needed', sameCam(await cam(), homeR) && !s.burst && s.failures === 0 && s.recoveries === 0 && s.rebuilds === 0)
  check('RESTART during a battle: every character is at rest (upright, full size) on its square', await page.evaluate(() => window.__asciiChess.pieces.pieces.every((p) => p.visible && Math.abs(p.model.rotation.x) < 1e-9 && Math.abs(p.model.rotation.z) < 1e-9 && Math.abs(p.model.scale.y - 1) < 1e-9 && p.position.y === 0)))

  // ============================================================ E. Undo during a battle
  await clickSq('e2'); await clickSq('e4'); await idle(); await clickSq('d7'); await clickSq('d5'); await idle()
  const fenBefore = (await snap()).fen
  await clickSq('e4'); await clickSq('d5')
  await reached('strike')
  await sleep(60)
  await button('Undo')
  s = await snap()
  const attackerBack = await model('white-pawn-e2')
  const victimBack = await model('black-pawn-d7')
  check('UNDO during a battle: animation skipped, the capture is taken back (FEN equals the position before it)', !s.busy && !s.active && s.fen === fenBefore && s.inSync, s.fen)
  check('UNDO during a battle: the captured pawn is back on d5 (same id), the attacker is back on e4 upright, camera home', victimBack?.square === 'd5' && victimBack.visible && attackerBack?.square === 'e4' && Math.abs(attackerBack.rotX) < 1e-9 && sameCam(await cam(), homeR) && s.models === 32, JSON.stringify({ victimBack, attackerBack }))
  await clickSq('e4'); await clickSq('d5'); await idle()
  check('after an undone battle the same capture can be played again normally', (await snap()).san.at(-1) === 'exd5' && (await model('black-pawn-d7')) === null && (await snap()).inSync)

  // ============================================================ F. failure inside the animation cannot corrupt the board
  await load(SETUPS.queen.fen)
  const homeF = await cam()
  const failsBefore = (await snap()).failures
  await page.evaluate(() => { window.__asciiChess.view.battle.faultAtImpact = () => { throw new Error('injected animation failure') } })
  await tryMove('d1', 'd5')
  await idle()
  s = await snap()
  await page.evaluate(() => { window.__asciiChess.view.battle.faultAtImpact = null })
  const baseFailures = s.failures // the one contained, deliberate failure; later sections must not add any
  const queenEnd = await model('white-queen-d1')
  check('FAULT at impact: contained (1 failure counted, 1 recovery), the chess move stands, defender removed, queen on d5, in sync', s.failures === failsBefore + 1 && s.recoveries >= 1 && s.fen.includes('3Q4') && (await model('black-rook-d5')) === null && queenEnd.square === 'd5' && s.inSync, JSON.stringify({ failures: s.failures, recoveries: s.recoveries, queen: queenEnd }))
  check('FAULT at impact: camera restored, input unlocked, flash hidden, no uncaught error, game still playable', sameCam(await cam(), homeF) && !s.locked && !s.burst && !s.active && !s.busy)
  await load(SETUPS.pawn.fen)
  await tryMove('e4', 'd5')
  await idle()
  check('after a recovered failure the next battle plays normally (no further failures)', (await snap()).failures === failsBefore + 1 && (await snap()).inSync)

  // ============================================================ G. overlapping captures (second move arrives during the first battle)
  await load('k7/8/8/2rp4/4P3/8/8/4K3 w - - 0 1')
  const homeG = await cam()
  const b0 = (await snap()).battles
  await tryMove('e4', 'd5')
  await sleep(500)
  await tryMove('c5', 'd5') // recapture requested while the first battle is still playing
  await idle()
  s = await snap()
  check('OVERLAP: a capture requested during a battle first fast-forwards it; exactly two battles ran, never concurrently', s.battles === b0 + 2 && !s.busy && !s.active, `battles ${b0}->${s.battles}`)
  check('OVERLAP: both captured pawns removed exactly once; the rook stands on d5; 3 characters remain; in sync; camera home', s.models === 3 && (await model('black-rook-c5')).square === 'd5' && s.inSync && s.failures === baseFailures && sameCam(await cam(), homeG))

  // ============================================================ H. special moves
  await load('1n5k/P7/8/8/8/8/8/K7 w - - 0 1')
  await page.evaluate(() => { const S = window.__asciiChess.session; S.clickSquare('a7'); S.clickSquare('b8') })
  await page.evaluate(() => window.__asciiChess.session.choosePromotion('q'))
  await reached('strike')
  const duringPromo = await model('white-pawn-a7')
  await idle()
  s = await snap()
  const promoted = await model('white-pawn-a7')
  check('PROMOTION CAPTURE (axb8=Q): the attacker fights as a pawn, then becomes a queen on b8 keeping its id; knight removed; in sync', duringPromo.type === 'pawn' && promoted.type === 'queen' && promoted.square === 'b8' && (await model('black-knight-b8')) === null && s.inSync && s.failures === baseFailures && s.styles.attack === 'sword chop', JSON.stringify({ duringPromo, promoted }))
  await page.evaluate(() => window.__asciiChess.session.undo())
  check('undo of a promotion capture restores the pawn on a7 and the knight on b8', (await model('white-pawn-a7')).type === 'pawn' && (await model('white-pawn-a7')).square === 'a7' && (await model('black-knight-b8'))?.square === 'b8' && (await snap()).inSync)

  await page.evaluate(() => window.__asciiChess.session.restart())
  for (const m of [['e2', 'e4'], ['a7', 'a6'], ['e4', 'e5'], ['d7', 'd5']]) { await tryMove(...m); await page.evaluate(() => window.__asciiChess.view.animations.completeAll()) }
  const bEp = (await snap()).battles
  await tryMove('e5', 'd6')
  await reached('impact')
  const epDuring = await model('black-pawn-d7')
  await idle()
  s = await snap()
  check('EN PASSANT: it is a battle; the victim is the pawn on d5 (not on d6); attacker ends on d6; in sync', s.battles === bEp + 1 && epDuring?.square === 'd5' && (await model('black-pawn-d7')) === null && (await model('white-pawn-e2')).square === 'd6' && s.inSync, JSON.stringify({ epDuring }))

  await load('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
  const bCastle = (await snap()).battles
  await tryMove('e1', 'g1')
  await sleep(100)
  const castleBusy = await snap()
  await idle()
  s = await snap()
  check('CASTLING is not a capture: no battle, camera never leaves home, both king and rook slide', s.battles === bCastle && !castleBusy.active && (await model('white-king-e1')).square === 'g1' && (await model('white-rook-h1')).square === 'f1' && s.inSync && (await cam()).fov === 28)
  await load('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
  const bQuiet = (await snap()).battles
  await tryMove('e2', 'e4'); await idle()
  check('an ordinary non-capturing move starts no battle', (await snap()).battles === bQuiet)

  // ============================================================ I. resource behaviour
  const heap = async () => page.evaluate(() => { window.gc(); return performance.memory.usedJSHeapSize })
  await load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
  const h0 = await heap()
  const ids0 = await snap()
  for (let i = 0; i < 40; i++) {
    await page.evaluate(() => {
      const A = window.__asciiChess
      A.session.chess.load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
      A.view.animations.completeAll()
      A.session.chess.tryMove({ from: 'e4', to: 'd5' })
      A.view.animations.completeAll()
    })
  }
  const h1 = await heap()
  const sEnd = await snap()
  check('40 battles fast-forwarded back to back: JS heap growth < 6 MB after GC (no leak of sequences, animators or poses)', (h1 - h0) / 1048576 < 6, `${((h1 - h0) / 1048576).toFixed(2)} MB`)
  check('40 battles: shared geometry cache did not grow, flash still one mesh set, camera home, nothing active', sEnd.geoms === ids0.geoms && sEnd.battles >= ids0.battles + 40 && !sEnd.active && !sEnd.burst && (await cam()).fov === 28)

  check('no uncaught errors or console problems across all battle tests', problems.filter((p) => !/injected animation failure/.test(p)).length === 0, problems.join(' | ').slice(0, 400))
  await browser.close()
}

// ---------------------------------------------------------------------------
section = '13 battle skip, animation modes, camera and live playback (task 008)'
{
  const { Chess } = await import('chess.js')
  const { SETUPS } = await import('./playback.mjs')
  const { recordPlayback, analyze } = await import('./playback-lib.mjs')
  const browser = await launch()
  const { page, problems } = await openPage(browser, BASE + '/#/play')
  await sleep(2500)

  const idle = () => page.waitForFunction(() => !window.__asciiChess.view.animations.busy, { timeout: 15000 })
  const tryMove = (from, to, promotion) => page.evaluate((m) => window.__asciiChess.session.chess.tryMove(m).ok, { from, to, promotion })
  const load = async (fen) => {
    await page.evaluate((fen) => { window.__asciiChess.session.chess.load(fen); window.__asciiChess.view.animations.completeAll() }, fen)
    await sleep(200)
  }
  const mode = (m) => page.evaluate((m) => window.__asciiChess.session.setAnimationMode(m), m)
  const state = () =>
    page.evaluate(() => {
      const A = window.__asciiChess
      const s = A.session.getSnapshot()
      return {
        fen: s.chess.fen, san: s.chess.history.map((m) => m.san), locked: s.inputLocked, battleActive: s.battleActive, mode: s.animationMode,
        count: A.pieces.count, inSync: A.view.synchronizer.isInSync(), rebuilds: A.view.synchronizer.rebuilds, recoveries: A.view.synchronizer.recoveries,
        busy: A.view.animations.busy, active: A.view.animations.activeCount, failures: A.view.animations.failures, battles: A.view.battle.battlesStarted,
        battleActiveDirector: A.view.battle.isActive, burst: A.view.battle.burst.visible, created: A.pieces.createdCount,
        geoms: A.pieces.factory.geometries.size, sceneChildren: A.scene.children.length, styles: A.view.battle.lastStyles,
      }
    })
  const cam = () => page.evaluate(() => { const A = window.__asciiChess; const c = A.camera; return { p: c.position.toArray(), q: c.quaternion.toArray(), fov: c.fov, ov: A.cameraManager.overrideDistance, dist: A.cameraManager.distance } })
  const sameCam = (a, b) => a.p.every((v, i) => Math.abs(v - b.p[i]) < 1e-9) && a.q.every((v, i) => Math.abs(v - b.q[i]) < 1e-9) && a.fov === b.fov && b.ov === null
  const glCounts = () => page.evaluate(() => { const l = window.__qa.live(); delete l.query; return JSON.stringify(l) })
  const skipButton = () => page.$('.skip-battle')
  const PAWN = SETUPS.pawn
  const radios = () => page.evaluate(() => [...document.querySelectorAll('input[name="animation-mode"]')].map((r) => ({ value: r.value, checked: r.checked })))

  // =================================================== A. preference control + persistence (real clicks, real reload)
  check('the animation preference is a labelled radio group (Full / Reduced / Off), default Full on a fresh profile', JSON.stringify(await radios()) === JSON.stringify([{ value: 'full', checked: true }, { value: 'reduced', checked: false }, { value: 'off', checked: false }]), JSON.stringify(await radios()))
  check('the group has an accessible name ("Animation") and the options are reachable', await page.evaluate(() => { const f = document.querySelector('fieldset.anim-pref'); return !!f && f.querySelector('legend')?.textContent === 'Animation' && [...f.querySelectorAll('input')].every((i) => i.type === 'radio') }))
  const clickMode = async (label) => {
    const ok = await page.evaluate((label) => { const l = [...document.querySelectorAll('.anim-pref-options label')].find((x) => x.textContent.trim() === label); if (!l) return false; l.click(); return true }, label)
    await sleep(120)
    return ok
  }
  await clickMode('Reduced')
  check('clicking Reduced selects it (session + stored)', (await state()).mode === 'reduced' && (await page.evaluate(() => localStorage.getItem('ascii-chess.animation-mode'))) === 'reduced' && (await radios()).find((r) => r.checked).value === 'reduced')
  await page.reload({ waitUntil: 'load' })
  await sleep(2500)
  check('PERSISTENCE: after a real page reload the choice is still Reduced (control and game)', (await state()).mode === 'reduced' && (await radios()).find((r) => r.checked).value === 'reduced')
  await clickMode('Off')
  await page.reload({ waitUntil: 'load' })
  await sleep(2500)
  check('PERSISTENCE: Off survives a reload too', (await state()).mode === 'off' && (await radios()).find((r) => r.checked).value === 'off')
  await page.evaluate(() => localStorage.setItem('ascii-chess.animation-mode', 'banana'))
  await page.reload({ waitUntil: 'load' })
  await sleep(2500)
  check('a corrupt stored value is ignored: the game starts in Full', (await state()).mode === 'full')
  // keyboard use of the radio group: focus it and use the arrow keys
  await page.evaluate(() => document.querySelector('input[name="animation-mode"][value="full"]').focus())
  await page.keyboard.press('ArrowRight')
  await sleep(150)
  check('the preference is keyboard operable (arrow keys move the selection)', (await state()).mode === 'reduced', (await state()).mode)
  await mode('full')
  await sleep(100)

  // =================================================== B. skip control: visibility, layout, keyboard
  await load(PAWN.fen)
  check('the Skip control is NOT shown when no battle is playing', (await skipButton()) === null)
  const home = await cam()
  const pre = await state()
  await tryMove('e4', 'd5')
  await page.waitForSelector('.skip-battle', { timeout: 3000 })
  const btn = await page.evaluate(() => {
    const b = document.querySelector('.skip-battle')
    const r = b.getBoundingClientRect()
    const cr = document.querySelector('canvas.renderer-canvas').getBoundingClientRect()
    return {
      text: b.textContent.trim(), type: b.tagName, focusable: b.tabIndex >= 0, label: b.getAttribute('aria-keyshortcuts'),
      overlapsCanvas: !(r.right <= cr.left || r.left >= cr.right || r.bottom <= cr.top || r.top >= cr.bottom),
      inWindow: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b || b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)),
      status: document.querySelector('.battle-status')?.getAttribute('role'),
    }
  })
  check('while a battle plays a clearly labelled "Skip battle" BUTTON is visible, focusable and clickable (not covered)', btn.text.startsWith('Skip battle') && btn.type === 'BUTTON' && btn.focusable && btn.inWindow && btn.hit, JSON.stringify(btn))
  check('it sits in the side panel and does NOT overlap the 3D viewport', btn.overlapsCanvas === false)
  check('it announces the shortcut and the battle state to assistive tech (aria-keyshortcuts, role=status region)', btn.label === 'Escape' && btn.status === 'status')
  // keyboard: Tab to it (focus), Enter activates
  await page.evaluate(() => document.querySelector('.skip-battle').focus())
  check('the button takes keyboard focus', await page.evaluate(() => document.activeElement === document.querySelector('.skip-battle')))
  await page.keyboard.press('Enter')
  await sleep(60)
  let s = await state()
  check('pressing Enter on the focused Skip button resolves the battle at once: idle, unlocked, one move (exd5), in sync', !s.busy && !s.locked && !s.battleActive && s.san.length === pre.san.length + 1 && s.san.at(-1) === 'exd5' && s.inSync && s.count === 3, JSON.stringify({ busy: s.busy, locked: s.locked, san: s.san }))
  check('the camera is back at the exact gameplay pose, override cleared', sameCam(await cam(), home))
  await sleep(120)
  check('the Skip button disappears once the battle is over', (await skipButton()) === null)
  check('the board is playable straight after: a click selects a piece (real mouse)', await (async () => {
    await page.evaluate(() => window.__asciiChess.session.chess.load('4k3/8/8/8/4P3/8/8/4K3 w - - 0 1'))
    await sleep(200)
    const p = await page.evaluate(() => window.__asciiChess.view.clickPointFor('e4'))
    if (!p) return false
    await page.mouse.click(p.x, p.y)
    await sleep(100)
    return (await state()).fen.length > 0 && (await page.evaluate(() => window.__asciiChess.session.getSnapshot().selected)) === 'e4'
  })())

  // Escape shortcut
  await load(PAWN.fen)
  await tryMove('e4', 'd5')
  await page.waitForSelector('.skip-battle')
  await sleep(300)
  await page.keyboard.press('Escape')
  await sleep(60)
  s = await state()
  check('Escape skips a running battle too', !s.busy && !s.battleActive && s.san.at(-1) === 'exd5')

  // =================================================== C. skip during each major phase, real chess end state
  const phases = ['camera-in', 'turn', 'approach', 'anticipation', 'strike', 'impact', 'defeat', 'shrink', 'camera-out']
  const skipAt = (fen, move, label, promotion) =>
    page.evaluate(async (fen, move, label, promotion) => {
      const A = window.__asciiChess
      const coords = await import('/src/renderer/board/BoardCoordinates.ts')
      A.session.chess.load(fen)
      A.view.animations.completeAll()
      await new Promise((r) => setTimeout(r, 150))
      const c0 = A.camera.position.toArray()
      const defender = A.pieces.getPieceAt(move[1])
      const attacker = A.pieces.getPieceAt(move[0])
      const defenderId = A.pieces.ids.find((id) => A.pieces.getById(id) === defender)
      const failures = A.view.animations.failures
      const battles = A.view.battle.battlesStarted
      const hist = A.session.chess.state.history.length
      const ok = A.session.chess.tryMove({ from: move[0], to: move[1], promotion }).ok
      const fenAfterMove = A.session.chess.state.fen
      const reached = await new Promise((res) => {
        const t0 = performance.now()
        const tick = () => {
          const lg = A.view.battle.lastLog
          if (A.view.battle.isActive && lg.includes(label)) { A.session.skipAnimation(); res(true) } else if (performance.now() - t0 > 12000 || !A.view.animations.busy) res(false)
          else requestAnimationFrame(tick)
        }
        tick()
      })
      const target = coords.squareToWorld(move[1])
      const m = A.pieces.getPieceAt(move[1])
      return {
        ok, reached, busy: A.view.animations.busy, active: A.view.animations.activeCount, battleActive: A.view.battle.isActive, burst: A.view.battle.burst.visible,
        locked: A.session.getSnapshot().inputLocked, uiBattle: A.session.getSnapshot().battleActive,
        defenderGone: A.pieces.getById(defenderId) === undefined, standing: m && m === attacker, type: m?.pieceType,
        px: m ? Math.abs(m.position.x - target.x) : 9, pz: m ? Math.abs(m.position.z - target.z) : 9, py: m ? Math.abs(m.position.y) : 9,
        yaw: m ? Math.abs(m.rotation.y - A.pieces.facingYaw(m.pieceType, m.side, move[1])) : 9,
        modelRest: m ? m.model.rotation.x === 0 && m.model.scale.y === 1 && m.model.position.y === 0 : false,
        camOver: A.cameraManager.overrideDistance, camFov: A.camera.fov, camMoved: Math.hypot(...A.camera.position.toArray().map((v, i) => v - c0[i])),
        failures: A.view.animations.failures - failures, battlesDelta: A.view.battle.battlesStarted - battles, histDelta: A.session.chess.state.history.length - hist,
        fenSame: A.session.chess.state.fen === fenAfterMove, inSync: A.view.synchronizer.isInSync(), count: A.pieces.count, battlesNow: A.view.battle.battlesStarted,
      }
    }, fen, move, label, promotion)
  for (const m of ['full', 'reduced']) {
    await mode(m)
    const bad = []
    for (const label of m === 'full' ? phases : ['camera-in', 'approach', 'anticipation', 'strike', 'impact', 'defeat', 'camera-out']) {
      const r = await skipAt(PAWN.fen, PAWN.move, label)
      const ok = r.ok && r.reached && !r.busy && r.active === 0 && !r.battleActive && !r.burst && !r.locked && !r.uiBattle && r.defenderGone && r.standing && r.type === 'pawn' &&
        r.px < 1e-9 && r.pz < 1e-9 && r.py < 1e-9 && r.yaw < 1e-9 && r.modelRest && r.camOver === null && r.camFov === 28 && r.camMoved < 1e-9 && r.failures === 0 && r.battlesDelta === 1 && r.histDelta === 1 && r.fenSame && r.inSync && r.count === 3
      if (!ok) bad.push(label + ':' + JSON.stringify(r))
    }
    check(`SKIP in ${m} mode at every phase: resolved at once, attacker on d5 at rest pose, defender removed, burst hidden, camera exactly restored, input unlocked, no failures, one move`, bad.length === 0, bad[0] ?? '')
  }
  await mode('full')
  {
    const bad = []
    for (const [type, st] of Object.entries(SETUPS)) {
      const r = await skipAt(st.fen, st.move, 'strike')
      if (!(r.reached && r.defenderGone && r.standing && r.type === type && r.px < 1e-9 && r.pz < 1e-9 && r.camMoved < 1e-9 && r.inSync && !r.busy && r.failures === 0)) bad.push(type + ':' + JSON.stringify(r))
    }
    check('SKIP during the strike works for all six attackers (pawn, knight, bishop, rook, queen, king)', bad.length === 0, bad[0] ?? '')
  }
  // promotion capture: skipped mid-battle
  {
    const PROMO = '1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1'
    const bad = []
    for (const m of ['full', 'reduced']) {
      await mode(m)
      const r = await skipAt(PROMO, ['a7', 'b8'], 'anticipation', 'q')
      const t = await page.evaluate(() => { const p = window.__asciiChess.pieces.getPieceAt('b8'); return { type: p?.pieceType, side: p?.side, a7: window.__asciiChess.pieces.getPieceAt('a7') === undefined, sync: window.__asciiChess.view.synchronizer.isInSync(), san: window.__asciiChess.session.chess.state.history.at(-1)?.san } })
      if (!(r.reached && r.defenderGone && t.type === 'queen' && t.side === 'white' && t.a7 && t.sync && t.san === 'axb8=Q+' && r.camMoved < 1e-9 && r.failures === 0)) bad.push(m + ':' + JSON.stringify([r.reached, r.defenderGone, t]))
    }
    check('PROMOTION capture skipped mid-battle (full and reduced): the pawn ends as a white queen on b8, rook gone, a7 empty, SAN axb8=Q+, in sync', bad.length === 0, bad[0] ?? '')
  }
  await mode('full')

  // =================================================== D. repeated skip, no duplicate execution
  await load(PAWN.fen)
  const base = await state()
  await tryMove('e4', 'd5')
  await page.waitForSelector('.skip-battle')
  await page.evaluate(() => { const b = document.querySelector('.skip-battle'); for (let i = 0; i < 5; i++) b.click(); for (let i = 0; i < 5; i++) window.__asciiChess.session.skipAnimation() })
  await sleep(100)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  for (let i = 0; i < 3; i++) await page.evaluate(() => window.__asciiChess.session.skipAnimation()) // nothing running now
  await sleep(200)
  s = await state()
  check('SKIP IS REPEATABLE: 5 clicks + 5 API calls + 2x Escape + 3 idle calls -> exactly one capture, one move in history, no failures, still in sync', s.san.length === base.san.length + 1 && s.battles === base.battles + 1 && s.failures === base.failures && s.count === 3 && s.inSync && !s.busy, JSON.stringify({ san: s.san, battles: s.battles - base.battles, failures: s.failures }))
  check('skipping with nothing playing does nothing at all (no move, no state change)', await page.evaluate(() => { const A = window.__asciiChess; const f = A.session.chess.state.fen; const r = A.session.skipAnimation(); return f === A.session.chess.state.fen && r === true }))

  // =================================================== E. cleanup, no leaks across many skipped / animated captures
  await load(PAWN.fen)
  await mode('full')
  await tryMove('e4', 'd5'); await idle()
  const gl1 = await glCounts()
  const s1 = await state()
  for (let i = 0; i < 12; i++) {
    await mode(i % 3 === 0 ? 'full' : i % 3 === 1 ? 'reduced' : 'off')
    await page.evaluate(() => window.__asciiChess.session.chess.load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'))
    await sleep(60)
    await tryMove('e4', 'd5')
    await sleep(i % 3 === 0 ? 700 : 150)
    await page.evaluate(() => window.__asciiChess.session.skipAnimation())
    await sleep(30)
  }
  await mode('full')
  await sleep(300)
  const s2 = await state()
  const gl2 = await glCounts()
  check('LEAKS: after 12 captures (skipped at varying moments, all three modes) there are no running animators, no active battle, burst hidden', s2.active === 0 && !s2.battleActiveDirector && !s2.burst && !s2.busy, JSON.stringify({ active: s2.active, burst: s2.burst }))
  check('LEAKS: no new GPU objects (buffers, textures, programs, targets) and no new geometry, characters or scene objects', gl1 === gl2 && s2.geoms === s1.geoms && s2.sceneChildren === s1.sceneChildren && s2.failures === s1.failures, `${gl1} vs ${gl2}; geoms ${s1.geoms}/${s2.geoms}; scene ${s1.sceneChildren}/${s2.sceneChildren}`)

  // =================================================== F. undo / restart after a skipped battle
  await load(PAWN.fen)
  const beforeCapture = await state()
  await tryMove('e4', 'd5')
  await sleep(500)
  await page.evaluate(() => window.__asciiChess.session.skipAnimation())
  await sleep(50)
  await page.evaluate(() => window.__asciiChess.session.undo())
  await sleep(100)
  s = await state()
  const restored = await page.evaluate(() => { const A = window.__asciiChess; const d = A.pieces.getPieceAt('d5'); const a = A.pieces.getPieceAt('e4'); return { d: d && { side: d.side, type: d.pieceType, visible: d.visible, scale: d.model.scale.toArray().join(), rot: d.model.rotation.x }, a: a && { side: a.side, type: a.pieceType } } })
  check('UNDO after a skipped battle: FEN is exactly the pre-capture position, the captured pawn is back on d5 (visible, full size, upright), the attacker is back on e4', s.fen === beforeCapture.fen && s.count === 4 && s.inSync && restored.d?.side === 'black' && restored.d?.visible === true && restored.d?.scale === '1,1,1' && restored.d?.rot === 0 && restored.a?.side === 'white', JSON.stringify(restored))
  await tryMove('e4', 'd5'); await sleep(300)
  await page.evaluate(() => window.__asciiChess.session.skipAnimation())
  await sleep(50)
  check('and the same capture can be played and skipped again after the undo', (await state()).san.at(-1) === 'exd5' && (await state()).inSync)
  await page.evaluate(() => window.__asciiChess.session.restart())
  await sleep(150)
  s = await state()
  check('RESTART after a skipped battle: the initial position with all 32 characters, in sync, camera at gameplay pose', s.fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR') && s.count === 32 && s.inSync && !s.busy && sameCam(await cam(), home))
  // undo/restart while the battle is still running (not skipped first)
  await load(PAWN.fen)
  await tryMove('e4', 'd5'); await sleep(900)
  await page.evaluate(() => window.__asciiChess.session.undo())
  await sleep(100)
  s = await state()
  check('UNDO in the middle of a battle (without skipping first) leaves a clean, restored position and camera', s.fen === beforeCapture.fen && s.count === 4 && s.inSync && !s.busy && !s.battleActive && sameCam(await cam(), home))

  // =================================================== G. the three modes: behaviour and identical chess
  // Off: immediate, no animation work.
  await mode('off')
  await load(PAWN.fen)
  const offCam = await cam()
  const off = await page.evaluate(async () => {
    const A = window.__asciiChess
    const counts = { add: 0, blend: 0, burst: 0, busyUpdates: 0 }
    const v = A.view
    const origAdd = v.animations.add.bind(v.animations)
    v.animations.add = (...a) => { counts.add++; return origAdd(...a) }
    const origBlend = v.battle.camera.blend.bind(v.battle.camera)
    v.battle.camera.blend = (p) => { counts.blend++; return origBlend(p) }
    const origShow = v.battle.burst.show.bind(v.battle.burst)
    v.battle.burst.show = (...a) => { counts.burst++; return origShow(...a) }
    const origUpdate = v.animations.update.bind(v.animations)
    v.animations.update = (dt) => { if (v.animations.busy) counts.busyUpdates++; return origUpdate(dt) }
    const battles = v.battle.battlesStarted
    const ok = A.session.chess.tryMove({ from: 'e4', to: 'd5' }).ok
    const sync = { busy: v.animations.busy, active: v.animations.activeCount, locked: A.session.getSnapshot().inputLocked, inSync: v.synchronizer.isInSync(), count: A.pieces.count, at: A.pieces.getPieceAt('d5')?.side, e4: A.pieces.getPieceAt('e4') === undefined, battles: v.battle.battlesStarted - battles, active2: v.battle.isActive }
    await new Promise((r) => setTimeout(r, 1500)) // a second of real frames
    const out = { ok, sync, counts: { ...counts }, busyAfter: v.animations.busy }
    v.animations.add = origAdd; v.battle.camera.blend = origBlend; v.battle.burst.show = origShow; v.animations.update = origUpdate
    return out
  })
  check('OFF: the capture resolves IMMEDIATELY (same tick): no animator, no battle, input never locked, board already final (attacker on d5, e4 empty, 3 characters left), in sync', off.ok && !off.sync.busy && off.sync.active === 0 && !off.sync.locked && off.sync.inSync && off.sync.count === 3 && off.sync.at === 'white' && off.sync.e4 && off.sync.battles === 0 && !off.sync.active2, JSON.stringify(off.sync))
  check('OFF: no animation loop activity - over 1.5 s of frames nothing was added to the animation manager, the battle camera was never blended, the flash never shown, no frame found anything running', off.counts.add === 0 && off.counts.blend === 0 && off.counts.burst === 0 && off.counts.busyUpdates === 0 && !off.busyAfter, JSON.stringify(off.counts))
  check('OFF: the camera does not move at all', sameCam(await cam(), offCam))
  // Off also covers ordinary moves and castling (no sliding), with the same chess result.
  await load('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
  const castle = await page.evaluate(() => { const A = window.__asciiChess; const ok = A.session.chess.tryMove({ from: 'e1', to: 'g1' }).ok; return { ok, busy: A.view.animations.busy, rookAtF1: A.pieces.getPieceAt('f1')?.pieceType, kingAtG1: A.pieces.getPieceAt('g1')?.pieceType, inSync: A.view.synchronizer.isInSync() } })
  check('OFF: castling and ordinary moves also land instantly and correctly', castle.ok && !castle.busy && castle.rookAtF1 === 'rook' && castle.kingAtG1 === 'king' && castle.inSync, JSON.stringify(castle))

  // Reduced: real-time duration (wall clock) and phases.
  await mode('reduced')
  await load(PAWN.fen)
  const t0 = Date.now()
  await tryMove('e4', 'd5')
  await page.waitForFunction(() => !window.__asciiChess.view.animations.busy, { timeout: 8000, polling: 16 })
  const redMs = Date.now() - t0
  const redInfo = await page.evaluate(() => ({ log: window.__asciiChess.view.battle.lastLog.filter(Boolean).join('>'), styles: window.__asciiChess.view.battle.lastStyles }))
  check('REDUCED completes in about 1 s of real time and passes through camera, approach, anticipation, strike, impact, defeat, camera-out', redMs > 600 && redMs < 1700 && ['camera-in', 'approach', 'anticipation', 'strike', 'impact', 'defeat', 'camera-out'].every((l) => redInfo.log.includes(l)), `${redMs} ms ${redInfo.log}`)
  check('REDUCED uses the reduced choreography (style reported as reduced)', redInfo.styles.attack.includes('reduced') && redInfo.styles.defeat.includes('reduced'), JSON.stringify(redInfo.styles))

  // Identical chess across modes: castling both sides, en passant, several captures, then compare everything.
  const chess = new Chess()
  const script = 'e4 a6 e5 d5 exd6 exd6 Nf3 Nf6 Be2 Be7 O-O O-O Nc3 Nc6 d4 Bg4 d5 Nb4 a3 Nbxd5'.split(' ').map((san) => { const m = chess.move(san); return { from: m.from, to: m.to, promotion: m.promotion } })
  const finals = {}
  for (const m of ['off', 'reduced', 'full']) {
    await mode(m)
    await page.evaluate(() => window.__asciiChess.session.restart())
    await sleep(200)
    const battles0 = await page.evaluate(() => window.__asciiChess.view.battle.battlesStarted)
    const tm = Date.now()
    for (const mv of script) {
      const ok = await tryMove(mv.from, mv.to, mv.promotion)
      if (!ok) throw new Error('script move rejected in ' + m)
      await idle()
    }
    const ms = Date.now() - tm
    finals[m] = await page.evaluate(() => {
      const A = window.__asciiChess
      const board = []
      for (const id of A.pieces.ids) { const p = A.pieces.getById(id); board.push(`${p.square}:${p.side[0]}${p.pieceType}`) }
      return { fen: A.session.chess.state.fen, san: A.session.chess.state.history.map((x) => x.san).join(' '), board: board.sort().join(','), inSync: A.view.synchronizer.isInSync(), count: A.pieces.count, failures: A.view.animations.failures, rebuilds: A.view.synchronizer.rebuilds, recoveries: A.view.synchronizer.recoveries, battles: A.view.battle.battlesStarted }
    })
    finals[m].battles -= battles0
    finals[m].ms = ms
  }
  info('script of 20 plies (5 captures incl. en passant, 2 castlings) wall time per mode', Object.fromEntries(Object.entries(finals).map(([k, v]) => [k, v.ms])))
  check('ALL MODES, IDENTICAL CHESS: after the same 20-ply game (en passant, both castlings, captures) FEN, move list and the characters on every square are identical in Off, Reduced and Full', finals.off.fen === finals.reduced.fen && finals.reduced.fen === finals.full.fen && finals.off.san === finals.full.san && finals.off.board === finals.reduced.board && finals.reduced.board === finals.full.board && finals.off.fen === chess.fen(), `${finals.off.fen} | ${finals.full.fen}`)
  check('ALL MODES: every scene in sync with chess.js, 0 identity rebuilds, 0 recoveries, 0 animation failures; Off played no battle, Reduced and Full played one per capture', Object.values(finals).every((f) => f.inSync && f.rebuilds === 0 && f.recoveries === 0 && f.failures === 0) && finals.off.battles === 0 && finals.reduced.battles === finals.full.battles && finals.full.battles >= 3, JSON.stringify(Object.fromEntries(Object.entries(finals).map(([k, v]) => [k, v.battles]))))
  check('Off finishes the whole game far faster than Reduced, and Reduced far faster than Full', finals.off.ms < finals.reduced.ms && finals.reduced.ms < finals.full.ms, JSON.stringify(Object.fromEntries(Object.entries(finals).map(([k, v]) => [k, v.ms]))))

  // Promotion capture in each mode, played to completion (no skip).
  {
    const results = {}
    for (const m of ['off', 'reduced', 'full']) {
      await mode(m)
      await load('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1')
      await tryMove('a7', 'b8', 'q')
      await idle()
      results[m] = await page.evaluate(() => { const A = window.__asciiChess; const p = A.pieces.getPieceAt('b8'); return { fen: A.session.chess.state.fen, type: p?.pieceType, side: p?.side, a7: A.pieces.getPieceAt('a7') === undefined, count: A.pieces.count, sync: A.view.synchronizer.isInSync(), failures: A.view.animations.failures } })
    }
    check('PROMOTION capture in Off, Reduced and Full: always a white queen on b8, rook gone, identical FEN', Object.values(results).every((r) => r.type === 'queen' && r.side === 'white' && r.a7 && r.count === 3 && r.sync && r.failures === 0) && new Set(Object.values(results).map((r) => r.fen)).size === 1, JSON.stringify(results))
  }

  // =================================================== H. changing the setting during play
  await mode('full')
  await load(PAWN.fen)
  await tryMove('e4', 'd5')
  await sleep(700)
  await clickMode('Off') // a REAL click on the control, mid-battle
  await sleep(100)
  s = await state()
  check('switching to Off in the middle of a Full battle (real click) finishes it at once: idle, unlocked, board final, camera restored', !s.busy && !s.locked && !s.battleActive && s.inSync && s.count === 3 && sameCam(await cam(), home) && s.mode === 'off', JSON.stringify({ busy: s.busy, count: s.count }))
  await load(PAWN.fen)
  const b0 = (await state()).battles
  await tryMove('e4', 'd5')
  check('after switching to Off the next capture is immediate (no battle started)', (await state()).battles === b0 && !(await state()).busy)
  await clickMode('Full')
  await load(PAWN.fen)
  await tryMove('e4', 'd5')
  await sleep(300)
  s = await state()
  check('switching back to Full (real click): the next capture is a full battle again', s.battles === b0 + 1 && s.busy && s.battleActive && !s.styles.attack.includes('reduced'), JSON.stringify(s.styles))
  await clickMode('Reduced') // mid-battle: the running battle is not disturbed
  await sleep(200)
  s = await state()
  check('changing Full -> Reduced during a battle does not disturb it (it plays on, still locked); the setting applies from the next capture', s.busy && s.locked && s.mode === 'reduced')
  await page.evaluate(() => window.__asciiChess.session.skipAnimation())
  await load(PAWN.fen)
  await tryMove('e4', 'd5')
  await sleep(150)
  check('and the next capture is the reduced choreography', (await state()).styles.attack.includes('reduced'))
  await page.evaluate(() => window.__asciiChess.session.skipAnimation())
  await mode('full')

  // =================================================== I. zoom preservation
  await load(PAWN.fen)
  await page.evaluate(() => window.__asciiChess.cameraManager.setZoom(1.5))
  await sleep(150)
  const zoomHome = await cam()
  await tryMove('e4', 'd5')
  await sleep(1200)
  const zoomMid = await cam()
  await page.evaluate(() => window.__asciiChess.session.skipAnimation())
  await sleep(50)
  const zoomEnd = await cam()
  check('ZOOM: at zoom 1.5 the battle camera starts from the zoomed pose, and after a skipped battle the camera is exactly the zoom-1.5 gameplay pose again', zoomMid.ov !== null && sameCam(zoomEnd, zoomHome), `dist ${zoomHome.dist.toFixed(2)} -> ${zoomEnd.dist.toFixed(2)}`)
  await load(PAWN.fen)
  await tryMove('e4', 'd5')
  await sleep(1000)
  await page.evaluate(() => window.__asciiChess.cameraManager.setZoom(1.2)) // the user changes zoom during the battle
  await page.evaluate(() => window.__asciiChess.session.skipAnimation())
  await sleep(50)
  const zoomChanged = await cam()
  check('ZOOM changed during a battle is respected afterwards (no snap back to the old zoom)', Math.abs(zoomChanged.dist - zoomHome.dist * 1.5 / 1.2) < 1e-6 && zoomChanged.ov === null, `dist=${zoomChanged.dist.toFixed(3)} expected ${(zoomHome.dist * 1.5 / 1.2).toFixed(3)}`)
  await page.evaluate(() => window.__asciiChess.cameraManager.setZoom(1))

  // =================================================== J. React does not render per frame during a battle
  await load(PAWN.fen)
  const renders = await page.evaluate(async () => {
    const A = window.__asciiChess
    let snapshots = 0
    const off = A.session.subscribe(() => snapshots++)
    const panel = document.querySelector('.game-panel')
    let mutations = 0
    A.session.chess.tryMove({ from: 'e4', to: 'd5' })
    await new Promise((r) => setTimeout(r, 400)) // let the start-of-battle render settle
    const obs = new MutationObserver((l) => (mutations += l.length))
    obs.observe(panel, { subtree: true, childList: true, characterData: true, attributes: true })
    await new Promise((r) => setTimeout(r, 1800)) // the middle of a 3 s battle: ~110 frames
    obs.disconnect()
    A.view.animations.completeAll()
    off()
    return { snapshots, mutations }
  })
  check('REACT: a full battle publishes only a handful of snapshots (lock, battle on/off), and the game panel DOM is not touched at all during ~110 animation frames', renders.snapshots <= 6 && renders.mutations === 0, JSON.stringify(renders))

  // =================================================== K. small screens
  {
    await page.setViewport({ width: 700, height: 900 })
    await sleep(500)
    await load(PAWN.fen)
    await tryMove('e4', 'd5')
    await page.waitForSelector('.skip-battle')
    await sleep(200)
    const small = await page.evaluate(() => {
      const b = document.querySelector('.skip-battle')
      const r = b.getBoundingClientRect()
      const radios = [...document.querySelectorAll('fieldset.anim-pref:not(.visual-pref) .anim-pref-options label')].map((l) => { const x = l.getBoundingClientRect(); return x.width > 0 && x.right <= innerWidth && x.left >= 0 })
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return { rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], visible: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && r.left >= 0, hit: top === b || b.contains(top), radios, scrollX: document.documentElement.scrollWidth > innerWidth }
    })
    check('SMALL SCREEN (700 px wide): the Skip button is fully on screen without scrolling and clickable, the preference options fit, no horizontal page scroll', small.visible && small.hit && small.radios.length === 3 && small.radios.every(Boolean) && !small.scrollX, JSON.stringify(small))
    await page.click('.skip-battle')
    await sleep(100)
    check('and clicking it there skips the battle', !(await state()).busy)
    await page.setViewport({ width: 1500, height: 900 })
    await sleep(400)
  }

  check('no console problems in this section', problems.length === 0, problems.join(' | ').slice(0, 300))

  // =================================================== L. LIVE PLAYBACK VALIDATION (stepped at 30 fps, real scene)
  {
    await page.evaluate(() => window.__asciiChess.session.restart())
    const rows = []
    for (const m of ['full', 'reduced']) {
      for (const [type, st] of Object.entries(SETUPS)) {
        const rec = await recordPlayback(page, { ...st, mode: m })
        const a = analyze(rec)
        rows.push({ m, type, a })
      }
    }
    const fails = (pred) => rows.filter((r) => !pred(r)).map((r) => `${r.m}/${r.type}`)
    const fmt = (xs) => xs.join(', ')
    const dur = rows.map((r) => `${r.m[0]}:${r.type}=${r.a.duration.toFixed(2)}`).join(' ')
    info('playback durations (s)', dur)
    let f
    f = fails((r) => r.m === 'full' ? r.a.duration > 2.5 && r.a.duration < 4.5 : r.a.duration > 0.6 && r.a.duration < 1.2)
    check('PLAYBACK duration: Full 2.5-4.5 s, Reduced 0.6-1.2 s, for all six attackers', f.length === 0, fmt(f) + ' | ' + dur)
    f = fails((r) => r.a.camera.restoredExactly && r.a.after.cam.ov === null)
    check('PLAYBACK camera restoration: after every battle the camera equals the starting gameplay pose bit for bit (position, rotation, lens, override cleared)', f.length === 0, fmt(f))
    f = fails((r) => r.a.spikes.camera.length === 0 && r.a.spikes.cameraRotation.length === 0 && r.a.camera.maxRotStep < 0.5 && r.a.camera.maxFovStep < 3)
    check('PLAYBACK camera continuity at 30 fps: no discontinuity (a frame far larger than both neighbours) in position or rotation, no frame turns the view by more than 0.5 rad, no lens jump', f.length === 0, fmt(f) + ' ' + JSON.stringify(rows.map((r) => +r.a.camera.maxRotStep.toFixed(2))))
    f = fails((r) => r.a.camera.movedFromStart > 12 && r.a.camera.maxFov >= 25)
    check('PLAYBACK camera movement: it travels to a close battle framing (> 12 m move, lens >= 25 degrees) in every battle', f.length === 0, fmt(f))
    f = fails((r) => r.a.camera.minHeight >= 2.5 && r.a.pillars.blockedSamples === 0 && r.a.pillars.closest > 1.6)
    check('PLAYBACK camera clearance: always above 2.5 m (tallest piece 2.14), never inside a pillar, no pillar ever blocks the line of sight', f.length === 0, fmt(f))
    f = fails((r) => r.a.spikes.attacker.length === 0)
    check('PLAYBACK attacker continuity: no pose or position jump between frames (the blow itself excepted) for all six', f.length === 0, fmt(f))
    f = fails((r) => r.a.spikes.defender.length === 0)
    check('PLAYBACK defender continuity: no pose or position jump while it is visible (impact onset excepted)', f.length === 0, fmt(f))
    f = fails((r) => r.a.attackerWindUp > 0.3)
    check('PLAYBACK anticipation: the attacker has visibly wound up (pose clearly off rest) when the strike begins', f.length === 0, fmt(f) + ' ' + rows.map((r) => r.a.attackerWindUp.toFixed(2)).join(','))
    f = fails((r) => r.a.impactFraction > 0.3 && r.a.impactFraction < 0.7)
    check('PLAYBACK impact timing: the impact lands between 30% and 70% of the whole battle, in every battle', f.length === 0, fmt(f) + ' ' + rows.map((r) => (r.a.impactFraction * 100).toFixed(0)).join(','))
    f = fails((r) => r.a.defenderBeforeImpact < 1e-3)
    check('PLAYBACK defender never moves early: it holds its square until the impact (bracing is allowed)', f.length === 0, fmt(f) + ' ' + rows.map((r) => r.a.defenderBeforeImpact.toFixed(4)).join(','))
    f = fails((r) => r.a.defenderReactionDisplacement > 0.5)
    check('PLAYBACK defender reaction is never late or weak: 0.2 s after the impact it has clearly moved (all 12 battles)', f.length === 0, fmt(f) + ' ' + rows.map((r) => r.a.defenderReactionDisplacement.toFixed(2)).join(','))
    f = fails((r) => r.a.burstFrames >= 4 && r.a.burstStart !== null && Math.abs(r.a.burstStart - r.a.impactAt) < 0.1)
    check('PLAYBACK impact flash: visible for several frames, starting on the impact frame', f.length === 0, fmt(f))
    f = fails((r) => r.a.defenderHiddenAt !== null && r.a.defenderHiddenAt > r.a.impactAt + 0.2 && !r.a.defenderReappears)
    check('PLAYBACK defeat and removal: the defender is removed once, well after the impact, and never reappears', f.length === 0, fmt(f))
    f = fails((r) => r.a.minAttackerDefender >= 0.2)
    check('PLAYBACK no character overlap: attacker and defender never occupy the same spot while both are on the board (closest >= 0.2 m)', f.length === 0, fmt(f) + ' ' + rows.map((r) => r.a.minAttackerDefender.toFixed(2)).join(','))
    f = fails((r) => r.a.silhouette.croppedSamples === 0 && r.a.silhouette.minScreenHeight > 0.3)
    check('PLAYBACK readability: at the strike and impact both fighters are fully inside the frame and each fills more than 30% of the viewport height', f.length === 0, fmt(f) + ' ' + rows.map((r) => r.a.silhouette.minScreenHeight.toFixed(2)).join(','))
    f = fails((r) => r.a.after.attackerSquare === SETUPS[r.type].move[1] && Math.hypot(r.a.after.attackerPos[0] - r.a.expectedPos[0], r.a.after.attackerPos[1] - r.a.expectedPos[1], r.a.after.attackerPos[2] - r.a.expectedPos[2]) < 1e-9 && Math.abs(r.a.after.attackerYaw - r.a.after.expectedYaw) < 1e-9)
    check('PLAYBACK final board: the attacker ends exactly on the captured square with the exact resting position and facing', f.length === 0, fmt(f))
    f = fails((r) => r.a.after.defenderGone && r.a.after.inSync && r.a.after.failures === 0 && !r.a.after.battleActive && !r.a.after.burstVisible && !r.a.after.busy && r.a.after.count === r.a.before.fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length - 1)
    check('PLAYBACK final state: defender gone from the scene, one character fewer, in sync, no failures, nothing left running or visible', f.length === 0, fmt(f))
    const byAttacker = {}
    for (const r of rows.filter((x) => x.m === 'full')) byAttacker[r.type] = r.a.duration
    check('PLAYBACK distinct timing per character: the six full battles do not all take the same time', new Set(Object.values(byAttacker).map((d) => d.toFixed(1))).size >= 3, JSON.stringify(byAttacker))
    // Off through the same recorder: resolves with no animation frames at all.
    const offRec = await recordPlayback(page, { ...SETUPS.pawn, mode: 'off' })
    check('PLAYBACK in Off mode: the recorder finds the capture already complete at step 0 (no animation frames), board final, camera untouched', offRec.duration === 0 && offRec.samples.length === 2 && !offRec.after.busy && offRec.after.defenderGone && offRec.after.attackerSquare === 'd5' && offRec.samples.every((s) => s.cam.p.every((v, i) => v === offRec.samples[0].cam.p[i])), JSON.stringify({ d: offRec.duration, n: offRec.samples.length }))
    await page.evaluate(() => window.__asciiChess.session.setAnimationMode('full'))
  }
  check('no console problems at the end of the section (including playback)', problems.length === 0, problems.join(' | ').slice(0, 300))
  await browser.close()
}

// ---------------------------------------------------------------------------
{
  const { runPerformance3d } = await import('./render3d-tests.mjs')
  await runPerformance3d({ launch, openPage, BASE, check, info, sleep, setSection: (n) => (section = n), panel, setRange, measure })
}

{
  const { runClassicBrowserTests } = await import('./task12-browser.mjs')
  await runClassicBrowserTests({ launch, openPage, BASE, check, info, sleep, setSection: (n) => (section = n) })
}

{
  const { runPremiumBoardBrowserTests } = await import('./premium-board-browser.mjs')
  await runPremiumBoardBrowserTests({ launch, openPage, BASE, check, info, sleep, setSection: (n) => (section = n) })
}

{
  const { runPremiumKingBrowserTests } = await import('./premium-king-browser.mjs')
  await runPremiumKingBrowserTests({ launch, openPage, BASE, check, info, sleep, setSection: (n) => (section = n) })
}

{
  const { runSiteBrowserTests } = await import('./task11-browser.mjs')
  await runSiteBrowserTests({ launch, openPage, BASE, check, info, sleep, setSection: (n) => (section = n), shots })
}

{
  const { runTask9BrowserTests } = await import('./task9-browser.mjs')
  await runTask9BrowserTests({ launch, openPage, BASE, check, info, sleep, setSection: (n) => (section = n) })
}

await server.close()
fs.writeFileSync(path.join(here, 'results.json'), JSON.stringify(results, null, 2))
const failed = results.filter((r) => r.pass === false)
console.log(`\n${results.filter((r) => r.pass === true).length} passed, ${failed.length} failed`)
for (const f of failed) console.log(`  FAILED [${f.section}] ${f.name}: ${f.detail}`)
process.exit(failed.length ? 1 : 0)
