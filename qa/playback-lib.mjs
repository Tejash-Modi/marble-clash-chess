// Live-playback QA for capture battles (Task 008).
//
// Task 007 judged hand-picked still poses. This records a WHOLE battle: it freezes the game's real-time
// update, then steps the real animation manager at a fixed dt (1/30 s by default, i.e. what a 30 fps
// player sees) and samples the real scene after every step - camera, both fighters, every named part,
// the impact flash. The samples are analysed for continuity (no jumps), timing, clearance and the final
// state, and optionally rendered to frames (real ASCII canvas) for a filmstrip a human can review.
//
// Stepping is deterministic: the same inputs give the same samples, independent of machine speed.

/** Runs inside the page. Returns raw samples; analysis happens in Node. */
async function recordInPage({ fen, move, mode, dt, maxSeconds, shotEvery, force }) {
  const env = await import('/src/renderer/scene/EnvironmentScene.ts')
  const pillars = env.PILLAR_POSITIONS.map((p) => [p[0], p[1]])
  const coords = await import('/src/renderer/board/BoardCoordinates.ts')
  const expectedPos = coords.squareToWorld(move[1]).toArray()
  const A = window.__asciiChess
  const view = A.view
  const V3 = A.camera.position.constructor
  const shotsWanted = shotEvery > 0

  A.session.setAnimationMode(mode)
  // Variants: by default the standard choreography (the analysis below is calibrated on it); `force` pins a variant.
  view.battle.forceVariant = force ?? null
  view.battle.variantMode = force ? 'auto' : 'standard'
  A.session.chess.load(fen)
  view.animations.completeAll()

  const board = A.session.chess
  const attackerPiece = A.pieces.getPieceAt(move[0])
  const defenderPiece = A.pieces.getPieceAt(move[1])
  const bystanders = []
  const all = []
  for (const id of A.pieces.ids) all.push(A.pieces.getById(id))
  for (const p of all) if (p !== attackerPiece && p !== defenderPiece) bystanders.push(p)

  const namedParts = (piece) => {
    const out = []
    piece.traverse((o) => {
      if (o !== piece && o.name) out.push(o)
    })
    return out
  }
  const aParts = attackerPiece ? namedParts(attackerPiece) : []
  const dParts = defenderPiece ? namedParts(defenderPiece) : []

  const q = (o) => o.quaternion.toArray()
  const partState = (parts) => parts.map((o) => [o.position.toArray(), q(o), o.scale.toArray()])
  const project = (x, y, z) => {
    const v = new V3(x, y, z).project(A.camera)
    return [v.x, v.y]
  }
  const screenBox = (piece) => {
    if (!piece || !piece.visible) return null
    const h = piece.stats.height
    const r = piece.stats.footprintRadius
    const pts = []
    for (const [dx, dz] of [[-r, 0], [r, 0], [0, -r], [0, r]]) for (const y of [0, h]) pts.push(project(piece.position.x + dx, y, piece.position.z + dz))
    const xs = pts.map((p) => p[0])
    const ys = pts.map((p) => p[1])
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
  }

  const frozenUpdate = view.update
  view.update = () => {} // stop the live loop driving the animation; we step it by hand

  const samples = []
  const sampleNow = (t) => {
    const cam = A.camera
    const log = view.battle.lastLog
    samples.push({
      t,
      phaseCount: log.length,
      phase: log.length ? log[log.length - 1] : '',
      cam: { p: cam.position.toArray(), q: cam.quaternion.toArray(), fov: cam.fov, ov: A.cameraManager.overrideDistance },
      a: attackerPiece && { p: attackerPiece.position.toArray(), ry: attackerPiece.rotation.y, visible: attackerPiece.visible, parts: partState(aParts), body: attackerPiece.model ? [attackerPiece.model.position.toArray(), q(attackerPiece.model), attackerPiece.model.scale.toArray()] : null },
      d: defenderPiece && { p: defenderPiece.position.toArray(), ry: defenderPiece.rotation.y, visible: defenderPiece.visible, parts: partState(dParts), body: defenderPiece.model ? [defenderPiece.model.position.toArray(), q(defenderPiece.model), defenderPiece.model.scale.toArray()] : null },
      aBox: screenBox(attackerPiece),
      dBox: screenBox(defenderPiece),
      burst: view.battle.burst.visible,
      near: Math.min(...bystanders.filter((b) => b.visible).map((b) => Math.hypot(b.position.x - attackerPiece.position.x, b.position.z - attackerPiece.position.z)), 99),
      camClear: Math.min(...all.filter((b) => b.visible).map((b) => {
        const dx = b.position.x - cam.position.x
        const dz = b.position.z - cam.position.z
        const dy = Math.max(0, cam.position.y - b.stats.height)
        return Math.hypot(dx, dz, dy)
      }), 99),
      busy: view.animations.busy,
    })
  }

  return new Promise((resolve) => {
    const before = {
      fen: board.state.fen,
      attackerId: attackerPiece?.pieceType,
    }
    const result = board.tryMove({ from: move[0], to: move[1], promotion: move[2] })
    if (!result.ok) {
      view.update = frozenUpdate
      resolve({ error: 'illegal move ' + move.join('-') })
      return
    }
    let t = 0
    sampleNow(0)
    const step = async () => {
      if (!view.animations.busy || t > maxSeconds) {
        sampleNow(t)
        if (shotsWanted) await window.__pbShot(samples.length - 1, t, samples[samples.length - 1].phase)
        delete view.update // back to the live loop's prototype method
        const after = {
          fen: board.state.fen,
          history: board.state.history.map((m) => m.san),
          count: A.pieces.count,
          inSync: view.synchronizer.isInSync(),
          attackerSquare: attackerPiece ? attackerPiece.square : null,
          attackerPos: attackerPiece ? attackerPiece.position.toArray() : null,
          defenderGone: !A.pieces.ids.some((id) => A.pieces.getById(id) === defenderPiece),
          cam: { p: A.camera.position.toArray(), q: A.camera.quaternion.toArray(), fov: A.camera.fov, ov: A.cameraManager.overrideDistance },
          battleActive: view.battle.isActive,
          attackerYaw: attackerPiece ? attackerPiece.rotation.y : null,
          expectedYaw: attackerPiece ? A.pieces.facingYaw(attackerPiece.pieceType, attackerPiece.side, move[1]) : null,
          burstVisible: view.battle.burst.visible,
          failures: view.animations.failures,
          busy: view.animations.busy,
        }
        resolve({ before, samples, after, shotsWanted, duration: t, pillars, expectedPos })
        return
      }
      view.animations.update(dt)
      t += dt
      sampleNow(t)
      // Let the real renderer present this state, then (optionally) capture it before stepping on.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      if (shotsWanted && (samples.length - 1) % shotEvery === 0) await window.__pbShot(samples.length - 1, t, samples[samples.length - 1].phase)
      step()
    }
    requestAnimationFrame(() => requestAnimationFrame(step))
  })
}

const shotState = new WeakMap()

/**
 * Records a battle. With `shotEvery > 0` and a `frameDir`, also saves a screenshot of the real viewport
 * every `shotEvery` steps (the page waits for each capture, so the scene is frozen while it is taken).
 * Returns { samples, before, after, duration, frames }.
 */
export async function recordPlayback(page, opts) {
  const o = { dt: 1 / 30, maxSeconds: 8, mode: 'full', shotEvery: 0, ...opts }
  const frames = []
  if (o.shotEvery > 0) {
    if (!shotState.has(page)) {
      const state = { o: null, frames: null, viewport: await page.$('.viewport') }
      shotState.set(page, state)
      await page.exposeFunction('__pbShot', async (index, t, phase) => {
        const st = shotState.get(page)
        const file = `${st.o.frameDir}/f${String(st.frames.length).padStart(3, '0')}.png`
        await st.viewport.screenshot({ path: file })
        st.frames.push({ file, index, t, phase })
      })
    }
    const st = shotState.get(page)
    st.o = o
    st.frames = frames
  }
  const rec = await page.evaluate(recordInPage, o)
  rec.frames = frames.slice()
  return rec
}

// ---------------------------------------------------------------------------------------------------------------
// Analysis (pure; runs in Node)
// ---------------------------------------------------------------------------------------------------------------

const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const quatAngle = (a, b) => {
  const dot = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])
  return 2 * Math.acos(Math.min(1, dot))
}
const angleDiff = (a, b) => {
  let d = (b - a) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d < -Math.PI) d += 2 * Math.PI
  return Math.abs(d)
}

/** Largest change between consecutive samples of one fighter, over root, body and every named part. */
function maxFighterStep(samples, key) {
  let move = 0
  let rot = 0
  let scale = 0
  let at = 0
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1][key]
    const b = samples[i][key]
    if (!a || !b) continue
    const m = dist3(a.p, b.p)
    if (m > move) {
      move = m
      at = samples[i].t
    }
    rot = Math.max(rot, angleDiff(a.ry, b.ry))
    const items = [...a.parts.map((p, j) => [p, b.parts[j]])]
    if (a.body && b.body) items.push([a.body, b.body])
    for (const [pa, pb] of items) {
      rot = Math.max(rot, quatAngle(pa[1], pb[1]))
      move = Math.max(move, dist3(pa[0], pb[0]))
      scale = Math.max(scale, dist3(pa[2], pb[2]))
    }
  }
  return { move, rot, scale, at }
}

/** How far a fighter has moved from its first sample (root, body, every part). */
function displacement(first, now) {
  if (!first || !now) return 0
  let d = dist3(first.p, now.p) + angleDiff(first.ry, now.ry)
  first.parts.forEach((p, j) => {
    d += dist3(p[0], now.parts[j][0]) + quatAngle(p[1], now.parts[j][1])
  })
  if (first.body && now.body) d += dist3(first.body[0], now.body[0]) + quatAngle(first.body[1], now.body[1]) + dist3(first.body[2], now.body[2])
  return d
}

/**
 * A discontinuity is a frame whose step is far larger than BOTH neighbours (smooth motion, even a fast
 * snap with an ease-in, ramps up and down; a teleport or a pop does not). `steps` are per-frame
 * magnitudes; frames listed in `skip` (e.g. the impact itself) are exempt.
 */
export function findSpikes(steps, floor, skip = new Set()) {
  const spikes = []
  for (let i = 1; i < steps.length - 1; i++) {
    if (skip.has(i)) continue
    const s = steps[i]
    if (s > floor && s > 2.5 * Math.max(steps[i - 1], steps[i + 1])) spikes.push({ index: i, step: s })
  }
  return spikes
}

function stepSeries(samples, magnitude) {
  const out = [0]
  for (let i = 1; i < samples.length; i++) out.push(magnitude(samples[i - 1], samples[i]))
  return out
}

export function analyze(rec) {
  const S = rec.samples
  const first = S[0]
  const out = {}
  out.duration = rec.duration
  out.steps = S.length

  // Camera path.
  let camStep = 0
  let camRot = 0
  let camFovStep = 0
  let minY = Infinity
  for (let i = 0; i < S.length; i++) {
    minY = Math.min(minY, S[i].cam.p[1])
    if (i) {
      camStep = Math.max(camStep, dist3(S[i - 1].cam.p, S[i].cam.p))
      camRot = Math.max(camRot, quatAngle(S[i - 1].cam.q, S[i].cam.q))
      camFovStep = Math.max(camFovStep, Math.abs(S[i - 1].cam.fov - S[i].cam.fov))
    }
  }
  const camSteps = stepSeries(S, (a, b) => dist3(a.cam.p, b.cam.p))
  const camRots = stepSeries(S, (a, b) => quatAngle(a.cam.q, b.cam.q))
  // Pose steps: root move, root yaw, and the largest part rotation, per frame.
  const fighterSteps = (key) =>
    stepSeries(S, (a, b) => {
      let m = dist3(a[key].p, b[key].p) / 0.25 + angleDiff(a[key].ry, b[key].ry)
      a[key].parts.forEach((p, j) => {
        m = Math.max(m, quatAngle(p[1], b[key].parts[j][1]))
      })
      return m
    })
  const impactIdx = S.findIndex((s) => s.burst)
  const nearImpact = new Set([impactIdx, impactIdx + 1, impactIdx + 2])
  out.spikes = {
    camera: findSpikes(camSteps, 0.05),
    cameraRotation: findSpikes(camRots, 0.02),
    attacker: findSpikes(fighterSteps('a'), 0.15, new Set([impactIdx - 2, impactIdx - 1, impactIdx, impactIdx + 1])), // the blow itself snaps by design
    defender: findSpikes(fighterSteps('d'), 0.15, new Set([...nearImpact, ...S.map((x, i) => (x.d.visible ? -1 : i)).filter((i) => i >= 0)])), // once hidden, the model is reset unseen
  }
  // Pillars: the camera must never end up with a pillar between it and what it looks at, nor inside one.
  const segDist = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz
    const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2))
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t))
  }
  let pillarBlocked = 0
  let pillarMin = Infinity
  for (const s of S) {
    const [x, y, z] = s.cam.p
    // Forward vector from the quaternion (looking down -Z), hit with the board plane.
    const [qx, qy, qz, qw] = s.cam.q
    const fx = -2 * (qx * qz + qw * qy), fy = -2 * (qy * qz - qw * qx), fz = -(1 - 2 * (qx * qx + qy * qy))
    const t = fy < -1e-6 ? -y / fy : 10
    const tx = x + fx * t, tz = z + fz * t
    for (const [px, pz] of rec.pillars) {
      pillarMin = Math.min(pillarMin, Math.hypot(x - px, z - pz))
      if (segDist(px, pz, x, z, tx, tz) < 1.4) pillarBlocked++
    }
  }
  out.pillars = { blockedSamples: pillarBlocked, closest: pillarMin }
  out.camera = {
    maxStep: camStep,
    maxRotStep: camRot,
    maxFovStep: camFovStep,
    minHeight: minY,
    closest: Math.min(...S.map((s) => s.camClear)),
    movedFromStart: Math.max(...S.map((s) => dist3(s.cam.p, first.cam.p))),
    maxFov: Math.max(...S.map((s) => s.cam.fov)),
    restoredExactly:
      dist3(rec.after.cam.p, first.cam.p) < 1e-9 && Math.max(...rec.after.cam.q.map((v, i) => Math.abs(v - first.cam.q[i]))) < 1e-9 && rec.after.cam.fov === first.cam.fov && rec.after.cam.ov === null,
  }

  // Fighters.
  out.attackerStep = maxFighterStep(S, 'a')
  out.defenderStep = maxFighterStep(S, 'd')

  // Phases. The log lists phases in the order they RAN; find the sample where each first appears.
  const phaseTimes = {}
  for (const s of S) if (s.phase && !(s.phase in phaseTimes)) phaseTimes[s.phase] = s.t
  out.phaseTimes = phaseTimes
  const impactSample = S.find((s) => s.phase === 'impact' || s.burst)
  const tImpact = impactSample ? impactSample.t : null
  out.impactAt = tImpact
  out.impactFraction = tImpact === null ? null : tImpact / rec.duration

  // Reaction timing: the defender must be at rest until the impact, and clearly moving soon after.
  const beforeImpact = tImpact === null ? [] : S.filter((s) => s.t < tImpact - 1e-9)
  out.defenderBeforeImpact = Math.max(0, ...beforeImpact.map((s) => (first.d && s.d ? dist3(first.d.p, s.d.p) : 0)))
  const afterWindow = tImpact === null ? null : S.find((s) => s.t >= tImpact + 0.2)
  out.defenderReactionDisplacement = afterWindow ? displacement(first.d, afterWindow.d) : 0
  out.attackerWindUp = (() => {
    // The attacker must pull back/prepare before the blow: its pose differs from rest at strike start.
    const strike = S.find((s) => s.phase === 'strike')
    return strike ? displacement(first.a, strike.a) : 0
  })()

  // Burst.
  const burstSamples = S.filter((s) => s.burst)
  out.burstFrames = burstSamples.length
  out.burstStart = burstSamples.length ? burstSamples[0].t : null

  // Clearance.
  out.minAttackerBystander = Math.min(...S.map((s) => s.near))
  out.minAttackerDefender = Math.min(...S.filter((s) => s.d.visible).map((s) => Math.hypot(s.a.p[0] - s.d.p[0], s.a.p[2] - s.d.p[2])))

  // Silhouette: fighters stay inside the frame and large enough.
  let cropped = 0
  let minHeight = Infinity
  let maxHeight = 0
  for (const s of S) {
    for (const b of [s.aBox, s.dBox]) {
      if (!b) continue
      const h = (b.maxY - b.minY) / 2
      if (s.phase === 'strike' || s.phase === 'impact') {
        minHeight = Math.min(minHeight, h)
        maxHeight = Math.max(maxHeight, h)
        if (b.minX < -1 || b.maxX > 1 || b.minY < -1 || b.maxY > 1) cropped++
      }
    }
  }
  out.silhouette = { croppedSamples: cropped, minScreenHeight: minHeight === Infinity ? 0 : minHeight, maxScreenHeight: maxHeight }

  // Defender visibility over time: hidden exactly once, never reappearing.
  const hiddenAt = S.findIndex((s) => s.d && !s.d.visible)
  out.defenderHiddenAt = hiddenAt < 0 ? null : S[hiddenAt].t
  out.defenderReappears = hiddenAt >= 0 && S.slice(hiddenAt).some((s) => s.d.visible)

  out.after = rec.after
  out.expectedPos = rec.expectedPos
  out.before = rec.before
  return out
}
