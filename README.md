# Marble Clash Chess

A 3D browser chess game where every piece is a small character, and every capture is a staged fight. It is rendered in real-time 3D (Three.js / WebGL) on a luxury black-marble and ivory-marble board inside a castle hall, with a website and lobby in front of it, a single-player mode against Stockfish, and two presentations of the same game: **Classic** and **Premium**.

**[▶ Play online](https://tejash-modi.github.io/marble-clash-chess/)**. No install needed; it runs in any modern browser with WebGL.

![The board in the royal chamber](public/site/hero.jpg)

| Battle captures | Premium mode |
| --- | --- |
| ![A capture staged as a fight](public/site/battle.jpg) | ![The Premium royal board](public/site/premium.jpg) |

## Status

| Area | State |
| --- | --- |
| Chess rules, undo, restart, promotion, castling, en passant, draws | Complete (chess.js is the only rules authority) |
| Single player vs Stockfish (five difficulties, either colour) | Complete |
| Website, lobby, hash router | Complete |
| **Classic** mode (release-gated, see "Classic mode") | Complete |
| **Premium** mode | Functional; has its own royal chessboard and its own King (see "The Premium royal board" and "The Premium King"); the other characters and the battle animations are still the shared ones |
| Online multiplayer, accounts, monetisation | Not planned in this codebase |

## Run

```
npm install
npm run dev        # development server
npm run build      # type-check (tsc -b) + production build
npm run preview    # serve the production build
npm run lint       # oxlint
npm run qa         # full QA (needs Chrome; set CHROME_PATH if it is not in the default Windows location)
```

## Technology

React 19 (UI chrome only), TypeScript, Vite, Three.js 0.187 (direct WebGL, no React renderer), chess.js 1.x (rules), Stockfish.js 19 in a Web Worker (AI), Fontsource Cinzel / Cormorant Garamond, oxlint. QA uses Node scripts, a Vite SSR loader and puppeteer-core driving real Chrome.

## Product and website

`src/site/router.ts` is a tiny hash router: `#/` landing page, `#/lobby`, `#/play`. There is no router library. The landing page and lobby never load Three.js; the game screen (`GameScreen`) is lazy-loaded.

The lobby chooses the experience (Classic or Premium), the opponent (computer or two players), your colour (White, Black or Random), the difficulty and the battle animation setting. The header's Lobby button leaves a game (with confirmation when a game is in progress) and disposes the session: any AI search is cancelled, animations are fast-forwarded and the renderer is released. Site imagery consists of real renders captured by `node qa/site-shots.mjs` into `public/site/`.

## Architecture

```
src/engine/chess   ChessController (chess.js wrapper), notation, piece identity tracking
src/engine/ai      Stockfish UCI client, worker wrapper, difficulty profiles, AIPlayer
src/game           GameSession (state + rules + AI), GameView (scene glue), setup, animation preference
src/game/modes     Classic/Premium presets (pure configuration) + VisualModeManager
src/renderer/core  SceneRenderer (the single render loop), RendererManager, GpuTimer
src/renderer/scene SceneManager, CameraManager, lighting, hall environment
src/renderer/board The Classic royal board: marble squares, frame, gold, ornaments, lions
src/renderer/board/premium The Premium royal board (own materials, filigree, lions, crown medallion)
src/renderer/pieces/premium The Premium King (cloth, mask, crown, sword, pedestal)
src/renderer/pieces The six character models, factory, set and PieceSynchronizer
src/renderer/animation Character animator, idle, movement, battles, camera, impact effects
src/renderer/interaction Picker, hover, selection / legal-move / check highlights
src/animation      Generic clip, sequence and manager primitives
```

Principles:

- **chess.js decides, the scene shows.** Every move, human or AI, goes through `ChessController.tryMove`. `PieceSynchronizer` then makes the 32 characters match the new position (normal move, capture, castling, en passant, promotion) and can always rebuild them if they drift.
- **One render loop.** `SceneRenderer` draws `SceneManager.scene` into a multisampled canvas (sRGB, ACES tone mapping, soft shadows, a PMREM reflection environment). `GameView` is its only per-frame extension.
- **Presentation is data.** `ClassicModeConfig` and `PremiumModeConfig` describe lights, camera, board material response, battle camera and effects. Switching mode swaps configuration; the game state is untouched.

## Classic and Premium modes

Both modes play the identical game. **Classic** is the reference look: a warm castle hall, a 50 degree elevated three-quarter camera with a 28 degree lens framing the whole board and all 32 characters, restrained lighting and a battle camera (25 degree lens, distance 6.5) that stays low and close to the fight. **Premium** has its own lighting, camera (33 / 19 degree), battle spotlight configuration and its own chessboard (below). The Classic board and Classic presentation are never touched by Premium.

### The Premium royal board

`PremiumChessboard` (in `src/renderer/board/premium/`) is built from Three.js geometry, procedural textures and lighting only; no image is used on the board. It shares the 64 square names, the coordinate system (`BoardCoordinates`), the layout extents (`BoardGeometry.LAYOUT`) and the interaction API with the Classic `Chessboard`, so pieces, picking, highlights, chess rules and the battle system run on it unchanged. `SceneManager` holds the active board in `boardRoot` (the picker raycasts that group) and swaps boards when the mode changes; each board is built once, on first use, and kept for switching back.

- **Marble:** six procedural variants per colour (obsidian with golden veins, warm ivory with cream and beige veins), chosen so no two nearby squares of a colour share a variant.
- **Frame:** inner gold border with a sloped bevel, raised black band with a running gold vine, gold trim ring with ruby cabochons and pearl studs, outer band with a second vine, a carved obsidian fascia framed in gold with symmetric vines either side of a crown medallion, a gold cornice with dentils, and a stepped plinth.
- **Ornaments:** a crown medallion (beaded ring, laurel, jewelled crown, fleuron) on the front and back fascia, jewelled roundels on the sides, four corner posts with vine panels, acanthus capitals and jewelled finials, and four guardian lions (cream stone, layered gold mane) on carved pedestals.
- **Cost:** all ornaments are merged into a few meshes per material and are excluded from raycasting. Shadows are cast only by the posts, pedestals and lions.

### The Premium King

`src/renderer/pieces/premium/` holds a dedicated Premium King: a masked royal warrior in layered ivory (White) or charcoal (Black) robes with gold embroidery, a multi-spire crown, silver pauldrons and gauntlets, a long ceremonial sword held point-down in both fists, standing on a black-marble pedestal with a crown medallion. It is built from geometry only (draped cloth surfaces, sculpted mask, lathe and tube ornaments); no image or texture is used. The other five characters are unchanged.

- **Rig:** the same part names as the Classic King (`head`, `torso`, `armL`, `armR`, `legL`, `legR`, `weapon`, `cape`) plus finer parts (`mask`, `crown`, `veil`, `pedestal`, sleeves, pauldrons, fists), so every move, idle and battle animation drives it unchanged. The sword is a child of the right hand.
- **Mode swap:** `PieceSet.setStyle` replaces the King's model in place (`Piece.replaceModel`): the same Piece object, id and square, and no new piece is created. Classic mode always shows the Classic King.
- **Sharing:** every part is merged into one geometry per material slot and cached in the factory, so the White and Black Kings share all vertex buffers and differ only in their per-faction materials.
- **Cost:** about 89k triangles and 113 meshes per King; small ornament meshes are excluded from raycasting and from shadows.

Classic specifics:

- **Characters:** King, Queen, Rook, Bishop, Knight (a rider on a horse) and Pawn, each with its own silhouette, weapon and personality, built from procedural geometry that is shared between pieces. Every model stays inside a 0.49 radius of its square centre at any rotation.
- **Idle animation:** subtle, deterministic breathing, sway, cape, plume and horse motion (`IdleAnimator`). It resets before any other animation takes a piece, runs only while nothing else animates, stops with the Off setting and stops when the ambient animation switch is off.
- **Normal moves:** character-aware walk, ride and glide animations of 250 to 600 ms (`MoveAnimation`); castling, en passant, promotion and AI moves use the same path.
- **Feedback:** hover ring, selection frame and halo, legal-move discs and pins, capture targets, a check halo, a checkmate presentation and a frame on the last move.

## Battle animation system

A capture is a short staged fight run by `BattleDirector` (`CaptureSequence` for Full, `ReducedCaptureSequence` for Reduced). Everything is driven by poses as data (`CharacterAnimator`, `PoseBlender`), and every clip is a pure function of progress, so any battle can be fast-forwarded exactly.

- **Phases:** camera in, approach, anticipation, strike, impact, defeat, shrink, camera out. The defender may brace before impact, but holds its square until the hit.
- **Variants** (`BattleVariants.ts`): each attacker has several attack variants and each defender several defeat variants. A battle first draws a tone (about 70% dramatic, 20% personality, 10% funny) and then a matching variant for each side. Selection is seeded from the game state, so QA can reproduce any battle; `BattleDirector.variantMode` / `forceVariant` pin the choice.
- **Camera:** `BattleCameraController` orbits to frame both fighters; the impact shake and punch live inside its blend function, so the exact gameplay pose is restored when it ends.
- **Impact effects:** procedural only (a pooled burst of spikes, dust and sparks); no sprites, images or video.

### Animation settings

| Setting | Behaviour |
| --- | --- |
| **Full** | Complete choreography with variants and humour (about 3 to 4 s per capture) |
| **Reduced** | Short, calm capture (about 1.2 s), gentler moves, no flourishes |
| **Off** | Everything resolves instantly; no idle motion |

During a battle **Skip** (or Escape) resolves it at once, and Undo and Restart are safe at any moment. The state shown always equals the chess.js state afterwards.

## Playing against the computer (Stockfish)

- **Engine:** Stockfish.js 19 (lite, single-threaded, about 1.7 MB WASM) from the `stockfish` package, copied to `public/stockfish/` and served from your own origin (no runtime download, no cross-origin-isolation headers). It runs in a Web Worker created lazily on first use. License: GPL-3.0 (`public/stockfish/COPYING.txt`).
- **Architecture:** `src/engine/ai/`. The engine only proposes a move; `GameSession` plays it through `ChessController.tryMove`, exactly like a human click, so animations and battles apply unchanged.
- **Difficulty:** Skill Level plus a depth and time cap per move. Beginner 0 / depth 2 / 150 ms, Easy 4 / 5 / 300 ms, Medium 10 / 8 / 700 ms (default), Hard 16 / 14 / 1.2 s, Expert 20 / 40 / 2.5 s. This is an ordering of strength, not Elo.
- **Stale results:** every game change bumps an epoch and cancels the running search; answers from an older epoch are discarded.
- **Undo against the computer** takes back plies until it is your turn again. Two-player Undo takes back one move.
- **Failures:** if the engine cannot start, crashes, hangs or proposes an illegal move, the panel shows the reason with Retry and Play two-player instead; the game is never left locked.

## QA

| Command | What it does |
| --- | --- |
| `npm run build` | Type-check and production build |
| `npm run lint` | oxlint |
| `node qa/node-tests.mjs` | Browserless suites: rules, animation, variants, battles, Stockfish engine, board construction |
| `npm run qa` | Everything: the Node suites plus real-Chrome renderer, lifecycle, context-loss, visual, gameplay, battle, Stockfish and performance checks |
| `node qa/classic-e2e.mjs` | Classic gameplay browser suite |
| `node qa/premium-board-e2e.mjs` | Premium board browser suite (picking, every move type, battles, switching) |
| `node qa/premium-board-shots.mjs` | Premium board screenshots (`qa/screenshots/premium-board-*.png`) |
| `node qa/premium-king-e2e.mjs` | Premium King browser suite (selection, every move type, battles, switching) |
| `node qa/premium-king-shots.mjs` | Premium King screenshots from all angles (`qa/screenshots/premium-king-*.png`) |
| `node qa/site-e2e.mjs` | Website, lobby and both modes |
| `node qa/prod-check.mjs` | Production-preview check (run after `npm run build`) |
| `node qa/ai-e2e.mjs` | Real Stockfish in Chrome |
| `node qa/perf-visual.mjs` | Classic vs Premium performance and mode switching |
| `node qa/playback.mjs`, `node qa/playback-variants.mjs --attacks --defeats` | Deterministic 30 fps battle filmstrips (all attackers, all attack and defeat variants) |
| `node qa/classic-shots.mjs` | Classic gameplay screenshots |

Screenshots and filmstrips go to `qa/screenshots/`.

## Project layout

`public/` static assets (site imagery, Stockfish), `qa/` all test and screenshot tooling, `src/` the application.

## License

Marble Clash Chess is free software, released under the [GNU General Public License v3.0](LICENSE). It bundles [Stockfish](https://stockfishchess.org/) (GPL-3.0, see `public/stockfish/COPYING.txt`) and uses [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause) and [Three.js](https://threejs.org/) (MIT).

## Contributing

Issues and pull requests are welcome. Please run `npm run lint` and `npm run build` before opening a pull request.
