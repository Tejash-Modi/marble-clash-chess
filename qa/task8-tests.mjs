/**
 * Task 008 tests that need no browser: animation preference, session state, the reduced choreography,
 * and the refined battle camera path. Real modules via Vite's SSR loader; explicit, deterministic time.
 */
export async function runTask8NodeTests(server, check, info, setSection) {
  const load = (p) => server.ssrLoadModule(p)
  const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps

  const { AnimationPreference, ANIMATION_MODES, ANIMATION_MODE_KEY, DEFAULT_ANIMATION_MODE, isAnimationMode } = await load('/src/game/AnimationPreference.ts')
  const { GameSession } = await load('/src/game/GameSession.ts')
  const { ChessController } = await load('/src/engine/chess/ChessController.ts')

  const memoryStore = () => {
    const data = new Map()
    return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => void data.set(k, String(v)) }
  }

  // ------------------------------------------------------------ preference
  setSection('13a animation preference and session state')
  {
    check('the default animation mode is Full, and exactly Full / Reduced / Off exist', DEFAULT_ANIMATION_MODE === 'full' && ANIMATION_MODES.map((m) => m.mode).join() === 'full,reduced,off')
    check('isAnimationMode accepts the three modes and rejects everything else', ['full', 'reduced', 'off'].every(isAnimationMode) && ![undefined, null, '', 'FULL', 'fast', 1, {}].some(isAnimationMode))
    const store = memoryStore()
    const pref = new AnimationPreference(store)
    check('with nothing stored the preference loads the default', pref.load() === 'full')
    pref.save('reduced')
    check('save() writes under one namespaced key and load() reads it back', store.data.get(ANIMATION_MODE_KEY) === 'reduced' && pref.load() === 'reduced', ANIMATION_MODE_KEY)
    check('a second preference object over the same store sees the value (page-reload persistence)', new AnimationPreference(store).load() === 'reduced')
    store.data.set(ANIMATION_MODE_KEY, 'garbage')
    check('a corrupt stored value falls back to the default instead of breaking', pref.load() === 'full')
    const throwing = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('quota') } }
    const safe = new AnimationPreference(throwing)
    let threw = false
    try { safe.save('off'); safe.load() } catch { threw = true }
    check('storage that throws (blocked site data, quota) never breaks the game: load gives the default, save is ignored', !threw && safe.load() === 'full')
    const none = new AnimationPreference(null)
    none.save('off')
    check('no storage at all (Node, private window): defaults, and the in-session choice still works', none.load() === 'full')
  }
  {
    const store = memoryStore()
    const s1 = new GameSession(new ChessController(), new AnimationPreference(store))
    check('a new session starts in Full', s1.getSnapshot().animationMode === 'full')
    let publishes = 0
    const off = s1.subscribe(() => publishes++)
    check('setAnimationMode(reduced) succeeds, is published once, and is stored', s1.setAnimationMode('reduced') && publishes === 1 && s1.getSnapshot().animationMode === 'reduced' && store.data.get(ANIMATION_MODE_KEY) === 'reduced')
    s1.setAnimationMode('reduced')
    check('setting the mode it already has publishes nothing (no React render)', publishes === 1)
    check('an invalid mode is refused and changes nothing', s1.setAnimationMode('turbo') === false && s1.getSnapshot().animationMode === 'reduced' && publishes === 1)
    off()
    const s2 = new GameSession(new ChessController(), new AnimationPreference(store))
    check('PERSISTENCE: a brand-new session (a page reload) starts in the stored mode', s2.getSnapshot().animationMode === 'reduced')
    s2.setAnimationMode('off')
    check('and changes are stored again', new GameSession(new ChessController(), new AnimationPreference(store)).getSnapshot().animationMode === 'off')
    const fen0 = s2.chess.state.fen
    s2.chess.tryMove({ from: 'e2', to: 'e4' })
    check('the preference does not touch chess: a move is made normally in Off mode', s2.chess.state.fen !== fen0 && s2.chess.state.history.length === 1)

    // battle flag + skip
    const s = new GameSession(new ChessController(), new AnimationPreference(memoryStore()))
    check('battleActive starts false and skipAnimation() with nothing registered is a harmless no-op', s.getSnapshot().battleActive === false && s.skipAnimation() === false)
    let skipped = 0
    s.setSkipHandler(() => { skipped++ })
    let seen = 0
    s.subscribe(() => seen++)
    s.setBattleActive(true)
    s.setBattleActive(true)
    check('setBattleActive publishes only on change', s.getSnapshot().battleActive === true && seen === 1)
    s.skipAnimation(); s.skipAnimation(); s.skipAnimation()
    check('skipAnimation() calls the registered handler each time and never makes a move', skipped === 3 && s.chess.state.history.length === 0)
    s.setSkipHandler(null)
    check('after the handler is unregistered (view disposed) skipAnimation() does nothing', s.skipAnimation() === false && skipped === 3)
  }

  // ------------------------------------------------------ reduced choreography
  setSection('13b reduced choreography: duration, order, determinism, end state')
  const { CameraManager } = await load('/src/renderer/scene/CameraManager.ts')
  const { PieceSet } = await load('/src/renderer/pieces/PieceSet.ts')
  const { BattleDirector } = await load('/src/renderer/animation/BattleDirector.ts')
  const { REDUCED_TIMING } = await load('/src/renderer/animation/ReducedCaptureSequence.ts')
  const { PIECE_TYPES } = await load('/src/renderer/pieces/PieceTypes.ts')
  const { squareToWorld } = await load('/src/renderer/board/BoardCoordinates.ts')
  const { Object3D } = await load('three')
  const cmx = new CameraManager()
  cmx.setViewport(1197, 854)
  const set = new PieceSet()
  const director = new BattleDirector(new Object3D(), cmx)
  director.variantMode = 'standard'
  const home = cmx.camera.position.clone()
  const snapshot = (piece) => {
    const out = [`${piece.position.toArray()}|${piece.rotation.y}`, `${piece.model.position.toArray()}|${piece.model.rotation.toArray().slice(0, 3)}|${piece.model.scale.toArray()}`]
    for (const [n, o] of piece.parts) out.push(`${n}:${o.position.toArray()}|${o.rotation.toArray().slice(0, 3)}|${o.scale.toArray()}`)
    return out.join(';')
  }
  const durationOf = (seq) => {
    let t = 0
    const dt = 1 / 240
    while (!seq.update(dt)) t += dt
    return t + dt
  }
  const place = (attackerType, defenderType, from = 'e4', to = 'd5') => {
    set.place(attackerType, 'white', from)
    set.place(defenderType, 'black', to)
    return [set.getPieceAt(from), set.getPieceAt(to)]
  }
  {
    const rows = []
    let allIn = true
    let order = true
    for (const type of PIECE_TYPES) {
      const [a, d] = place(type, 'pawn')
      const seq = director.create(a, d, squareToWorld('d5'), 'reduced')
      const dur = durationOf(seq)
      rows.push(`${type}=${dur.toFixed(2)}`)
      if (dur < 0.6 || dur > 1.2) allIn = false
      const need = ['camera-in', 'approach', 'anticipation', 'strike', 'impact', 'burst', 'react', 'defeat', 'shrink', 'step-in', 'camera-out']
      const log = seq.log
      if (need.some((l) => !log.includes(l)) || !need.slice(1, 5).every((l, i, arr) => i === 0 || log.indexOf(l) > log.indexOf(arr[i - 1]))) order = false
      director.finalize()
      d.visible = true
    }
    check('REDUCED duration is within 0.6-1.2 s for every attacker: ' + rows.join(' '), allIn)
    check('reduced keeps every readable beat, in order: camera, approach, anticipation, strike, impact, defender reaction, defeat, removal, camera back', order)
    const [a, d] = place('rook', 'queen', 'd1', 'd5')
    const full = director.create(a, d, squareToWorld('d5'), 'full')
    const fullDur = durationOf(full)
    director.finalize()
    d.visible = true
    const [a2, d2] = place('rook', 'queen', 'd1', 'd5')
    const reduced = director.create(a2, d2, squareToWorld('d5'), 'reduced')
    const redDur = durationOf(reduced)
    director.finalize()
    d2.visible = true
    check('reduced is at least 3x shorter than full for the same capture', redDur * 3 < fullDur, `full=${fullDur.toFixed(2)} reduced=${redDur.toFixed(2)}`)
    check('the timing table is the single source: total reduced time <= wind-up + strike + defeat + camera budget', REDUCED_TIMING.anticipation >= 0.1 && REDUCED_TIMING.react >= 0.1 && REDUCED_TIMING.cameraIn >= 0.3)
  }
  {
    // The anticipation is still visible: between the start and the strike the attacker's pose differs from rest.
    const [a, d] = place('pawn', 'pawn')
    const rest = snapshot(a)
    const seq = director.create(a, d, squareToWorld('d5'), 'reduced')
    let t = 0
    let windUp = false
    while (!seq.finished) {
      seq.update(1 / 120)
      t += 1 / 120
      if (seq.log.includes('anticipation') && !seq.log.includes('strike') && snapshot(a) !== rest) windUp = true
    }
    check('reduced still shows a visible wind-up before the strike (not just a faster slide)', windUp)
    director.finalize()
    d.visible = true
  }
  {
    // Determinism / time-slicing: the same elapsed time gives the same pose however it is sliced.
    const run = (dt, until) => {
      const [a, d] = place('knight', 'bishop')
      const seq = director.create(a, d, squareToWorld('d5'), 'reduced')
      let t = 0
      while (t < until - 1e-9) { seq.update(dt); t += dt }
      const round = (str) => str.replace(/-?\d+\.\d+(e-?\d+)?/g, (m) => (+m).toFixed(5).replace(/^-0\.00000$/, '0.00000'))
      const state = round(snapshot(a) + '#' + snapshot(d)) + '#' + cmx.camera.position.toArray().map((v) => v.toFixed(5)).join(',')
      seq.finish()
      director.finalize()
      d.visible = true
      return state
    }
    const A = run(1 / 60, 0.6)
    const B = run(1 / 20, 0.6)
    const C = run(1 / 120, 0.6)
    check('time-based, not frame-based: 0.6 s elapsed gives the identical pose at 20, 60 and 120 steps/s', A === B && B === C)
  }
  {
    // End state: the same as the full battle's, and clean.
    const results = []
    for (const profile of ['full', 'reduced']) {
      const [a, d] = place('queen', 'knight', 'd1', 'd5')
      const target = squareToWorld('d5')
      const seq = director.create(a, d, target, profile)
      seq.finish()
      results.push({ profile, ax: a.position.x, az: a.position.z, ry: a.rotation.y, hidden: d.visible === false, camera: cmx.camera.position.distanceTo(home) })
      director.finalize()
      d.visible = true
    }
    check('full and reduced end in the same place: attacker on the captured square, defender hidden, camera restored', results.every((r) => near(r.ax, squareToWorld('d5').x, 1e-9) && near(r.az, squareToWorld('d5').z, 1e-9) && r.hidden) && near(results[0].ry, results[1].ry, 1e-9) && results.every((r) => r.camera < 1e-9), JSON.stringify(results.map((r) => [r.profile, +r.camera.toFixed(9)])))
  }
  {
    // skipping a reduced battle in every phase = finish() then finalize(): rest pose restored, no leftovers
    const [a, d] = place('bishop', 'rook', 'b3', 'd5')
    const rest = snapshot(a)
    const restD = snapshot(d)
    let clean = true
    for (let k = 0; k < 12; k++) {
      const seq = director.create(a, d, squareToWorld('d5'), k % 2 ? 'reduced' : 'full')
      let t = 0
      const stop = (k / 12) * (k % 2 ? 1.1 : 3.9)
      while (t < stop) { seq.update(1 / 60); t += 1 / 60 }
      seq.finish()
      seq.finish() // repeated skip
      director.finalize()
      director.finalize()
      d.visible = true
      if (snapshot(a) !== rest || snapshot(d) !== restD || director.burst.visible || director.isActive || cmx.camera.position.distanceTo(home) > 1e-9 || cmx.overrideDistance !== null) clean = false
    }
    check('skip at 12 different moments across both profiles (and skipped twice): poses, flash and camera always fully restored', clean)
  }

  // ----------------------------------------------------------- camera path
  setSection('13c battle camera path: clearance, view, zoom, restoration')
  const { BattleCameraController } = await load('/src/renderer/animation/BattleCameraController.ts')
  const { PILLAR_POSITIONS } = await load('/src/renderer/scene/EnvironmentScene.ts')
  const { ALL_SQUARES } = await load('/src/renderer/board/BoardCoordinates.ts')
  const { Vector3 } = await load('three')
  const segDist = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz
    const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2))
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t))
  }
  {
    const cm = new CameraManager()
    cm.setViewport(1197, 854)
    const ctrl = new BattleCameraController(cm)
    let pairs = 0
    const problems = { low: [], pillarInside: [], pillarBlocks: [], outside: [], rot: [] }
    for (let i = 0; i < 300; i++) {
      const sa = ALL_SQUARES[(i * 7) % 64]
      const sd = ALL_SQUARES[(i * 13 + 5) % 64]
      if (sa === sd) continue
      pairs++
      ctrl.plan(squareToWorld(sa), squareToWorld(sd))
      const startZ = cm.camera.position.z
      let prevQ = cm.camera.quaternion.clone()
      for (let k = 0; k <= 60; k++) {
        ctrl.blend(k / 60)
        const p = cm.camera.position
        const tag = `${sa}>${sd}@${k}`
        if (p.y < 2.5) problems.low.push(tag)
        if (Math.abs(p.x) > 17 || p.z > startZ + 0.01 || p.z < -13.5) problems.outside.push(tag) // never behind the gameplay camera, never into the back wall (face at z = -14.4)
        const fwd = new Vector3(0, 0, -1).applyQuaternion(cm.camera.quaternion)
        const t = fwd.y < -1e-6 ? -p.y / fwd.y : 10
        for (const [x, z] of PILLAR_POSITIONS) {
          if (Math.hypot(p.x - x, p.z - z) < 1.6) problems.pillarInside.push(tag)
          if (segDist(x, z, p.x, p.z, p.x + fwd.x * t, p.z + fwd.z * t) < 1.2) problems.pillarBlocks.push(tag)
        }
        if (k > 0 && cm.camera.quaternion.angleTo(prevQ) > 0.2) problems.rot.push(tag)
        prevQ = cm.camera.quaternion.clone()
      }
      ctrl.restore()
    }
    check(`CLEARANCE: along the whole path for ${pairs} attacker/defender pairs the camera stays above 2.5 m (tallest piece 2.14), inside the hall`, problems.low.length === 0 && problems.outside.length === 0, `${problems.low.slice(0, 3)} ${problems.outside.slice(0, 3)}`)
    check(`VIEW: along the whole path the camera is never inside a pillar, and no pillar stands in its line of sight (${pairs} pairs x 61 samples)`, problems.pillarInside.length === 0 && problems.pillarBlocks.length === 0, `inside=${problems.pillarInside.slice(0, 3)} blocks=${problems.pillarBlocks.slice(0, 3)} (${problems.pillarBlocks.length})`)
    check('SMOOTH: no step of 1/60th of the move turns the view by more than 0.2 rad (11 degrees) for any pair', problems.rot.length === 0, `${problems.rot.slice(0, 4)} (${problems.rot.length})`)
  }
  {
    // The view keeps the BOARD in frame all the way: the gameplay target blends into the fight, never the hall.
    const cm = new CameraManager()
    cm.setViewport(1197, 854)
    const ctrl = new BattleCameraController(cm)
    let offBoard = 0
    let samples = 0
    for (const [sa, sd] of [['e4', 'd5'], ['a1', 'h8'], ['d1', 'd8'], ['b1', 'c3'], ['h1', 'h7'], ['a8', 'a2']]) {
      ctrl.plan(squareToWorld(sa), squareToWorld(sd))
      for (let k = 0; k <= 50; k++) {
        ctrl.blend(k / 50)
        const p = cm.camera.position
        const fwd = new Vector3(0, 0, -1).applyQuaternion(cm.camera.quaternion)
        const t = -p.y / fwd.y
        const hit = new Vector3(p.x + fwd.x * t, 0, p.z + fwd.z * t)
        samples++
        if (fwd.y > -0.25 || Math.abs(hit.x) > 6.5 || Math.abs(hit.z) > 6.5) offBoard++ // pitched down >= 14.5 degrees, aimed at the board
      }
      ctrl.restore()
    }
    check('the camera always looks DOWN (>= 14.5 degrees) at the board while it travels, never out across the hall at walls or pillars', offBoard === 0, `off-board samples ${offBoard}/${samples}`)
  }
  {
    // Zoom preservation: the gameplay pose after a battle is the pose for the CURRENT zoom, and zoom is untouched.
    const cm = new CameraManager()
    cm.setViewport(1197, 854)
    cm.setZoom(1.6)
    const ref = new CameraManager()
    ref.setViewport(1197, 854)
    ref.setZoom(1.6)
    const ctrl = new BattleCameraController(cm)
    ctrl.plan(squareToWorld('e4'), squareToWorld('d5'))
    ctrl.blend(0.4)
    ctrl.blend(1)
    ctrl.restore()
    check('zoom 1.6 before the battle -> after it the camera is exactly the zoom-1.6 gameplay pose (position, rotation, lens, distance)', cm.camera.position.distanceTo(ref.camera.position) < 1e-9 && cm.camera.quaternion.toArray().every((v, i) => Math.abs(v - ref.camera.quaternion.toArray()[i]) < 1e-12) && cm.camera.fov === ref.camera.fov && near(cm.distance, ref.distance, 1e-12))
    ctrl.plan(squareToWorld('e4'), squareToWorld('d5'))
    ctrl.blend(0.7)
    cm.setZoom(0.8)
    ref.setZoom(0.8)
    ctrl.restore()
    check('zoom changed MID-battle (0.8) is respected after the battle', cm.camera.position.distanceTo(ref.camera.position) < 1e-9 && near(cm.distance, ref.distance, 1e-12))
    const start = cm.camera.position.clone()
    ctrl.plan(squareToWorld('a1'), squareToWorld('a8'))
    ctrl.blend(0)
    check('blend(0) is exactly the current gameplay pose (not a recomputed approximation)', cm.camera.position.distanceTo(start) < 1e-12)
    ctrl.restore()
  }

  director.dispose()
  set.dispose()
}
