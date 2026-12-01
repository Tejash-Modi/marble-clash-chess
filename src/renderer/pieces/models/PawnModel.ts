import type { Group } from 'three'
import { group, mesh, uprightRotation } from '../PartBuilders'
import type { ModelContext, Vec3 } from '../PartBuilders'
import { buildArm, buildKiteShield, buildLegs } from './humanoid'

/**
 * PAWN: medieval foot soldier. Kettle helmet with a nasal bar, quilted
 * tabard over a breastplate, kite shield on the left arm, sword raised in the
 * right hand. Smallest and plainest of the six (about 1.35 tall).
 */
export function buildPawn(ctx: ModelContext): Group {
  const { parts: p, mat: m } = ctx
  const root = group('pawn')

  const { legL, legR } = buildLegs(p, {
    hipY: 0.5,
    spread: 0.095,
    rTop: 0.062,
    rBottom: 0.05,
    leg: m.leather,
    boot: m.leather,
    greave: m.armour,
  })
  root.add(legL, legR)

  const torso = group('torso', { pos: [0, 0.5, 0] })
  torso.add(mesh(p.cyl(0.19, 0.15, 0.4, 10), m.armour, 'chest', { pos: [0, 0.28, 0], scale: [1, 1, 0.72] }))
  torso.add(mesh(p.cyl(0.17, 0.23, 0.17, 10), m.cloth, 'skirt', { pos: [0, -0.01, 0], scale: [1, 1, 0.8] }))
  torso.add(mesh(p.cyl(0.165, 0.165, 0.05, 10), m.leather, 'belt', { pos: [0, 0.1, 0], scale: [1, 1, 0.76] }))
  torso.add(mesh(p.box(0.2, 0.32, 0.02), m.clothAccent, 'tabardFront', { pos: [0, 0.2, -0.125] }))
  torso.add(mesh(p.box(0.075, 0.075, 0.02), m.trim, 'tabardEmblem', { pos: [0, 0.26, -0.14], rot: [0, 0, Math.PI / 4] }))
  torso.add(mesh(p.box(0.2, 0.32, 0.02), m.clothAccent, 'tabardBack', { pos: [0, 0.2, 0.125] }))
  root.add(torso)

  const head = group('head', { pos: [0, 0.99, 0] })
  head.add(mesh(p.cyl(0.05, 0.06, 0.06, 8), m.skin, 'neck', { pos: [0, 0.0, 0] }))
  head.add(mesh(p.sphere(0.085, 10, 8), m.skin, 'face', { pos: [0, 0.1, 0] }))
  head.add(mesh(p.dome(0.105), m.metal, 'helmet', { pos: [0, 0.105, 0] }))
  head.add(mesh(p.cyl(0.135, 0.135, 0.018, 12), m.metal, 'helmetBrim', { pos: [0, 0.105, 0] }))
  head.add(mesh(p.box(0.02, 0.1, 0.014), m.metal, 'nasalBar', { pos: [0, 0.09, -0.1] }))
  // A tall plume fin along the helmet: reads as a soldier's crest from the gameplay camera.
  const crest = [
    [-0.1, 0],
    [0.1, 0],
    [0.085, 0.07],
    [0.0, 0.16],
    [-0.06, 0.11],
  ] as const
  head.add(mesh(p.extrude('pawn-crest', crest, 0.032, 0.004), m.clothAccent, 'plume', { pos: [0, 0.2, 0], rot: [0, Math.PI / 2, 0] }))
  head.add(mesh(p.cone(0.03, 0.06, 6), m.trim, 'helmetKnob', { pos: [0, 0.205, 0] }))
  root.add(head)

  // Right arm: sword held upright.
  const upperR: Vec3 = [0, 0, 0.3]
  const foreR: Vec3 = [1.2, 0, 0]
  const right = buildArm(p, {
    name: 'armR',
    shoulder: [0.225, 0.93, 0],
    upper: 0.18,
    fore: 0.16,
    rUpper: 0.04,
    rFore: 0.034,
    upperRot: upperR,
    foreRot: foreR,
    sleeve: m.cloth,
    glove: m.leather,
    pauldron: { radius: 0.105, material: m.armour },
  })
  const sword = group('weapon', { rot: uprightRotation([upperR, foreR], [0.08, 0, -0.04]) })
  sword.add(mesh(p.cyl(0.016, 0.016, 0.11, 6), m.leather, 'swordGrip', { pos: [0, 0.02, 0] }))
  sword.add(mesh(p.sphere(0.026, 6, 5), m.trim, 'swordPommel', { pos: [0, -0.04, 0] }))
  sword.add(mesh(p.box(0.15, 0.028, 0.034), m.trim, 'swordGuard', { pos: [0, 0.085, 0] }))
  sword.add(mesh(p.blade(0.52, 0.055, 0.014), m.metal, 'swordBlade', { pos: [0, 0.1, 0] }))
  right.hand.add(sword)
  root.add(right.arm)

  // Left arm: kite shield.
  const left = buildArm(p, {
    name: 'armL',
    shoulder: [-0.225, 0.93, 0],
    upper: 0.18,
    fore: 0.16,
    rUpper: 0.04,
    rFore: 0.034,
    upperRot: [0, 0, -0.2],
    foreRot: [0.9, 0, 0],
    sleeve: m.cloth,
    glove: m.leather,
    pauldron: { radius: 0.085, material: m.armour },
  })
  const shield = buildKiteShield(ctx, 'shield', 1.08)
  shield.position.set(0.07, -0.02, -0.06)
  shield.rotation.set(0, 0.12, 0)
  left.hand.add(shield)
  root.add(left.arm)

  return root
}
