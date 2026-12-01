import { useEffect, useState } from 'react'
import { setupStore } from '../game/GameSetup'
import type { VisualModeId } from '../game/modes/ModeConfig'
import { Icon, Ornament } from './Icons'
import { asset, navigate } from './router'

const NAV: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'experiences', label: 'Experiences' },
  { id: 'battles', label: 'Battles' },
  { id: 'realm', label: 'The Realm' },
  { id: 'features', label: 'Features' },
]

function scrollToSection(id: string): void {
  const el = document.getElementById(id)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  el.focus({ preventScroll: true })
}

/** Remembers which presentation the visitor picked, then opens the lobby. */
function choose(visual: VisualModeId): void {
  setupStore.save({ ...setupStore.load(), visual })
  navigate('lobby')
}

function Brand() {
  return (
    <a
      className="site-brand"
      href="#/"
      onClick={(e) => {
        e.preventDefault()
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }}
      aria-label="Marble Clash Chess, back to top"
    >
      <Icon name="crown" />
      MARBLE CLASH CHESS
    </a>
  )
}

function Nav() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  return (
    <header className="site-nav">
      <div className="wrap site-nav__inner">
        <Brand />
        <button type="button" className="site-nav__toggle" aria-expanded={open} aria-controls="site-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
          <Icon name={open ? 'close' : 'menu'} />
        </button>
        <nav id="site-menu" className={open ? 'site-nav__links is-open' : 'site-nav__links'} aria-label="Main">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              className="link"
              onClick={() => {
                setOpen(false)
                scrollToSection(n.id)
              }}
            >
              {n.label}
            </button>
          ))}
          <button type="button" className="btn btn--solid site-nav__play" onClick={() => navigate('lobby')}>
            Play
          </button>
        </nav>
      </div>
    </header>
  )
}

const FEATURES: ReadonlyArray<{ icon: Parameters<typeof Icon>[0]['name']; title: string; text: string }> = [
  { icon: 'tower', title: 'Play against the computer', text: 'Stockfish runs in your browser at five difficulty levels, from Beginner to Expert.' },
  { icon: 'players', title: 'Local two-player', text: 'Share one screen and play a friend, White against Black.' },
  { icon: 'crown', title: 'Two visual experiences', text: 'Classic royal hall or the cinematic Premium chamber, chosen before every game.' },
  { icon: 'swords', title: 'Character battles', text: 'Every capture is a duel between medieval characters, each with their own attack and defeat.' },
  { icon: 'shield', title: 'True chess rules', text: 'Castling, en passant, promotion, check, checkmate and every draw rule, all enforced.' },
  { icon: 'undo', title: 'Undo and restart', text: 'Take back a move, or against the computer a full turn, and start over at any time.' },
  { icon: 'dial', title: 'Adjustable animation', text: 'Full battles, a quick Reduced version, or Off for instant captures. Skip any battle with Escape.' },
  { icon: 'board', title: 'A board worth looking at', text: 'Black and ivory marble veined with gold, in an ornate frame with crown medallions and lions.' },
]

export function Landing() {
  return (
    <div className="site">
      <a className="skip-link" href="#main-content" onClick={(e) => { e.preventDefault(); scrollToSection('main-content') }}>
        Skip to content
      </a>
      <Nav />
      <main id="main-content" tabIndex={-1}>
        <section className="hero" aria-labelledby="hero-title">
          <img className="hero__image" src={asset('site/hero.jpg')} alt="The Marble Clash Chess board in the royal chamber: black and ivory marble, gold frame and medieval characters" width={1600} height={900} fetchPriority="high" />
          <div className="wrap">
            <div className="hero__copy">
              <p className="eyebrow">Marble Clash Chess</p>
              <h1 id="hero-title">
                The game of kings.<span>Reimagined.</span>
              </h1>
              <p className="hero__lead">Enter a world where every move matters and every capture becomes a battle.</p>
              <div className="hero__cta">
                <button type="button" className="btn btn--solid" onClick={() => navigate('lobby')}>
                  Play chess
                </button>
                <button type="button" className="btn" onClick={() => scrollToSection('realm')}>
                  Explore the realm
                </button>
              </div>
            </div>
          </div>
        </section>

        <section id="experiences" className="section" tabIndex={-1} aria-labelledby="experiences-title">
          <div className="wrap">
            <div className="section__head">
              <p className="eyebrow">Two ways to play</p>
              <h2 id="experiences-title">Choose your experience</h2>
              <Ornament left />
              <p>The same chess and the same battles, presented the way you prefer.</p>
            </div>
            <div className="experiences">
              <article className="experience" aria-labelledby="classic-title">
                <img className="experience__image" src={asset('site/classic.jpg')} alt="Classic Chess: the board in the castle hall" width={1200} height={750} loading="lazy" />
                <div className="experience__body">
                  <h3 id="classic-title">Classic chess</h3>
                  <p className="experience__sub">The timeless game. A royal battlefield.</p>
                  <p>Play traditional chess on our royal marble board. Strategize, outplay your opponent and witness captures unfold as cinematic battles.</p>
                  <ul>
                    <li>Royal marble-and-gold board</li>
                    <li>Medieval characters</li>
                    <li>Traditional chess rules</li>
                    <li>Battle captures</li>
                    <li>Play against AI</li>
                    <li>Local two-player</li>
                  </ul>
                  <button type="button" className="btn btn--solid" onClick={() => choose('classic')}>
                    Play Classic
                  </button>
                </div>
              </article>
              <article className="experience" aria-labelledby="premium-title">
                <img className="experience__image" src={asset('site/premium.jpg')} alt="Premium Chess: the board in the cinematic royal chamber" width={1200} height={750} loading="lazy" />
                <div className="experience__body">
                  <h3 id="premium-title">Premium chess</h3>
                  <p className="experience__sub">Step into a world of cinematic chess.</p>
                  <p>Experience chess in its most immersive form, with enhanced environments, cinematic presentation, premium visuals and dramatic battle sequences.</p>
                  <ul>
                    <li>Premium visual environment</li>
                    <li>Enhanced board presentation</li>
                    <li>Cinematic camera</li>
                    <li>Enhanced character presentation</li>
                    <li>Premium battle experience</li>
                    <li>Atmospheric lighting</li>
                    <li>Immersive gameplay</li>
                  </ul>
                  <button type="button" className="btn btn--solid" onClick={() => choose('premium')}>
                    Enter Premium
                  </button>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section id="battles" className="section" tabIndex={-1} aria-labelledby="battles-title">
          <div className="wrap split">
            <div>
              <p className="eyebrow">Marble Clash Chess</p>
              <h2 id="battles-title">A capture is never just a move</h2>
              <Ornament left />
              <p>When a piece takes another, the two characters fight. The camera sweeps in, the attacker strikes, the defender falls and the board settles. It is the same legal capture, told as a battle.</p>
              <ul className="ruled">
                <li>
                  <strong>Attacks</strong> Pawn, knight, bishop, rook, queen and king each fight in their own way.
                </li>
                <li>
                  <strong>Defeats</strong> Every piece falls differently: knocked back, crumpled, spun or shattered.
                </li>
                <li>
                  <strong>Camera</strong> A cinematic camera frames the duel, then returns exactly where you were.
                </li>
                <li>
                  <strong>Impact</strong> A flash marks the blow. Premium adds spotlighting and a burst of light.
                </li>
                <li>
                  <strong>Your choice</strong> Full, Reduced or Off, and skip any battle with a key press.
                </li>
              </ul>
            </div>
            <div className="split__media">
              <img src={asset('site/battle.jpg')} alt="A white pawn stands over a defeated black pawn mid-battle" width={1200} height={750} loading="lazy" />
            </div>
          </div>
        </section>

        <section id="realm" className="section" tabIndex={-1} aria-labelledby="realm-title">
          <div className="wrap">
            <div className="section__head">
              <p className="eyebrow">The realm</p>
              <h2 id="realm-title">The chess world</h2>
              <Ornament left />
              <p>Every surface is lit and shaded in real time: veined marble, polished gold, torchlight and shadow. These are captures from the game itself.</p>
            </div>
            <div className="world">
              <figure>
                <img src={asset('site/world-board.jpg')} alt="The full royal marble-and-gold board with all pieces" width={1600} height={900} loading="lazy" />
                <figcaption>The royal board</figcaption>
              </figure>
              <figure>
                <img src={asset('site/world-gold.jpg')} alt="Gold filigree, a spire and a lion sculpture on the board frame" width={1200} height={900} loading="lazy" />
                <figcaption>Gold ornamentation</figcaption>
              </figure>
              <figure>
                <img src={asset('site/world-chars.jpg')} alt="The white medieval characters lined up on the board" width={1200} height={900} loading="lazy" />
                <figcaption>Medieval characters</figcaption>
              </figure>
              <figure>
                <img src={asset('site/world-marble.jpg')} alt="Close view of black and ivory marble squares with gold veining" width={1200} height={900} loading="lazy" />
                <figcaption>Marble and light</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section id="features" className="section" tabIndex={-1} aria-labelledby="features-title">
          <div className="wrap">
            <div className="section__head">
              <p className="eyebrow">Everything you need</p>
              <h2 id="features-title">Built for the game</h2>
              <Ornament left />
            </div>
            <ul className="features">
              {FEATURES.map((f) => (
                <li key={f.title}>
                  <Icon name={f.icon} />
                  <div>
                    <h3>{f.title}</h3>
                    <p>{f.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="section final" aria-labelledby="final-title">
          <div className="wrap">
            <Ornament />
            <h2 id="final-title">Your next move awaits.</h2>
            <div className="hero__cta">
              <button type="button" className="btn btn--solid" onClick={() => choose('classic')}>
                Play Classic
              </button>
              <button type="button" className="btn" onClick={() => choose('premium')}>
                Enter Premium
              </button>
            </div>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div className="wrap">Marble Clash Chess. Rules by chess.js, engine by Stockfish.</div>
      </footer>
    </div>
  )
}
