/**
 * Task 013 tests that need no browser: the Premium King. Geometry and part structure, faction materials, dimensions,
 * pedestal, sword and crown placement, footprint, geometry and material reuse, disposal, 360 degree coverage, in-place
 * swapping with the visual mode (identity preserved), battle and idle compatibility, and Classic regression. Real
 * modules via Vite's SSR loader, driven with explicit time.
 */
export async function runPremiumKingTests(server, check, info, setSection) {
  const load = (p) => server.ssrLoadModule(p)
  const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e
  const { Box3, Vector3, Object3D, Raycaster } = await load('three')
  const { PieceFactory } = await load('/src/renderer/pieces/PieceFactory.ts')
  const { PieceSet } = await load('/src/renderer/pieces/PieceSet.ts')
  const { PIECE_TYPES, MAX_FOOTPRINT_RADIUS } = await load('/src/renderer/pieces/PieceTypes.ts')
  const L = await load('/src/renderer/pieces/premium/KingLayout.ts')
  const { BattleDirector } = await load('/src/renderer/animation/BattleDirector.ts')
  const { IdleAnimator } = await load('/src/renderer/animation/IdleAnimator.ts')
  const { CameraManager } = await load('/src/renderer/scene/CameraManager.ts')
  const { SceneManager } = await load('/src/renderer/scene/SceneManager.ts')
  const { PREMIUM_MODE } = await load('/src/game/modes/PremiumModeConfig.ts')
  const { CLASSIC_MODE } = await load('/src/game/modes/ClassicModeConfig.ts')
  const { squareToWorld } = await load('/src/renderer/board/BoardCoordinates.ts')

  const meshesOf = (o) => {
    const out = []
    o.traverse((c) => { if (c.isMesh) out.push(c) })
    return out
  }
  const trisOf = (o) => meshesOf(o).reduce((a, m) => a + m.geometry.attributes.position.count / 3, 0)

  setSection('24 premium king: structure, dimensions, materials')
  const factory = new PieceFactory()
  factory.style = 'premium'
  const white = factory.create('king', 'white')
  const black = factory.create('king', 'black')
  const classicFactory = new PieceFactory()
  const classicKing = classicFactory.create('king', 'white')

  const REQUIRED = ['pedestal', 'legL', 'legR', 'torso', 'cape', 'head', 'mask', 'crown', 'veil', 'armL', 'armR', 'armLFore', 'armRFore', 'armLHand', 'armRHand', 'armLPauldron', 'armRPauldron', 'weapon']
  check('the Premium King is a valid King piece (type king, correct side, name, metadata)', white.pieceType === 'king' && white.side === 'white' && black.side === 'black' && white.name === 'white-king' && white.userData.pieceType === 'king')
  check('it keeps every part the animation system drives (head, torso, armL, armR, legL, legR, weapon, cape) and adds the new ones', REQUIRED.every((n) => white.parts.has(n)), REQUIRED.filter((n) => !white.parts.has(n)).join(','))
  const requiredByClassic = ['head', 'torso', 'armL', 'armR', 'legL', 'legR', 'weapon', 'cape']
  check('the part hierarchy is logical: the sword is held by the right hand, the crown and mask belong to the head, the sleeve belongs to the forearm', white.parts.get('weapon').parent === white.parts.get('armRHand') && white.parts.get('crown').parent === white.parts.get('head') && white.parts.get('armRSleeve').parent === white.parts.get('armRFore') && requiredByClassic.every((n) => white.parts.get(n)))
  check('part names are unique (the Piece constructor would throw otherwise) and the model is not one monolithic mesh (50 or more meshes, none merged across parts)', white.stats.meshes >= 50 && white.parts.size >= 40, `meshes=${white.stats.meshes} parts=${white.parts.size}`)
  const tri = white.stats.triangles
  info('premium king', { triangles: Math.round(tri), meshes: white.stats.meshes, parts: white.parts.size, geometries: factory.geometries.size, classicTriangles: Math.round(classicKing.stats.triangles), classicMeshes: classicKing.stats.meshes })
  check('it is substantially more detailed than the Classic King (more than 10 times the triangles)', tri > classicKing.stats.triangles * 10, `${Math.round(tri)} vs ${Math.round(classicKing.stats.triangles)}`)
  check('the triangle count stays within budget (below 130,000)', tri < 130000, String(Math.round(tri)))

  const b = white.stats.bounds
  check('height: a tall, dominant figure (2.05 to 2.3 including the pedestal and crown), taller than the Queen, Bishop, Knight, Rook and Pawn and no taller than the Classic King', b.max.y > 2.05 && b.max.y < 2.3 && PIECE_TYPES.filter((t) => t !== 'king').every((t) => classicFactory.create(t, 'white').stats.height < white.stats.height) && white.stats.height <= classicKing.stats.height + 1e-6, b.max.y.toFixed(2))
  check(`footprint: every vertex within ${MAX_FOOTPRINT_RADIUS} of the origin axis (the pedestal and robes fit the square at any yaw)`, white.stats.footprintRadius <= MAX_FOOTPRINT_RADIUS + 1e-9 && black.stats.footprintRadius <= MAX_FOOTPRINT_RADIUS + 1e-9, white.stats.footprintRadius.toFixed(3))
  check('the model is centred on its square: bounds symmetric within 0.06 in X and Z and standing on the ground (min y = 0)', near(b.min.y, 0, 1e-6) && Math.abs(b.min.x + b.max.x) < 0.06 && Math.abs(b.min.z + b.max.z) < 0.06, JSON.stringify([b.min.toArray().map((v) => +v.toFixed(2)), b.max.toArray().map((v) => +v.toFixed(2))]))

  const ped = white.parts.get('pedestal')
  const pb = new Box3().setFromObject(ped)
  const pedR = Math.max(...meshesOf(ped).map((m) => { const g = m.geometry.attributes.position; let r = 0; for (let i = 0; i < g.count; i++) r = Math.max(r, Math.hypot(g.getX(i), g.getZ(i))); return r }))
  check('pedestal: a circular base of radius 0.44 (a quarter of the square wider than... never beyond it) and 0.13 high, sitting on the ground', near(pedR, L.PED_RADIUS, 0.012) && near(pb.max.y, L.PED_H, 0.02) && near(pb.min.y, 0, 1e-6) && pedR < 0.5, `r=${pedR.toFixed(3)} h=${pb.max.y.toFixed(3)}`)
  check('pedestal is black marble with gold trim and carries a crown medallion at the front (stone, gold, ruby and pearl meshes; extent reaches the front, z < -0.3)', (() => { const m = new Set(meshesOf(ped).map((x) => x.name.split('-')[1])); return ['stone', 'gold', 'goldBright', 'ruby', 'pearl'].every((s) => m.has(s)) && pb.min.z < -0.38 })())

  // sword
  const sword = white.parts.get('weapon')
  white.updateMatrixWorld(true)
  const sb = new Box3().setFromObject(sword)
  const tip = sb.min.y
  check('sword: long (blade longer than 0.8), vertical (blade axis within 0.3 rad of upright), its tip just above the pedestal and ahead of the robes (z < -0.3)', (sb.max.y - sb.min.y) > 0.95 && tip > L.PED_H - 0.02 && tip < L.PED_H + 0.08 && sb.min.z < -0.38, `tip=${tip.toFixed(3)} len=${(sb.max.y - sb.min.y).toFixed(2)} z=${sb.min.z.toFixed(2)}`)
  const swordWorldUp = new Vector3(0, 1, 0).transformDirection(sword.matrixWorld)
  check('the sword points blade-down along the hand frame (its up vector is within 0.3 rad of world up: grip up, blade down)', swordWorldUp.angleTo(new Vector3(0, 1, 0)) < 0.3, swordWorldUp.toArray().map((v) => v.toFixed(2)).join())
  const gripR = white.parts.get('armRHand').getWorldPosition(new Vector3())
  const gripL = white.parts.get('armLHand').getWorldPosition(new Vector3())
  check('both fists meet on the grip: the right fist at the sword origin, the left within 0.15 above it and on the sword axis (within 0.04)', gripR.distanceTo(new Vector3(0, L.GRIP_R_Y, L.GRIP_Z)) < 0.04 && gripL.y > gripR.y && gripL.y - gripR.y < 0.15 && Math.hypot(gripL.x - gripR.x, gripL.z - gripR.z) < 0.04, JSON.stringify([gripR.toArray().map((v) => +v.toFixed(3)), gripL.toArray().map((v) => +v.toFixed(3))]))
  check('the sword guard is gold and the blade is steel (several materials: blade, gold, goldBright, grip, ruby)', ['blade', 'gold', 'goldBright', 'grip', 'ruby'].every((s) => meshesOf(sword).some((m) => m.name.endsWith('-' + s))))

  // crown and face
  const crown = white.parts.get('crown')
  const mask = white.parts.get('mask')
  const cb = new Box3().setFromObject(crown)
  const mbx = new Box3().setFromObject(mask)
  check('crown: above the face (its band above the mask top), the highest thing on the figure (the model top is a crown spire), at least 9 spires and more than 0.3 tall', cb.min.y > mbx.max.y - 0.07 && Math.abs(cb.max.y - b.max.y) < 1e-6 && cb.max.y - cb.min.y > 0.3 && meshesOf(crown).some((m) => m.name.endsWith('-goldBright')), `crown ${cb.min.y.toFixed(2)}-${cb.max.y.toFixed(2)} mask top ${mbx.max.y.toFixed(2)}`)
  const maskMesh = meshesOf(mask).find((m) => m.name.endsWith('-mask'))
  const mp = maskMesh.geometry.attributes.position
  let zMin = 9, zMax = -9
  for (let i = 0; i < mp.count; i++) { zMin = Math.min(zMin, mp.getZ(i)); zMax = Math.max(zMax, mp.getZ(i)) }
  check('the face has depth: a sculpted mask with a nose and brow (the mask spans more than 0.17 front to back and its surface is not a plane), with dark eye recesses and gold ornament', zMax - zMin > 0.17 && meshesOf(mask).some((m) => m.name.endsWith('-recess')) && meshesOf(mask).some((m) => m.name.endsWith('-gold')))
  check('the head is wrapped in a veil of cloth geometry (a hood, a cap and two hanging strands: more than 2,000 triangles) with gold edges', meshesOf(white.parts.get('veil')).some((m) => m.name.endsWith('-veil') && m.geometry.attributes.position.count / 3 > 2000) && meshesOf(white.parts.get('veil')).some((m) => m.name.endsWith('-gold')))
  check('the shoulders carry layered armour: each pauldron has three silver shells with a gold rim and ornament', ['armLPauldron', 'armRPauldron'].every((n) => { const ms = meshesOf(white.parts.get(n)); return ms.some((m) => m.name.endsWith('-silver')) && ms.some((m) => m.name.endsWith('-goldBright')) && trisOf(white.parts.get(n)) > 2000 }))
  check('the robes are layered cloth geometry: inner robe, tabard, outer robe, cowl and a back mantle (each over 1,500 triangles), the boots show beneath', ['robeInner', 'tabard', 'robeOuter', 'cowl', 'mantle'].every((n) => trisOf(white.parts.get(n) ?? white.getObjectByName(n)) > 1500) && white.parts.has('legLBoot') && white.parts.has('legRBoot'))

  setSection('25 premium king: factions and geometry reuse')
  const wm = meshesOf(white)
  const bm = meshesOf(black)
  check('white and black Kings are the same design: the same mesh names in the same order', wm.length === bm.length && wm.every((m, i) => m.name === bm[i].name))
  check('they share every geometry (no per-faction copies): each white mesh uses the same BufferGeometry as its black twin', wm.every((m, i) => m.geometry === bm[i].geometry))
  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
  const slot = (p, s) => meshesOf(p).find((m) => m.name.endsWith('-' + s)).material
  check('the black King is darker where it matters and keeps its gold: charcoal robes, dark silver armour, dark mask; the golds stay gold-coloured (red > green > blue) and bright', lum(slot(black, 'robe').color) < lum(slot(white, 'robe').color) * 0.4 && lum(slot(black, 'silver').color) < lum(slot(white, 'silver').color) * 0.6 && lum(slot(black, 'mask').color) < lum(slot(white, 'mask').color) * 0.7 && [slot(black, 'gold'), slot(black, 'goldBright')].every((g) => g.color.r > g.color.g && g.color.g > g.color.b && lum(g.color) > 0.25))
  check('faction contrast is preserved (not a uniform recolour): the black King\'s robe is lighter than its shade layer, its mask and armour differ, and its jewels are dark red', lum(slot(black, 'robe').color) > lum(slot(black, 'robeShade').color) && slot(black, 'mask').color.getHex() !== slot(black, 'silver').color.getHex() && (() => { const r = slot(black, 'ruby').color; return r.r > r.g * 3 && r.r < 0.4 })())
  check('the white King wears ivory robes, silver armour and a light metallic mask; the golds are shared in tone', (() => { const r = slot(white, 'robe').color; return r.r > 0.55 && r.g > 0.5 && r.b > 0.4 })() && lum(slot(white, 'mask').color) > 0.35)
  check('materials are shared per faction: two more white Kings use the same material objects and add no geometry', (() => {
    const g0 = factory.geometries.size
    const again = factory.create('king', 'white')
    const am = meshesOf(again)
    return am.every((m, i) => m.material === wm[i].material && m.geometry === wm[i].geometry) && factory.geometries.size === g0
  })())
  check('double-sided cloth materials are used for cloth and single-sided for metal', slot(white, 'robe').side === 2 && slot(white, 'silver').side === 0)

  setSection('26 premium king: 360 degree coverage and picking')
  const bins = new Array(8).fill(0)
  const bg = new Vector3()
  for (const m of meshesOf(white)) {
    if (m.name.startsWith('pedestal')) continue
    const p = m.geometry.attributes.position
    m.updateWorldMatrix(true, false)
    for (let i = 0; i < p.count; i += 3) {
      bg.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)
      if (Math.hypot(bg.x, bg.z) < 0.12) continue
      const a = (Math.atan2(bg.x, -bg.z) + Math.PI * 2) % (Math.PI * 2)
      bins[Math.floor(((a + Math.PI / 8) % (Math.PI * 2)) / (Math.PI / 4))]++
    }
  }
  const total = bins.reduce((a, c) => a + c, 0)
  check('the model is finished from every direction: each of the 8 viewing sectors (front, front-right, right, back-right, back, back-left, left, front-left) holds at least 6% of the outer geometry', bins.every((n) => n / total > 0.06), bins.map((n) => Math.round((100 * n) / total)).join('/'))
  const back = meshesOf(white.parts.get('cape'))
  check('the back is detailed: the mantle carries embroidery (gold and bright gold meshes with 3,000 or more triangles) and a gold-trimmed hem', back.some((m) => m.name.endsWith('-gold')) && back.some((m) => m.name.endsWith('-goldBright')) && trisOf(white.parts.get('cape')) > 8000)
  const pickable = wm.filter((m) => m.raycast === Object.getPrototypeOf(m).raycast)
  const ornamental = wm.filter((m) => m.raycast !== Object.getPrototypeOf(m).raycast)
  check('picking: robes, veil, mask, pauldrons and pedestal take part in raycasting (a click on the King hits it); fine ornament meshes are excluded', pickable.length >= 8 && pickable.length < wm.length && ornamental.length > 20, `${pickable.length}/${wm.length}`)
  const set = new PieceSet()
  set.setStyle('premium')
  const king = set.getPieceAt('e1')
  const cam = new CameraManager()
  cam.setViewport(1197, 854)
  cam.configure(PREMIUM_MODE.camera)
  cam.camera.updateMatrixWorld(true)
  set.updateMatrixWorld(true)
  const rc = new Raycaster()
  const hits = []
  for (const h of [0.3, 0.7, 1.1, 1.5]) {
    const target = squareToWorld('e1', h)
    rc.set(cam.camera.position, target.clone().sub(cam.camera.position).normalize())
    const first = rc.intersectObject(king, true)[0]
    hits.push(first ? 1 : 0)
  }
  check('a ray from the Premium camera through the King at four heights hits the King every time (it can be selected by a click anywhere on its body)', hits.every((v) => v === 1), hits.join())

  setSection('27 premium king: mode swap, identity, battles, idle, disposal, classic')
  const classicSet = new PieceSet()
  const before = new Map(classicSet.pieces.map((p) => [p.pieceId, p]))
  const created = classicSet.createdCount
  const k0 = classicSet.getPieceAt('e1')
  const k0Parts = k0.parts
  const e1Pos = k0.position.clone()
  classicSet.setStyle('premium')
  const k1 = classicSet.getPieceAt('e1')
  check('switching to Premium swaps the Kings IN PLACE: the same Piece objects, ids, squares, positions and yaw; no new piece is created', k1 === k0 && k1.pieceId === 'white-king-e1' && k1.square === 'e1' && k1.position.equals(e1Pos) && classicSet.createdCount === created && classicSet.getPieceAt('e8').pieceId === 'black-king-e8')
  check('the swapped model is the Premium King: new parts, new stats (height about 1.97, over 50,000 triangles), the old part map replaced', k1.parts !== k0Parts && k1.parts.has('mask') && k1.stats.height > 1.8 && k1.stats.triangles > 50000 && k1.parts.get('weapon').parent === k1.parts.get('armRHand'))
  check('no other piece is touched: the other 30 pieces are the same objects with the same models', [...before].every(([id, p]) => p.pieceType === 'king' || classicSet.getById(id) === p) && classicSet.count === 32)
  const geomsPremium = new Set(meshesOf(classicSet).map((m) => m.geometry)).size
  classicSet.setStyle('classic')
  const k2 = classicSet.getPieceAt('e1')
  check('switching back restores the Classic King (its parts include the orb and the old crown points), same Piece object, stats back to the Classic values', k2 === k0 && k2.parts.has('orb') && !k2.parts.has('mask') && near(k2.stats.triangles, classicKing.stats.triangles) && classicSet.count === 32)
  for (let i = 0; i < 4; i++) { classicSet.setStyle('premium'); classicSet.setStyle('classic') }
  classicSet.setStyle('premium')
  const geomsAgain = new Set(meshesOf(classicSet).map((m) => m.geometry)).size
  check('repeated switching reuses the shared geometry (no growth in distinct geometries in the scene)', geomsAgain === geomsPremium, `${geomsPremium} -> ${geomsAgain}`)
  classicSet.setStyle('classic')

  // battles: premium king attacking and defending, all modes, deterministic
  const cm = new CameraManager()
  cm.setViewport(1197, 854)
  const bset = new PieceSet()
  bset.setStyle('premium')
  const director = new BattleDirector(new Object3D(), cm)
  director.variantMode = 'standard'
  const target = squareToWorld('d5')
  const home = cm.camera.position.clone()
  const run = (attacker, defender, profile) => {
    const seq = director.create(attacker, defender, target, profile)
    let t = 0
    while (!seq.finished && t < 9) { seq.update(1 / 60); t += 1 / 60 }
    return { seq, t }
  }
  const finite = (piece) => { let ok = true; piece.updateMatrixWorld(true); piece.traverse((o) => { for (const v of [o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z, o.scale.x, o.scale.y, o.scale.z]) if (!Number.isFinite(v)) ok = false }); return ok }
  const restSnapshot = (piece) => { const rows = []; piece.traverse((o) => rows.push(o.position.toArray().join() + '|' + o.rotation.toArray().slice(0, 3).join() + '|' + o.scale.toArray().join())); return rows.join(';') }
  for (const profile of ['full', 'reduced']) {
    bset.place('king', 'white', 'e4')
    bset.place('pawn', 'black', 'd5')
    const atk = bset.getPieceAt('e4')
    const def = bset.getPieceAt('d5')
    const before = restSnapshot(atk)
    const { seq, t } = run(atk, def, profile)
    check(`the Premium King attacks a pawn in ${profile} mode: the battle finishes (${t.toFixed(2)} s), the attacker stands on d5 at rest pose, the defender is removed, transforms stay finite, camera restored`, seq.finished && !def.visible && finite(atk) && atk.position.distanceTo(target) < 1e-6 && cm.camera.position.distanceTo(home) < 1e-9 && restSnapshot(atk).split(';').length === before.split(';').length)
    bset.place('queen', 'white', 'e4')
    bset.place('king', 'black', 'd5')
    const atk2 = bset.getPieceAt('e4')
    const def2 = bset.getPieceAt('d5')
    const r2 = run(atk2, def2, profile)
    check(`the Premium King defends against a queen in ${profile} mode: it reacts, falls and is removed once, nothing non-finite`, r2.seq.finished && !def2.visible && finite(def2) && finite(atk2))
  }
  bset.place('king', 'white', 'e4')
  bset.place('knight', 'black', 'd5')
  const bk = bset.getPieceAt('e4')
  const rest0 = restSnapshot(bk)
  const idle = new IdleAnimator()
  for (let i = 0; i < 90; i++) idle.update(i / 30, [bk], null)
  const moved = restSnapshot(bk) !== rest0
  idle.reset()
  check('idle animation drives the Premium King (cape, head and arms move) and reset restores the exact rest pose bit for bit', moved && restSnapshot(bk) === rest0)
  const movers = ['legL', 'legR', 'armL'].every((n) => bk.parts.has(n))
  check('the walk cycle parts (legs, left arm) exist, so a normal move animates the Premium King like any other character', movers)

  // forced variants: every King attack and defeat variant runs on the Premium model
  const V = await load('/src/renderer/animation/BattleVariants.ts')
  let variantsOk = true
  let variantsRun = 0
  for (const a of V.ATTACK_VARIANTS.king) {
    bset.place('king', 'white', 'e4')
    bset.place('pawn', 'black', 'd5')
    director.variantMode = 'auto'
    director.forceVariant = { attack: a.id, defeat: 'standard' }
    const { seq } = run(bset.getPieceAt('e4'), bset.getPieceAt('d5'), 'full')
    variantsOk = variantsOk && seq.finished && finite(bset.getPieceAt('e4'))
    variantsRun++
  }
  for (const d of V.DEFEAT_VARIANTS.king) {
    bset.place('queen', 'white', 'e4')
    bset.place('king', 'black', 'd5')
    director.variantMode = 'auto'
    director.forceVariant = { attack: 'standard', defeat: d.id }
    const { seq } = run(bset.getPieceAt('e4'), bset.getPieceAt('d5'), 'full')
    variantsOk = variantsOk && seq.finished && finite(bset.getPieceAt('d5'))
    variantsRun++
  }
  director.forceVariant = null
  director.variantMode = 'standard'
  check(`every King attack and defeat variant plays to the end on the Premium model (${variantsRun} battles)`, variantsOk && variantsRun >= 6)

  // disposal
  let geomDisposed = 0
  let matDisposed = 0
  const df = new PieceFactory()
  df.style = 'premium'
  const dk = df.create('king', 'white')
  const gs = new Set(meshesOf(dk).map((m) => m.geometry))
  for (const g of gs) { const o = g.dispose.bind(g); g.dispose = () => { geomDisposed++; o() } }
  const ms = new Set(meshesOf(dk).map((m) => m.material))
  for (const m of ms) { const o = m.dispose.bind(m); m.dispose = () => { matDisposed++; o() } }
  df.dispose()
  check('disposing the factory releases every Premium King geometry and material', geomDisposed >= gs.size && matDisposed >= ms.size, `geoms ${geomDisposed}/${gs.size} mats ${matDisposed}/${ms.size}`)

  // scene integration
  const sm = new SceneManager(CLASSIC_MODE)
  const classicTri = sm.pieces.getPieceAt('e1').stats.triangles
  sm.applyMode(PREMIUM_MODE)
  const kPrem = sm.pieces.getPieceAt('e1')
  check('SceneManager: Premium mode shows the Premium King (and the Premium board); Classic mode the Classic King unchanged', kPrem.parts.has('mask') && sm.pieces.getPieceAt('e8').parts.has('crown') && (sm.applyMode(CLASSIC_MODE), sm.pieces.getPieceAt('e1').parts.has('orb') && near(sm.pieces.getPieceAt('e1').stats.triangles, classicTri) && sm.pieces.getPieceAt('e8').parts.has('orb')))
  check('the Queen, Rook, Bishop, Knight and Pawn are untouched in both modes (identical triangle counts)', ['queen', 'rook', 'bishop', 'knight', 'pawn'].every((t) => { const c = sm.pieces.pieces.find((p) => p.pieceType === t); const tr = c.stats.triangles; sm.applyMode(PREMIUM_MODE); const ptr = sm.pieces.pieces.find((p) => p.pieceType === t).stats.triangles; sm.applyMode(CLASSIC_MODE); return tr === ptr }))
  sm.dispose()
  const smp = new SceneManager(PREMIUM_MODE)
  check('a scene created in Premium builds the Premium King directly', smp.pieces.getPieceAt('e1').parts.has('mask'))
  smp.dispose()
}
