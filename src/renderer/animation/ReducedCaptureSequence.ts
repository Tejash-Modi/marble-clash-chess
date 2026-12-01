import { Vector3 } from 'three'
import { easeInOutQuad, easeInOutSine, easeInQuad, easeOutCubic, easeOutQuad, lerp, lerpAngle, pulse } from '../../animation/AnimationEasing'
import { AnimationSequence } from '../../animation/AnimationSequence'
import { chooseBattle } from './BattleVariants'
import { CharacterAnimator, PoseBlender } from './CharacterAnimator'
import type { Pose } from './CharacterAnimator'
import { wrapTwist, yawToFace } from './CaptureSequence'
import type { CaptureSequenceOptions, CaptureSequenceResult } from './CaptureSequence'

const EMPTY: Pose = {}

/**
 * Timing of the reduced capture (seconds). It is a re-choreography, not the
 * full battle played faster: the walk-up is merged with the turn, the defeat is
 * the knock-back plus ONE collapse (the defender style's final pose) instead of
 * its staged fall, and the camera makes a single quick move in and out. The
 * wind-up and the impact keep enough time to read: an attacker that does not
 * visibly wind up first looks like a glitch, not an attack.
 */
export const REDUCED_TIMING = {
  cameraIn: 0.4,
  approachStart: 0.06,
  approach: 0.34,
  anticipation: 0.13,
  strike: 0.11,
  recover: 0.1,
  stepIn: 0.22,
  react: 0.14,
  collapse: 0.22,
  shrink: 0.1,
  cameraOut: 0.38,
  burst: 0.26,
} as const

/**
 * The same capture in about one second:
 *   camera in + walk-up -> wind-up -> strike -> IMPACT (flash, defender reacts)
 *   -> collapse -> shrink -> remove ; attacker recovers and steps onto the square
 *   -> camera out
 *
 * Like the full sequence every clip is a pure function of its progress, so
 * `finish()` lands on the identical end state (attacker on the square at rest,
 * defender hidden, camera restored) however far the animation got.
 */
export function buildReducedCaptureSequence(options: CaptureSequenceOptions): CaptureSequenceResult {
  const T = REDUCED_TIMING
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

  // Frame the fight AND where the defender will land: the defender is knocked back along the attack axis,
  // so the focus leans a little towards that side.
  ctx.camera.plan(strikePos, new Vector3(dPos.x + axis.x * 0.5, 0, dPos.z + axis.z * 0.5))
  const cam = ctx.camera
  const seq = new AnimationSequence()

  seq.add({ label: 'camera-in', start: 0, duration: T.cameraIn, ease: easeInOutSine, apply: (p) => cam.blend(p) })

  // Walk up while turning (the turn is finished in the first third of the walk).
  const approachEnd = T.approachStart + T.approach
  seq.add({
    label: 'approach',
    start: T.approachStart,
    duration: T.approach,
    ease: easeInOutQuad,
    apply: (p) => {
      a.setRoot(lerp(aPos.x, strikePos.x, p), 0, lerp(aPos.z, strikePos.z, p), lerpAngle(a.restYaw, yawAttack, Math.min(1, p * 3)))
      a.setBody(0, 0, 0, Math.abs(Math.sin(p * 2 * Math.PI)) * aStyle.approach.bob.amp, 1, 1, 1)
    },
  })

  const anticipate = new PoseBlender(EMPTY, aStyle.anticipation.pose)
  const strike = new PoseBlender(aStyle.anticipation.pose, aStyle.strike.pose)
  // (No flourish in Reduced: the comic beat is dropped, the fight keeps its wind-up, blow and fall.)
  const recover = new PoseBlender(wrapTwist(aStyle.strike.pose), EMPTY)
  const place = (blender: PoseBlender, p: number): void => {
    const l = blender.lunge(p)
    a.setRoot(strikePos.x + axis.x * l, 0, strikePos.z + axis.z * l, yawAttack)
  }

  seq.add({
    label: 'anticipation',
    start: approachEnd,
    duration: T.anticipation,
    ease: easeOutQuad,
    apply: (p) => {
      anticipate.apply(a, p)
      place(anticipate, p)
    },
  })
  const strikeStart = approachEnd + T.anticipation
  const strikeEnd = strikeStart + T.strike
  seq.add({
    label: 'strike',
    start: strikeStart,
    duration: T.strike,
    ease: aStyle.strike.ease,
    apply: (p) => {
      strike.apply(a, p)
      place(strike, p)
    },
  })
  const impactAt = strikeStart + T.strike * aStyle.strike.impactAt
  seq.at(impactAt, 'impact', () => options.onImpact?.())

  const recoverEnd = strikeEnd + T.recover
  seq.add({
    label: 'recover',
    start: strikeEnd,
    duration: T.recover,
    ease: easeOutQuad,
    apply: (p) => {
      recover.apply(a, p)
      place(recover, p)
    },
  })

  const flash = new Vector3(dPos.x - axis.x * 0.3, Math.max(0.6, defender.stats.height * 0.55), dPos.z - axis.z * 0.3)
  seq.add({ label: 'burst', start: impactAt, duration: T.burst, ease: (t) => t, apply: (p) => ctx.burst.show(flash, p) })

  // Defender: brace, react (knock-back), collapse into the style's final pose, shrink, remove.
  const brace: Pose = dStyle.brace ?? EMPTY
  const braceBlend = new PoseBlender(EMPTY, brace)
  const braceStart = Math.max(approachEnd, strikeStart - 0.08)
  seq.add({
    label: 'brace',
    start: braceStart,
    duration: Math.max(0.03, impactAt - braceStart),
    ease: easeOutQuad,
    apply: (p) => {
      braceBlend.apply(d, p)
      d.setRoot(dPos.x, 0, dPos.z, lerpAngle(d.restYaw, yawFace, Math.min(1, p * 1.5)))
    },
  })
  const react = new PoseBlender(brace, dStyle.react.pose)
  const reactEnd = impactAt + T.react
  seq.add({
    label: 'react',
    start: impactAt,
    duration: T.react,
    ease: easeOutQuad,
    apply: (p) => {
      react.apply(d, p)
      const push = dStyle.knock * p + react.lunge(p)
      d.setRoot(dPos.x + axis.x * push, 0, dPos.z + axis.z * push, yawFace)
    },
  })
  const finalStage = dStyle.stages[dStyle.stages.length - 1]
  const down: Pose = finalStage ? finalStage.pose : dStyle.react.pose
  const collapse = new PoseBlender(dStyle.react.pose, down)
  const collapseEnd = reactEnd + T.collapse
  seq.add({
    label: 'defeat',
    start: reactEnd,
    duration: T.collapse,
    ease: easeInQuad,
    apply: (p) => {
      const push = dStyle.knock + collapse.lunge(p)
      collapse.apply(d, p)
      d.setRoot(dPos.x + axis.x * push, 0, dPos.z + axis.z * push, yawFace)
    },
  })
  const gone: Pose = { ...down, squash: [0.001, 0.001, 0.001] }
  const shrink = new PoseBlender(down, gone)
  const shrinkEnd = collapseEnd + T.shrink
  seq.add({
    label: 'shrink',
    start: collapseEnd,
    duration: T.shrink,
    ease: easeInQuad,
    apply: (p) => {
      const push = dStyle.knock + shrink.lunge(p)
      shrink.apply(d, p)
      d.setRoot(dPos.x + axis.x * push, 0, dPos.z + axis.z * push, yawFace)
    },
  })
  seq.at(shrinkEnd, 'remove', () => {
    defender.visible = false
  })

  // Attacker steps onto the captured square once the blow has landed.
  const stepStart = Math.max(recoverEnd, reactEnd, shrinkEnd - 0.3)
  const stepEnd = stepStart + T.stepIn
  seq.add({
    label: 'step-in',
    start: stepStart,
    duration: T.stepIn,
    ease: easeOutCubic,
    apply: (p) => {
      a.setRoot(lerp(strikePos.x, attackerTarget.x, p), 0, lerp(strikePos.z, attackerTarget.z, p), lerpAngle(yawAttack, endYaw, p))
      a.setBody(0, 0, 0, 0.05 * pulse(p), 1, 1, 1)
    },
  })

  seq.add({ label: 'impact-shake', start: impactAt, duration: 0.24, apply: (p) => cam.impact(p) })
  const outStart = Math.max(shrinkEnd, stepEnd) - 0.3
  seq.add({ label: '', start: T.cameraIn, duration: Math.max(0, outStart - T.cameraIn), apply: () => cam.blend(1) })
  seq.add({ label: 'camera-out', start: outStart, duration: T.cameraOut, ease: easeInOutSine, apply: (p) => cam.blend(1 - p) })

  return { sequence: seq, attacker: a, defender: d, attackStyle: `${aStyle.name} (reduced)`, defeatStyle: `${dStyle.name} (reduced)`, choice }
}
