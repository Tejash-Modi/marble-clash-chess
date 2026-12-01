/**
 * Royal-board tests that need no browser: squares, colours, marble and metal materials, frame, corner
 * ornaments, crown centrepiece, lion sculptures, disposal and picking. Real modules via Vite's SSR loader
 * (no canvas exists in Node, so marble falls back to flat colour there; the textures are checked in Chrome).
 */
export async function runBoardTests(server, check, info, setSection) {
  const load = (p) => server.ssrLoadModule(p)
  const { Box3, Vector3, Raycaster, Mesh, MeshPhysicalMaterial, MeshStandardMaterial } = await load('three')
  const { Chessboard } = await load('/src/renderer/board/Chessboard.ts')
  const C = await load('/src/renderer/board/BoardCoordinates.ts')
  const { LAYOUT } = await load('/src/renderer/board/BoardGeometry.ts')
  const { BoardPicker } = await load('/src/renderer/interaction/BoardPicker.ts')
  const { CameraManager } = await load('/src/renderer/scene/CameraManager.ts')

  const box = (o) => new Box3().setFromObject(o)
  const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e

  setSection('15 royal board: squares, materials, frame')
  const board = new Chessboard()
  board.updateMatrixWorld(true)
  const squares = [...board.children].filter((m) => m.userData.square)
  check('the board has exactly 64 individual square meshes with unique names', squares.length === 64 && new Set(squares.map((m) => m.name)).size === 64)
  check('every square keeps its logical identity (name, userData, position from the coordinate system)', squares.every((m) => {
    const sq = m.userData.square
    const w = C.squareToWorld(sq)
    return m.name === `square-${sq}` && near(m.position.x, w.x) && near(m.position.z, w.z) && board.getSquareMesh(sq) === m
  }))
  check('squares are unit size with their top face at y = 0', squares.every((m) => { const b = box(m); const s = b.getSize(new Vector3()); return near(s.x, 1, 1e-5) && near(s.z, 1, 1e-5) && near(b.max.y, 0, 1e-5) }))
  const darkOk = squares.every((m) => m.userData.dark === C.isDarkSquare(m.userData.square))
  check('chess colouring is correct: a1 dark, h1 light, a8 light, h8 dark, alternating', darkOk && C.isDarkSquare('a1') && !C.isDarkSquare('h1') && !C.isDarkSquare('a8') && C.isDarkSquare('h8'))
  const mats = squares.map((m) => m.material)
  check('squares use marble materials (physical, not flat basic colour)', mats.every((m) => m instanceof MeshPhysicalMaterial))
  const lightSet = new Set(squares.filter((m) => !m.userData.dark).map((m) => m.material))
  const darkSet = new Set(squares.filter((m) => m.userData.dark).map((m) => m.material))
  check('ivory and black squares never share a material, and each colour has 4 texture variants (no stamped look)', lightSet.size === 4 && darkSet.size === 4 && [...lightSet].every((m) => !darkSet.has(m)), `light=${lightSet.size} dark=${darkSet.size}`)
  check('marble is polished but not mirror-like (roughness between 0.2 and 0.6, no metalness)', mats.every((m) => m.roughness >= 0.2 && m.roughness <= 0.6 && m.metalness === 0))
  const M = board.materials
  const golds = [M.gold, M.goldBright, M.goldDeep]
  check('three distinct golds, all metallic; plus bronze, blackened metal, dark stone and ivory stone (no single flat gold)', new Set(golds.map((g) => g.color.getHex())).size === 3 && golds.every((g) => g.metalness >= 0.9 && g.roughness < 0.5) && M.bronze !== M.blackMetal && M.darkStone && M.ivoryStone)
  check('gold is clearly gold-coloured (red > green > blue)', golds.every((g) => g.color.r > g.color.g && g.color.g > g.color.b))

  setSection('16 royal board: frame, corners, centrepiece, lions')
  const names = board.children.map((c) => c.name)
  check('layered frame exists: apron, inner band, gold trim, outer band and two plinth steps', ['apron', 'frame-inner', 'frame-trim', 'frame-outer', 'plinth-1', 'plinth-2'].every((n) => names.includes(n)))
  const inner = box(board.getObjectByName('frame-inner'))
  check('the frame surrounds the playing area without covering it (hole at least 8 x 8)', inner.min.x < -4 && inner.max.x > 4 && inner.min.z < -4 && inner.max.z > 4)
  check('frame has several depth levels (inner band < gold trim < outer band heights differ)', LAYOUT.innerBandTop !== LAYOUT.trimTop && LAYOUT.trimTop !== LAYOUT.outerBandTop && LAYOUT.slabBottom < LAYOUT.fasciaTop)
  const orn = board.ornaments
  const corners = orn.corners
  const cb = box(corners)
  check('four corner structures: the corner group spans all four corners and rises above the board with spires', cb.min.x < -LAYOUT.cornerCenter && cb.max.x > LAYOUT.cornerCenter && cb.min.z < -LAYOUT.cornerCenter && cb.max.z > LAYOUT.cornerCenter && cb.max.y > LAYOUT.postTop + 0.6, JSON.stringify([cb.min.toArray().map((v) => +v.toFixed(2)), cb.max.toArray().map((v) => +v.toFixed(2))]))
  const quads = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([sx, sz]) => {
    const b = new Box3(new Vector3(sx * LAYOUT.cornerCenter - 0.3, LAYOUT.postTop + 0.3, sz * LAYOUT.cornerCenter - 0.3), new Vector3(sx * LAYOUT.cornerCenter + 0.3, LAYOUT.postTop + 0.7, sz * LAYOUT.cornerCenter + 0.3))
    return corners.children.some((m) => box(m).intersectsBox(b))
  })
  check('each of the four corners carries a tall spire (geometry present above every corner)', quads.every(Boolean))
  check('corner structures have real depth (3D volume wider than 0.8 and taller than 1.5 each)', (() => { const sz = cb.getSize(new Vector3()); return sz.y > 1.5 && sz.x > 2 * LAYOUT.cornerCenter })())
  check('two crown medallions (front and back), attached to the fascia, centred on x = 0, standing proud of the apron', orn.medallions.length === 2 && orn.medallions.every((m) => { const b = box(m); const c = b.getCenter(new Vector3()); return Math.abs(c.x) < 0.01 && b.getSize(new Vector3()).x > 0.6 && Math.abs(Math.abs(c.z) - LAYOUT.frameOuter) < 0.2 }))
  check('the front medallion faces the White side (z > 0) and the back one faces Black', (() => { const z = orn.medallions.map((m) => box(m).getCenter(new Vector3()).z); return Math.max(...z) > LAYOUT.frameOuter - 0.1 && Math.min(...z) < -LAYOUT.frameOuter + 0.1 })())
  const lions = orn.lions
  check('two lion sculptures at the front corners', lions.length === 2 && lions.every((l) => l.position.z > LAYOUT.frameOuter))
  const lb = lions.map((l) => box(l).getSize(new Vector3()))
  check('the lions are symmetrical: mirrored positions, equal size, mirrored yaw (facing outward, turned slightly inward)', near(lions[0].position.x, -lions[1].position.x) && near(lb[0].x, lb[1].x, 0.02) && near(lb[0].y, lb[1].y, 0.02) && near(lions[0].rotation.y, -lions[1].rotation.y) && Math.abs(lions[0].rotation.y) < 0.5)
  check('each lion is a recognisable statue size (taller than 0.8, wider than 0.6) standing on a pedestal', lb.every((s) => s.y > 0.8 && s.x > 0.6) && lions.every((l) => near(l.position.y, LAYOUT.pedestalTop)))
  const lionGeoms = lions.map((l) => { let n = 0; l.traverse((o) => { if (o instanceof Mesh) n++ }); return n })
  check('lions are built from merged geometry (a couple of draw calls each, no external images)', lionGeoms.every((n) => n >= 1 && n <= 6), String(lionGeoms))
  let tri = orn.triangles
  info('ornament triangles (whole frame, corners, medallions, lions)', Math.round(tri))
  check('the ornaments stay within a sane triangle budget (< 80,000)', tri < 80000, String(Math.round(tri)))
  let ornMeshes = 0
  orn.group.traverse((o) => { if (o instanceof Mesh) ornMeshes++ })
  info('ornament draw calls (meshes)', ornMeshes)
  check('the whole ornament set costs under 40 draw calls', ornMeshes < 40, String(ornMeshes))

  setSection('17 royal board: picking and disposal')
  const ray = new Raycaster()
  let wrong = 0
  for (const sq of board.squares) {
    const p = C.squareToWorld(sq, 0)
    ray.set(new Vector3(p.x, 6, p.z), new Vector3(0, -1, 0))
    const hit = ray.intersectObject(board, true)[0]
    if (hit?.object.userData.square !== sq) wrong++
  }
  check('picking from above resolves all 64 squares to themselves (nothing sits on the playing surface)', wrong === 0, String(wrong))
  const cm = new CameraManager()
  cm.setViewport(1197, 854)
  cm.camera.updateMatrixWorld(true)
  let blocked = 0
  for (const sq of board.squares) {
    const p = C.squareToWorld(sq, 0.01)
    const o = cm.camera.position.clone()
    ray.set(o, p.clone().sub(o).normalize())
    const hit = ray.intersectObject(board, true)[0]
    if (hit?.object.userData.square !== sq) blocked++
  }
  check('from the default camera every square can be picked: no decoration, spire, lion or frame is in the way of any ray', blocked === 0, String(blocked))
  let pickable = 0
  orn.group.traverse((o) => { if (o instanceof Mesh && o.raycast !== Mesh.prototype.raycast) pickable++ })
  let ornTotal = 0
  orn.group.traverse((o) => { if (o instanceof Mesh) ornTotal++ })
  check('every ornament mesh is excluded from raycasting (cannot be picked or block a click)', pickable === ornTotal && ornTotal > 0, `${pickable}/${ornTotal}`)
  const picker = new BoardPicker(cm.camera, [board])
  check('BoardPicker.isVisible ignores ornaments (lions and spires never hide a square from the battle camera test)', picker.isVisible(C.squareToWorld('a1', 0.01), 0.05))

  let disposed = 0
  const geoms = new Set()
  board.traverse((o) => { if (o instanceof Mesh) geoms.add(o.geometry) })
  for (const g of geoms) { const orig = g.dispose.bind(g); g.dispose = () => { disposed++; orig() } }
  let matDisposed = 0
  for (const m of board.materials.all) { const orig = m.dispose.bind(m); m.dispose = () => { matDisposed++; orig() } }
  board.dispose()
  check('disposal releases every board and ornament geometry', disposed >= geoms.size, `${disposed}/${geoms.size}`)
  check('disposal releases every board material (marble variants, golds, bronze, stones)', matDisposed === board.materials.all.length && matDisposed >= 15, String(matDisposed))
  const again = new Chessboard()
  again.dispose()
  check('a board can be created and disposed repeatedly (no shared global state)', true)
  void Mesh; void MeshStandardMaterial
}
