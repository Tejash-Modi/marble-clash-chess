import { Vector3 } from 'three'
import {
  easeInOutQuad,
  easeInOutSine,
  easeInQuad,
  easeOutQuad,
  lerp,
  lerpAngle,
  pulse,
} from '../../animation/AnimationEasing'
import { AnimationSequence } from '../../animation/AnimationSequence'
import type { Piece } from '../pieces/Piece'
import type { AnimationContext } from './AnimationContext'
import { chooseBattle } from './BattleVariants'
import type { BattleChoice } from './BattleVariants'
import { BATTLE_CAMERA } from './BattleCameraController'
import { CharacterAnimator, PoseBlender } from './CharacterAnimator'
import type { Pose } from './CharacterAnimator'

export interface CaptureSequenceOptions {
  readonly ctx: AnimationContext
  readonly attacker: Piece
  readonly defender: Piece
  /** World position the attacker finally stands on (the destination square's centre). */
  readonly attackerTarget: Vector3
  /** Facing the attacker settles into on the destination square (defaults to its current rest facing). */
  readonly attackerEndYaw?: number
  /** Called at the moment of impact (before the defender reacts). */
  readonly onImpact?: () => void
  /** Which attack and defeat variants to play (default: the standard choreography). */
  readonly choice?: BattleChoice
}

export interface CaptureSequenceResult {
  readonly sequence: AnimationSequence
  readonly attacker: CharacterAnimator
  readonly defender: CharacterAnimator
  readonly attackStyle: string
  readonly defeatStyle: string
  readonly choice: BattleChoice
}

/** Yaw (about Y) that makes a piece's forward (-Z) point from `from` towards `to`. */
export function yawToFace(from: Vector3, to: Vector3): number {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z))
}

const EMPTY: Pose = {}

/** The same pose with its twist reduced to the equivalent angle in (-pi, pi], so a held spin does not visibly unwind when the pose is blended back to rest. */
export function wrapTwist(pose: Pose): Pose {
  if (pose.twist === undefined) return pose
  const turn = Math.PI * 2
  return { ...pose, twist: pose.twist - Math.round(pose.twist / turn) * turn }
}

/**
 * Builds the timeline for one capture.
 *
 *   camera-in -> turn -> approach -> anticipation -> strike -> IMPACT
 *      impact: burst flash + defender reacts -> defeat stages -> shrink -> remove
 *      attacker recovers, steps onto the captured square
 *      camera-out
 *
 * Every clip is a pure function of its progress (absolute poses computed from
 * the models' rest pose), so `finish()` always lands on the same end state:
 * attacker on the destination square at rest pose, defender hidden, camera
 * back at the gameplay pose. Models are never rebuilt; only transforms of the
 * existing named parts change.
 *
 * Chess state is not consulted or changed here; this is presentation only.
 */
export function buildCaptureSequence(options: CaptureSequenceOptions): CaptureSequenceResult {
  const { ctx, attacker, defender, attackerTarget } = options
  const a = new CharacterAnimator(attacker)
  const d = new CharacterAnimator(defender)
  const choice = options.choice ?? chooseBattle({ attacker: attacker.pieceType, defender: defender.pieceType, seed: 0, mode: 'standard' })
  const aStyle = choice.attack
  const dStyle = choice.defeat

  const aPos = a.restPosition.clone()
  const dPos = d.restPosition.clone()
  const axis = new Vector3(dPos.x - aPos.x, 0, dPos.z - aPos.z)
  const distance = axis.length()
  if (distance < 1e-6) axis.set(0, 0, -1)
  else axis.divideScalar(distance)

  const reach = Math.min(aStyle.approach.reach, distance)
  const strikePos = new Vector3(dPos.x - axis.x * reach, 0, dPos.z - axis.z * reach)
  const yawAttack = yawToFace(aPos, dPos)
  const yawFace = yawToFace(dPos, aPos)
  const endYaw = options.attackerEndYaw ?? a.restYaw

  // Frame where the fight happens (the attacker walks up to the defender), not the midpoint of the two squares.
  // Frame the fight AND where the defender will land: the defender is knocked back along the attack axis,
  // so the focus leans a little towards that side.
  ctx.camera.plan(strikePos, new Vector3(dPos.x + axis.x * 0.5, 0, dPos.z + axis.z * 0.5))
  const cam = ctx.camera
  const seq = new AnimationSequence()

  // --- camera in ------------------------------------------------------------
  const tIn = BATTLE_CAMERA.transitionIn
  seq.add({ label: 'camera-in', start: 0, duration: tIn, ease: easeInOutSine, apply: (p) => cam.blend(p) })

  // --- attacker turns to face the defender, then approaches ------------------
  seq.add({
    label: 'turn',
    start: 0.1,
    duration: 0.3,
    ease: easeInOutQuad,
    apply: (p) => a.setRoot(aPos.x, 0, aPos.z, lerpAngle(a.restYaw, yawAttack, p)),
  })

  const ap = aStyle.approach
  const approachStart = tIn * 0.7
  const approachEnd = approachStart + ap.duration
  seq.add({
    label: 'approach',
    start: approachStart,
    duration: ap.duration,
    ease: ap.ease,
    apply: (p) => {
      a.setRoot(lerp(aPos.x, strikePos.x, p), 0, lerp(aPos.z, strikePos.z, p), yawAttack)
      a.setBody(0, 0, 0, Math.abs(Math.sin(p * ap.bob.steps * Math.PI)) * ap.bob.amp, 1, 1, 1)
      const gait = ap.gait
      if (gait) {
        for (let i = 0; i < gait.parts.length; i++) {
          const name = gait.parts[i] as string
          a.setPart(name, Math.sin(p * gait.steps * Math.PI * 2 + (i % 2 === 0 ? 0 : Math.PI)) * gait.amp, 0, 0, 0, 0, 0, 1, 1, 1)
        }
      }
    },
  })

  // --- anticipation and strike -----------------------------------------------
  const anticipate = new PoseBlender(EMPTY, aStyle.anticipation.pose)
  const strike = new PoseBlender(aStyle.anticipation.pose, aStyle.strike.pose)
  const place = (blender: PoseBlender, p: number): void => {
    const l = blender.lunge(p)
    a.setRoot(strikePos.x + axis.x * l, 0, strikePos.z + axis.z * l, yawAttack)
  }

  const anticipationStart = approachEnd
  seq.add({
    label: 'anticipation',
    start: anticipationStart,
    duration: aStyle.anticipation.duration,
    ease: aStyle.anticipation.ease,
    apply: (p) => {
      anticipate.apply(a, p)
      place(anticipate, p)
    },
  })

  const strikeStart = anticipationStart + aStyle.anticipation.duration
  const strikeEnd = strikeStart + aStyle.strike.duration
  seq.add({
    label: 'strike',
    start: strikeStart,
    duration: aStyle.strike.duration,
    ease: aStyle.strike.ease,
    apply: (p) => {
      strike.apply(a, p)
      place(strike, p)
    },
  })

  const impactAt = strikeStart + aStyle.strike.duration * aStyle.strike.impactAt
  seq.at(impactAt, 'impact', () => options.onImpact?.())

  // Comic beats and victory poses (Full mode): each flourish stage blends from the previous pose.
  let lastPose: Pose = aStyle.strike.pose
  let flourishEnd = strikeEnd
  for (const stage of aStyle.flourish ?? []) {
    const blender = new PoseBlender(lastPose, stage.pose)
    seq.add({
      label: 'flourish',
      start: flourishEnd,
      duration: stage.duration,
      ease: stage.ease,
      apply: (p) => {
        blender.apply(a, p)
        place(blender, p)
      },
    })
    lastPose = stage.pose
    flourishEnd += stage.duration
  }
  const recover = new PoseBlender(wrapTwist(lastPose), EMPTY)
  const recoverEnd = flourishEnd + aStyle.recover.duration
  seq.add({
    label: 'recover',
    start: flourishEnd,
    duration: aStyle.recover.duration,
    ease: aStyle.recover.ease,
    apply: (p) => {
      recover.apply(a, p)
      place(recover, p)
    },
  })

  // --- impact flash -------------------------------------------------------------
  const flash = new Vector3(dPos.x - axis.x * 0.3, Math.max(0.6, defender.stats.height * 0.55), dPos.z - axis.z * 0.3)
  seq.add({ label: 'burst', start: impactAt, duration: 0.32, ease: (t) => t, apply: (p) => ctx.burst.show(flash, p) })

  // --- defender: brace, react, defeat stages, shrink, remove -------------------
  // The defender sees the blow coming: it turns to face the attacker and braces (parts only: it
  // does not leave its square before the impact).
  const brace: Pose = dStyle.brace ?? EMPTY
  const braceBlend = new PoseBlender(EMPTY, brace)
  const braceStart = Math.max(approachEnd, strikeStart - 0.3)
  seq.add({
    label: 'brace',
    start: braceStart,
    duration: Math.max(0.05, impactAt - braceStart),
    ease: easeInOutQuad,
    apply: (p) => {
      braceBlend.apply(d, p)
      d.setRoot(dPos.x, 0, dPos.z, lerpAngle(d.restYaw, yawFace, Math.min(1, p * 1.5)))
    },
  })
  const react = new PoseBlender(brace, dStyle.react.pose)
  const reactEnd = impactAt + dStyle.react.duration
  seq.add({
    label: 'react',
    start: impactAt,
    duration: dStyle.react.duration,
    ease: easeOutQuad,
    apply: (p) => {
      react.apply(d, p)
      const push = dStyle.knock * p + react.lunge(p)
      d.setRoot(dPos.x + axis.x * push, 0, dPos.z + axis.z * push, yawFace)
    },
  })

  let previous: Pose = dStyle.react.pose
  let cursor = reactEnd
  dStyle.stages.forEach((stage, i) => {
    const blender = new PoseBlender(previous, stage.pose)
    seq.add({
      label: i === 0 ? 'defeat' : '',
      start: cursor,
      duration: stage.duration,
      ease: stage.ease,
      apply: (p) => {
        blender.apply(d, p)
        const push = dStyle.knock + blender.lunge(p)
        d.setRoot(dPos.x + axis.x * push, 0, dPos.z + axis.z * push, yawFace)
      },
    })
    previous = stage.pose
    cursor += stage.duration
  })
  const defeatEnd = cursor

  const gone: Pose = { ...previous, squash: [0.001, 0.001, 0.001] }
  const shrink = new PoseBlender(previous, gone)
  const shrinkEnd = defeatEnd + dStyle.shrink
  seq.add({
    label: 'shrink',
    start: defeatEnd,
    duration: dStyle.shrink,
    ease: easeInQuad,
    apply: (p) => {
      shrink.apply(d, p)
      const push = dStyle.knock + shrink.lunge(p)
      d.setRoot(dPos.x + axis.x * push, 0, dPos.z + axis.z * push, yawFace)
    },
  })
  seq.at(shrinkEnd, 'remove', () => {
    defender.visible = false
  })

  // --- attacker steps onto the captured square ----------------------------------
  // The attacker steps onto the square only once the defender is nearly gone, so the two bodies never overlap.
  const stepStart = Math.max(recoverEnd, reactEnd + 0.3, shrinkEnd - 0.12)
  const stepEnd = stepStart + 0.4
  seq.add({
    label: 'step-in',
    start: stepStart,
    duration: 0.4,
    ease: easeInOutQuad,
    apply: (p) => {
      a.setRoot(lerp(strikePos.x, attackerTarget.x, p), 0, lerp(strikePos.z, attackerTarget.z, p), lerpAngle(yawAttack, endYaw, p))
      a.setBody(0, 0, 0, 0.06 * pulse(p), 1, 1, 1)
    },
  })

  // --- camera hold, then out -------------------------------------------------------
  const tOut = BATTLE_CAMERA.transitionOut
  // A restrained shake and punch-in at the moment of impact (part of the camera blend, so it leaves no trace).
  seq.add({ label: 'impact-shake', start: impactAt, duration: 0.32, apply: (p) => cam.impact(p) })
  const outStart = Math.max(shrinkEnd, stepEnd) - 0.1
  seq.add({ label: '', start: tIn, duration: Math.max(0, outStart - tIn), apply: () => cam.blend(1) })
  seq.add({ label: 'camera-out', start: outStart, duration: tOut, ease: easeInOutSine, apply: (p) => cam.blend(1 - p) })

  return { sequence: seq, attacker: a, defender: d, attackStyle: aStyle.name, defeatStyle: dStyle.name, choice }
}
