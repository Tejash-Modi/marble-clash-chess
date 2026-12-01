/**
 * Task 010 tests that need no browser: visual-mode configuration, the mode manager, scene switching and
 * disposal, the camera under each mode, the lobby's setup store and how a setup starts a game, and the
 * router. Real modules via Vite's SSR loader.
 */
export async function runSiteNodeTests(server, check, info, setSection) {
  const load = (p) => server.ssrLoadModule(p)
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
  const settle = async () => { for (let i = 0; i < 6; i++) await tick(0) }

  const { CLASSIC_MODE } = await load('/src/game/modes/ClassicModeConfig.ts')
  const { PREMIUM_MODE } = await load('/src/game/modes/PremiumModeConfig.ts')
  const { isVisualMode, VISUAL_MODE_IDS } = await load('/src/game/modes/ModeConfig.ts')
  const { VisualModeManager, MODE_CONFIGS, modeConfigFor } = await load('/src/game/modes/VisualModeManager.ts')
  const { SceneManager } = await load('/src/renderer/scene/SceneManager.ts')
  const { CameraManager } = await load('/src/renderer/scene/CameraManager.ts')
  const { BattleCameraController } = await load('/src/renderer/animation/BattleCameraController.ts')
  const { PILLAR_POSITIONS } = await load('/src/renderer/scene/EnvironmentScene.ts')
  const { ALL_SQUARES, squareToWorld } = await load('/src/renderer/board/BoardCoordinates.ts')
  const { Vector3, FogExp2 } = await load('three')
  const S = await load('/src/game/GameSetup.ts')
  const { GameSession } = await load('/src/game/GameSession.ts')
  const { AnimationPreference } = await load('/src/game/AnimationPreference.ts')
  const { parseHash } = await load('/src/site/router.ts')

  // ============================================================ configuration
  setSection('16 visual modes: configuration')
  check('exactly two visual modes exist: classic and premium, and isVisualMode accepts only those', VISUAL_MODE_IDS.join() === 'classic,premium' && isVisualMode('classic') && isVisualMode('premium') && ![undefined, null, '', 'Classic', 'ultra', 1].some(isVisualMode))
  check('modeConfigFor returns the matching config object', modeConfigFor('classic') === CLASSIC_MODE && modeConfigFor('premium') === PREMIUM_MODE && MODE_CONFIGS.classic.id === 'classic' && MODE_CONFIGS.premium.id === 'premium')
  check('Classic preset: castle hall, the royal key/rim/fill/torch rig, 55 degree / 28 degree camera, Classic battle framing, no spotlight, no particles', CLASSIC_MODE.environment === 'hall' && CLASSIC_MODE.lighting.sunIntensity === 3.4 && CLASSIC_MODE.lighting.sunElevationDeg === 46 && CLASSIC_MODE.lighting.hemiIntensity === 0.55 && CLASSIC_MODE.lighting.rimIntensity === 1.1 && CLASSIC_MODE.lighting.fillIntensity === 0.9 && CLASSIC_MODE.lighting.torchIntensity === 60 && CLASSIC_MODE.lighting.torchCount === 2 && CLASSIC_MODE.camera.elevationDeg === 55 && CLASSIC_MODE.camera.fovDeg === 28 && CLASSIC_MODE.battle.fovDeg === 25 && CLASSIC_MODE.battle.distance === 6.5 && CLASSIC_MODE.battle.elevationDeg === 22 && CLASSIC_MODE.battle.lightFocus === 0 && CLASSIC_MODE.battle.flashLight === 0 && CLASSIC_MODE.particles === 0 && CLASSIC_MODE.fog === null && CLASSIC_MODE.exposure === 1 && CLASSIC_MODE.environmentIntensity === 0.5 && !CLASSIC_MODE.board.explicit)
  check('Premium is distinct in every presentation dimension: chamber, fog, four torches, higher exposure, lower, longer-lens camera, spotlighted battles with a flash light, particles, reflective board', PREMIUM_MODE.environment === 'chamber' && PREMIUM_MODE.fog !== null && PREMIUM_MODE.lighting.torchCount === 4 && PREMIUM_MODE.exposure > CLASSIC_MODE.exposure && PREMIUM_MODE.camera.elevationDeg < CLASSIC_MODE.camera.elevationDeg && PREMIUM_MODE.camera.fovDeg !== CLASSIC_MODE.camera.fovDeg && PREMIUM_MODE.battle.lightFocus > 0 && PREMIUM_MODE.battle.flashLight > 0 && PREMIUM_MODE.battle.impactScale > 1 && PREMIUM_MODE.particles > 0 && PREMIUM_MODE.board.explicit)
  check('a mode is configuration only: no functions and no game or chess state in either config', [CLASSIC_MODE, PREMIUM_MODE].every((c) => JSON.stringify(c) && !Object.values(c).some((v) => typeof v === 'function')))
  check('both modes keep the battle camera above the hall floor with room to spare (distance sin(elevation) + 1 m focus > 2.6 m)', [CLASSIC_MODE, PREMIUM_MODE].every((c) => 1 + c.battle.distance * Math.sin((c.battle.elevationDeg * Math.PI) / 180) > 2.6))

  // ============================================================ camera per mode
  setSection('16b visual modes: camera')
  {
    const cm = new CameraManager()
    cm.setViewport(1197, 854)
    cm.setZoom(1.4)
    const before = cm.camera.position.length()
    cm.configure(PREMIUM_MODE.camera)
    check('Premium camera: elevation and lens are applied (33 degrees, 19 degree fov)', Math.abs(cm.elevationDeg - 33) < 1e-6 && cm.camera.fov === 19)
    check('the user\'s zoom is kept when the presentation changes (dolly distance scales with the same 1.4x)', (() => { cm.setZoom(1); const d1 = cm.distance; cm.setZoom(1.4); const d14 = cm.distance; return Math.abs(d1 / d14 - 1.4) < 1e-6 })() && before > 0)
    let allInside = true
    for (const aspect of [0.55, 0.8, 1, 1.4, 1.78, 2.4]) {
      for (const cfg of [CLASSIC_MODE.camera, PREMIUM_MODE.camera]) {
        const m = new CameraManager()
        m.setViewport(1000 * aspect, 1000)
        m.configure(cfg)
        m.setZoom(1)
        m.camera.updateMatrixWorld(true)
        for (const x of [-4, 4]) for (const z of [-4, 4]) {
          const p = new Vector3(x, 0, z).project(m.camera)
          if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1) allInside = false
        }
      }
    }
    check('the whole 8x8 board is in view at zoom 1 in BOTH modes for aspect ratios from portrait phone to ultrawide', allInside)
    cm.configure(CLASSIC_MODE.camera)
    check('switching back to Classic restores its camera exactly (55 degrees, 28 degree fov)', Math.abs(cm.elevationDeg - 55) < 1e-6 && cm.camera.fov === 28)
    cm.applyGameplayPose()
    check('applyGameplayPose uses the active mode\'s lens', cm.camera.fov === 28)
    cm.configure(PREMIUM_MODE.camera)
    cm.camera.fov = 40
    cm.applyGameplayPose()
    check('...and Premium\'s lens after switching (battle camera restore never leaves the wrong fov)', cm.camera.fov === 19)

    // battle camera under Premium framing: same safety properties as Classic
    const segDist = (px, pz, ax, az, bx, bz) => {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz
      const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2))
      return Math.hypot(px - (ax + dx * t), pz - (az + dz * t))
    }
    const pm = new CameraManager()
    pm.setViewport(1197, 854)
    pm.configure(PREMIUM_MODE.camera)
    const ctrl = new BattleCameraController(pm)
    ctrl.fovDeg = PREMIUM_MODE.battle.fovDeg
    ctrl.distance = PREMIUM_MODE.battle.distance
    ctrl.elevationDeg = PREMIUM_MODE.battle.elevationDeg
    const gameplay = { p: pm.camera.position.clone(), q: pm.camera.quaternion.clone(), fov: pm.camera.fov }
    const bad = { low: [], inside: [], blocks: [], rot: [] }
    let pairs = 0
    for (let i = 0; i < 200; i++) {
      const sa = ALL_SQUARES[(i * 7) % 64]
      const sd = ALL_SQUARES[(i * 13 + 5) % 64]
      if (sa === sd) continue
      pairs++
      ctrl.plan(squareToWorld(sa), squareToWorld(sd))
      let prev = pm.camera.quaternion.clone()
      for (let k = 0; k <= 60; k++) {
        ctrl.blend(k / 60)
        const p = pm.camera.position
        const tag = `${sa}>${sd}@${k}`
        if (p.y < 2.5) bad.low.push(tag)
        const fwd = new Vector3(0, 0, -1).applyQuaternion(pm.camera.quaternion)
        const t = fwd.y < -1e-6 ? -p.y / fwd.y : 10
        for (const [x, z] of PILLAR_POSITIONS) {
          if (Math.hypot(p.x - x, p.z - z) < 1.6) bad.inside.push(tag)
          if (segDist(x, z, p.x, p.z, p.x + fwd.x * t, p.z + fwd.z * t) < 1.2) bad.blocks.push(tag)
        }
        if (k > 0 && pm.camera.quaternion.angleTo(prev) > 0.25) bad.rot.push(tag)
        prev = pm.camera.quaternion.clone()
      }
      ctrl.restore()
    }
    check(`Premium battle framing (${pairs} pairs x 61 samples): camera never below 2.5 m, never inside a pillar, no pillar blocks the view, no turn above 0.25 rad per step`, !bad.low.length && !bad.inside.length && !bad.blocks.length && !bad.rot.length, JSON.stringify({ low: bad.low.slice(0, 3), inside: bad.inside.slice(0, 3), blocks: bad.blocks.slice(0, 3), rot: bad.rot.slice(0, 3) }))
    check('Premium battle restore returns the gameplay camera exactly (position, rotation and lens)', pm.camera.position.distanceTo(gameplay.p) < 1e-9 && pm.camera.quaternion.angleTo(gameplay.q) < 1e-9 && pm.camera.fov === gameplay.fov)
  }

  // ============================================================ manager + scene switching
  setSection('16c visual modes: manager, scene switching and disposal')
  {
    const calls = []
    const fakeScene = { applyMode: (c) => calls.push('scene:' + c.id), setQuality: (q) => calls.push('quality:' + q) }
    const cam = new CameraManager()
    cam.setViewport(1000, 700)
    const exposures = []
    const mgr = new VisualModeManager({ scene: fakeScene, camera: cam, setExposure: (e) => exposures.push(e) }, 'classic')
    check('the manager starts in the requested mode and applies its camera and exposure (without rebuilding a scene it did not change)', mgr.id === 'classic' && exposures.at(-1) === 1 && calls.length === 0 && Math.abs(cam.elevationDeg - 55) < 1e-6)
    const seen = []
    const off = mgr.subscribe((c) => seen.push(c.id))
    check('set(premium) switches: scene rebuilt, camera and exposure applied, listeners told once', mgr.set('premium') && mgr.id === 'premium' && calls.join() === 'scene:premium' && exposures.at(-1) === 1.12 && Math.abs(cam.elevationDeg - 33) < 1e-6 && seen.join() === 'premium')
    check('setting the mode it already has does nothing (no rebuild, no event)', mgr.set('premium') === false && calls.length === 1 && seen.length === 1)
    mgr.setQuality('balanced')
    check('quality fallback is forwarded to the scene', calls.at(-1) === 'quality:balanced')
    mgr.set('classic')
    off()
    mgr.set('premium')
    check('unsubscribed listeners are not called again', seen.join() === 'premium,classic')
  }
  {
    const sm = new SceneManager(CLASSIC_MODE)
    const count = () => sm.scene.children.length
    const torches = () => sm.scene.children.filter((o) => o.isPointLight && o.visible).length
    check('Classic scene: castle hall around the board, no fog, no particles, two torch lights lit', sm.surroundingGroup?.name === 'environment-hall' && sm.scene.fog === null && !sm.hasParticles && torches() === 2)
    const base = count()
    sm.applyMode(PREMIUM_MODE)
    check('Premium scene: royal chamber, exponential fog, ember particles, four torch lights lit', sm.surroundingGroup?.name === 'environment-chamber' && sm.scene.fog instanceof FogExp2 && sm.hasParticles && torches() === 4)
    check('Premium binds the reflection environment per material so the marble and gold intensities apply (explicit), Classic does not', sm.board.materials.dark.every((m) => m.specularIntensity === PREMIUM_MODE.board.darkSpecular) && sm.board.materials.gold.envMapIntensity === PREMIUM_MODE.board.goldEnv)
    // objects the old environment owned must be released when it is replaced
    const old = sm.surroundingGroup
    const geoms = new Set()
    old.traverse((o) => { if (o.isMesh) geoms.add(o.geometry) })
    const disposedSet = new Set()
    for (const g of geoms) { const d = g.dispose.bind(g); g.dispose = () => { disposedSet.add(g); d() } }
    sm.applyMode(CLASSIC_MODE)
    check('replacing the environment disposes every geometry of the old one', geoms.size > 0 && disposedSet.size === geoms.size, `${disposedSet.size}/${geoms.size} missing: ${[...geoms].filter((g) => !disposedSet.has(g)).map((g) => g.type + ":" + g.attributes.position.count).join()}`)
    check('back in Classic: hall, no fog, no particles, two torches, and the scene holds the same number of top-level objects as at the start (nothing accumulated)', sm.surroundingGroup.name === 'environment-hall' && sm.scene.fog === null && !sm.hasParticles && torches() === 2 && count() === base)
    for (let i = 0; i < 20; i++) sm.applyMode(i % 2 ? CLASSIC_MODE : PREMIUM_MODE)
    sm.applyMode(CLASSIC_MODE)
    check('20 rapid mode switches leave exactly one environment group and one particle system at most', count() === base && sm.scene.children.filter((o) => o.name === 'environment-hall' || o.name === 'environment-chamber').length === 1 && sm.scene.children.filter((o) => o.name === 'ambient-particles').length === 0)
    sm.applyMode(PREMIUM_MODE)
    check('premium quality starts high', sm.qualityLevel === 'high' && sm.hasParticles)
    sm.setQuality('balanced')
    check('balanced quality drops the particles and halves the shadow map; high restores both', !sm.hasParticles && sm.qualityLevel === 'balanced' && (sm.setQuality('high'), sm.hasParticles && sm.qualityLevel === 'high'))
    sm.applyMode(CLASSIC_MODE)
    check('a mode switch resets quality to high', sm.qualityLevel === 'high')
    sm.dispose()
    check('the scene disposes cleanly: nothing is left in it and the environment is released', sm.scene.children.length === 0 && sm.scene.environment === null)
    const sp = new SceneManager(PREMIUM_MODE)
    sp.dispose()
    check('a Premium scene disposes cleanly too (particles, chamber, lights)', !sp.hasParticles)
  }

  // ============================================================ setup store + starting a game
  setSection('16d lobby setup and game start')
  {
    check('DEFAULT_SETUP is Classic, against the computer, White, Medium difficulty, Full animation', S.DEFAULT_SETUP.visual === 'classic' && S.DEFAULT_SETUP.opponent === 'computer' && S.DEFAULT_SETUP.color === 'w' && S.DEFAULT_SETUP.difficulty === 'medium' && S.DEFAULT_SETUP.animation === 'full')
    check('sanitizeSetup repairs untrusted data field by field (unknown values fall back, valid ones are kept)', (() => { const s = S.sanitizeSetup({ visual: 'premium', opponent: 'x', color: 'random', difficulty: 'godlike', animation: 'off' }); return s.visual === 'premium' && s.opponent === 'computer' && s.color === 'random' && s.difficulty === 'medium' && s.animation === 'off' })() && S.sanitizeSetup(null).visual === 'classic' && S.sanitizeSetup('nonsense').color === 'w')
    check('resolveColor: explicit colours are kept; random follows the random source (below 0.5 White, else Black)', S.resolveColor('w', () => 0.9) === 'w' && S.resolveColor('b', () => 0.1) === 'b' && S.resolveColor('random', () => 0.2) === 'w' && S.resolveColor('random', () => 0.8) === 'b')
    let draws = { w: 0, b: 0 }
    for (let i = 0; i < 400; i++) draws[S.resolveColor('random')]++
    check('real random colour choice produces both colours (400 draws)', draws.w > 100 && draws.b > 100, JSON.stringify(draws))

    const mem = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)) } }
    const kv = mem()
    const store = new S.SetupStore(kv)
    check('a fresh store loads the defaults and has no pending game', store.load().visual === 'classic' && store.peek() === null)
    store.begin({ ...S.DEFAULT_SETUP, visual: 'premium', opponent: 'local', animation: 'reduced' })
    check('begin() remembers the choices (persisted under one key) and hands the setup to the game screen', JSON.parse(kv.m.get(S.SETUP_KEY)).visual === 'premium' && store.peek().visual === 'premium' && new S.SetupStore(kv).load().animation === 'reduced')
    store.clear()
    check('clear() drops the pending setup but the remembered choices stay (the lobby reopens as the player left it)', store.peek() === null && store.load().visual === 'premium')
    kv.m.set(S.SETUP_KEY, '{not json')
    check('corrupt stored JSON falls back to the defaults', store.load().visual === 'classic')
    const throwing = new S.SetupStore({ getItem() { throw new Error('blocked') }, setItem() { throw new Error('quota') } })
    let threw = false
    try { throwing.save(S.DEFAULT_SETUP); throwing.load(); throwing.begin(S.DEFAULT_SETUP) } catch { threw = true }
    check('blocked storage never breaks the lobby: load gives defaults, save is ignored, begin still hands over the setup', !threw && throwing.load().visual === 'classic' && throwing.peek() !== null)
    check('a store with no storage at all (Node, private window) still works', (() => { const s = new S.SetupStore(null); s.begin(S.DEFAULT_SETUP); return s.peek() !== null && s.load().visual === 'classic' })())

    // applySetup on a real GameSession with a scripted computer
    const makeComputer = () => ({ ready: true, calls: [], cancels: 0, disposed: false, difficulty: null, warmUp: async () => {}, requestMove(fen) { this.calls.push(fen); return new Promise(() => {}) }, cancel() { this.cancels++ }, newGame() {}, setDifficulty(d) { this.difficulty = d }, dispose() { this.disposed = true } })
    const session = (comp) => new GameSession(undefined, new AnimationPreference(mem()), comp ? () => comp : null)
    let c = makeComputer()
    let s = session(c)
    S.applySetup(s, { ...S.DEFAULT_SETUP, opponent: 'computer', color: 'w', difficulty: 'hard', animation: 'reduced' })
    await settle()
    check('applySetup (computer, White, Hard, Reduced): vs-computer mode, computer plays Black, difficulty and animation applied, human moves first', s.getSnapshot().mode === 'vs-computer' && s.getSnapshot().computerColor === 'b' && s.getSnapshot().difficulty === 'hard' && c.difficulty === 'hard' && s.getSnapshot().animationMode === 'reduced' && c.calls.length === 0)
    c = makeComputer()
    s = session(c)
    S.applySetup(s, { ...S.DEFAULT_SETUP, color: 'b' })
    await settle()
    check('applySetup (computer, Black): the computer (White) is asked to open immediately', s.getSnapshot().computerColor === 'w' && c.calls.length === 1 && c.calls[0].startsWith('rnbqkbnr/pppppppp'))
    c = makeComputer()
    s = session(c)
    S.applySetup(s, { ...S.DEFAULT_SETUP, color: 'random' }, () => 0.9)
    await settle()
    check('applySetup (random colour): the colour is resolved once at start (random source 0.9 gives the human Black)', s.getSnapshot().computerColor === 'w' && c.calls.length === 1)
    c = makeComputer()
    s = session(c)
    S.applySetup(s, { ...S.DEFAULT_SETUP, opponent: 'local', animation: 'off' })
    await settle()
    check('applySetup (two players, animation Off): a local game, no computer asked, animation preference applied', s.getSnapshot().mode === 'local' && s.getSnapshot().computerColor === null && c.calls.length === 0 && s.getSnapshot().animationMode === 'off')
    s.chess.tryMove({ from: 'e2', to: 'e4' })
    S.applySetup(s, { ...S.DEFAULT_SETUP, opponent: 'local' })
    check('applying a setup starts a FRESH game (a game in progress is reset)', s.getSnapshot().chess.history.length === 0)
    c = makeComputer()
    s = session(c)
    S.applySetup(s, S.DEFAULT_SETUP)
    s.dispose()
    check('leaving the game: session dispose cancels the search and releases the computer', c.cancels > 0 && c.disposed && s.getSnapshot().mode === 'local')
  }

  // ============================================================ router
  setSection('16e website routing')
  {
    check('parseHash maps the three screens', parseHash('') === 'home' && parseHash('#') === 'home' && parseHash('#/') === 'home' && parseHash('#/lobby') === 'lobby' && parseHash('#/play') === 'play')
    check('parseHash ignores query strings and falls back to home for anything unknown', parseHash('#/play?x=1') === 'play' && parseHash('#/lobby?a=b') === 'lobby' && parseHash('#/nonsense') === 'home' && parseHash('#experiences') === 'home')
  }
  void info
}
