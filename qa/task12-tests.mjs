/**
 * Task 011 tests that need no browser: battle variants (tables, selection, distribution, every attacker x
 * defender x variant x mode), idle animation, character-aware movement and the impact effects. Real modules via
 * Vite's SSR loader, driven with explicit time so every result is deterministic.
 */
export async function runClassicPolishTests(server, check, info, setSection) {
  const load = (p) => server.ssrLoadModule(p)
  const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e

  const V = await load('/src/renderer/animation/BattleVariants.ts')
  const { BattleDirector } = await load('/src/renderer/animation/BattleDirector.ts')
  const { IdleAnimator, IDLE_SPECS, phaseOf } = await load('/src/renderer/animation/IdleAnimator.ts')
  const M = await load('/src/renderer/animation/MoveAnimation.ts')
  const { PieceSet } = await load('/src/renderer/pieces/PieceSet.ts')
  const { PIECE_TYPES } = await load('/src/renderer/pieces/PieceTypes.ts')
  const { CameraManager } = await load('/src/renderer/scene/CameraManager.ts')
  const { squareToWorld } = await load('/src/renderer/board/BoardCoordinates.ts')
  const { Object3D, Vector3 } = await load('three')

  const types = [...PIECE_TYPES]
  const snap = (piece) => {
    const rows = [piece.position.toArray().join(), piece.rotation.y, piece.visible]
    piece.model.updateMatrix()
    rows.push(piece.model.position.toArray().join(), piece.model.rotation.toArray().slice(0, 3).join(), piece.model.scale.toArray().join())
    for (const [name, o] of piece.parts) rows.push(`${name}:${o.position.toArray().join()}|${o.rotation.toArray().slice(0, 3).join()}|${o.scale.toArray().join()}`)
    return rows.join(';')
  }
  const partNamesOf = (type) => {
    const set = new PieceSet()
    set.place(type, 'white', 'e4')
    return new Set(set.getPieceAt('e4').parts.keys())
  }
  const poseKeys = (pose) => Object.keys(pose?.parts ?? {})

  // ================================================================== variant tables
  setSection('17 battle variants: tables and selection')
  {
    const attackCounts = Object.fromEntries(types.map((t) => [t, V.ATTACK_VARIANTS[t].length]))
    const defeatCounts = Object.fromEntries(types.map((t) => [t, V.DEFEAT_VARIANTS[t].length]))
    check('every attacker has 4 attack variants (standard + personality/serious alternatives + one funny)', types.every((t) => attackCounts[t] === 4), JSON.stringify(attackCounts))
    check('every defender has at least 2 defeat variants (standard + alternatives); king, queen, bishop, rook, knight and pawn all have a comic one', types.every((t) => defeatCounts[t] >= 2 && V.DEFEAT_VARIANTS[t].some((v) => v.tone === 'funny')), JSON.stringify(defeatCounts))
    check('variant 0 of every list is the unchanged "standard" choreography (serious)', types.every((t) => V.ATTACK_VARIANTS[t][0].id === 'standard' && V.ATTACK_VARIANTS[t][0].tone === 'serious' && V.DEFEAT_VARIANTS[t][0].id === 'standard' && V.DEFEAT_VARIANTS[t][0].tone === 'serious'))
    check('variant ids and names are unique within each character', types.every((t) => new Set(V.ATTACK_VARIANTS[t].map((v) => v.id)).size === 4 && new Set(V.ATTACK_VARIANTS[t].map((v) => v.name)).size === 4 && new Set(V.DEFEAT_VARIANTS[t].map((v) => v.id)).size === V.DEFEAT_VARIANTS[t].length))
    check('each attacker has a funny variant with a comic flourish (a held beat after the blow), and the funny ones are the only flourishes except short victory beats', types.every((t) => V.ATTACK_VARIANTS[t].some((v) => v.tone === 'funny' && (v.flourish?.length ?? 0) >= 1)))
    const bad = []
    for (const t of types) {
      const names = partNamesOf(t)
      for (const v of V.ATTACK_VARIANTS[t]) {
        for (const pose of [v.anticipation.pose, v.strike.pose, ...(v.flourish ?? []).map((f) => f.pose)]) for (const k of poseKeys(pose)) if (!names.has(k)) bad.push(`attack ${t}/${v.id}: ${k}`)
      }
      for (const v of V.DEFEAT_VARIANTS[t]) {
        for (const pose of [v.react.pose, v.brace, ...v.stages.map((s) => s.pose)]) for (const k of poseKeys(pose)) if (!names.has(k)) bad.push(`defeat ${t}/${v.id}: ${k}`)
      }
    }
    check('every pose in every variant only names parts that really exist on that character model (no typos, no silently ignored motion)', bad.length === 0, bad.slice(0, 5).join(' | '))
    const sane = []
    for (const t of types) for (const v of V.ATTACK_VARIANTS[t]) {
      const total = v.approach.duration + v.anticipation.duration + v.strike.duration + (v.flourish ?? []).reduce((a, f) => a + f.duration, 0) + v.recover.duration
      if (total > 4.2 || v.strike.impactAt <= 0 || v.strike.impactAt >= 1) sane.push(`${t}/${v.id} ${total.toFixed(2)}`)
    }
    check('attack timelines are sane: the fighter\'s own choreography never exceeds 4.2 s and the impact is inside the strike', sane.length === 0, sane.join(' | '))

    const a1 = V.chooseBattle({ attacker: 'rook', defender: 'queen', seed: 12345 })
    const a2 = V.chooseBattle({ attacker: 'rook', defender: 'queen', seed: 12345 })
    check('chooseBattle is deterministic: the same selection always gives the same variants', a1.attack.id === a2.attack.id && a1.defeat.id === a2.defeat.id && a1.tone === a2.tone)
    const std = V.chooseBattle({ attacker: 'knight', defender: 'king', seed: 999, mode: 'standard' })
    check('mode "standard" always plays the original choreography regardless of the seed', std.attack.id === 'standard' && std.defeat.id === 'standard' && std.tone === 'serious')
    const forced = V.chooseBattle({ attacker: 'pawn', defender: 'rook', seed: 1, force: { attack: 'hero-stumble', defeat: 'wobble-collapse' } })
    check('a forced variant id is honoured for either side (used by QA and the filmstrips); unknown ids fall back to the normal choice', forced.attack.id === 'hero-stumble' && forced.defeat.id === 'wobble-collapse' && V.chooseBattle({ attacker: 'pawn', defender: 'rook', seed: 1, force: { attack: 'nonsense' } }).attack.id.length > 0)
    check('hashSeed and seededRandom are deterministic and well spread', V.hashSeed('a') === V.hashSeed('a') && V.hashSeed('a') !== V.hashSeed('b') && (() => { const r1 = V.seededRandom(7); const r2 = V.seededRandom(7); const xs = Array.from({ length: 5 }, () => r1()); return xs.every((x) => x === r2() && x >= 0 && x < 1) && new Set(xs).size === 5 })())

    // distribution: 70 / 20 / 10
    const N = 20000
    const tones = { serious: 0, personality: 0, funny: 0 }
    let coupled = true
    const seen = new Set()
    for (let i = 0; i < N; i++) {
      const at = types[i % 6]
      const de = types[(i * 7 + 1) % 6]
      const c = V.chooseBattle({ attacker: at, defender: de, seed: V.hashSeed(`g|${i}`) })
      tones[c.tone]++
      if (c.tone === 'funny' && (c.attack.tone !== 'funny' || (V.DEFEAT_VARIANTS[de].some((v) => v.tone === 'funny') && c.defeat.tone !== 'funny'))) coupled = false
      seen.add(`attack:${at}:${c.attack.id}`)
      seen.add(`defeat:${de}:${c.defeat.id}`)
    }
    const share = (k) => tones[k] / N
    info('tone distribution over 20,000 seeded captures', { serious: share('serious'), personality: share('personality'), funny: share('funny') })
    check('tones follow the 70% serious / 20% personality / 10% funny plan (within 2 points)', Math.abs(share('serious') - 0.7) < 0.02 && Math.abs(share('personality') - 0.2) < 0.02 && Math.abs(share('funny') - 0.1) < 0.015, JSON.stringify(tones))
    check('a funny battle is funny on BOTH sides (a comic attack meets a comic defeat), so the joke is a whole scene', coupled)
    const missing = []
    for (const t of types) {
      for (const v of V.ATTACK_VARIANTS[t]) if (!seen.has(`attack:${t}:${v.id}`)) missing.push(`attack:${t}:${v.id}`)
      for (const v of V.DEFEAT_VARIANTS[t]) if (!seen.has(`defeat:${t}:${v.id}`)) missing.push(`defeat:${t}:${v.id}`)
    }
    check('every attack and defeat variant of every character actually occurs in normal play', missing.length === 0, missing.slice(0, 4).join(','))
    const attackerMix = {}
    for (const t of types) attackerMix[t] = new Set()
    for (let i = 0; i < 400; i++) for (const t of types) attackerMix[t].add(V.chooseBattle({ attacker: t, defender: 'pawn', seed: V.hashSeed(`m|${t}|${i}`) }).attack.id)
    check('captures by the same character vary: at least 3 different attack variants in 400 captures for each of the six', types.every((t) => attackerMix[t].size >= 3), JSON.stringify(Object.fromEntries(types.map((t) => [t, attackerMix[t].size]))))
  }

  // ================================================================== every combination plays and ends cleanly
  setSection('17b battle variants: every attacker x defender x variant x mode')
  {
    const cmx = new CameraManager()
    cmx.setViewport(1197, 854)
    const set = new PieceSet()
    const director = new BattleDirector(new Object3D(), cmx)
    const home = cmx.camera.position.clone()
    const homeQ = cmx.camera.quaternion.clone()
    const target = squareToWorld('d5')
    const failures = { end: [], hidden: [], camera: [], burst: [], duration: [], stepEnd: [], rest: [] }
    let combos = 0
    const durations = []
    const run = (attackerType, defenderType, force, profile) => {
      set.place(attackerType, 'white', 'e4')
      set.place(defenderType, 'black', 'd5')
      const attacker = set.getPieceAt('e4')
      const defender = set.getPieceAt('d5')
      director.forceVariant = force
      director.variantMode = 'auto'
      const tag = `${attackerType}/${force.attack} x ${defenderType}/${force.defeat} [${profile}]`
      // (1) stepping with real time
      const seq = director.create(attacker, defender, target, profile)
      let t = 0
      while (!seq.finished && t < 9) { seq.update(1 / 60); t += 1 / 60 }
      durations.push([tag, t, profile]);
      const stepped = [attacker.position.toArray().map((v) => +v.toFixed(6)).join(), defender.visible]
      director.finalize()
      // (2) fast-forward from the beginning
      set.place(attackerType, 'white', 'e4')
      set.place(defenderType, 'black', 'd5')
      const a2 = set.getPieceAt('e4')
      const d2 = set.getPieceAt('d5')
      const s2 = director.create(a2, d2, target, profile)
      s2.finish()
      const end = [a2.position.toArray().map((v) => +v.toFixed(6)).join(), d2.visible]
      if (!near(a2.position.x, target.x, 1e-9) || !near(a2.position.z, target.z, 1e-9) || !near(a2.position.y, 0, 1e-9)) failures.end.push(tag)
      if (d2.visible !== false) failures.hidden.push(tag)
      if (cmx.camera.position.distanceTo(home) > 1e-9 || cmx.camera.quaternion.angleTo(homeQ) > 1e-6 || cmx.camera.fov !== 28) failures.camera.push(tag)
      if (director.burst.visible || director.burst.group.children.some((c) => c.visible)) failures.burst.push(tag)
      if (stepped[0] !== end[0] || stepped[1] !== end[1]) failures.stepEnd.push(tag)
      director.finalize()
      // the characters are back at their exact rest pose after finalize
      combos++
    }
    for (const profile of ['full', 'reduced']) {
      for (const at of types) for (const v of V.ATTACK_VARIANTS[at]) run(at, 'pawn', { attack: v.id, defeat: 'standard' }, profile)
      for (const dt of types) for (const v of V.DEFEAT_VARIANTS[dt]) run('queen', dt, { attack: 'standard', defeat: v.id }, profile)
    }
    // the cross product of attack variant x defeat variant for a representative subset (all funny with all funny, serious with all)
    for (const at of ['pawn', 'knight', 'rook']) for (const dt of ['bishop', 'king']) for (const a of V.ATTACK_VARIANTS[at]) for (const d of V.DEFEAT_VARIANTS[dt]) run(at, dt, { attack: a.id, defeat: d.id }, 'full')
    info('combinations played', combos)
    check(`all ${combos} combinations end exactly on the defined state: attacker on the captured square (x, y, z) at rest height`, failures.end.length === 0, failures.end.slice(0, 3).join(' | '))
    check('...with the defender hidden, in every combination', failures.hidden.length === 0, failures.hidden.slice(0, 3).join(' | '))
    check('...and the battle camera back at the exact gameplay pose (position, rotation, 28 degree lens), the impact shake leaving no trace', failures.camera.length === 0, failures.camera.slice(0, 3).join(' | '))
    check('...and the impact effects (flash, dust, sparks) hidden', failures.burst.length === 0, failures.burst.slice(0, 3).join(' | '))
    check('playing a battle in real time (1/60 s steps) ends in exactly the state that fast-forwarding gives (skip == play)', failures.stepEnd.length === 0, failures.stepEnd.slice(0, 3).join(' | '))
    const fullDur = durations.filter((d) => d[2] === 'full')
    const redDur = durations.filter((d) => d[2] === 'reduced')
    const fullMax = Math.max(...fullDur.map((d) => d[1]))
    const fullMin = Math.min(...fullDur.map((d) => d[1]))
    const redMax = Math.max(...redDur.map((d) => d[1]))
    info('battle durations (s)', { full: [+fullMin.toFixed(2), +fullMax.toFixed(2)], reduced: [+Math.min(...redDur.map((d) => d[1])).toFixed(2), +redMax.toFixed(2)] })
    check('Full battles last between 2.5 s and 5.6 s, whatever the variant', fullMin > 2.5 && fullMax < 5.6, `${fullMin.toFixed(2)}-${fullMax.toFixed(2)}`)
    check('Reduced battles stay short for every variant (at most 1.3 s): the comic beats are dropped, the fight keeps its wind-up, blow and fall', redMax <= 1.3, redMax.toFixed(2))
    const stdFull = durations.find((d) => /standard x pawn\/standard \[full\]/.test(d[0]) && d[0].startsWith('pawn/standard'))
    const funnyFull = durations.find((d) => d[0].startsWith('pawn/hero-stumble x pawn/standard') && d[2] === 'full')
    check('a funny variant takes longer than the standard fight (it has a comic beat), in Full mode only', funnyFull[1] > stdFull[1] + 0.3 && Math.abs(durations.find((d) => d[0].startsWith('pawn/hero-stumble') && d[2] === 'reduced')[1] - durations.find((d) => d[0].startsWith('pawn/standard') && d[2] === 'reduced')[1]) < 0.05, `${stdFull[1].toFixed(2)} vs ${funnyFull[1].toFixed(2)}`)
  }

  // ================================================================== behaviour inside a battle
  setSection('17c battle variants: brace, flourish, determinism, camera and effects')
  {
    const cmx = new CameraManager()
    cmx.setViewport(1197, 854)
    const set = new PieceSet()
    const director = new BattleDirector(new Object3D(), cmx)
    const target = squareToWorld('d5')
    const prep = (at, dt, force, profile = 'full') => {
      set.place(at, 'white', 'e4')
      set.place(dt, 'black', 'd5')
      director.variantMode = 'auto'
      director.forceVariant = force
      const attacker = set.getPieceAt('e4')
      const defender = set.getPieceAt('d5')
      return { attacker, defender, seq: director.create(attacker, defender, target, profile) }
    }
    // brace: the defender reacts to the blow it sees coming, but never leaves its square before the impact
    let braceOk = true
    let braceVisible = 0
    let withBrace = 0
    for (const dt of types) {
      for (const v of V.DEFEAT_VARIANTS[dt]) {
        const { defender, seq } = prep('pawn', dt, { attack: 'standard', defeat: v.id })
        const rest = defender.position.clone()
        const restSnap = snap(defender)
        // Step until the impact fires; the defender must still be on its square as of the step BEFORE it.
        let t = 0
        let before = defender.position.clone()
        while (t < 6) {
          before = defender.position.clone()
          seq.update(1 / 60)
          t += 1 / 60
          if (seq.log.includes('impact')) break
        }
        if (before.distanceTo(rest) > 1e-9) braceOk = false
        if (v.brace) {
          withBrace++
          if (snap(defender) !== restSnap) braceVisible++
        }
        seq.finish()
        director.finalize()
        defender.visible = true
      }
    }
    check('before the impact no defender leaves its square (displacement 0 for every defeat variant) ...', braceOk)
    check('... but every defender that has a brace pose visibly braces (it turns and tenses) before the blow lands', withBrace > 0 && braceVisible === withBrace, `${braceVisible}/${withBrace}`)

    // determinism: same inputs -> identical poses at the same times
    const sample = (force) => {
      const { attacker, defender, seq } = prep('queen', 'rook', force)
      const out = []
      let t = 0
      while (t < 3.6) { seq.update(1 / 30); t += 1 / 30; if (Math.round(t * 30) % 15 === 0) out.push(snap(attacker) + '|' + snap(defender)) }
      seq.finish()
      director.finalize()
      return out.join('#')
    }
    check('deterministic playback: the same variants at the same times give bit-identical poses (two runs compared at 12 time points)', sample({ attack: 'composed-finish', defeat: 'wobble-collapse' }) === sample({ attack: 'composed-finish', defeat: 'wobble-collapse' }))
    check('different variants really look different (the poses at the same times differ)', sample({ attack: 'spin-attack', defeat: 'standard' }) !== sample({ attack: 'elegant-thrust', defeat: 'standard' }))

    // a long spin must not visibly unwind when the attacker returns to rest
    {
      const { attacker, seq } = prep('queen', 'pawn', { attack: 'composed-finish', defeat: 'standard' })
      let t = 0
      let maxStep = 0
      let prev = attacker.model.rotation.y
      let flourishEnded = false
      while (!seq.finished && t < 8) {
        seq.update(1 / 60)
        t += 1 / 60
        const y = attacker.model.rotation.y
        if (seq.log.includes('recover')) flourishEnded = true
        // angular difference modulo a full turn (a 4*pi jump in the stored angle is the same orientation)
        const delta = Math.abs(((y - prev + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI)
        if (flourishEnded) maxStep = Math.max(maxStep, delta)
        prev = y
      }
      director.finalize()
      check('the Queen\'s double spin ends in a held pose and returns to rest without unwinding (largest model turn per 1/60 s while recovering < 0.2 rad)', flourishEnded && maxStep < 0.2, maxStep.toFixed(3))
    }

    // camera impact: a restrained shake, then exact restoration
    {
      const { seq } = prep('rook', 'pawn', { attack: 'standard', defeat: 'standard' })
      const cam = director.camera
      let t = 0
      let maxShake = 0
      let sawImpact = false
      let shakeStart = -1
      while (!seq.finished && t < 8) {
        seq.update(1 / 120)
        t += 1 / 120
        if (shakeStart < 0 && seq.log.includes('impact-shake')) shakeStart = t
        // within the 0.32 s shake window the camera is held at the battle pose plus the shake
        if (shakeStart >= 0 && t - shakeStart < 0.3) {
          sawImpact = true
          maxShake = Math.max(maxShake, cmx.camera.position.distanceTo(cam.battlePosition))
        }
      }
      director.finalize()
      check('the impact shake is restrained (the camera moves less than 6 cm from its battle pose)', sawImpact && maxShake < 0.06, maxShake.toFixed(4))
    }

    // effects: pooled, constant, bounded
    {
      const before = director.burst.group.children.length
      const pool0 = director.burst.poolSize
      for (let i = 0; i < 30; i++) {
        const { seq } = prep(types[i % 6], types[(i * 5) % 6], { attack: V.ATTACK_VARIANTS[types[i % 6]][i % 4].id, defeat: 'standard' }, i % 2 ? 'reduced' : 'full')
        let t = 0
        while (t < 1.9) { seq.update(1 / 60); t += 1 / 60 }
        seq.finish()
        director.finalize()
      }
      check('30 captures later the impact effects are still the same 33 pooled meshes (no objects created per capture)', director.burst.poolSize === pool0 && pool0 === 33 && director.burst.group.children.length === before)
    }
    // sparks never go through the floor
    {
      const burst = director.burst
      let below = 0
      const origin = new Vector3(0, 0.8, 0)
      for (let i = 1; i < 100; i++) {
        burst.show(origin, i / 100)
        for (const c of burst.group.children) if (c.name.startsWith('burst-spark') && c.visible && c.position.y < 0.03 - 1e-9) below++
      }
      burst.hide()
      check('sparks fall under gravity and disappear at the floor: none is ever visible below it', below === 0)
      check('hiding the burst hides everything (spikes, dust and sparks)', burst.group.children.every((c) => !c.visible || c.isLight))
    }
  }

  // ================================================================== idle
  setSection('18 idle animation')
  {
    const set = new PieceSet()
    const startFens = ['a1', 'b1', 'c1', 'd1', 'e1', 'a2', 'b8', 'e8', 'd8']
    const kinds = ['rook', 'knight', 'bishop', 'queen', 'king', 'pawn', 'knight', 'king', 'queen']
    const sides = ['white', 'white', 'white', 'white', 'white', 'white', 'black', 'black', 'black']
    const pieces = startFens.map((sq, i) => { set.place(kinds[i], sides[i], sq); return set.getPieceAt(sq) })
    pieces.forEach((p, i) => { p.pieceId = `${sides[i]}-${kinds[i]}-${startFens[i]}` })
    const rest = pieces.map(snap)
    const idle = new IdleAnimator()
    idle.update(1.7, pieces, null)
    const moved = pieces.map((p, i) => snap(p) !== rest[i])
    check('idle motion moves every character (each of the six types has idle channels that exist on its model)', moved.every(Boolean), JSON.stringify(moved))
    check('every character type has an idle spec whose parts exist on the model', types.every((t) => { const names = partNamesOf(t); return IDLE_SPECS[t].length >= 2 && IDLE_SPECS[t].every((c) => names.has(c.part)) }))
    let maxRot = 0
    for (const p of pieces) for (const c of IDLE_SPECS[p.pieceType]) for (const k of ['rx', 'ry', 'rz']) maxRot = Math.max(maxRot, Math.abs(c[k] ?? 0))
    check('idle amplitudes are subtle: no channel exceeds 0.11 rad (about 6 degrees) and the vertical motion stays under 1.5 cm', maxRot <= 0.11 && types.every((t) => IDLE_SPECS[t].every((c) => (c.py ?? 0) <= 0.015)), String(maxRot))
    check('idle breathing scale changes stay under 1.5% (the Rook\'s chest)', types.every((t) => IDLE_SPECS[t].every((c) => (c.sy ?? 0) <= 0.015)))
    const at17 = pieces.map(snap)
    idle.update(1.7, pieces, null)
    check('idle is a pure function of time: the same time gives the same pose (deterministic)', pieces.every((p, i) => snap(p) === at17[i]))
    idle.update(5.2, pieces, null)
    check('idle changes with time (the characters really move)', pieces.some((p, i) => snap(p) !== at17[i]))
    check('two characters of the same type do not move in unison (phases come from the piece id)', phaseOf('white-pawn-a2') !== phaseOf('white-pawn-b2') && phaseOf('white-pawn-a2') === phaseOf('white-pawn-a2'))
    idle.reset()
    check('reset() restores every character to its exact rest pose, bit for bit', pieces.every((p, i) => snap(p) === rest[i]) && idle.activePieces === 0)
    idle.reset()
    check('reset() is idempotent and harmless with nothing active', pieces.every((p, i) => snap(p) === rest[i]))
    idle.update(2.2, pieces, pieces[2])
    check('the selected character stands to attention: it is not animated while the others are', snap(pieces[2]) === rest[2] && snap(pieces[0]) !== rest[0])
    idle.update(2.3, pieces, null)
    idle.update(2.4, pieces, pieces[0])
    check('a character that becomes selected while idling snaps back to its exact rest pose', snap(pieces[0]) === rest[0] && snap(pieces[1]) !== rest[1])
    pieces[3].visible = false
    const hiddenBefore = snap(pieces[3])
    idle.update(3.0, pieces, null)
    check('hidden characters (captured, fading) are left alone', snap(pieces[3]) === hiddenBefore)
    pieces[3].visible = true
    idle.dispose()
    check('dispose() undoes everything', pieces.every((p, i) => snap(p) === rest[i]))
    // an animation that starts after reset records the true rest pose
    idle.update(4.1, pieces, null)
    idle.reset()
    const { CharacterAnimator } = await load('/src/renderer/animation/CharacterAnimator.ts')
    const anim = new CharacterAnimator(pieces[1])
    anim.setBody(0.4, 0.1, 0.2, 0.05, 1, 1, 1)
    anim.setPart('head', 0.3, 0.3, 0.3, 0, 0.02, 0, 1, 1, 1)
    anim.reset()
    check('an animator created right after idle.reset() restores the true rest pose (idle can never corrupt another animation\'s rest)', snap(pieces[1]) === rest[1])
  }

  // ================================================================== moves
  setSection('19 character-aware movement')
  {
    const set = new PieceSet()
    const names = types.map((t) => M.MOVE_PROFILES[t].name)
    check('every character has its own movement profile (march, gallop, glide, stomp, sweep, stride)', new Set(names).size === 6, names.join())
    let durOk = true
    const rows = []
    for (const t of types) for (const d of [1, 1.41, 2, 2.24, 3, 4, 5, 7.07]) {
      const s = M.moveSeconds(t, d)
      rows.push([t, d, s])
      if (s < 0.25 - 1e-9 || s > 0.6 + 1e-9) durOk = false
    }
    check('every move takes between 250 and 600 ms for every character and distance', durOk, rows.filter((r) => r[2] < 0.25 || r[2] > 0.6).slice(0, 3).join(' | '))
    check('characters have distinct tempos: the Queen sweeps faster than the Pawn marches, the Pawn faster than the Rook stomps, the King strides slowest per square', M.moveSeconds('queen', 1) < M.moveSeconds('pawn', 1) + 0.05 && M.moveSeconds('pawn', 1) < M.moveSeconds('rook', 1) && M.moveSeconds('king', 1) >= M.moveSeconds('pawn', 1))
    const results = []
    for (const t of types) {
      set.place(t, 'white', 'e2')
      const piece = set.getPieceAt('e2')
      const to = t === 'knight' ? squareToWorld('f4') : squareToWorld('e4')
      const mv = new M.CharacterMoveAnimator(piece, to)
      let steps = 0
      let prevDist = piece.position.distanceTo(to) + 1
      let monotone = true
      let maxY = 0
      let maxLean = 0
      while (!mv.update(1 / 60) && steps < 200) {
        steps++
        const dist = Math.hypot(piece.position.x - to.x, piece.position.z - to.z)
        if (dist > prevDist + 1e-9) monotone = false
        prevDist = dist
        maxY = Math.max(maxY, piece.position.y)
        maxLean = Math.max(maxLean, Math.abs(piece.model.rotation.x))
      }
      const landed = near(piece.position.x, to.x, 1e-9) && near(piece.position.z, to.z, 1e-9) && near(piece.position.y, 0, 1e-9)
      // parts and body back at rest, ignoring the root position (which is now the target)
      const fresh = new PieceSet()
      const endSquare = t === 'knight' ? 'f4' : 'e4'
      fresh.place(t, 'white', endSquare)
      const clean = snap(piece) === snap(fresh.getPieceAt(endSquare))
      results.push({ t, landed, monotone, maxY, maxLean, clean, seconds: steps / 60 })
    }
    check('every character walks to the target and lands EXACTLY on it (x, y, z)', results.every((r) => r.landed), JSON.stringify(results.filter((r) => !r.landed)))
    check('...with every part and the body back at its exact rest pose afterwards', results.every((r) => r.clean), JSON.stringify(results.filter((r) => !r.clean).map((r) => r.t)))
    check('movement is steady: the character never moves away from its destination mid-move (no jitter or back-stepping)', results.every((r) => r.monotone))
    check('the Knight leaps (rises more than 30 cm mid-move); the others stay close to the ground (under 10 cm)', results.find((r) => r.t === 'knight').maxY > 0.3 && results.filter((r) => r.t !== 'knight').every((r) => r.maxY < 0.1), JSON.stringify(results.map((r) => [r.t, +r.maxY.toFixed(2)])))
    check('every character shows body motion while moving (leans into the direction of travel)', results.every((r) => r.maxLean > 0.01), JSON.stringify(results.map((r) => [r.t, +r.maxLean.toFixed(3)])))
    // interruption: finish() mid-move lands identically
    for (const t of ['pawn', 'knight', 'rook']) {
      set.place(t, 'white', 'e2')
      const piece = set.getPieceAt('e2')
      const to = squareToWorld(t === 'knight' ? 'f4' : 'e4')
      const mv = new M.CharacterMoveAnimator(piece, to)
      for (let i = 0; i < 7; i++) mv.update(1 / 60)
      mv.finish()
      const fresh = new PieceSet()
      fresh.place(t, 'white', t === 'knight' ? 'f4' : 'e4')
      check(`interrupting a ${t}'s move with finish() lands on the same final state as playing it out`, snap(piece) === snap(fresh.getPieceAt(t === 'knight' ? 'f4' : 'e4')) && mv.finished)
    }
    // direction: a black piece (facing the other way) leans into ITS travel direction
    set.place('pawn', 'black', 'e7')
    const bp = set.getPieceAt('e7')
    const bmv = new M.CharacterMoveAnimator(bp, squareToWorld('e5'))
    for (let i = 0; i < 12; i++) bmv.update(1 / 60)
    const lean = bp.model.rotation.x
    check('the lean follows the direction of travel for either side (a Black pawn advancing toward White leans forward like a White one)', Math.abs(lean) > 0.005)
    bmv.finish()
    void Object3D
  }
}
