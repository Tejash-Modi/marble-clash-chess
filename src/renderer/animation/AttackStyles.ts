import { easeInCubic, easeInOutQuad, easeInOutSine, easeInQuad, easeOutCubic, easeOutQuad } from '../../animation/AnimationEasing'
import type { Easing } from '../../animation/AnimationEasing'
import type { PieceType } from '../pieces/PieceTypes'
import type { Pose } from './CharacterAnimator'

/**
 * How each kind of character attacks. A style is pure data: durations, easing
 * and keyframe poses over the existing part names. `CaptureSequence` turns it
 * into a timeline, so adding or tuning a character is editing a table.
 *
 * Phases:  approach (walk to striking distance) -> anticipation (wind up) ->
 *          strike (the blow; the impact lands at `impactAt` of it) -> recover.
 *
 * Silhouette first: at 14px a cell is several centimetres of model, so every
 * pose is a LARGE body motion (lean, big arm swings, lunges), never a detail.
 * Note on axes: forward is -Z, a positive `rx` swings a hanging arm forward
 * and up, and `lean` > 0 pitches the whole body forward about the feet.
 */
export interface AttackStyle {
  readonly name: string
  readonly approach: {
    readonly duration: number
    readonly ease: Easing
    /** Distance (m) from the defender at which the attacker stops. */
    readonly reach: number
    /** Footfall bounce: `steps` bounces of height `amp`. */
    readonly bob: { readonly steps: number; readonly amp: number }
    /** Legs that swing while moving (a gallop), by part name. */
    readonly gait?: { readonly parts: readonly string[]; readonly amp: number; readonly steps: number }
  }
  readonly anticipation: { readonly duration: number; readonly ease: Easing; readonly pose: Pose }
  readonly strike: { readonly duration: number; readonly ease: Easing; readonly impactAt: number; readonly pose: Pose }
  readonly recover: { readonly duration: number; readonly ease: Easing }
}

export const ATTACK_STYLES: Readonly<Record<PieceType, AttackStyle>> = {
  // Direct, simple: step up, pull the sword arm back, one forward chop.
  pawn: {
    name: 'sword chop',
    approach: { duration: 0.5, ease: easeInOutQuad, reach: 0.85, bob: { steps: 3, amp: 0.06 } },
    anticipation: {
      duration: 0.38,
      ease: easeOutQuad,
      pose: { lean: -0.4, parts: { armR: { rx: -1.3 }, armL: { rx: 0.5 }, head: { rx: 0.2 } } },
    },
    strike: {
      duration: 0.2,
      ease: easeInCubic,
      impactAt: 0.75,
      pose: { lean: 0.42, lunge: 0.28, parts: { armR: { rx: 1.7 }, armL: { rx: 0.6 }, head: { rx: -0.1 } } },
    },
    recover: { duration: 0.35, ease: easeInOutQuad },
  },

  // Aggressive charge: accelerating gallop, rears up, then drives the lance forward.
  knight: {
    name: 'lance charge',
    approach: {
      duration: 0.42,
      ease: easeInCubic,
      reach: 0.9,
      bob: { steps: 4, amp: 0.1 },
      gait: { parts: ['legFL', 'legBR', 'legFR', 'legBL'], amp: 0.7, steps: 3 },
    },
    anticipation: {
      duration: 0.3,
      ease: easeOutQuad,
      pose: { lean: -0.4, parts: { legFL: { rx: 1.1 }, legFR: { rx: 1.1 }, armR: { rx: 0.9 } } },
    },
    strike: {
      duration: 0.16,
      ease: easeInCubic,
      impactAt: 0.8,
      pose: { lean: 0.35, lunge: 0.45, parts: { legFL: { rx: 0.2 }, legFR: { rx: 0.2 }, armR: { rx: 1.1 } } },
    },
    recover: { duration: 0.45, ease: easeInOutQuad },
  },

  // Controlled and deliberate: slow approach, staff raised high, a measured sweep.
  bishop: {
    name: 'staff sweep',
    approach: { duration: 0.8, ease: easeInOutSine, reach: 0.9, bob: { steps: 2, amp: 0.03 } },
    anticipation: {
      duration: 0.55,
      ease: easeInOutSine,
      pose: { lean: -0.15, parts: { armL: { rx: -0.8 }, armR: { rz: 0.5 }, head: { rx: -0.25 } } },
    },
    strike: {
      duration: 0.3,
      ease: easeInOutQuad,
      impactAt: 0.7,
      pose: { lean: 0.22, lunge: 0.15, parts: { armL: { rx: 1.5 }, armR: { rz: 0.2 }, head: { rx: 0.2 } } },
    },
    recover: { duration: 0.5, ease: easeInOutSine },
  },

  // Heavy: slow stomping approach, hammer raised overhead, crushing slam.
  rook: {
    name: 'hammer slam',
    approach: { duration: 0.85, ease: easeInOutQuad, reach: 0.9, bob: { steps: 3, amp: 0.08 } },
    anticipation: {
      duration: 0.6,
      ease: easeInOutQuad,
      pose: { lean: -0.32, parts: { armR: { rx: 2.5 }, armL: { rx: -0.3 }, torso: { py: 0.03 } } },
    },
    strike: {
      duration: 0.2,
      ease: easeInCubic,
      impactAt: 0.8,
      pose: { lean: 0.5, lunge: 0.2, parts: { armR: { rx: 0.5 }, torso: { py: -0.05 } } },
    },
    recover: { duration: 0.6, ease: easeInOutQuad },
  },

  // Elegant and quick: fast glide, a coiling twist, a spinning thrust.
  queen: {
    name: 'spinning staff thrust',
    approach: { duration: 0.35, ease: easeOutCubic, reach: 0.9, bob: { steps: 2, amp: 0.02 } },
    anticipation: {
      duration: 0.2,
      ease: easeOutQuad,
      pose: { twist: -0.7, lean: -0.1, parts: { armL: { rx: -0.6 }, cape: { rx: 0.3 } } },
    },
    strike: {
      duration: 0.15,
      ease: easeInQuad,
      impactAt: 0.7,
      pose: { twist: 0.9, lean: 0.25, lunge: 0.22, parts: { armL: { rx: 1.3 }, cape: { rx: -0.2 } } },
    },
    recover: { duration: 0.3, ease: easeInOutQuad },
  },

  // Slow and forceful: sword raised high, a long wind-up, one decisive downward blow.
  king: {
    name: 'decisive greatsword blow',
    approach: { duration: 0.9, ease: easeInOutQuad, reach: 0.9, bob: { steps: 3, amp: 0.05 } },
    anticipation: {
      duration: 0.6,
      ease: easeInOutQuad,
      pose: { lean: -0.22, parts: { armR: { rx: 2.4 }, armL: { rx: 0.2 }, cape: { rx: -0.25 } } },
    },
    strike: {
      duration: 0.24,
      ease: easeInCubic,
      impactAt: 0.8,
      pose: { lean: 0.5, lunge: 0.4, parts: { armR: { rx: 0.4 }, cape: { rx: 0.3 } } },
    },
    recover: { duration: 0.6, ease: easeInOutQuad },
  },
}
