import { easeInCubic, easeInOutQuad, easeInOutSine, easeInQuad, easeOutBounce, easeOutCubic, easeOutQuad } from '../../animation/AnimationEasing'
import type { Easing } from '../../animation/AnimationEasing'
import type { PieceType } from '../pieces/PieceTypes'
import { ATTACK_STYLES } from './AttackStyles'
import type { AttackStyle } from './AttackStyles'
import type { Pose } from './CharacterAnimator'
import { DEFEAT_STYLES } from './DefeatStyles'
import type { DefeatStyle } from './DefeatStyles'

/**
 * Battle variants. Every capture is one scene: an ATTACK variant for the
 * attacker's type and a DEFEAT variant for the defender's type, picked together
 * so they share a mood:
 *
 *   serious      the dramatic, straight-faced fight (the default look)
 *   personality  the same fight with a different flavour (a heavier blow, a spin, a charge)
 *   funny        a short comic beat: a stumble, a wobbling rider, a hammer that is too heavy
 *
 * Like the original styles, a variant is pure data over the models' part names.
 * `variants[0]` of each list is always the original ("standard") style, so the
 * proven choreography is never lost.
 */
export type Tone = 'serious' | 'personality' | 'funny'

/** A held pose after the blow lands, before the attacker recovers (used for comic timing and victory poses). */
export interface FlourishStage {
  readonly duration: number
  readonly ease: Easing
  readonly pose: Pose
}

export interface AttackVariant extends AttackStyle {
  readonly id: string
  readonly tone: Tone
  /** Poses played after the strike (Full mode only). */
  readonly flourish?: readonly FlourishStage[]
}

export interface DefeatVariant extends DefeatStyle {
  readonly id: string
  readonly tone: Tone
  /** How the defender braces for the incoming blow (parts only: it never leaves its square before impact). */
  readonly brace?: Pose
}

const DEFAULT_BRACE: Pose = { lean: -0.12, parts: { head: { rx: 0.18 }, armR: { rx: 0.35 }, armL: { rx: 0.35 } } }

const std = (type: PieceType): AttackVariant => ({ ...ATTACK_STYLES[type], id: 'standard', tone: 'serious' })
const stdDefeat = (type: PieceType): DefeatVariant => ({ ...DEFEAT_STYLES[type], id: 'standard', tone: 'serious', brace: DEFAULT_BRACE })

// ---------------------------------------------------------------- attacks

export const ATTACK_VARIANTS: Readonly<Record<PieceType, readonly AttackVariant[]>> = {
  pawn: [
    std('pawn'),
    // A heavier, slower overhead blow.
    {
      ...ATTACK_STYLES.pawn,
      id: 'heavy-strike',
      tone: 'personality',
      name: 'heavy overhead',
      anticipation: { duration: 0.55, ease: easeInOutQuad, pose: { lean: -0.55, parts: { armR: { rx: -1.9 }, armL: { rx: 0.7 }, head: { rx: 0.3 } } } },
      strike: { duration: 0.22, ease: easeInCubic, impactAt: 0.78, pose: { lean: 0.55, lunge: 0.32, parts: { armR: { rx: 1.9 }, armL: { rx: 0.9 }, head: { rx: -0.15 } } } },
    },
    // A brave charge: a quick run-up and a lunging stab.
    {
      ...ATTACK_STYLES.pawn,
      id: 'brave-charge',
      tone: 'personality',
      name: 'brave charge',
      approach: { duration: 0.36, ease: easeInCubic, reach: 0.95, bob: { steps: 5, amp: 0.07 } },
      anticipation: { duration: 0.18, ease: easeOutQuad, pose: { lean: 0.1, parts: { armR: { rx: -0.9 }, armL: { rx: 0.4 } } } },
      strike: { duration: 0.16, ease: easeInCubic, impactAt: 0.7, pose: { lean: 0.55, lunge: 0.5, parts: { armR: { rx: 1.5 }, armL: { rx: 0.8 } } } },
    },
    // The blow lands, the pawn overbalances, flails, recovers and strikes a hero pose as if it were planned.
    {
      ...ATTACK_STYLES.pawn,
      id: 'hero-stumble',
      tone: 'funny',
      name: 'stumble and hero pose',
      flourish: [
        { duration: 0.22, ease: easeOutQuad, pose: { lean: 0.8, lunge: 0.14, parts: { armR: { rx: 2.3 }, armL: { rx: 2.1 }, head: { rx: -0.3 } } } },
        { duration: 0.28, ease: easeInOutQuad, pose: { lean: 0.15, side: 0.18, parts: { armR: { rx: 1.2 }, armL: { rx: -0.5 }, head: { rx: 0.2 } } } },
        { duration: 0.5, ease: easeOutCubic, pose: { lean: -0.18, parts: { armR: { rx: 2.9 }, armL: { rz: 0.9 }, head: { rx: -0.25 } } } },
      ],
    },
  ],

  knight: [
    std('knight'),
    // The horse rears high, then plunges the lance home.
    {
      ...ATTACK_STYLES.knight,
      id: 'rearing-strike',
      tone: 'personality',
      name: 'rearing strike',
      anticipation: { duration: 0.42, ease: easeOutQuad, pose: { lean: -0.42, parts: { legFL: { rx: 1.7 }, legFR: { rx: 1.7 }, legBL: { rx: -0.2 }, legBR: { rx: -0.2 }, armR: { rx: 1.1 }, horseHead: { rx: -0.3 }, horseNeck: { rx: -0.25 } } } },
      strike: { duration: 0.17, ease: easeInCubic, impactAt: 0.8, pose: { lean: 0.4, lunge: 0.4, parts: { legFL: { rx: 0.1 }, legFR: { rx: 0.1 }, armR: { rx: 1.2 } } } },
    },
    // A flat-out gallop: barely a wind-up, a long lunge.
    {
      ...ATTACK_STYLES.knight,
      id: 'fast-charge',
      tone: 'personality',
      name: 'fast charge',
      approach: { duration: 0.3, ease: easeInCubic, reach: 1.0, bob: { steps: 5, amp: 0.11 }, gait: { parts: ['legFL', 'legBR', 'legFR', 'legBL'], amp: 0.85, steps: 4 } },
      anticipation: { duration: 0.14, ease: easeOutQuad, pose: { lean: 0.05, parts: { armR: { rx: 0.7 } } } },
      strike: { duration: 0.14, ease: easeInCubic, impactAt: 0.75, pose: { lean: 0.45, lunge: 0.65, parts: { legFL: { rx: 0.4 }, legFR: { rx: 0.4 }, armR: { rx: 1.2 } } } },
    },
    // Over-enthusiastic horse: rears too far, the rider wobbles, recovers and the horse celebrates.
    {
      ...ATTACK_STYLES.knight,
      id: 'overeager-horse',
      tone: 'funny',
      name: 'over-eager horse',
      anticipation: { duration: 0.4, ease: easeOutQuad, pose: { lean: -0.38, parts: { legFL: { rx: 1.6 }, legFR: { rx: 1.6 }, legBL: { rx: -0.3 }, legBR: { rx: -0.3 }, armR: { rx: 1.7 }, rider: { rx: 0.5 }, horseHead: { rx: -0.5 }, horseNeck: { rx: -0.3 } } } },
      flourish: [
        { duration: 0.28, ease: easeInOutQuad, pose: { lean: 0.12, side: 0.22, parts: { rider: { rx: -0.4, rz: 0.2 }, armR: { rx: 1.8 }, armL: { rx: 1.5 } } } },
        { duration: 0.22, ease: easeInOutQuad, pose: { lean: 0, parts: { rider: { rx: 0.1 }, armR: { rx: 1.1 } } } },
        { duration: 0.45, ease: easeOutCubic, pose: { lean: -0.3, parts: { legFL: { rx: 1.4 }, legFR: { rx: 1.4 }, horseHead: { rx: -0.5 }, horseTail: { rx: 0.5 } } } },
      ],
    },
  ],

  bishop: [
    std('bishop'),
    // A quick, hard overhead strike with the staff.
    {
      ...ATTACK_STYLES.bishop,
      id: 'staff-strike',
      tone: 'serious',
      name: 'staff strike',
      approach: { duration: 0.6, ease: easeInOutSine, reach: 0.9, bob: { steps: 2, amp: 0.03 } },
      anticipation: { duration: 0.3, ease: easeOutQuad, pose: { lean: -0.2, parts: { armL: { rx: -1.3 }, armR: { rz: 0.4 }, head: { rx: -0.2 } } } },
      strike: { duration: 0.2, ease: easeInCubic, impactAt: 0.75, pose: { lean: 0.35, lunge: 0.22, parts: { armL: { rx: 1.8 }, armR: { rz: 0.1 }, head: { rx: 0.2 } } } },
    },
    // A wide, sweeping swing with a turn of the whole body.
    {
      ...ATTACK_STYLES.bishop,
      id: 'wide-sweep',
      tone: 'personality',
      name: 'wide sweep',
      anticipation: { duration: 0.5, ease: easeInOutSine, pose: { twist: -0.7, lean: -0.1, parts: { armL: { rx: -0.5, rz: -0.9 }, head: { rx: -0.1 } } } },
      strike: { duration: 0.26, ease: easeInOutQuad, impactAt: 0.7, pose: { twist: 0.85, lean: 0.22, lunge: 0.15, parts: { armL: { rx: 1.3, rz: 0.6 }, head: { rx: 0.15 } } } },
    },
    // A long, solemn blessing... then a surprisingly aggressive staff strike.
    {
      ...ATTACK_STYLES.bishop,
      id: 'blessing-ambush',
      tone: 'funny',
      name: 'blessing then ambush',
      anticipation: { duration: 0.95, ease: easeInOutSine, pose: { lean: -0.12, parts: { armR: { rz: 1.5, rx: -0.4 }, armL: { rx: -0.9 }, head: { rx: -0.35 } } } },
      strike: { duration: 0.12, ease: easeInCubic, impactAt: 0.7, pose: { lean: 0.38, lunge: 0.24, parts: { armR: { rz: 0.2 }, armL: { rx: 1.7 }, head: { rx: 0.25 } } } },
      flourish: [{ duration: 0.4, ease: easeOutQuad, pose: { lean: 0.1, parts: { armR: { rz: 1.2, rx: -0.3 }, armL: { rx: 0.5 }, head: { rx: -0.3 } } } }],
    },
  ],

  rook: [
    std('rook'),
    // Lowers the shoulder and rams the target with the tower shield.
    {
      ...ATTACK_STYLES.rook,
      id: 'shoulder-charge',
      tone: 'personality',
      name: 'shield charge',
      approach: { duration: 0.6, ease: easeInQuad, reach: 0.85, bob: { steps: 4, amp: 0.07 } },
      anticipation: { duration: 0.35, ease: easeOutQuad, pose: { lean: -0.2, squash: [1.04, 0.95, 1.04], parts: { armL: { rx: 0.9 }, armR: { rx: -0.3 } } } },
      strike: { duration: 0.2, ease: easeInCubic, impactAt: 0.7, pose: { lean: 0.65, lunge: 0.5, parts: { armL: { rx: 1.2 }, armR: { rx: -0.4 }, torso: { py: -0.04 } } } },
    },
    // A huge horizontal swing of the hammer.
    {
      ...ATTACK_STYLES.rook,
      id: 'heavy-swing',
      tone: 'serious',
      name: 'heavy swing',
      anticipation: { duration: 0.55, ease: easeInOutQuad, pose: { twist: -0.9, lean: -0.2, parts: { armR: { rx: 1.0, rz: 1.1 }, torso: { py: 0.02 } } } },
      strike: { duration: 0.22, ease: easeInCubic, impactAt: 0.75, pose: { twist: 0.95, lean: 0.35, lunge: 0.25, parts: { armR: { rx: 0.9, rz: -0.1 }, torso: { py: -0.04 } } } },
    },
    // The hammer is so heavy the Rook has to recover from the blow, then raises it like a trophy.
    {
      ...ATTACK_STYLES.rook,
      id: 'hammer-recovery',
      tone: 'funny',
      name: 'hammer too heavy',
      flourish: [
        { duration: 0.45, ease: easeOutQuad, pose: { lean: 0.65, parts: { armR: { rx: 0.35 }, torso: { py: -0.07 }, head: { rx: 0.25 } } } },
        { duration: 0.35, ease: easeInOutQuad, pose: { lean: 0.58, parts: { armR: { rx: 0.9 }, torso: { py: -0.06 }, head: { rx: 0.3 } } } },
        { duration: 0.7, ease: easeInOutSine, pose: { lean: -0.15, parts: { armR: { rx: 2.8 }, torso: { py: 0.04 }, head: { rx: -0.2 } } } },
      ],
    },
  ],

  queen: [
    std('queen'),
    // A swift, precise thrust with no flourish.
    {
      ...ATTACK_STYLES.queen,
      id: 'elegant-thrust',
      tone: 'serious',
      name: 'elegant thrust',
      anticipation: { duration: 0.22, ease: easeOutQuad, pose: { twist: -0.3, lean: -0.1, parts: { armL: { rx: -0.3 }, cape: { rx: 0.25 } } } },
      strike: { duration: 0.14, ease: easeInQuad, impactAt: 0.72, pose: { lean: 0.32, lunge: 0.38, parts: { armL: { rx: 1.5 }, cape: { rx: -0.25 } } } },
    },
    // A full spin of the whole body, staff extended.
    {
      ...ATTACK_STYLES.queen,
      id: 'spin-attack',
      tone: 'personality',
      name: 'spin attack',
      anticipation: { duration: 0.25, ease: easeOutQuad, pose: { twist: -1.3, lean: -0.1, parts: { armL: { rx: -0.6, rz: -0.5 }, cape: { rx: 0.3 } } } },
      strike: { duration: 0.3, ease: easeInQuad, impactAt: 0.85, pose: { twist: 5.1, lean: 0.2, lunge: 0.22, parts: { armL: { rx: 1.3, rz: 0.3 }, cape: { rx: -0.35 } } } },
    },
    // Two excessively elegant spins, a brutal strike, then a perfectly composed pose.
    {
      ...ATTACK_STYLES.queen,
      id: 'composed-finish',
      tone: 'funny',
      name: 'overly elegant spin',
      anticipation: { duration: 0.3, ease: easeOutQuad, pose: { twist: -1.5, lean: -0.1, parts: { armL: { rx: -0.6 }, armR: { rz: 0.9 }, cape: { rx: 0.35 } } } },
      strike: { duration: 0.42, ease: easeInOutQuad, impactAt: 0.9, pose: { twist: 11.2, lean: 0.25, lunge: 0.22, parts: { armL: { rx: 1.3 }, armR: { rz: 0.9 }, cape: { rx: -0.35 } } } },
      flourish: [
        { duration: 0.3, ease: easeOutCubic, pose: { twist: 11.4, lean: -0.05, lunge: 0.22, parts: { armL: { rx: 0.7 }, armR: { rz: 1.0 }, head: { rx: -0.15 } } } },
        { duration: 0.55, ease: easeInOutSine, pose: { twist: 11.4, lean: -0.08, lunge: 0.22, parts: { armL: { rx: 0.5 }, armR: { rz: 1.1, rx: -0.3 }, head: { rx: -0.2 } } } },
      ],
    },
  ],

  king: [
    std('king'),
    // A slower, heavier overhead blow with a long lunge.
    {
      ...ATTACK_STYLES.king,
      id: 'heavy-overhead',
      tone: 'serious',
      name: 'heavy overhead',
      anticipation: { duration: 0.75, ease: easeInOutQuad, pose: { lean: -0.3, parts: { armR: { rx: 2.7 }, armL: { rx: 0.3 }, cape: { rx: -0.3 } } } },
      strike: { duration: 0.26, ease: easeInCubic, impactAt: 0.8, pose: { lean: 0.6, lunge: 0.5, parts: { armR: { rx: 0.3 }, cape: { rx: 0.35 } } } },
    },
    // Barely lifts the sword: a quick, decisive cut.
    {
      ...ATTACK_STYLES.king,
      id: 'quick-cut',
      tone: 'personality',
      name: 'quick decisive cut',
      approach: { duration: 0.6, ease: easeInOutQuad, reach: 0.9, bob: { steps: 3, amp: 0.05 } },
      anticipation: { duration: 0.25, ease: easeOutQuad, pose: { lean: -0.1, parts: { armR: { rx: 1.5 }, cape: { rx: -0.15 } } } },
      strike: { duration: 0.14, ease: easeInCubic, impactAt: 0.7, pose: { lean: 0.4, lunge: 0.45, parts: { armR: { rx: 0.5 }, cape: { rx: 0.2 } } } },
    },
    // A grand royal gesture, a lightning-quick cut, then he dusts off his sleeve as if it were beneath him.
    {
      ...ATTACK_STYLES.king,
      id: 'regal-dismissal',
      tone: 'funny',
      name: 'regal dismissal',
      anticipation: { duration: 0.7, ease: easeInOutSine, pose: { lean: -0.05, parts: { armL: { rx: 1.2, rz: -0.4 }, armR: { rx: 0.6 }, head: { rx: -0.2 }, cape: { rx: -0.1 } } } },
      strike: { duration: 0.12, ease: easeInCubic, impactAt: 0.7, pose: { lean: 0.45, lunge: 0.4, parts: { armR: { rx: 0.5 }, armL: { rx: 0.3 }, cape: { rx: 0.3 } } } },
      flourish: [
        { duration: 0.4, ease: easeInOutQuad, pose: { lean: 0.05, lunge: 0.2, parts: { armL: { rx: 1.3, rz: -0.3 }, armR: { rx: 0.4 }, head: { rx: 0.2 } } } },
        { duration: 0.5, ease: easeInOutSine, pose: { lean: -0.06, lunge: 0.2, twist: 0.25, parts: { armL: { rx: 0.2 }, armR: { rx: 0.3 }, head: { rx: -0.15, ry: 0.35 } } } },
      ],
    },
  ],
}

// ---------------------------------------------------------------- defeats

export const DEFEAT_VARIANTS: Readonly<Record<PieceType, readonly DefeatVariant[]>> = {
  pawn: [
    stdDefeat('pawn'),
    // Spun round by the blow like a top, then drops.
    {
      ...DEFEAT_STYLES.pawn,
      id: 'spin-out',
      tone: 'personality',
      name: 'spin out',
      knock: 0.35,
      brace: DEFAULT_BRACE,
      stages: [
        { duration: 0.45, ease: easeOutQuad, pose: { twist: 9.5, lean: -0.15, parts: { armR: { rz: 1.2 }, armL: { rz: -1.2 } } } },
        { duration: 0.45, ease: easeOutBounce, pose: { twist: 9.5, lean: -1.5, lift: 0.2, parts: { armR: { rx: 1.2 }, armL: { rx: 1.2 } } } },
      ],
    },
    // Pops into the air, flails, and lands flat with a kick.
    {
      ...DEFEAT_STYLES.pawn,
      id: 'comic-flop',
      tone: 'funny',
      name: 'comic flop',
      knock: 0.25,
      brace: { lean: 0.1, parts: { armR: { rx: 0.9 }, armL: { rx: 0.9 }, head: { rx: -0.2 } } },
      react: { duration: 0.22, pose: { lean: -0.3, lift: 0.1, parts: { armR: { rx: 2.4 }, armL: { rx: 2.4 }, head: { rx: 0.5 } } } },
      stages: [
        { duration: 0.35, ease: easeOutQuad, pose: { lean: -0.6, lift: 0.55, parts: { armR: { rx: 2.6 }, armL: { rx: 2.6 }, legL: { rx: 1.0 }, legR: { rx: -1.0 } } } },
        { duration: 0.5, ease: easeOutBounce, pose: { lean: -1.5, lift: 0.2, parts: { armR: { rx: 1.4 }, armL: { rx: 1.4 }, legL: { rx: -0.8 }, legR: { rx: 0.8 } } } },
      ],
    },
  ],

  knight: [
    stdDefeat('knight'),
    // The horse bucks in fury before it topples.
    {
      ...DEFEAT_STYLES.knight,
      id: 'buck-and-fall',
      tone: 'personality',
      name: 'buck and fall',
      brace: { lean: -0.1, parts: { horseHead: { rx: -0.3 }, legFL: { rx: 0.3 }, legFR: { rx: 0.3 } } },
      stages: [
        { duration: 0.3, ease: easeOutQuad, pose: { lean: 0.4, parts: { legBL: { rx: -1.7 }, legBR: { rx: -1.7 }, horseHead: { rx: 0.5 } } } },
        { duration: 0.3, ease: easeInOutQuad, pose: { lean: -0.5, parts: { legFL: { rx: 1.4 }, legFR: { rx: 1.4 }, legBL: { rx: -0.2 }, legBR: { rx: -0.2 } } } },
        { duration: 0.55, ease: easeInCubic, pose: { lean: -0.2, side: 1.5, lift: 0.32, parts: { legFL: { rx: 0.5 }, legFR: { rx: 0.5 } } } },
      ],
    },
    // The rider is flung clean over the horse's head while the horse topples.
    {
      ...DEFEAT_STYLES.knight,
      id: 'rider-thrown',
      tone: 'funny',
      name: 'rider thrown',
      brace: { lean: -0.1, parts: { horseHead: { rx: -0.3 }, rider: { rx: -0.1 } } },
      stages: [
        { duration: 0.4, ease: easeOutQuad, pose: { lean: -0.45, parts: { legFL: { rx: 1.3 }, legFR: { rx: 1.3 }, rider: { py: 0.9, rx: -1.6 }, armR: { rx: 2.4 }, armL: { rx: 2.4 } } } },
        { duration: 0.55, ease: easeInCubic, pose: { lean: -0.2, side: 1.5, lift: 0.32, parts: { legFL: { rx: 0.5 }, legFR: { rx: 0.5 }, rider: { py: 0.1, rx: -3.0 } } } },
      ],
    },
  ],

  bishop: [
    stdDefeat('bishop'),
    // Folds into a deep, resigned bow.
    {
      ...DEFEAT_STYLES.bishop,
      id: 'resigned-bow',
      tone: 'personality',
      name: 'resigned bow',
      brace: { lean: -0.1, parts: { armR: { rz: 0.9 }, head: { rx: -0.2 } } },
      stages: [
        { duration: 0.35, ease: easeOutQuad, pose: { lean: -0.2, parts: { armR: { rz: 1.4 }, armL: { rx: 0.4 }, head: { rx: 0.5 } } } },
        { duration: 0.7, ease: easeInOutSine, pose: { lean: 1.3, squash: [1, 0.88, 1], lift: 0.1, parts: { armR: { rz: 0.4 }, head: { rx: 0.6 } } } },
      ],
    },
    // Rises serenely into the air with arms spread... and is gone.
    {
      ...DEFEAT_STYLES.bishop,
      id: 'ascension',
      tone: 'funny',
      name: 'ascension',
      brace: { lean: -0.08, parts: { armR: { rz: 0.8 } } },
      stages: [
        { duration: 0.4, ease: easeOutQuad, pose: { lean: -0.2, lift: 0.1, parts: { armR: { rz: 1.6 }, armL: { rx: -0.6, rz: -0.8 }, head: { rx: -0.5 } } } },
        { duration: 0.9, ease: easeInOutSine, pose: { lean: 0, lift: 0.55, twist: 6.28, parts: { armR: { rz: 2.3 }, armL: { rx: -0.9, rz: -1.4 }, head: { rx: -0.6 } } } },
      ],
    },
  ],

  rook: [
    stdDefeat('rook'),
    // Stiff as a plank: topples straight over and bounces.
    {
      ...DEFEAT_STYLES.rook,
      id: 'stiff-topple',
      tone: 'personality',
      name: 'stiff topple',
      brace: { lean: -0.05 },
      stages: [{ duration: 0.8, ease: easeOutBounce, pose: { lean: -1.55, lift: 0.3 } }],
    },
    // Wobbles from side to side, more and more wildly, then collapses.
    {
      ...DEFEAT_STYLES.rook,
      id: 'wobble-collapse',
      tone: 'funny',
      name: 'wobble and collapse',
      brace: { lean: -0.05, side: 0.05 },
      stages: [
        { duration: 0.22, ease: easeInOutQuad, pose: { lean: -0.1, side: 0.22 } },
        { duration: 0.22, ease: easeInOutQuad, pose: { lean: 0.05, side: -0.3 } },
        { duration: 0.22, ease: easeInOutQuad, pose: { lean: -0.12, side: 0.4 } },
        { duration: 0.5, ease: easeInQuad, pose: { squash: [1.25, 0.14, 1.25], side: 0 } },
      ],
    },
  ],

  queen: [
    stdDefeat('queen'),
    // Spins in a graceful collapse, cape swirling.
    {
      ...DEFEAT_STYLES.queen,
      id: 'spin-collapse',
      tone: 'personality',
      name: 'spin collapse',
      brace: { lean: -0.1, parts: { cape: { rx: 0.3 } } },
      stages: [
        { duration: 0.4, ease: easeOutQuad, pose: { twist: 4.5, lean: -0.3, parts: { cape: { rx: 0.9 } } } },
        { duration: 0.45, ease: easeInQuad, pose: { twist: 7.5, side: 1.4, lift: 0.25, parts: { cape: { rx: 0.5 } } } },
      ],
    },
    // A dramatic swoon: the back of the hand to the forehead, then a slow faint.
    {
      ...DEFEAT_STYLES.queen,
      id: 'dramatic-swoon',
      tone: 'funny',
      name: 'dramatic swoon',
      brace: { lean: -0.1, parts: { armR: { rx: -1.4 }, head: { rx: -0.2 } } },
      stages: [
        { duration: 0.5, ease: easeInOutSine, pose: { lean: -0.45, parts: { armR: { rx: -2.6, rz: 0.4 }, head: { rx: -0.45 }, cape: { rx: 0.5 } } } },
        { duration: 0.7, ease: easeInQuad, pose: { lean: -0.95, side: 0.8, lift: 0.22, parts: { armR: { rx: -2.6, rz: 0.4 }, head: { rx: -0.45 }, cape: { rx: 0.7 } } } },
      ],
    },
  ],

  king: [
    stdDefeat('king'),
    // A slow, solemn kneel, then falls forward onto the board.
    {
      ...DEFEAT_STYLES.king,
      id: 'solemn-kneel',
      tone: 'personality',
      name: 'solemn kneel',
      knock: 0.18,
      brace: { lean: -0.1, parts: { armR: { rx: 0.6 } } },
      stages: [
        { duration: 0.5, ease: easeOutQuad, pose: { lean: -0.2, lunge: 0.25, parts: { armR: { rx: 0.9 }, head: { rx: 0.3 } } } },
        { duration: 0.5, ease: easeInOutQuad, pose: { lean: 0.1, lunge: 0.25, squash: [1, 0.78, 1], parts: { head: { rx: 0.4 } } } },
        { duration: 0.6, ease: easeInQuad, pose: { lean: 1.4, lunge: 0.25, lift: 0.2 } },
      ],
    },
    // The crown slips down over his eyes, he staggers blindly, then topples.
    {
      ...DEFEAT_STYLES.king,
      id: 'crown-over-eyes',
      tone: 'funny',
      name: 'crown over the eyes',
      brace: { lean: -0.1, parts: { armR: { rx: 0.5 } } },
      stages: [
        { duration: 0.4, ease: easeOutQuad, pose: { lean: -0.2, lunge: 0.3, parts: { crown: { py: -0.1, rz: 0.25 }, armR: { rx: 0.9 }, armL: { rx: 1.4 } } } },
        { duration: 0.45, ease: easeInOutQuad, pose: { lean: 0.2, side: 0.3, lunge: 0.4, parts: { crown: { py: -0.13, rz: 0.35 }, armR: { rx: 1.5 }, armL: { rx: 1.7 } } } },
        { duration: 0.55, ease: easeInCubic, pose: { lean: -1.5, lunge: 0.4, lift: 0.2, parts: { crown: { py: -0.1 }, armR: { rx: 0.6 } } } },
      ],
    },
  ],
}

// --------------------------------------------------------------- selection

/** Tone weights: how often each kind of battle happens. */
export const TONE_WEIGHTS: Readonly<Record<Tone, number>> = { serious: 0.7, personality: 0.2, funny: 0.1 }

/** A small deterministic generator (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** FNV-1a hash of a string to a 32-bit seed. */
export function hashSeed(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export interface BattleChoice {
  readonly attack: AttackVariant
  readonly defeat: DefeatVariant
  /** The mood of the whole scene. */
  readonly tone: Tone
}

export interface BattleSelection {
  readonly attacker: PieceType
  readonly defender: PieceType
  /** Seed for this battle (see BattleDirector: game position and battle count). */
  readonly seed: number
  /** Distance in squares, for variants that suit a long run-up. Currently informational. */
  readonly distance?: number
  /** QA / filmstrips: force a specific variant id for either side. */
  readonly force?: { readonly attack?: string; readonly defeat?: string }
  /** 'standard' always plays the original (variant 0) choreography. */
  readonly mode?: 'auto' | 'standard'
}

function pick<T extends { readonly tone: Tone }>(list: readonly T[], tone: Tone, r: number): T {
  const exact = list.filter((v) => v.tone === tone)
  const pool = exact.length > 0 ? exact : list.filter((v) => v.tone === 'serious')
  return pool[Math.min(pool.length - 1, Math.floor(r * pool.length))] as T
}

/**
 * Chooses the scene's tone first (70% serious, 20% personality, 10% funny), then
 * a variant of that tone for each fighter. A pure function of the selection, so
 * a given game replays the same battles and tests can pin any of them.
 */
export function chooseBattle(sel: BattleSelection): BattleChoice {
  const attacks = ATTACK_VARIANTS[sel.attacker]
  const defeats = DEFEAT_VARIANTS[sel.defender]
  const byId = <T extends { readonly id: string }>(list: readonly T[], id: string | undefined): T | undefined => (id ? list.find((v) => v.id === id) : undefined)
  const forcedA = byId(attacks, sel.force?.attack)
  const forcedD = byId(defeats, sel.force?.defeat)
  if (sel.mode === 'standard') {
    return { attack: forcedA ?? (attacks[0] as AttackVariant), defeat: forcedD ?? (defeats[0] as DefeatVariant), tone: 'serious' }
  }
  const r = seededRandom(sel.seed)
  const roll = r()
  const tone: Tone = roll < TONE_WEIGHTS.serious ? 'serious' : roll < TONE_WEIGHTS.serious + TONE_WEIGHTS.personality ? 'personality' : 'funny'
  const attack = forcedA ?? pick(attacks, tone, r())
  const defeat = forcedD ?? pick(defeats, tone, r())
  return { attack, defeat, tone: forcedA?.tone ?? forcedD?.tone ?? tone }
}
