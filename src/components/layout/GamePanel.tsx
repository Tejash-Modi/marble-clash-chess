import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent } from 'react'
import { COLOR_NAME, describeMove, describeResult, explainResult, startingMoveNumber, toMovePairs } from '../../engine/chess/ChessNotation'
import { PROMOTION_PIECES } from '../../engine/chess/ChessTypes'
import type { Color, PromotionPiece } from '../../engine/chess/ChessTypes'
import { DIFFICULTIES } from '../../engine/ai/AISettings'
import type { Difficulty } from '../../engine/ai/AISettings'
import { GAME_MODES } from '../../engine/MoveProvider'
import { ANIMATION_MODES } from '../../game/AnimationPreference'
import type { GameMode } from '../../engine/MoveProvider'
import type { GameSession } from '../../game/GameSession'

const PROMOTION_LABEL: Record<PromotionPiece, string> = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }

type BannerKind = 'turn' | 'check' | 'mate' | 'draw'

/**
 * Game controls and status, outside the 3D viewport. It re-renders only
 * when the game changes (useSyncExternalStore on the session), never per frame
 * and never on pointer movement. It holds no chess logic: every label is read
 * from chess.js via the session.
 */
export const GamePanel = memo(function GamePanel({ session }: { session: GameSession }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const { chess, pendingPromotion } = snap
  const [mode, setMode] = useState<GameMode>('local')
  const [humanColor, setHumanColor] = useState<Color>('w')
  // Follow the session when a game is started elsewhere (the lobby) or changed (error recovery).
  useEffect(() => {
    setMode(snap.mode)
  }, [snap.mode])
  useEffect(() => {
    if (snap.computerColor) setHumanColor(snap.computerColor === 'w' ? 'b' : 'w')
  }, [snap.computerColor])
  const moveListRef = useRef<HTMLOListElement>(null)
  const firstPromotionButton = useRef<HTMLButtonElement>(null)

  const rows = toMovePairs(chess.history, startingMoveNumber(chess.history))
  const result = chess.result
  const over = result.over
  const last = chess.history[chess.history.length - 1]

  useEffect(() => {
    const list = moveListRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [chess.history.length])

  // The promotion chooser takes keyboard focus so it can be used without the mouse.
  useEffect(() => {
    if (pendingPromotion) firstPromotionButton.current?.focus()
  }, [pendingPromotion])

  // Escape skips a running battle (the button is the visible, focusable route; this is the shortcut).
  const battleActive = snap.battleActive
  useEffect(() => {
    if (!battleActive) return
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === 'Escape') session.skipAnimation()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [battleActive, session])

  let kind: BannerKind = 'turn'
  let headline = `${COLOR_NAME[chess.turn]} to move`
  let detail = ''
  if (result.over) {
    kind = result.outcome === 'checkmate' ? 'mate' : 'draw'
    headline = describeResult(result)
    detail = explainResult(result)
  } else if (chess.inCheck) {
    kind = 'check'
    headline = `${COLOR_NAME[chess.turn]} is in check`
    detail = `${COLOR_NAME[chess.turn]} must save the king.`
  }
  // Against the computer, say whose move it is in player terms.
  const computerColor = snap.computerColor
  const vsComputer = computerColor !== null
  const computerTurn = vsComputer && !over && chess.turn === computerColor
  if (vsComputer && !over) {
    const side = COLOR_NAME[chess.turn]
    if (snap.aiStatus === 'error') headline = 'Computer unavailable'
    else if (snap.aiStatus === 'initializing') headline = 'Starting the chess engine...'
    else if (computerTurn) headline = `Computer (${side}) is thinking...`
    else if (!chess.inCheck) headline = `Your move (${side})`
    if (chess.inCheck && snap.aiStatus !== 'error') detail = computerTurn ? 'The computer must save its king.' : 'You must save your king.'
  }
  const thinking = computerTurn && (snap.aiStatus === 'thinking' || snap.aiStatus === 'initializing')

  const onPromotionKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      session.cancelPromotion()
    }
  }

  return (
    <section className="panel game-panel" aria-label="Game">
      <h2 className="panel-title">GAME</h2>
      <div className="game-body">
        <div className={`game-banner banner-${kind} side-${over ? 'none' : chess.turn}${thinking ? ' is-thinking' : ''}`} data-kind={kind} aria-busy={thinking}>
          <span className="turn-dot" aria-hidden="true" />
          <div>
            <p className="game-status" role="status" aria-live="polite">
              {headline}
            </p>
            {detail && <p className="game-detail">{detail}</p>}
          </div>
        </div>
        {over && <p className="game-sub">Game over. Undo a move, Restart, or start a New game.</p>}
        {snap.aiStatus === 'error' && (
          <div className="ai-error" role="alert">
            <p className="game-sub">{snap.aiError}</p>
            <div className="game-newgame-row">
              <button type="button" onClick={() => session.retryComputer()}>
                Retry
              </button>
              <button type="button" onClick={() => session.playLocally()}>
                Play two-player instead
              </button>
            </div>
          </div>
        )}
        {battleActive ? (
          <div className="battle-status" role="status" aria-live="polite">
            <span className="game-sub">Battle in progress...</span>
            <button type="button" className="skip-battle" onClick={() => session.skipAnimation()} aria-keyshortcuts="Escape" title="Skip the battle animation (Esc)">
              Skip battle <kbd>Esc</kbd>
            </button>
          </div>
        ) : snap.inputLocked ? (
          <p className="game-sub">Moving...</p>
        ) : (
          !over && last && <p className="game-sub">Last move: {describeMove(last)}</p>
        )}

        {pendingPromotion && (
          <div className="promotion" role="group" aria-label="Choose promotion piece" onKeyDown={onPromotionKey}>
            <p className="game-sub">Your pawn reaches the last rank. Promote it to:</p>
            <div className="promotion-buttons">
              {PROMOTION_PIECES.map((p, i) => (
                <button key={p} type="button" ref={i === 0 ? firstPromotionButton : undefined} onClick={() => session.choosePromotion(p)}>
                  {PROMOTION_LABEL[p]}
                </button>
              ))}
              <button type="button" className="ghost" onClick={() => session.cancelPromotion()}>
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="game-buttons">
          <button type="button" onClick={() => session.undo()} disabled={!chess.canUndo}>
            Undo
          </button>
          <button type="button" onClick={() => session.restart()}>
            Restart
          </button>
        </div>

        <fieldset className="anim-pref">
          <legend className="control-label">Animation</legend>
          <div className="anim-pref-options">
            {ANIMATION_MODES.map((m) => (
              <label key={m.mode} title={m.hint} className={snap.animationMode === m.mode ? 'is-on' : undefined}>
                <input
                  type="radio"
                  name="animation-mode"
                  value={m.mode}
                  checked={snap.animationMode === m.mode}
                  onChange={() => session.setAnimationMode(m.mode)}
                />
                <span>{m.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="game-newgame">
          <label htmlFor="game-mode" className="control-label">
            <span>New game</span>
          </label>
          <div className="game-newgame-row">
            <select id="game-mode" value={mode} onChange={(e) => setMode(e.target.value as GameMode)}>
              {GAME_MODES.map((m) => (
                <option key={m.mode} value={m.mode} disabled={!m.available}>
                  {m.label}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => session.newGame(mode, { humanColor })}>
              Start
            </button>
          </div>
          {mode === 'vs-computer' && (
            <div className="ai-setup">
              <fieldset className="anim-pref">
                <legend className="control-label">Play as</legend>
                <div className="anim-pref-options">
                  {(['w', 'b'] as const).map((c) => (
                    <label key={c} className={humanColor === c ? 'is-on' : undefined}>
                      <input type="radio" name="human-color" value={c} checked={humanColor === c} onChange={() => setHumanColor(c)} />
                      <span>{COLOR_NAME[c]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label htmlFor="ai-difficulty" className="control-label">
                <span>Difficulty</span>
              </label>
              <select id="ai-difficulty" value={snap.difficulty} onChange={(e) => session.setDifficulty(e.target.value as Difficulty)} title={DIFFICULTIES.find((d) => d.level === snap.difficulty)?.hint}>
                {DIFFICULTIES.map((d) => (
                  <option key={d.level} value={d.level}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <h3 className="game-subtitle">MOVES</h3>
        <ol className="move-list" ref={moveListRef} aria-label="Move history">
          {rows.length === 0 && <li className="move-empty">No moves yet</li>}
          {rows.map((row, i) => {
            const isLastRow = i === rows.length - 1
            const lastIsBlack = row.black !== undefined
            return (
              <li key={row.number} className={isLastRow ? 'is-last' : undefined} aria-current={isLastRow ? 'step' : undefined}>
                <span className="move-no">{row.number}.</span>
                <span className={`move-san${isLastRow && !lastIsBlack ? ' is-current' : ''}`}>{row.white ?? '...'}</span>
                <span className={`move-san${isLastRow && lastIsBlack ? ' is-current' : ''}`}>{row.black ?? ''}</span>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
})
