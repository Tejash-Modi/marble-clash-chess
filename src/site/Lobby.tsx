import { useState } from 'react'
import { DIFFICULTIES } from '../engine/ai/AISettings'
import type { Difficulty } from '../engine/ai/AISettings'
import { ANIMATION_MODES } from '../game/AnimationPreference'
import type { AnimationMode } from '../game/AnimationPreference'
import { setupStore } from '../game/GameSetup'
import type { GameSetup } from '../game/GameSetup'
import { VISUAL_MODE_IDS } from '../game/modes/ModeConfig'
import type { VisualModeId } from '../game/modes/ModeConfig'
import { MODE_CONFIGS } from '../game/modes/VisualModeManager'
import { Icon } from './Icons'
import { asset, navigate } from './router'

/** One radio choice. The native input stays in the DOM (visually hidden), so keyboard and screen readers work as for any radio group. */
function Choice({ name, value, checked, onChange, title, hint }: { name: string; value: string; checked: boolean; onChange: () => void; title: string; hint?: string }) {
  return (
    <label className="choice">
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} />
      <span className="choice__title">{title}</span>
      {hint && <span className="choice__hint">{hint}</span>}
    </label>
  )
}

const COLOR_LABEL = { w: 'White', b: 'Black', random: 'Random' } as const

/**
 * The game lobby: everything chosen before a game starts. It only collects
 * choices (and remembers them); the game screen applies them to the session.
 * No renderer is created here.
 */
export function Lobby() {
  const [setup, setSetup] = useState<GameSetup>(() => setupStore.load())
  const patch = (p: Partial<GameSetup>): void => setSetup((s) => ({ ...s, ...p }))
  const vsComputer = setup.opponent === 'computer'
  const difficulty = DIFFICULTIES.find((d) => d.level === setup.difficulty)
  const animation = ANIMATION_MODES.find((m) => m.mode === setup.animation)

  const start = (): void => {
    setupStore.begin(setup)
    navigate('play')
  }

  return (
    <div className="lobby">
      <header className="site-nav">
        <div className="wrap site-nav__inner">
          <a
            className="site-brand"
            href="#/"
            onClick={(e) => {
              e.preventDefault()
              navigate('home')
            }}
          >
            <Icon name="crown" />
            MARBLE CLASH CHESS
          </a>
          <nav className="site-nav__links" style={{ display: 'flex', position: 'static', padding: 0, background: 'none', border: 0 }} aria-label="Lobby">
            <button type="button" className="link" onClick={() => navigate('home')}>
              Back to the realm
            </button>
          </nav>
        </div>
      </header>
      <main className="wrap lobby__main">
        <div className="lobby__head">
          <p className="eyebrow">Game lobby</p>
          <h1>Prepare the board</h1>
          <p>Choose how you want to play. You can switch the presentation again during the game.</p>
        </div>
        <div className="lobby__grid">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              start()
            }}
            aria-label="Game setup"
          >
            <fieldset>
              <legend>Experience</legend>
              <div className="choices">
                {VISUAL_MODE_IDS.map((id: VisualModeId) => (
                  <label key={id} className="choice choice--visual">
                    <input type="radio" name="visual" value={id} checked={setup.visual === id} onChange={() => patch({ visual: id })} />
                    <img src={asset(`site/${id}.jpg`)} alt="" width={600} height={338} loading="lazy" />
                    <span className="choice__text">
                      <span className="choice__title">{MODE_CONFIGS[id].label}</span>
                      <span className="choice__hint">{MODE_CONFIGS[id].tagline}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend>Opponent</legend>
              <div className="choices">
                <Choice name="opponent" value="computer" checked={vsComputer} onChange={() => patch({ opponent: 'computer' })} title="Play the computer" hint="Stockfish, in your browser" />
                <Choice name="opponent" value="local" checked={!vsComputer} onChange={() => patch({ opponent: 'local' })} title="Two players" hint="Share this screen" />
              </div>
            </fieldset>

            {vsComputer && (
              <>
                <fieldset>
                  <legend>Your colour</legend>
                  <div className="choices">
                    {(['w', 'b', 'random'] as const).map((c) => (
                      <Choice key={c} name="color" value={c} checked={setup.color === c} onChange={() => patch({ color: c })} title={COLOR_LABEL[c]} hint={c === 'w' ? 'You move first' : c === 'b' ? 'The computer opens' : 'Decided at the start'} />
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend>Difficulty</legend>
                  <div className="choices">
                    {DIFFICULTIES.map((d) => (
                      <Choice key={d.level} name="difficulty" value={d.level} checked={setup.difficulty === d.level} onChange={() => patch({ difficulty: d.level as Difficulty })} title={d.label} hint={d.hint} />
                    ))}
                  </div>
                </fieldset>
              </>
            )}

            <fieldset>
              <legend>Battle animation</legend>
              <div className="choices">
                {ANIMATION_MODES.map((m) => (
                  <Choice key={m.mode} name="animation" value={m.mode} checked={setup.animation === m.mode} onChange={() => patch({ animation: m.mode as AnimationMode })} title={m.label} hint={m.hint} />
                ))}
              </div>
            </fieldset>

            <button type="submit" className="btn btn--solid lobby__start-mobile" style={{ display: 'none' }}>
              Start game
            </button>
          </form>

          <aside className="lobby__summary" aria-label="Your game">
            <h2>Your game</h2>
            <dl>
              <div>
                <dt>Experience</dt>
                <dd>{MODE_CONFIGS[setup.visual].label}</dd>
              </div>
              <div>
                <dt>Opponent</dt>
                <dd>{vsComputer ? 'Computer' : 'Two players'}</dd>
              </div>
              {vsComputer && (
                <>
                  <div>
                    <dt>You play</dt>
                    <dd>{COLOR_LABEL[setup.color]}</dd>
                  </div>
                  <div>
                    <dt>Difficulty</dt>
                    <dd>{difficulty?.label}</dd>
                  </div>
                </>
              )}
              <div>
                <dt>Battles</dt>
                <dd>{animation?.label}</dd>
              </div>
            </dl>
            <button type="button" className="btn btn--solid" onClick={start}>
              Start game
            </button>
            <p className="lobby__back">
              <a
                href="#/"
                onClick={(e) => {
                  e.preventDefault()
                  navigate('home')
                }}
              >
                Back to the realm
              </a>
            </p>
          </aside>
        </div>
      </main>
    </div>
  )
}
