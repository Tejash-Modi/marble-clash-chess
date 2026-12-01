/**
 * Engine-level chess tests (no browser, no WebGL). They drive the real
 * ChessController (chess.js), PieceIdentityTracker and GameSession modules,
 * loaded through Vite's SSR loader so the TypeScript source is what is tested.
 */
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export async function runChessRuleTests(server, check, info, setSection) {
  const { ChessController } = await server.ssrLoadModule('/src/engine/chess/ChessController.ts')
  const { PieceIdentityTracker } = await server.ssrLoadModule('/src/engine/chess/PieceIdentityTracker.ts')
  const { GameSession } = await server.ssrLoadModule('/src/game/GameSession.ts')
  const { toMovePairs, describeResult } = await server.ssrLoadModule('/src/engine/chess/ChessNotation.ts')

  const play = (c, ...moves) => moves.map(([from, to, promotion]) => c.tryMove({ from, to, promotion }))
  const allOk = (rs) => rs.every((r) => r.ok)

  // ------------------------------------------------------------------ start
  setSection('8a chess rules: engine (chess.js via ChessController)')
  {
    const c = new ChessController()
    const s = c.state
    check('standard starting position FEN', s.fen === START_FEN, s.fen)
    check('White to move, no check, game not over, nothing to undo', s.turn === 'w' && !s.inCheck && !s.result.over && !s.canUndo && s.history.length === 0)
    check('32 pieces: 16 White, 16 Black', s.pieces.length === 32 && s.pieces.filter((p) => p.color === 'w').length === 16)
    check('20 legal opening moves (16 pawn + 4 knight)', c.legalMoves().length === 20, `n=${c.legalMoves().length}`)
    check('legal moves from e2 are e3 and e4 only', JSON.stringify(c.legalMoves('e2').map((m) => m.to).sort()) === '["e3","e4"]')
    check('legal moves from g1 are f3 and h3; rook a1 is blocked', c.legalMoves('g1').length === 2 && c.legalMoves('a1').length === 0)
    check('pieceAt reads chess.js (e1 white king, e4 empty)', c.pieceAt('e1')?.type === 'k' && c.pieceAt('e1')?.color === 'w' && c.pieceAt('e4') === null)
  }

  // ---------------------------------------------------------- pawn / illegal
  {
    const c = new ChessController()
    const events = []
    c.subscribe((e) => events.push(e.type))
    const r1 = c.tryMove({ from: 'e2', to: 'e4' })
    check('legal pawn double push accepted; SAN e4; Black to move', r1.ok && r1.move.san === 'e4' && c.state.turn === 'b' && c.state.history.length === 1)
    check('move event published', events.join() === 'move')
    const fen = c.state.fen
    const bad = [
      ['e4', 'e6', 'pawn cannot jump three squares'],
      ['e4', 'e5', 'wrong colour (White piece on Black turn)'],
      ['e7', 'e4', 'pawn cannot move four'],
      ['a8', 'a5', 'rook blocked by own pawn'],
      ['b8', 'b6', 'knight cannot move straight'],
      ['e5', 'e6', 'no piece on the square'],
      ['e7', 'e8', 'nonsense destination'],
    ].map(([from, to, why]) => ({ why, r: c.tryMove({ from, to }) }))
    check('illegal moves are all rejected by chess.js', bad.every((b) => !b.r.ok), bad.filter((b) => b.r.ok).map((b) => b.why).join(', '))
    check('rejected moves change nothing (same FEN, no extra history, no extra event)', c.state.fen === fen && c.state.history.length === 1 && events.length === 1)
    // pinned piece / moving into check
    const p = new ChessController('4r2k/8/8/8/8/8/4N3/4K3 w - - 0 1')
    check('a pinned knight may not move (moving into check is illegal)', !p.tryMove({ from: 'e2', to: 'c3' }).ok && p.legalMoves('e2').length === 0)
    const k = new ChessController('4r2k/8/8/8/8/8/8/4K3 w - - 0 1')
    check('king cannot step onto an attacked square', !k.tryMove({ from: 'e1', to: 'e2' }).ok && k.tryMove({ from: 'e1', to: 'd1' }).ok)
  }

  // ----------------------------------------------------------------- capture
  {
    const c = new ChessController()
    const rs = play(c, ['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5'])
    const cap = rs[2]
    check('capture: exd5 accepted, flagged as capture, captured pawn recorded', cap.ok && cap.move.flags.includes('c') && cap.move.captured === 'p' && cap.move.san === 'exd5')
    check('capture: 31 pieces remain, 15 Black', c.state.pieces.length === 31 && c.state.pieces.filter((p) => p.color === 'b').length === 15)
  }

  // ---------------------------------------------------------------- castling
  {
    const c = new ChessController('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    const moves = c.legalMoves('e1').map((m) => m.san)
    check('castling both ways listed as legal (O-O and O-O-O)', moves.includes('O-O') && moves.includes('O-O-O'), moves.join(' '))
    const r = c.tryMove({ from: 'e1', to: 'g1' })
    check('kingside castling: king e1->g1, rook h1->f1, flagged k', r.ok && r.move.flags.includes('k') && c.pieceAt('g1')?.type === 'k' && c.pieceAt('f1')?.type === 'r' && c.pieceAt('h1') === null)
    const r2 = c.tryMove({ from: 'e8', to: 'c8' })
    check('queenside castling (Black): king e8->c8, rook a8->d8, flagged q', r2.ok && r2.move.flags.includes('q') && c.pieceAt('c8')?.type === 'k' && c.pieceAt('d8')?.type === 'r')
    const blocked = new ChessController('r3k2r/8/8/8/8/8/8/R3KB1R w KQkq - 0 1')
    check('cannot castle through a piece', !blocked.tryMove({ from: 'e1', to: 'g1' }).ok)
    const attacked = new ChessController('r3k2r/8/8/8/8/5r2/8/R3K2R w KQkq - 0 1')
    check('cannot castle through an attacked square (f1 attacked)', !attacked.tryMove({ from: 'e1', to: 'g1' }).ok)
    const inCheck = new ChessController('r3k2r/8/8/8/4r3/8/8/R3K2R w KQkq - 0 1')
    check('cannot castle out of check', !inCheck.tryMove({ from: 'e1', to: 'g1' }).ok)
    const moved = new ChessController('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    play(moved, ['h1', 'h2'], ['a8', 'a7'], ['h2', 'h1'], ['a7', 'a8'])
    check('cannot castle with a rook that has moved (right lost for good)', !moved.tryMove({ from: 'e1', to: 'g1' }).ok && moved.tryMove({ from: 'e1', to: 'c1' }).ok)
  }

  // -------------------------------------------------------------- en passant
  {
    const c = new ChessController()
    const rs = play(c, ['e2', 'e4'], ['a7', 'a6'], ['e4', 'e5'], ['d7', 'd5'])
    check('en passant available only immediately after the double push', c.legalMoves('e5').some((m) => m.flags.includes('e') && m.to === 'd6'))
    const ep = c.tryMove({ from: 'e5', to: 'd6' })
    check('en passant: exd6 accepted, flagged e, captures the pawn on d5 (not d6)', rs.every((r) => r.ok) && ep.ok && ep.move.flags.includes('e') && c.pieceAt('d5') === null && c.pieceAt('d6')?.type === 'p' && c.pieceAt('d6')?.color === 'w')
    const late = new ChessController()
    play(late, ['e2', 'e4'], ['a7', 'a6'], ['e4', 'e5'], ['d7', 'd5'], ['h2', 'h3'], ['a6', 'a5'])
    check('en passant right expires after one move', !late.tryMove({ from: 'e5', to: 'd6' }).ok)
  }

  // --------------------------------------------------------------- promotion
  {
    const c = new ChessController('8/P6k/8/8/8/8/8/K7 w - - 0 1')
    const options = c.legalMoves('a7').filter((m) => m.to === 'a8')
    check('promotion: four options q r b n for a7-a8', JSON.stringify(options.map((m) => m.promotion).sort()) === '["b","n","q","r"]', options.map((m) => m.promotion).join())
    check('promotion without a piece is rejected by chess.js', !c.tryMove({ from: 'a7', to: 'a8' }).ok && c.pieceAt('a7')?.type === 'p')
    const r = c.tryMove({ from: 'a7', to: 'a8', promotion: 'n' })
    check('underpromotion to knight works; piece on a8 is a white knight', r.ok && r.move.promotion === 'n' && c.pieceAt('a8')?.type === 'n' && c.pieceAt('a8')?.color === 'w' && r.move.san.startsWith('a8=N'), r.ok ? r.move.san : r.reason)
    c.undo()
    check('undo of a promotion restores the pawn on a7', c.pieceAt('a7')?.type === 'p' && c.pieceAt('a8') === null && c.state.fen === '8/P6k/8/8/8/8/8/K7 w - - 0 1')
    const qc = new ChessController('7k/P7/8/8/8/8/8/K7 w - - 0 1')
    const q = qc.tryMove({ from: 'a7', to: 'a8', promotion: 'q' })
    check('promotion to queen giving check is annotated (a8=Q+) and puts Black in check', q.ok && q.move.san === 'a8=Q+' && qc.state.inCheck, q.ok ? q.move.san : q.reason)
    const cap = new ChessController('1n5k/P7/8/8/8/8/8/K7 w - - 0 1')
    const x = cap.tryMove({ from: 'a7', to: 'b8', promotion: 'r' })
    check('capture-promotion (axb8=R) works', x.ok && x.move.captured === 'n' && x.move.promotion === 'r' && cap.pieceAt('b8')?.type === 'r')
  }

  // ----------------------------------------------------- check / mate / draws
  {
    const c = new ChessController()
    play(c, ['e2', 'e4'], ['f7', 'f6'], ['d1', 'h5'])
    check('check detected after Qh5+; Black is in check', c.state.inCheck && c.state.turn === 'b' && !c.state.result.over)
    const replies = c.legalMoves().map((m) => m.san).sort()
    check('only check-resolving replies are legal (g6, Kf7... not arbitrary moves)', replies.length > 0 && replies.length < 6 && replies.includes('g6'), replies.join(' '))

    const mate = new ChessController()
    const rs = play(mate, ['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
    const st = mate.state
    check("fool's mate: checkmate detected, Black wins", allOk(rs) && st.result.over && st.result.outcome === 'checkmate' && st.result.winner === 'b' && st.inCheck, JSON.stringify(st.result))
    check('after checkmate: no legal moves, further moves rejected, SAN ends with #', mate.legalMoves().length === 0 && !mate.tryMove({ from: 'a2', to: 'a3' }).ok && st.history[3].san === 'Qh4#')
    check('result text for mate', describeResult(st.result) === 'Checkmate. Black wins.', describeResult(st.result))

    const stale = new ChessController('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')
    const ss = stale.state
    check('stalemate detected (Black to move, no legal moves, not in check)', ss.result.over && ss.result.outcome === 'stalemate' && !ss.inCheck && stale.legalMoves().length === 0, JSON.stringify(ss.result))

    const dead = new ChessController('k7/8/8/8/8/8/8/K7 w - - 0 1')
    check('draw: insufficient material (K vs K)', dead.state.result.over && dead.state.result.outcome === 'draw' && dead.state.result.reason === 'insufficient-material', JSON.stringify(dead.state.result))

    const rep = new ChessController()
    play(rep, ['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8'], ['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8'])
    check('draw: threefold repetition', rep.state.result.over && rep.state.result.outcome === 'draw' && rep.state.result.reason === 'threefold-repetition', JSON.stringify(rep.state.result))

    const fifty = new ChessController('4k3/8/8/8/8/8/8/R3K3 w - - 100 80')
    check('draw: fifty-move rule', fifty.state.result.over && fifty.state.result.outcome === 'draw' && fifty.state.result.reason === 'fifty-move-rule', JSON.stringify(fifty.state.result))
  }

  // -------------------------------------------------- undo / restart / FEN
  {
    const c = new ChessController()
    const events = []
    c.subscribe((e) => events.push(e.type))
    const fens = [c.state.fen]
    for (const m of [['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5'], ['d8', 'd5'], ['b1', 'c3']]) {
      c.tryMove({ from: m[0], to: m[1] })
      fens.push(c.state.fen)
    }
    check('history in SAN: e4 d5 exd5 Qxd5 Nc3', c.state.history.map((m) => m.san).join(' ') === 'e4 d5 exd5 Qxd5 Nc3')
    check('each move record carries its own before/after FEN', c.state.history.every((m, i) => m.before === fens[i] && m.after === fens[i + 1]))
    check('FEN after the last move equals the controller state', c.state.fen === fens[5])
    const pairs = toMovePairs(c.state.history)
    check('scoresheet rows: 1. e4 d5 / 2. exd5 Qxd5 / 3. Nc3', JSON.stringify(pairs) === JSON.stringify([{ number: 1, white: 'e4', black: 'd5' }, { number: 2, white: 'exd5', black: 'Qxd5' }, { number: 3, white: 'Nc3' }]), JSON.stringify(pairs))
    let ok = true
    for (let i = 4; i >= 0; i--) {
      const u = c.undo()
      ok = ok && u !== null && c.state.fen === fens[i] && c.state.history.length === i
    }
    check('undo x5 restores every earlier FEN exactly (incl. capture)', ok)
    check('undo at the start does nothing and reports null', c.undo() === null && !c.state.canUndo)
    play(c, ['e2', 'e4'], ['e7', 'e5'])
    c.restart()
    check('restart: starting FEN, empty history, "reset" event', c.state.fen === START_FEN && c.state.history.length === 0 && events.includes('reset'))
    check('load(): accepts a valid FEN, rejects garbage without changing the game', c.load('8/P6k/8/8/8/8/8/K7 w - - 0 1') && !c.load('not a fen') && c.state.fen.startsWith('8/P6k'))
  }

  // ------------------------------------------------ identity tracker (units)
  setSection('8b chess rules: stable piece identity')
  {
    const c = new ChessController()
    const t = new PieceIdentityTracker(c.state.pieces)
    const ids = t.all.map((p) => p.id)
    check('32 unique deterministic ids, e.g. white-pawn-e2 and black-rook-h8', new Set(ids).size === 32 && ids.includes('white-pawn-e2') && ids.includes('black-rook-h8') && ids.includes('white-king-e1'), ids.slice(0, 3).join())
    check('two pawns / two rooks have different ids', t.idAt('a2') !== t.idAt('b2') && t.idAt('a1') !== t.idAt('h1'))

    const r = c.tryMove({ from: 'a2', to: 'a4' })
    const fx = t.applyMove(r.move)
    check('moving the a-pawn moves white-pawn-a2 (not any other pawn)', fx.moved.id === 'white-pawn-a2' && t.get('white-pawn-a2').square === 'a4' && t.get('white-pawn-b2').square === 'b2')

    // capture
    const c2 = new ChessController()
    const t2 = new PieceIdentityTracker(c2.state.pieces)
    for (const m of [['e2', 'e4'], ['d7', 'd5']]) t2.applyMove(c2.tryMove({ from: m[0], to: m[1] }).move)
    const cx = t2.applyMove(c2.tryMove({ from: 'e4', to: 'd5' }).move)
    check('capture: reports the captured id, which leaves the tracker', cx.captured?.id === 'black-pawn-d7' && t2.get('black-pawn-d7') === undefined && t2.count === 31)

    // en passant
    const c3 = new ChessController()
    const t3 = new PieceIdentityTracker(c3.state.pieces)
    let epFx
    for (const m of [['e2', 'e4'], ['a7', 'a6'], ['e4', 'e5'], ['d7', 'd5'], ['e5', 'd6']]) epFx = t3.applyMove(c3.tryMove({ from: m[0], to: m[1] }).move)
    check('en passant: captured id is the pawn on d5, tracker still matches chess.js', epFx.captured?.id === 'black-pawn-d7' && epFx.captured.square === 'd5' && t3.matches(c3.state.pieces))

    // castling
    const c4 = new ChessController('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    const t4 = new PieceIdentityTracker(c4.state.pieces)
    const cs = t4.applyMove(c4.tryMove({ from: 'e1', to: 'c1' }).move)
    check('castling: reports the rook too (white-rook-a1 a1->d1)', cs.rook?.id === 'white-rook-a1' && cs.rook.from === 'a1' && cs.rook.to === 'd1' && t4.matches(c4.state.pieces))

    // promotion
    const c5 = new ChessController('8/P6k/8/8/8/8/8/K7 w - - 0 1')
    const t5 = new PieceIdentityTracker(c5.state.pieces)
    const px = t5.applyMove(c5.tryMove({ from: 'a7', to: 'a8', promotion: 'r' }).move)
    check('promotion: the pawn keeps its id and becomes a rook', px.moved.id === 'white-pawn-a7' && px.promotedTo === 'r' && t5.get('white-pawn-a7').type === 'r' && t5.matches(c5.state.pieces))
    check('tracker undo restores the pawn type and square', t5.undo() && t5.get('white-pawn-a7').type === 'p' && t5.get('white-pawn-a7').square === 'a7')
  }

  // ------------------------------------------------------------- fuzz games
  {
    let seed = 12345
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
    const stats = { games: 0, plies: 0, captures: 0, enPassant: 0, castles: 0, promotions: 0, mates: 0, stalemates: 0, draws: 0 }
    let divergences = 0
    let undoFailures = 0
    let idFailures = 0
    for (let g = 0; g < 80; g++) {
      const c = new ChessController()
      const t = new PieceIdentityTracker(c.state.pieces)
      const startIds = t.all.map((p) => p.id).sort().join()
      const fens = [c.state.fen]
      for (let ply = 0; ply < 160 && !c.state.result.over; ply++) {
        const moves = c.legalMoves()
        const pick = moves[Math.floor(rnd() * moves.length)]
        const res = c.tryMove({ from: pick.from, to: pick.to, promotion: pick.promotion })
        if (!res.ok) { divergences++; break }
        stats.plies++
        if (res.move.captured) stats.captures++
        if (res.move.flags.includes('e')) stats.enPassant++
        if (res.move.flags.includes('k') || res.move.flags.includes('q')) stats.castles++
        if (res.move.promotion) stats.promotions++
        try { t.applyMove(res.move) } catch { divergences++; break }
        if (!t.matches(c.state.pieces)) { divergences++; break }
        fens.push(c.state.fen)
      }
      stats.games++
      const r = c.state.result
      if (r.over) { if (r.outcome === 'checkmate') stats.mates++; else if (r.outcome === 'stalemate') stats.stalemates++; else stats.draws++ }
      // unwind the whole game
      for (let i = fens.length - 1; i > 0; i--) {
        c.undo()
        if (!t.undo() || !t.matches(c.state.pieces) || c.state.fen !== fens[i - 1]) { undoFailures++; break }
      }
      if (t.all.map((p) => p.id).sort().join() !== startIds || t.all.some((p) => p.square !== c.pieceAt(p.square)?.square)) idFailures++
    }
    info('fuzz coverage (80 random full games)', stats)
    check('fuzz: identity tracker agrees with chess.js after every one of ~' + stats.plies + ' plies', divergences === 0, `divergences=${divergences}`)
    check('fuzz: undoing each game move by move restores FEN and identity every time', undoFailures === 0 && idFailures === 0, `undoFailures=${undoFailures} idFailures=${idFailures}`)
    check('fuzz exercised captures, castling, en passant and promotion', stats.captures > 100 && stats.castles > 0 && stats.enPassant > 0 && stats.promotions > 0, JSON.stringify(stats))
  }

  // ---------------------------------------------------------- game session
  setSection('8c game session: selection, destinations, promotion flow')
  {
    const s = new GameSession()
    const snap = () => s.getSnapshot()
    check('session starts: White to move, nothing selected', snap().chess.turn === 'w' && snap().selected === null && snap().targets.length === 0)
    check('clicking an empty square selects nothing', s.clickSquare('e4') === 'ignored' && snap().selected === null)
    check("clicking an opponent's piece does not select it", s.clickSquare('e7') === 'ignored' && snap().selected === null)
    check('clicking a piece with no legal moves (a1 rook) does not select it', s.clickSquare('a1') === 'ignored')
    check('clicking own pawn selects it; targets e3 and e4 (no captures)', s.clickSquare('e2') === 'selected' && snap().selected === 'e2' && JSON.stringify(snap().targets.map((t) => t.square).sort()) === '["e3","e4"]' && snap().targets.every((t) => !t.capture && !t.promotion))
    check('clicking the selected square again deselects', s.clickSquare('e2') === 'deselected' && snap().selected === null)
    s.clickSquare('e2')
    check('clicking an illegal destination deselects and makes no move', s.clickSquare('e5') === 'deselected' && snap().chess.history.length === 0 && snap().selected === null)
    s.clickSquare('e2')
    check('clicking another own piece switches the selection', s.clickSquare('g1') === 'selected' && snap().selected === 'g1' && snap().targets.length === 2)
    check('clicking a legal destination makes the move through chess.js', s.clickSquare('f3') === 'moved' && snap().chess.fen.includes('5N2') && snap().chess.turn === 'b' && snap().selected === null && snap().targets.length === 0)
    check('Black may now select; White pieces may not be selected', s.clickSquare('g1') === 'ignored' && s.clickSquare('d7') === 'selected')
    s.clearSelection()

    // capture flag
    const cap = new GameSession()
    cap.chess.tryMove({ from: 'e2', to: 'e4' }); cap.chess.tryMove({ from: 'd7', to: 'd5' })
    cap.clickSquare('e4')
    const t = cap.getSnapshot().targets
    check('capture destinations are flagged: exd5 capture, e5 quiet', t.find((x) => x.square === 'd5')?.capture === true && t.find((x) => x.square === 'e5')?.capture === false, JSON.stringify(t))

    // locking & game over
    const lock = new GameSession()
    lock.setInputLocked(true)
    check('input is ignored while a move animation is running', lock.clickSquare('e2') === 'ignored')
    lock.setInputLocked(false)
    check('input resumes when unlocked', lock.clickSquare('e2') === 'selected')
    const over = new GameSession()
    for (const m of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) over.chess.tryMove({ from: m[0], to: m[1] })
    check('no selection possible after checkmate', over.clickSquare('a2') === 'ignored' && over.getSnapshot().chess.result.over)

    // promotion flow
    const pr = new GameSession()
    pr.chess.load('8/P6k/8/8/8/8/8/K7 w - - 0 1')
    pr.clickSquare('a7')
    check('promotion target is flagged', pr.getSnapshot().targets.find((x) => x.square === 'a8')?.promotion === true)
    check('clicking the promotion square asks for a piece instead of moving', pr.clickSquare('a8') === 'needs-promotion' && pr.getSnapshot().pendingPromotion?.to === 'a8' && pr.getSnapshot().chess.history.length === 0)
    check('board clicks are ignored while the promotion choice is pending', pr.clickSquare('a1') === 'ignored')
    pr.cancelPromotion()
    check('cancelling keeps the game unchanged', pr.getSnapshot().pendingPromotion === null && pr.getSnapshot().chess.history.length === 0)
    check('after cancelling, the pawn is still selected and a8 asks again', pr.getSnapshot().selected === 'a7' && pr.clickSquare('a8') === 'needs-promotion')
    check('choosing a piece plays the promotion through chess.js', pr.choosePromotion('q') && pr.getSnapshot().chess.history[0].promotion === 'q' && pr.getSnapshot().pendingPromotion === null)
    check('undo restores the pawn', pr.undo() && pr.chess.pieceAt('a7')?.type === 'p')

    // undo / restart / modes
    const g = new GameSession()
    g.chess.tryMove({ from: 'e2', to: 'e4' })
    g.clickSquare('e7')
    check('undo and restart clear any selection', g.undo() && g.getSnapshot().selected === null && g.getSnapshot().chess.history.length === 0)
    g.chess.tryMove({ from: 'd2', to: 'd4' })
    g.restart()
    check('restart returns to the initial position', g.getSnapshot().chess.fen === START_FEN)
    check('new game vs computer is refused when no engine is available; local works', g.newGame('vs-computer') === false && g.newGame('local') === true)

    // Player vs computer extension point (no engine yet)
    const ai = new GameSession()
    let asked = 0
    ai.setProvider('b', { requestMove: async () => { asked++; return { from: 'e7', to: 'e5' } } })
    ai.clickSquare('e2'); ai.clickSquare('e4')
    await new Promise((r) => setTimeout(r, 30))
    check('MoveProvider extension: a provider for Black answers after White moves (move still validated by chess.js)', asked === 1 && ai.getSnapshot().chess.history.length === 2 && ai.getSnapshot().chess.history[1].san === 'e5')
    const ai2 = new GameSession()
    ai2.setProvider('w', { requestMove: () => new Promise(() => {}) })
    check('MoveProvider extension: a human cannot move a colour controlled by a provider', ai2.clickSquare('e2') === 'ignored' && ai2.getSnapshot().selected === null)
  }
}
