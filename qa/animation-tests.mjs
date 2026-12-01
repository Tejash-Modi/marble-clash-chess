/**
 * Animation-system tests that need no browser: they load the real TypeScript
 * modules through Vite's SSR loader and drive them with explicit, deterministic
 * time (never wall-clock), so they are exact and fast.
 */
export async function runAnimationTests(server, check, info, setSection) {
  const load = (p) => server.ssrLoadModule(p)
  const E = await load('/src/animation/AnimationEasing.ts')
  const { AnimationClip } = await load('/src/animation/AnimationClip.ts')
  const { AnimationSequence } = await load('/src/animation/AnimationSequence.ts')
  const { AnimationManager } = await load('/src/animation/AnimationManager.ts')
  const { MovementAnimator } = await load('/src/animation/MovementAnimator.ts')
  const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps

  // ------------------------------------------------------------------ easing
  setSection('11a animation core: easing, clips, sequences')
  {
    const names = ['linear', 'easeInQuad', 'easeOutQuad', 'easeInOutQuad', 'easeInCubic', 'easeOutCubic', 'easeInOutCubic', 'easeInOutSine', 'easeOutBack', 'easeOutBounce']
    check('every easing maps 0 -> 0 and 1 -> 1', names.every((n) => near(E[n](0), 0, 1e-9) && near(E[n](1), 1, 1e-9)), names.filter((n) => !(near(E[n](0), 0) && near(E[n](1), 1))).join())
    const monotone = ['linear', 'easeInQuad', 'easeOutQuad', 'easeInOutQuad', 'easeInCubic', 'easeOutCubic', 'easeInOutCubic', 'easeInOutSine']
    let mono = true
    for (const n of monotone) for (let i = 0; i < 100; i++) if (E[n]((i + 1) / 100) < E[n](i / 100) - 1e-12) mono = false
    check('non-overshooting easings are monotonic non-decreasing', mono)
    check('easeIn starts slow and easeOut starts fast; in-out is symmetric about 0.5', E.easeInCubic(0.25) < 0.25 && E.easeOutCubic(0.25) > 0.25 && near(E.easeInOutCubic(0.5), 0.5) && near(E.easeInOutCubic(0.2) + E.easeInOutCubic(0.8), 1, 1e-9))
    let maxBack = 0
    let bounceOk = true
    for (let i = 0; i <= 100; i++) { maxBack = Math.max(maxBack, E.easeOutBack(i / 100)); const b = E.easeOutBounce(i / 100); if (b < -1e-9 || b > 1 + 1e-9) bounceOk = false }
    check('easeOutBack overshoots past 1 then settles; easeOutBounce stays within [0,1]', maxBack > 1.05 && bounceOk, `maxBack=${maxBack.toFixed(3)}`)
    check('clamp01 / lerp / pulse behave', E.clamp01(-1) === 0 && E.clamp01(2) === 1 && E.lerp(2, 6, 0.25) === 3 && near(E.pulse(0), 0) && near(E.pulse(0.5), 1) && near(E.pulse(1), 0, 1e-12))
    const arc = E.lerpAngle(3.0, -3.0, 0.5)
    check('lerpAngle takes the SHORT way round (3.0 -> -3.0 passes through pi, not through 0)', Math.abs(Math.abs(arc) - Math.PI) < 0.01, `mid=${arc.toFixed(3)}`)
  }

  // ------------------------------------------------------------------- clips
  {
    const seen = []
    const clip = new AnimationClip({ start: 1, duration: 2, apply: (p) => seen.push(+p.toFixed(3)) })
    clip.run(0.5)
    check('a clip does nothing before its start time', seen.length === 0 && !clip.started)
    clip.run(2)
    check('a clip applies linear progress inside its window (t=2 of [1,3] -> 0.5)', seen.join() === '0.5')
    clip.run(3)
    check('a clip applies p=1 at its end and is then done; it never applies again', clip.done && seen.join() === '0.5,1' && (clip.run(4), seen.length === 2))
    const zero = []
    const z = new AnimationClip({ start: 1, duration: 0, apply: (p) => zero.push(p) })
    z.run(0.9); z.run(1); z.run(1.2)
    check('a zero-length clip fires exactly once, at its start', zero.join() === '1')
    clip.rewind()
    check('rewind lets a clip play again', !clip.done && !clip.started)
  }

  // --------------------------------------------------------------- sequences
  const makeSeq = (log) => {
    const state = { a: 0, b: 0, c: 0 }
    const seq = new AnimationSequence()
    seq.add({ label: 'one', start: 0, duration: 1, apply: (p) => { state.a = p; log?.push('a' + p.toFixed(2)) } })
    seq.add({ label: 'two', start: 0.5, duration: 1, ease: E.easeInQuad, apply: (p) => { state.b = p } })
    seq.at(1, 'event-1', () => { state.c++; log?.push('E1') })
    seq.add({ label: 'three', start: 1.5, duration: 0.5, apply: (p) => { state.c = 10 + p } })
    return { seq, state }
  }
  {
    const { seq } = makeSeq()
    check('sequence duration is the end of its last clip/event (2.0 s)', near(seq.duration, 2))
    const { seq: s2, state } = makeSeq()
    s2.update(0.5)
    check('after 0.5 s: clip one is at 0.5, clip two just starting, nothing finished', near(state.a, 0.5) && near(state.b, 0) && !s2.finished, JSON.stringify(state))
    s2.update(0.5)
    check('after 1.0 s: clip one done (1), clip two at eased 0.5^2 = 0.25, the 1.0 s event fired once', near(state.a, 1) && near(state.b, 0.25) && state.c === 1, JSON.stringify(state))
    let done = false
    for (let i = 0; i < 100 && !done; i++) done = s2.update(0.05)
    check('sequence reports finished when its time is up, and ends in the defined end state', done && s2.finished && near(state.a, 1) && near(state.b, 1) && near(state.c, 11), JSON.stringify(state))
  }
  {
    // Time-based: the end state and progress do not depend on how time is sliced.
    const runWith = (step) => { const { seq, state } = makeSeq(); let t = 0; while (t < 2.5) { seq.update(step); t += step } return JSON.stringify(state) }
    const a = runWith(1 / 240)
    const b = runWith(1 / 60)
    const c = runWith(0.5)
    const d = runWith(5)
    check('time-based: 240 Hz, 60 Hz, 2 Hz and one giant step all reach the identical end state', a === b && b === c && c === d, `${a} | ${c} | ${d}`)
    const after1s = (steps) => { const { seq, state } = makeSeq(); for (let i = 0; i < steps; i++) seq.update(1 / steps); return state.a.toFixed(6) + '/' + state.b.toFixed(6) }
    check('time-based: exactly 1.0 s of time gives identical state whether it arrives in 240, 60 or 4 steps (not frame-count based)', after1s(240) === after1s(60) && after1s(60) === after1s(4), `${after1s(240)} ${after1s(60)} ${after1s(4)}`)
    const { seq, state } = makeSeq()
    seq.update(-5)
    seq.update(0)
    check('negative or zero dt never moves time backwards or forwards', seq.currentTime === 0 && state.a === 0 || seq.currentTime === 0)
  }
  {
    const log = []
    const { seq } = makeSeq(log)
    seq.update(0.7)
    seq.update(0.7)
    check('events interleave with clips in time order (event at 1.0 s runs between clips)', seq.log.join() === 'one,two,event-1,three' || seq.log.join().startsWith('one,two,event-1'), seq.log.join())
    seq.finish()
    seq.finish()
    check('events fire exactly once even across update() then finish() then finish()', log.filter((x) => x === 'E1').length === 1)
  }
  {
    const { seq, state } = makeSeq()
    seq.update(0.3)
    seq.finish()
    check('finish() from the middle lands on the exact end state and marks it finished', seq.finished && near(state.a, 1) && near(state.b, 1) && near(state.c, 11), JSON.stringify(state))
    const { seq: s3, state: st3 } = makeSeq()
    s3.seek(1.25)
    check('seek(t) plays forward to t (clip two at eased 0.75^2)', near(st3.a, 1) && near(st3.b, 0.75 * 0.75) && st3.c === 1, JSON.stringify(st3))
  }

  // ----------------------------------------------------------------- manager
  setSection('11b animation core: manager lifecycle, input-lock signal, error containment')
  {
    const m = new AnimationManager()
    const busy = []
    m.onBusyChange((b) => busy.push(b))
    check('manager starts idle', !m.busy && m.activeCount === 0)
    const p = { position: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }) } } }
    let done = 0
    m.add(new MovementAnimator(p, { from: { x: 0, y: 0, z: 0 }, to: { x: 10, y: 0, z: 0 }, duration: 1 }), () => done++)
    check('adding an animator makes the manager busy and signals it once', m.busy && busy.join() === 'true')
    m.update(0.5)
    check('mid-flight: busy, no completion, position strictly between start and end', m.busy && done === 0 && p.position.x > 0 && p.position.x < 10 && busy.length === 1, `x=${p.position.x.toFixed(2)}`)
    m.update(0.6)
    check('on completion: idle, onDone exactly once, lands exactly on the target, one "false" signal', !m.busy && done === 1 && p.position.x === 10 && busy.join() === 'true,false')
    m.update(1)
    check('updating an idle manager does nothing (no signals, no callbacks)', busy.length === 2 && done === 1)
  }
  {
    const m = new AnimationManager()
    const p = { position: { x: 0, set(x) { this.x = x } } }
    let done = 0
    m.add(new MovementAnimator(p, { from: { x: 0, y: 0, z: 0 }, to: { x: 5, y: 0, z: 0 }, duration: 10 }), () => done++)
    m.add(new MovementAnimator(p, { from: { x: 0, y: 0, z: 0 }, to: { x: 5, y: 0, z: 0 }, duration: 10 }), () => done++)
    m.update(1)
    m.completeAll()
    check('completeAll() fast-forwards every animator to its end state and runs each onDone once', !m.busy && done === 2 && p.position.x === 5)
    m.completeAll()
    check('completeAll() on an idle manager is a no-op', done === 2)
  }
  {
    const m = new AnimationManager()
    const errors = []
    const listenerErrors = []
    m.onError((e) => listenerErrors.push(String(e.message)))
    let goodDone = 0
    let finishCalled = 0
    const bad = { update() { throw new Error('boom') }, finish() { finishCalled++ } }
    const good = { t: 0, update(dt) { this.t += dt; return this.t >= 1 }, finish() { this.t = 1 } }
    m.add(bad, () => { errors.push('onDone-called-wrongly') }, (e) => errors.push(e.message))
    m.add(good, () => goodDone++)
    let threw = false
    try { m.update(0.5) } catch { threw = true }
    check('an animator that throws never escapes the frame loop', !threw)
    check('the failing animator is removed, given a chance to finish(), and its onError + listeners are told', finishCalled === 1 && errors.join() === 'boom' && listenerErrors.join() === 'boom' && m.failures === 1, JSON.stringify({ errors, listenerErrors, finishCalled }))
    m.update(0.6)
    check('other animators keep running and complete normally after a failure', goodDone === 1 && !m.busy)
    const m2 = new AnimationManager()
    m2.add({ update: () => false, finish() { throw new Error('finish-boom') } }, undefined, () => errors.push('recovered'))
    let t2 = false
    try { m2.completeAll() } catch { t2 = true }
    check('a throwing finish() during completeAll() is also contained and reported', !t2 && m2.failures === 1 && !m2.busy && errors.includes('recovered'))
    const m3 = new AnimationManager()
    m3.add({ update: () => true, finish() {} }, () => { throw new Error('done-boom') })
    let t3 = false
    try { m3.update(0.1) } catch { t3 = true }
    check('a throwing onDone callback is contained and counted', !t3 && m3.failures === 1 && !m3.busy)
  }

  // ------------------------------------------------ characters: poses & styles
  setSection('11c characters: pose blending, rest restoration, per-type styles')
  const { PieceFactory } = await load('/src/renderer/pieces/PieceFactory.ts')
  const { PIECE_TYPES } = await load('/src/renderer/pieces/PieceTypes.ts')
  const { CharacterAnimator, PoseBlender } = await load('/src/renderer/animation/CharacterAnimator.ts')
  const { ATTACK_STYLES } = await load('/src/renderer/animation/AttackStyles.ts')
  const { DEFEAT_STYLES } = await load('/src/renderer/animation/DefeatStyles.ts')
  const factory = new PieceFactory()
  const snapshot = (piece) => {
    const out = [`${piece.position.toArray()}|${piece.rotation.y}`, `${piece.model.position.toArray()}|${piece.model.rotation.toArray().slice(0, 3)}|${piece.model.scale.toArray()}`]
    for (const [n, o] of piece.parts) out.push(`${n}:${o.position.toArray()}|${o.rotation.toArray().slice(0, 3)}|${o.scale.toArray()}`)
    return out.join(';')
  }
  {
    let allRestored = true
    let moved = 0
    for (const type of PIECE_TYPES) {
      const piece = factory.create(type, 'white')
      piece.position.set(1.5, 0, -2.5)
      piece.rotation.y = 0.7
      const before = snapshot(piece)
      const anim = new CharacterAnimator(piece)
      const heavy = { lean: 1, side: 0.8, twist: 2, lift: 0.3, squash: [1.3, 0.2, 1.3], parts: Object.fromEntries([...piece.parts.keys()].map((k) => [k, { rx: 1, ry: 0.5, rz: 0.4, px: 0.1, py: 0.1, pz: 0.1, sx: 1.4, sy: 1.4, sz: 1.4 }])) }
      new PoseBlender({}, heavy).apply(anim, 1)
      anim.setRoot(9, 0, 9, 2)
      if (snapshot(piece) !== before) moved++
      anim.reset()
      if (snapshot(piece) !== before) allRestored = false
    }
    check('applying an extreme pose changes the model, and reset() restores every part, the body and the piece EXACTLY (all 6 types)', moved === 6 && allRestored, `moved=${moved} restored=${allRestored}`)
    const piece = factory.create('queen', 'black')
    const anim = new CharacterAnimator(piece)
    const before = snapshot(piece)
    new PoseBlender({}, { parts: { legL: { rx: 2 }, notAPart: { rx: 1 } } }).apply(anim, 1)
    check('posing a part the character does not have (queen has no legs) is silently ignored', snapshot(piece) === before && !anim.has('legL'))
    new PoseBlender({}, {}).apply(anim, 0.5)
    check('the empty pose IS the rest pose', snapshot(piece) === before)
    const king = factory.create('king', 'white')
    const ka = new CharacterAnimator(king)
    const restRx = king.getPart('armR').rotation.x
    new PoseBlender({ parts: { armR: { rx: 1 } } }, { parts: { armR: { rx: 3 } } }).apply(ka, 0.5)
    check('PoseBlender: part offsets are ADDED to the rest value and blended linearly (1 -> 3 at 0.5 = 2)', near(king.getPart('armR').rotation.x, restRx + 2))
    new PoseBlender({ squash: [1, 1, 1] }, { squash: [1.5, 0.5, 1], lift: 1, lean: 1 }).apply(ka, 1)
    check('PoseBlender: body squash scales, lift raises, positive lean pitches FORWARD (rotation.x negative)', near(king.model.scale.y, 0.5) && near(king.model.position.y, 1) && king.model.rotation.x < -0.9)
    check('PoseBlender: lunge interpolates', near(new PoseBlender({ lunge: 0 }, { lunge: 0.4 }).lunge(0.5), 0.2))
  }
  {
    check('an attack style and a defeat style exist for all six character types', PIECE_TYPES.every((t) => ATTACK_STYLES[t] && DEFEAT_STYLES[t]))
    const partsUsed = (poses) => poses.flatMap((p) => Object.keys(p.parts ?? {}))
    const missing = []
    for (const type of PIECE_TYPES) {
      const have = factory.create(type, 'white').parts
      const a = ATTACK_STYLES[type]
      for (const n of [...partsUsed([a.anticipation.pose, a.strike.pose]), ...(a.approach.gait?.parts ?? [])]) if (!have.has(n)) missing.push(`attack ${type}:${n}`)
      const d = DEFEAT_STYLES[type]
      for (const n of partsUsed([d.react.pose, ...d.stages.map((s) => s.pose)])) if (!have.has(n)) missing.push(`defeat ${type}:${n}`)
    }
    check('every part a style animates really exists on that character (no silently ignored motion)', missing.length === 0, missing.join(', '))
    const sig = (s) => JSON.stringify([s.approach.duration, s.approach.bob, s.approach.gait ?? null, s.anticipation.duration, s.anticipation.pose, s.strike.duration, s.strike.pose])
    const attackSigs = new Set(PIECE_TYPES.map((t) => sig(ATTACK_STYLES[t])))
    const attackNames = new Set(PIECE_TYPES.map((t) => ATTACK_STYLES[t].name))
    check('the six attacks are distinct (names, timings and poses all different)', attackSigs.size === 6 && attackNames.size === 6, [...attackNames].join(' | '))
    const dsig = (s) => JSON.stringify([s.knock, s.react, s.stages.map((x) => [x.duration, x.pose]), s.shrink])
    const defeatSigs = new Set(PIECE_TYPES.map((t) => dsig(DEFEAT_STYLES[t])))
    const defeatNames = new Set(PIECE_TYPES.map((t) => DEFEAT_STYLES[t].name))
    check('the six defeats are distinct', defeatSigs.size === 6 && defeatNames.size === 6, [...defeatNames].join(' | '))
    const speed = PIECE_TYPES.map((t) => [t, ATTACK_STYLES[t].approach.duration + ATTACK_STYLES[t].anticipation.duration + ATTACK_STYLES[t].strike.duration])
    const total = Object.fromEntries(speed)
    check('character identity in timing: queen and knight are quick, rook and king are slow and heavy', total.queen < total.pawn && total.knight < total.pawn && total.rook > total.pawn && total.king > total.pawn && total.bishop > total.pawn, JSON.stringify(Object.fromEntries(speed.map(([k, v]) => [k, +v.toFixed(2)]))))
  }

  // -------------------------------------------------------- battle camera
  setSection('11d battle camera: transition, framing, clearance, restoration')
  const { CameraManager } = await load('/src/renderer/scene/CameraManager.ts')
  const { BattleCameraController, BATTLE_CAMERA } = await load('/src/renderer/animation/BattleCameraController.ts')
  const { Vector3 } = await load('three')
  const { squareToWorld, ALL_SQUARES } = await load('/src/renderer/board/BoardCoordinates.ts')
  const { PILLAR_POSITIONS } = await load('/src/renderer/scene/EnvironmentScene.ts')
  {
    const cm = new CameraManager()
    cm.setViewport(1197, 854)
    cm.setZoom(1.3)
    const home = { pos: cm.camera.position.clone(), quat: cm.camera.quaternion.clone(), fov: cm.camera.fov, dist: cm.distance }
    const ctrl = new BattleCameraController(cm)
    const a = squareToWorld('e4')
    const d = squareToWorld('d5')
    ctrl.plan(a, d)
    ctrl.blend(0)
    check('blend(0) is exactly the gameplay pose (position, rotation, lens, distance)', cm.camera.position.distanceTo(home.pos) < 1e-9 && Math.max(...cm.camera.quaternion.toArray().map((v, i) => Math.abs(v - home.quat.toArray()[i]))) < 1e-9 && cm.camera.fov === home.fov && near(cm.distance, home.dist, 1e-9))
    ctrl.blend(1)
    check('blend(1) is the battle pose: wider lens, close to the fighters, looking at them', cm.camera.fov === BATTLE_CAMERA.fovDeg && near(cm.camera.position.distanceTo(ctrl.battleFocus), BATTLE_CAMERA.distance, 1e-6) && cm.distance < home.dist / 2, `fov=${cm.camera.fov} dist=${cm.distance.toFixed(2)}`)
    const fwd = new Vector3(0, 0, -1).applyQuaternion(cm.camera.quaternion)
    const toFocus = ctrl.battleFocus.clone().sub(cm.camera.position).normalize()
    check('at the battle pose the camera points straight at the fight', fwd.angleTo(toFocus) < 1e-6)
    // smooth: distance to start grows monotonically; no big jumps
    ctrl.blend(0)
    let prev = cm.camera.position.clone()
    let maxStep = 0
    let monotone = true
    let lastDist = -1
    let minHeight = Infinity
    const steps = []
    for (let i = 0; i <= 200; i++) {
      ctrl.blend(i / 200)
      const dist = cm.camera.position.distanceTo(home.pos)
      if (dist < lastDist - 1e-9) monotone = false
      lastDist = dist
      const step = cm.camera.position.distanceTo(prev)
      if (i > 0) steps.push(step)
      maxStep = Math.max(maxStep, step)
      prev = cm.camera.position.clone()
      minHeight = Math.min(minHeight, cm.camera.position.y)
    }
    const total = home.pos.distanceTo(ctrl.battlePosition)
    const mean = steps.reduce((x, y) => x + y, 0) / steps.length
    const maxJerk = Math.max(...steps.slice(1).map((st, i) => Math.abs(st - steps[i])))
    // The camera dollies geometrically (even apparent speed), so linear-p steps shrink as it nears the fight.
    // "Smooth" = no step is more than 3x the average and speed changes gradually (no pop between frames).
    check('the transition is smooth: distance from the gameplay pose increases monotonically, no step above 3x the mean, speed changes gradually', monotone && maxStep < mean * 3 && maxJerk < mean * 0.3, `maxStep=${maxStep.toFixed(3)} mean=${mean.toFixed(3)} jerk=${maxJerk.toFixed(3)} total=${total.toFixed(2)}`)
    check('the camera never dips near the characters or board: it stays above 2.5 m (tallest piece 2.14) for the whole path', minHeight > 2.5, `min y=${minHeight.toFixed(2)}`)
    ctrl.blend(0.6)
    cm.setZoom(2.0) // the user moves the zoom slider mid-battle
    ctrl.restore()
    const fresh = new CameraManager()
    fresh.setViewport(1197, 854)
    fresh.setZoom(2.0)
    check('restore() hands back the exact gameplay pose for the CURRENT zoom (user zoom change mid-battle is respected, not overwritten)', cm.camera.position.distanceTo(fresh.camera.position) < 1e-9 && cm.camera.fov === fresh.camera.fov && cm.overrideDistance === null && !ctrl.active)
    ctrl.restore()
    check('restore() is idempotent', cm.camera.position.distanceTo(fresh.camera.position) < 1e-9)
  }
  {
    const cm = new CameraManager()
    cm.setViewport(1197, 854)
    const ctrl = new BattleCameraController(cm)
    let bad = []
    let n = 0
    // 400 attacker/defender pairs spread over the board, including edges and corners.
    for (let i = 0; i < 400; i++) {
      const sa = ALL_SQUARES[(i * 7) % 64]
      const sd = ALL_SQUARES[(i * 13 + 5) % 64]
      if (sa === sd) continue
      n++
      ctrl.plan(squareToWorld(sa), squareToWorld(sd))
      const p = ctrl.battlePosition
      const focus = ctrl.battleFocus
      const nearPillar = PILLAR_POSITIONS.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 1.5)
      if (nearPillar || Math.abs(p.x) > 13 || p.z > 14 || p.z < -12 || p.y < 2.5 || Math.abs(focus.x) > 4 || Math.abs(focus.z) > 4) bad.push(`${sa}>${sd}`)
      ctrl.restore()
    }
    check(`battle viewpoints for ${n} attacker/defender pairs are always inside the hall, clear of the pillars, above the tallest piece (2.14 m), and focused on the board`, bad.length === 0, bad.slice(0, 5).join(','))
    ctrl.plan(squareToWorld('e4'), squareToWorld('d5'))
    const pos = ctrl.battlePosition.clone()
    ctrl.restore()
    ctrl.plan(squareToWorld('e4'), squareToWorld('d5'))
    check('planning is deterministic (same fight -> same viewpoint)', ctrl.battlePosition.distanceTo(pos) < 1e-12)
    ctrl.restore()
    // occlusion-aware choice: block one side, the other is chosen
    let blockedSide = null
    const sightBlockingPositiveX = (from) => from.x < 0
    const c2 = new BattleCameraController(cm, sightBlockingPositiveX)
    c2.plan(squareToWorld('e4'), squareToWorld('e6'))
    blockedSide = c2.battlePosition.x
    c2.restore()
    check('viewpoint selection respects visibility: with the +x side "blocked" the camera goes to the -x side', blockedSide < 0, `x=${blockedSide.toFixed(2)}`)
  }

  // -------------------------------------- capture sequences, director, disposal
  setSection('11e capture sequences and the battle director')
  const { PieceSet } = await load('/src/renderer/pieces/PieceSet.ts')
  const { BattleDirector } = await load('/src/renderer/animation/BattleDirector.ts')
  const { Object3D } = await load('three')
  const cmx = new CameraManager()
  cmx.setViewport(1197, 854)
  const parent = new Object3D()
  const set = new PieceSet()
  const director = new BattleDirector(parent, cmx)
  director.variantMode = 'standard' // these tests measure the standard choreography; variants have their own suite (task12-tests)
  const freshCameraPos = cmx.camera.position.clone()
  {
    // Every attacker type fights a pawn; every defender type is fought by a pawn.
    const rows = []
    let endStatesOk = true
    for (const attackerType of PIECE_TYPES) {
      set.place(attackerType, 'white', 'e4')
      set.place('pawn', 'black', 'd5')
      const attacker = set.getPieceAt('e4')
      const defender = set.getPieceAt('d5')
      const restA = snapshot(attacker)
      const target = squareToWorld('d5')
      const seq = director.create(attacker, defender, target)
      rows.push([attackerType, director.lastStyles.attack])
      seq.finish()
      // end state: attacker on the target square at rest pose, defender hidden, camera back at gameplay
      director.finalize()
      const a = attacker
      // finalize resets poses to the start; the sequence's own end state is checked before it:
      endStatesOk = endStatesOk && defender.visible === false && cmx.camera.position.distanceTo(freshCameraPos) < 1e-9
      defender.visible = true
      void restA
      void a
    }
    check('attack style chosen per ATTACKER type: ' + rows.map((r) => r.join('=')).join(', '), rows.every(([t, s]) => s === ATTACK_STYLES[t].name))
    check('after a full capture sequence the defender is hidden and the camera is back at the exact gameplay pose (all 6 attackers)', endStatesOk)
    const defRows = []
    for (const defenderType of PIECE_TYPES) {
      set.place('pawn', 'white', 'e4')
      set.place(defenderType, 'black', 'd5')
      director.create(set.getPieceAt('e4'), set.getPieceAt('d5'), squareToWorld('d5'))
      defRows.push([defenderType, director.lastStyles.defeat])
      director.finalize()
    }
    check('defeat style chosen per DEFENDER type: ' + defRows.map((r) => r.join('=')).join(', '), defRows.every(([t, s]) => s === DEFEAT_STYLES[t].name))
  }
  {
    set.place('pawn', 'white', 'e4')
    set.place('pawn', 'black', 'd5')
    const attacker = set.getPieceAt('e4')
    const defender = set.getPieceAt('d5')
    const restA = snapshot(attacker)
    const restD = snapshot(defender)
    const seq = director.create(attacker, defender, squareToWorld('d5'))
    const camBefore = cmx.camera.position.clone()
    // Play to just after the impact flash starts (time-based, deterministic).
    let t = 0
    while (t < 1.6) { seq.update(1 / 60); t += 1 / 60 } // the impact flash runs ~1.49-1.81 s
    check('mid-battle: the attacker has left its square and posed; the defender is moving; the flash is visible; the camera has moved', snapshot(attacker) !== restA && snapshot(defender) !== restD && director.burst.visible && cmx.camera.position.distanceTo(camBefore) > 5 && director.camera.active)
    check('the phases ran in the right order up to now', ['camera-in', 'turn', 'approach', 'anticipation', 'strike'].every((l, i, a) => i === 0 || seq.log.indexOf(l) > seq.log.indexOf(a[i - 1])), seq.log.join(' > '))
    // Interrupt: fast-forward, then finalize (what Undo/Restart/new move do).
    seq.finish()
    director.finalize()
    check('interrupt policy (fast-forward then finalize): both characters are back at their exact rest pose, flash hidden, camera restored, director idle', snapshot(attacker) === restA && snapshot(defender) === restD && !director.burst.visible && cmx.camera.position.distanceTo(freshCameraPos) < 1e-9 && !director.isActive && cmx.overrideDistance === null)
    director.finalize()
    check('finalize() is idempotent (second call changes nothing)', snapshot(attacker) === restA && cmx.camera.position.distanceTo(freshCameraPos) < 1e-9)
    // The sequence's own end state, before any cleanup, is already the defined final state.
    set.place('pawn', 'white', 'e4')
    set.place('pawn', 'black', 'd5')
    const a2 = set.getPieceAt('e4')
    const d2 = set.getPieceAt('d5')
    const s2 = director.create(a2, d2, squareToWorld('d5'))
    s2.finish()
    const target = squareToWorld('d5')
    check('the sequence ITSELF ends with the attacker on the captured square (x,z), upright at rest, defender hidden and shrunk to nothing', near(a2.position.x, target.x, 1e-9) && near(a2.position.z, target.z, 1e-9) && near(a2.model.rotation.x, 0, 1e-9) && near(a2.model.scale.y, 1, 1e-9) && d2.visible === false && d2.model.scale.x < 0.01, `a=(${a2.position.x.toFixed(2)},${a2.position.z.toFixed(2)}) dScale=${d2.model.scale.x}`)
    director.finalize()
    d2.visible = true
  }
  {
    set.place('pawn', 'white', 'e4')
    set.place('pawn', 'black', 'd5')
    const before = director.battlesStarted
    const a = set.getPieceAt('e4')
    const d = set.getPieceAt('d5')
    const restA = snapshot(a)
    const s1 = director.create(a, d, squareToWorld('d5'))
    s1.update(1.2)
    const s2 = director.create(a, d, squareToWorld('d5')) // a second capture requested while the first is active
    check('duplicate prevention: starting a second battle first cleans up the first (poses reset, camera restored) so two never overlap', director.battlesStarted === before + 2 && snapshot(a) === restA && cmx.camera.position.distanceTo(freshCameraPos) < 1e-9 && director.isActive)
    void s2
    director.finalize()
  }
  {
    // Failure at the impact moment is raised by the sequence, so the manager can contain it.
    set.place('pawn', 'white', 'e4')
    set.place('pawn', 'black', 'd5')
    const a = set.getPieceAt('e4')
    const d = set.getPieceAt('d5')
    director.faultAtImpact = () => { throw new Error('injected') }
    const seq = director.create(a, d, squareToWorld('d5'))
    const m = new AnimationManager()
    let recovered = 0
    m.add(seq, () => {}, () => { director.finalize(); recovered++ })
    let threw = false
    try { for (let i = 0; i < 400; i++) m.update(1 / 60) } catch { threw = true }
    director.faultAtImpact = null
    check('an animation that throws at the impact moment is contained by the manager and recovered (finalize ran, camera restored)', !threw && recovered === 1 && !m.busy && !director.isActive && cmx.camera.position.distanceTo(freshCameraPos) < 1e-9 && m.failures === 1)
  }
  {
    // Disposal
    const probe = new BattleDirector(new Object3D(), cmx)
    const burstMesh = probe.burst.group.children[0]
    let geoDisposed = false
    let matDisposed = false
    burstMesh.geometry.addEventListener('dispose', () => { geoDisposed = true })
    burstMesh.material.addEventListener('dispose', () => { matDisposed = true })
    probe.dispose()
    check('disposing the director disposes the burst geometry and material and detaches it', geoDisposed && matDisposed && probe.burst.group.parent === null)
    check('the burst is built once (pooled: 12 spikes + 7 dust puffs + 14 sparks, each kind sharing one geometry and one material), never per capture', probe.burst.spikeCount === 12 && ['burst-spike', 'burst-dust', 'burst-spark'].every((p) => { const kids = probe.burst.group.children.filter((c) => c.name.startsWith(p)); return kids.length > 0 && new Set(kids.map((c) => c.geometry)).size === 1 && new Set(kids.map((c) => c.material)).size === 1 }) && probe.burst.poolSize === 33)
  }
  director.dispose()
  set.dispose()
  factory.dispose()
}
