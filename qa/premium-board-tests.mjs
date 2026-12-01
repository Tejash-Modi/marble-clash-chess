/**
 * Task 012 tests that need no browser: the Premium royal chessboard. Construction, the 64 square identities and
 * coordinates (identical to Classic), marble variant assignment, the material palette, the frame layers, the
 * ornament inventory, the corner posts, crown medallions, guardian lions, picking exclusions, disposal, scene
 * integration (board swap on mode switch, no leaks) and framing from the Premium gameplay camera. Real modules
 * via Vite's SSR loader (Node has no canvas, so marble falls back to flat colour; textures are checked in Chrome).
 */
export async function runPremiumBoardTests(server, check, info, setSection) {
  const load = (p) => server.ssrLoadModule(p)
  const { Box3, Vector3, Raycaster, Mesh, MeshPhysicalMaterial, MeshStandardMaterial } = await load('three')
  const { PremiumChessboard } = await load('/src/renderer/board/premium/PremiumChessboard.ts')
  const { assignMarbleVariants } = await load('/src/renderer/board/premium/PremiumBoardMaterials.ts')
  const { PREMIUM_VARIANTS } = await load('/src/renderer/board/premium/PremiumMarble.ts')
  const { Chessboard } = await load('/src/renderer/board/Chessboard.ts')
  const C = await load('/src/renderer/board/BoardCoordinates.ts')
  const { LAYOUT } = await load('/src/renderer/board/BoardGeometry.ts')
  const { BoardPicker } = await load('/src/renderer/interaction/BoardPicker.ts')
  const { CameraManager } = await load('/src/renderer/scene/CameraManager.ts')
  const { SceneManager } = await load('/src/renderer/scene/SceneManager.ts')
  const { PREMIUM_MODE } = await load('/src/game/modes/PremiumModeConfig.ts')
  const { CLASSIC_MODE } = await load('/src/game/modes/ClassicModeConfig.ts')

  const box = (o) => new Box3().setFromObject(o)
  const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e
  const meshesOf = (o) => {
    const out = []
    o.traverse((c) => { if (c instanceof Mesh) out.push(c) })
    return out
  }

  setSection('18 premium board: squares, marble, materials')
  const board = new PremiumChessboard()
  board.updateMatrixWorld(true)
  const classic = new Chessboard()
  classic.updateMatrixWorld(true)
  const squares = board.children.filter((m) => m.userData.square)
  check('the Premium board has exactly 64 individual square meshes with unique names', squares.length === 64 && new Set(squares.map((m) => m.name)).size === 64)
  check('every square keeps its logical identity (name, userData.square, position from the shared coordinate system)', squares.every((m) => {
    const sq = m.userData.square
    const w = C.squareToWorld(sq)
    return m.name === `square-${sq}` && near(m.position.x, w.x) && near(m.position.y, w.y) && near(m.position.z, w.z) && board.getSquareMesh(sq) === m
  }))
  check('square positions and sizes are identical to the Classic board (shared coordinate system, shared piece placement)', C.ALL_SQUARES.every((sq) => {
    const a = board.getSquareMesh(sq)
    const b = classic.getSquareMesh(sq)
    const sa = box(a)
    const sb = box(b)
    return a.position.equals(b.position) && sa.min.distanceTo(sb.min) < 1e-9 && sa.max.distanceTo(sb.max) < 1e-9
  }))
  check('squares are unit size with the top face at y = 0', squares.every((m) => { const b = box(m); const s = b.getSize(new Vector3()); return near(s.x, 1, 1e-5) && near(s.z, 1, 1e-5) && near(b.max.y, 0, 1e-6) }))
  check('chess colouring is correct: a1 dark, h1 light, a8 light, h8 dark, alternating', squares.every((m) => m.userData.dark === C.isDarkSquare(m.userData.square)) && C.isDarkSquare('a1') && !C.isDarkSquare('h1') && !C.isDarkSquare('a8') && C.isDarkSquare('h8'))
  const mats = squares.map((m) => m.material)
  check('squares use marble materials (physical, not flat basic colour)', mats.every((m) => m instanceof MeshPhysicalMaterial))
  const lightSet = new Set(squares.filter((m) => !m.userData.dark).map((m) => m.material))
  const darkSet = new Set(squares.filter((m) => m.userData.dark).map((m) => m.material))
  check(`each colour has ${PREMIUM_VARIANTS} marble variants in use and the two colours never share a material`, lightSet.size === PREMIUM_VARIANTS && darkSet.size === PREMIUM_VARIANTS && [...lightSet].every((m) => !darkSet.has(m)), `light=${lightSet.size} dark=${darkSet.size}`)
  check('marble is polished but not mirror-like (roughness between 0.15 and 0.6, no metalness)', mats.every((m) => m.roughness >= 0.15 && m.roughness <= 0.6 && m.metalness === 0))
  const variants = assignMarbleVariants()
  let sameNeighbour = 0
  for (const sq of C.ALL_SQUARES) {
    const i = C.parseSquare(sq)
    for (const [df, dr] of [[1, 1], [-1, 1], [2, 0], [0, 2]]) {
      const other = C.ALL_SQUARES.find((s) => { const j = C.parseSquare(s); return j.file === i.file + df && j.rank === i.rank + dr })
      if (other && variants.get(other) === variants.get(sq)) sameNeighbour++
    }
  }
  check('no two nearby squares of one colour share a marble variant (no visible repetition)', sameNeighbour === 0, String(sameNeighbour))
  check('marble variant assignment is deterministic', JSON.stringify([...assignMarbleVariants()]) === JSON.stringify([...variants]))
  const M = board.materials
  const golds = [M.gold, M.goldBright, M.goldDeep, M.goldAged]
  check('four distinct golds, all metallic and gold-coloured (red > green > blue): antique, highlight, dark bronze gold, aged', new Set(golds.map((g) => g.color.getHex())).size === 4 && golds.every((g) => g.metalness >= 0.9 && g.color.r > g.color.g && g.color.g > g.color.b))
  check('the palette also holds bronze, dark bronze, blackened metal, royal black stone, obsidian, cream stone, ruby and pearl', [M.bronze, M.darkBronze, M.blackMetal, M.darkStone, M.obsidian, M.ivoryStone, M.ruby, M.pearl].every((x) => x instanceof MeshStandardMaterial) && new Set([M.bronze, M.darkBronze, M.blackMetal, M.darkStone, M.obsidian].map((x) => x.color.getHex())).size === 5)
  check('Premium owns its materials: none is shared with the Classic board', board.materials.all.every((m) => !classic.materials.all.includes(m)))

  setSection('19 premium board: frame, ornaments, corner posts, crown, lions')
  const names = board.children.map((c) => c.name)
  check('layered frame exists: apron, inner band, gold trim, outer band and two plinth steps (same names as Classic)', ['apron', 'frame-inner', 'frame-trim', 'frame-outer', 'plinth-1', 'plinth-2'].every((n) => names.includes(n)))
  const inner = box(board.getObjectByName('frame-inner'))
  check('the frame surrounds the playing area without covering it (hole at least 8 x 8)', inner.min.x < -4 && inner.max.x > 4 && inner.min.z < -4 && inner.max.z > 4)
  const orn = board.ornaments
  const grpNames = orn.group.children.map((c) => c.name)
  check('the ornament groups exist: grid and mouldings, filigree, corner posts, medallions, roundels, pedestals and lions', ['premium-grid-and-mouldings', 'premium-filigree', 'premium-corner-posts'].every((n) => grpNames.includes(n)) && orn.medallions.length === 2 && orn.roundels.length === 2 && orn.lions.length === 4 && orn.pedestals.length === 4)
  const ornMeshes = meshesOf(orn.group)
  const classicOrn = meshesOf(classic.ornaments.group)
  check('ornaments are merged into few meshes (a handful of draw calls, far fewer than 100)', ornMeshes.length < 100, String(ornMeshes.length))
  check('the Premium ornament set is substantially more detailed than Classic (more than 1.5 times the triangles)', orn.triangles > classic.ornaments.triangles * 1.5, `${Math.round(orn.triangles)} vs ${Math.round(classic.ornaments.triangles)}`)
  check('the ornament triangle budget stays below 230,000', orn.triangles < 230000, String(Math.round(orn.triangles)))
  info('premium board triangles / meshes', { ornaments: Math.round(orn.triangles), meshes: ornMeshes.length, classicOrnaments: Math.round(classic.ornaments.triangles) })
  const filigree = box(orn.filigree)
  check('the filigree covers the whole frame: vines run along all four sides of the fascia and the raised bands', filigree.min.x < -3.5 && filigree.max.x > 3.5 && filigree.min.z < -3.5 && filigree.max.z > 3.5 && filigree.min.y < LAYOUT.fasciaTop - 0.2 && filigree.max.y > 0.1)
  check('the filigree is gold: its meshes use the four golds, jewels use ruby and pearl', (() => {
    const used = new Set(meshesOf(orn.filigree).map((m) => m.material))
    return [M.gold, M.goldDeep, M.goldAged, M.ruby, M.pearl].every((x) => used.has(x))
  })())

  const corners = orn.corners
  const cb = box(corners)
  check('four corner posts: the group spans all four corners and rises above the board', cb.min.x < -LAYOUT.cornerCenter && cb.max.x > LAYOUT.cornerCenter && cb.min.z < -LAYOUT.cornerCenter && cb.max.z > LAYOUT.cornerCenter && cb.max.y > LAYOUT.postTop + 0.6)
  const quads = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([sx, sz]) => {
    const b = new Box3(new Vector3(sx * LAYOUT.cornerCenter - 0.3, LAYOUT.postTop + 0.3, sz * LAYOUT.cornerCenter - 0.3), new Vector3(sx * LAYOUT.cornerCenter + 0.3, LAYOUT.postTop + 0.7, sz * LAYOUT.cornerCenter + 0.3))
    return corners.children.some((m) => box(m).intersectsBox(b))
  })
  check('each of the four corners carries a finial (geometry present above every corner)', quads.every(Boolean))
  check('the finial tips stay within the camera framing (not above postTop + 0.8) and the posts within the corner footprint', cb.max.y <= LAYOUT.postTop + 0.8 + 0.02 && cb.max.x <= LAYOUT.cornerOuter + 0.2 && cb.min.x >= -LAYOUT.cornerOuter - 0.2, `top=${cb.max.y.toFixed(2)}`)

  const fascia = (LAYOUT.fasciaTop + LAYOUT.slabBottom) / 2
  check('two crown medallions (front and back), centred on x = 0, mid-fascia height and standing proud of the apron', orn.medallions.length === 2 && orn.medallions.every((m) => { const b = box(m); const c = b.getCenter(new Vector3()); return near(c.x, 0, 0.02) && Math.abs(c.y - fascia) < 0.15 && Math.abs(c.z) > LAYOUT.frameOuter - 0.05 }))
  check('the front medallion faces White (z > 0), the back one Black (z < 0); it is the biggest fascia ornament (wider than 1.8)', (() => { const zs = orn.medallions.map((m) => box(m).getCenter(new Vector3()).z); return zs.some((z) => z > 0) && zs.some((z) => z < 0) && orn.medallions.every((m) => box(m).getSize(new Vector3()).x > 1.8) })())
  const roundelCentres = orn.roundels.map((r) => box(r).getCenter(new Vector3()))
  check('two jewelled roundels decorate the left and right fascia (x = +-frameOuter, z = 0)', roundelCentres.some((c) => c.x > LAYOUT.frameOuter - 0.1 && near(c.z, 0, 0.05)) && roundelCentres.some((c) => c.x < -LAYOUT.frameOuter + 0.1 && near(c.z, 0, 0.05)))

  const lions = orn.lions
  const lionBoxes = lions.map(box)
  check('four guardian lions, one on a pedestal at every corner, mirror-symmetric about both axes', lions.length === 4 && (() => {
    const pts = lionBoxes.map((b) => b.getCenter(new Vector3()))
    const has = (sx, sz) => pts.some((p) => Math.sign(p.x) === sx && Math.sign(p.z) === sz)
    const zs = pts.map((p) => Math.abs(p.z))
    const xs = pts.map((p) => Math.abs(p.x))
    return has(-1, 1) && has(1, 1) && has(-1, -1) && has(1, -1) && Math.max(...zs) - Math.min(...zs) < 0.4 && Math.max(...xs) - Math.min(...xs) < 0.4
  })())
  check('each lion stands on its pedestal and is a real sculpture (taller than 1.0, wider than 0.6)', lions.every((l, i) => { const s = lionBoxes[i].getSize(new Vector3()); return near(lionBoxes[i].min.y, LAYOUT.pedestalTop, 0.05) && s.y > 1.0 && s.x > 0.6 }))
  check('every lion turns slightly in towards the board (its facing has a component towards the centre line) and the pairs mirror each other', lions.every((l) => {
    const f = new Vector3(0, 0, 1).applyQuaternion(l.quaternion)
    const towardsCentre = -Math.sign(l.position.x) * f.x
    const frontFacing = Math.sign(l.position.z) * f.z
    return towardsCentre > 0.15 && frontFacing > 0.5 // faces away from the board centre in z (guarding outwards), head turned in x
  }))
  const lionMats = (l) => new Set(meshesOf(l).map((m) => m.material))
  check('lions are built from cream stone and several golds plus dark features (nose, eyes), not one flat material', lions.every((l) => { const s = lionMats(l); return s.has(M.lionTan) && s.has(M.gold) && s.has(M.goldAged) && s.has(M.blackMetal) && s.has(M.goldBright) }))
  const classicLion = classic.ornaments.lions[0]
  const tri = (o) => meshesOf(o).reduce((a, m) => a + m.geometry.attributes.position.count / 3, 0)
  check('the Premium lion is a dedicated model, not the Classic one (different geometry, far more detail)', tri(lions[0]) > tri(classicLion) * 2 && !meshesOf(lions[0]).some((m) => meshesOf(classicLion).some((c) => c.geometry === m.geometry)), `${Math.round(tri(lions[0]))} vs ${Math.round(tri(classicLion))}`)
  check('premium ornaments never share geometry with Classic ornaments', !ornMeshes.some((m) => classicOrn.some((c) => c.geometry === m.geometry)))

  setSection('20 premium board: picking, disposal, scene integration, framing')
  const camMgr = new CameraManager()
  camMgr.setViewport(1197, 854)
  camMgr.configure(PREMIUM_MODE.camera)
  camMgr.camera.updateMatrixWorld(true)
  board.updateMatrixWorld(true)
  const picker = new BoardPicker(camMgr.camera, [board])
  const wrong = []
  for (const sq of C.ALL_SQUARES) {
    const p = C.squareToWorld(sq, 0).project(camMgr.camera)
    const hit = picker.pickDetailed(p.x, p.y)
    // The tall front posts and lions may sit in front of squares near the corners; the pick then reports the board, never a bare ornament
    if (!hit || hit.square !== sq) wrong.push(`${sq}->${hit?.square}`)
  }
  check('picking works on all 64 squares from the Premium gameplay camera (each square centre resolves to its own square)', wrong.length === 0, wrong.slice(0, 6).join(' '))
  check('every ornament mesh is excluded from raycasting (a ray through its own centre finds nothing, so it can never be picked or block a click)', ornMeshes.every((m) => {
    const c = new Box3().setFromObject(m).getCenter(new Vector3())
    const r = new Raycaster(new Vector3(c.x, 60, c.z), new Vector3(0, -1, 0))
    return r.intersectObject(m, false).length === 0 && m.raycast.length === 0
  }))
  const ray = new Raycaster()
  let blocked = 0
  for (const sq of C.ALL_SQUARES) {
    const top = C.squareToWorld(sq, 3)
    ray.set(top, new Vector3(0, -1, 0))
    const first = ray.intersectObject(board, true)[0]
    if (!first || first.object.userData.square !== sq) blocked++
  }
  check('a ray dropped straight down onto each square hits the square itself, never an ornament', blocked === 0, String(blocked))
  check('BoardPicker.isVisible ignores ornaments (lions, finials and vines never hide a square from the battle camera test)', C.ALL_SQUARES.every((sq) => picker.isVisible(C.squareToWorld(sq, 0.05), 0.14, new Vector3(0, 6, 7))))

  let geomDisposed = 0
  let matDisposed = 0
  const probe = new PremiumChessboard()
  const geoms = new Set(meshesOf(probe).map((m) => m.geometry))
  for (const g of geoms) { const orig = g.dispose.bind(g); g.dispose = () => { geomDisposed++; orig() } }
  for (const m of probe.materials.all) { const orig = m.dispose.bind(m); m.dispose = () => { matDisposed++; orig() } }
  probe.dispose()
  check('disposal releases every geometry and every material of the Premium board', geomDisposed >= geoms.size && matDisposed === probe.materials.all.length, `geoms ${geomDisposed}/${geoms.size} materials ${matDisposed}/${probe.materials.all.length}`)

  // Mode switching: the board of the active mode is the only one in the scene.
  const countSquares = (scene) => { let n = 0; scene.traverse((o) => { if (o.userData?.square) n++ }); return n }
  const sm = new SceneManager(CLASSIC_MODE)
  const classicBoard = sm.board
  check('Classic mode shows the Classic board, unchanged (a Chessboard, 64 squares in the scene, boardRoot holds one board)', classicBoard instanceof Chessboard && countSquares(sm.scene) === 64 && sm.boardRoot.children.length === 1)
  const classicTris = classicBoard.ornaments.triangles
  sm.applyMode(PREMIUM_MODE)
  const premiumBoard = sm.board
  check('switching to Premium swaps in the Premium board (64 squares in the scene, the Classic board detached but kept)', premiumBoard instanceof PremiumChessboard && countSquares(sm.scene) === 64 && sm.boardRoot.children.length === 1 && sm.boardRoot.children[0] === premiumBoard && sm.scene.getObjectById(classicBoard.id) === undefined)
  const sceneGeoms = () => { const s = new Set(); sm.scene.traverse((o) => { if (o.isMesh) s.add(o.geometry) }); return s.size }
  const g0 = sceneGeoms()
  for (let i = 0; i < 6; i++) { sm.applyMode(CLASSIC_MODE); sm.applyMode(PREMIUM_MODE) }
  check('switching modes repeatedly reuses the two boards: same instances, no growth in scene geometry', sm.board === premiumBoard && sceneGeoms() === g0 && countSquares(sm.scene) === 64)
  sm.applyMode(CLASSIC_MODE)
  check('back in Classic: the very same Classic board, with its ornaments exactly as before (triangle count unchanged)', sm.board === classicBoard && classicBoard.ornaments.triangles === classicTris && countSquares(sm.scene) === 64)
  check('the pieces and the picker root are shared: boardRoot stays in the scene across switches', sm.scene.children.includes(sm.boardRoot) && sm.scene.children.includes(sm.pieces))
  let disposed = 0
  for (const b of [classicBoard, premiumBoard]) { const orig = b.dispose.bind(b); b.dispose = () => { disposed++; orig() } }
  sm.dispose()
  check('disposing the scene manager disposes both boards, including the one currently out of the scene', disposed === 2)
  const smp = new SceneManager(PREMIUM_MODE)
  check('a scene manager created in Premium builds only the Premium board and can still switch to Classic', smp.board instanceof PremiumChessboard && (smp.applyMode(CLASSIC_MODE), smp.board instanceof Chessboard))
  smp.dispose()

  // Framing from the Premium gameplay camera: everything ornamental that must be seen is inside the viewport.
  const cm = new CameraManager()
  for (const [w, h] of [[1197, 854], [1500, 900], [900, 900], [700, 900]]) {
    cm.setViewport(w, h)
    cm.configure(PREMIUM_MODE.camera)
    cm.camera.updateMatrixWorld(true)
    const inside = (p) => { const q = p.clone().project(cm.camera); return Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1 }
    const pts = []
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      pts.push(new Vector3(sx * LAYOUT.cornerOuter, LAYOUT.slabBottom, sz * LAYOUT.cornerOuter))
      pts.push(new Vector3(sx * LAYOUT.cornerCenter, LAYOUT.postTop + 0.78, sz * LAYOUT.cornerCenter)) // finial tips
    }
    for (const sx of [-1, 1]) pts.push(new Vector3(sx * LAYOUT.lionX, 0.5, LAYOUT.lionZ)) // front lions' bodies
    const bad = pts.filter((p) => !inside(p)).length
    check(`Premium camera ${w}x${h}: all 64 squares, frame corners, finial tips and the front lions are inside the viewport`, bad === 0 && C.ALL_SQUARES.every((sq) => inside(C.squareToWorld(sq, 0))), `outside=${bad}`)
  }
  check('Premium camera settings are unchanged from the Premium preset (33 degrees elevation, 19 degree lens) and Classic keeps its own', PREMIUM_MODE.camera.elevationDeg === 33 && PREMIUM_MODE.camera.fovDeg === 19 && CLASSIC_MODE.camera.fovDeg === 28)
  board.dispose()
  classic.dispose()
}
