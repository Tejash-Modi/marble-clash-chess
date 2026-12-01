import { easeInCubic, easeInOutQuad, easeInQuad, easeOutBounce, easeOutQuad } from '../../animation/AnimationEasing'
import type { Easing } from '../../animation/AnimationEasing'
import type { PieceType } from '../pieces/PieceTypes'
import type { Pose } from './CharacterAnimator'

/**
 * How each kind of character is defeated. Chosen by the DEFENDER's type.
 *
 * The defender first reacts to the blow (`react`: knocked back along the
 * battle axis and turned to face the attacker), then plays its `stages` in
 * order (each blends from the previous pose to its own), then shrinks away
 * before the model is removed. The defender is turned to face the attacker, so
 * "fall backwards" (`lean` < 0) always means falling away from the blow.
 *
 * Bodies are pivoted about their feet, so a fallen body would lie half inside
 * the board; `lift` raises it so it rests ON the surface.
 */
export interface DefeatStage {
  readonly duration: number
  readonly ease: Easing
  readonly pose: Pose
}

export interface DefeatStyle {
  readonly name: string
  /** Distance (m) the defender is knocked back along the attack axis. */
  readonly knock: number
  readonly react: { readonly duration: number; readonly pose: Pose }
  readonly stages: readonly DefeatStage[]
  /** Seconds to shrink to nothing before removal. */
  readonly shrink: number
}

const REACT: Pose = { lean: -0.3, parts: { head: { rx: 0.35 }, armR: { rx: 0.6 }, armL: { rx: 0.6 } } }

export const DEFEAT_STYLES: Readonly<Record<PieceType, DefeatStyle>> = {
  // Simple: knocked flat on its back with a bounce.
  pawn: {
    name: 'fall flat',
    knock: 0.3,
    react: { duration: 0.22, pose: REACT },
    stages: [{ duration: 0.6, ease: easeOutBounce, pose: { lean: -1.5, lift: 0.2, parts: { armR: { rx: 1.2 }, armL: { rx: 1.2 } } } }],
    shrink: 0.25,
  },

  // The horse rears, flailing, then topples onto its side.
  knight: {
    name: 'rear and topple',
    knock: 0.25,
    react: { duration: 0.22, pose: { lean: -0.2 } },
    stages: [
      { duration: 0.35, ease: easeOutQuad, pose: { lean: -0.55, parts: { legFL: { rx: 1.2 }, legFR: { rx: 1.2 }, legBL: { rx: -0.3 }, legBR: { rx: -0.3 } } } },
      { duration: 0.6, ease: easeInCubic, pose: { lean: -0.2, side: 1.5, lift: 0.32, parts: { legFL: { rx: 0.5 }, legFR: { rx: 0.5 }, legBL: { rx: 0.4 }, legBR: { rx: 0.4 } } } },
    ],
    shrink: 0.25,
  },

  // Sinks to its knees, then slumps forward, still holding its staff.
  bishop: {
    name: 'kneel and slump',
    knock: 0.22,
    react: { duration: 0.22, pose: { lean: -0.3, parts: { head: { rx: 0.4 } } } },
    stages: [
      { duration: 0.5, ease: easeInOutQuad, pose: { lean: 0.35, squash: [1, 0.75, 1] } },
      { duration: 0.5, ease: easeInQuad, pose: { lean: 1.45, squash: [1, 0.9, 1], lift: 0.2, parts: { armR: { rz: 0.8 } } } },
    ],
    shrink: 0.25,
  },

  // A tower coming down: wobbles, then crumbles into a low heap.
  rook: {
    name: 'crumble',
    knock: 0.24,
    react: { duration: 0.22, pose: { lean: -0.24, side: 0.16 } },
    stages: [
      { duration: 0.25, ease: easeInOutQuad, pose: { lean: -0.2, side: -0.14 } },
      { duration: 0.55, ease: easeInQuad, pose: { squash: [1.25, 0.14, 1.25] } },
    ],
    shrink: 0.25,
  },

  // Spins gracefully as she falls to her side.
  queen: {
    name: 'twirl and fall',
    knock: 0.3,
    react: { duration: 0.22, pose: { lean: -0.25, parts: { cape: { rx: 0.4 } } } },
    stages: [{ duration: 0.8, ease: easeInQuad, pose: { twist: 7.5, side: 1.4, lift: 0.25, parts: { cape: { rx: 0.8 } } } }],
    shrink: 0.25,
  },

  // Staggers back, sinks to a knee, then topples slowly: the longest, most dramatic fall.
  king: {
    name: 'stagger, kneel, topple',
    knock: 0.2,
    react: { duration: 0.25, pose: { lean: -0.3 } },
    stages: [
      { duration: 0.45, ease: easeOutQuad, pose: { lean: -0.3, lunge: 0.35, parts: { armR: { rx: 0.8 } } } },
      { duration: 0.35, ease: easeInOutQuad, pose: { lean: -0.1, lunge: 0.35, squash: [1, 0.82, 1] } },
      { duration: 0.6, ease: easeInCubic, pose: { lean: -1.5, lunge: 0.35, lift: 0.2, parts: { armR: { rx: 0.6 } } } },
    ],
    shrink: 0.3,
  },
}
