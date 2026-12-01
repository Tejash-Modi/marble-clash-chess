import type { Group } from 'three'
import { group, mesh, uprightRotation } from '../PartBuilders'
import type { ModelContext, Vec3 } from '../PartBuilders'
import { buildArm, buildLegs } from './humanoid'

/**
 * KING: armoured warrior-king. Full plate with a sun emblem, huge layered
 * pauldrons, a long royal cape, a bearded face under a five-point crown, a
 * royal orb in the left hand and a greatsword raised in the right. The broadest
 * and most commanding humanoid. About 1.65 tall to the crown, 1.9 to the sword tip.
 */
export function buildKing(ctx: ModelContext): Group {
  const { parts: p, mat: m } = ctx
  // Long legs lift everything above the hips: the king is the tallest character.
  const LIFT = 0.3
  const root = group('king')

  const { legL, legR } = buildLegs(p, {
    hipY: 0.72 + LIFT,
    spread: 0.12,
    rTop: 0.095,
    rBottom: 0.072,
    leg: m.plate,
    boot: m.armour,
    greave: m.armour,
    bootLength: 0.24,
  })
  root.add(legL, legR)

  const torso = group('torso', { pos: [0, 0.72 + LIFT, 0] })
  torso.add(mesh(p.cyl(0.275, 0.19, 0.5, 12), m.armour, 'chest', { pos: [0, 0.3, 0], scale: [1, 1, 0.78] }))
  torso.add(mesh(p.cyl(0.2, 0.3, 0.24, 12), m.plate, 'tassets', { pos: [0, -0.02, 0], scale: [1, 1, 0.82] }))
  torso.add(mesh(p.cyl(0.282, 0.282, 0.035, 12), m.trim, 'tassetTrim', { pos: [0, -0.15, 0], scale: [1, 1, 0.84] }))
  torso.add(mesh(p.cyl(0.205, 0.205, 0.06, 12), m.trim, 'belt', { pos: [0, 0.1, 0], scale: [1, 1, 0.8] }))
  // Sun emblem on the breastplate (front) and a smaller one on the back plate.
  torso.add(mesh(p.cyl(0.085, 0.085, 0.025, 12), m.trim, 'emblemFront', { pos: [0, 0.34, -0.205], rot: [Math.PI / 2, 0, 0] }))
  torso.add(mesh(p.cyl(0.085, 0.085, 0.025, 12), m.trim, 'emblemBack', { pos: [0, 0.34, 0.205], rot: [Math.PI / 2, 0, 0] }))
  torso.add(mesh(p.cyl(0.12, 0.18, 0.09, 10), m.plate, 'gorget', { pos: [0, 0.57, 0] }))
  root.add(torso)

  // Royal cape from the shoulders, with a fur collar.
  const cape = group('cape', { pos: [0, 1.28 + LIFT, 0.08] })
  cape.add(mesh(p.cloth(0.5, 0.8, 1.1, 0.19), m.cape, 'capeCloth'))
  root.add(cape)
  root.add(mesh(p.cyl(0.2, 0.25, 0.09, 12), m.cloth, 'furCollar', { pos: [0, 1.3 + LIFT, 0.02], scale: [1, 1, 0.9] }))

  const head = group('head', { pos: [0, 1.31 + LIFT, 0] })
  head.add(mesh(p.cyl(0.05, 0.06, 0.05, 8), m.skin, 'neck'))
  head.add(mesh(p.sphere(0.1, 10, 8), m.skin, 'face', { pos: [0, 0.12, 0] }))
  head.add(mesh(p.cone(0.088, 0.2, 8), m.hair, 'beard', { pos: [0, 0.04, -0.045], rot: [Math.PI, 0, 0], scale: [1, 1, 0.7] }))
  head.add(mesh(p.sphere(0.103, 10, 8), m.hair, 'hair', { pos: [0, 0.145, 0.03], scale: [1, 0.9, 0.9] }))
  const crown = group('crown', { pos: [0, 0.225, 0] })
  crown.add(mesh(p.cyl(0.13, 0.13, 0.09, 12), m.trim, 'crownBand'))
  const points = 5
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2
    const x = Math.sin(a) * 0.125
    const z = Math.cos(a) * 0.125
    crown.add(mesh(p.cone(0.04, 0.2, 5), m.trim, `crownPoint${i}`, { pos: [x, 0.135, z] }))
    crown.add(mesh(p.sphere(0.024, 6, 5), m.clothAccent, `crownGem${i}`, { pos: [x, 0.255, z] }))
  }
  head.add(crown)
  root.add(head)

  // Right arm: greatsword raised.
  const upperR: Vec3 = [0, 0, 0.12]
  const foreR: Vec3 = [1.0, 0, 0]
  const right = buildArm(p, {
    name: 'armR',
    shoulder: [0.27, 1.2 + LIFT, 0],
    upper: 0.2,
    fore: 0.18,
    rUpper: 0.055,
    rFore: 0.045,
    upperRot: upperR,
    foreRot: foreR,
    sleeve: m.plate,
    glove: m.armour,
    pauldron: { radius: 0.17, material: m.armour, trim: m.trim },
  })
  const sword = group('weapon', { rot: uprightRotation([upperR, foreR], [0.06, 0, -0.05]) })
  sword.add(mesh(p.cyl(0.02, 0.02, 0.14, 6), m.leather, 'swordGrip', { pos: [0, 0.02, 0] }))
  sword.add(mesh(p.sphere(0.036, 6, 5), m.trim, 'swordPommel', { pos: [0, -0.07, 0] }))
  sword.add(mesh(p.box(0.22, 0.035, 0.04), m.trim, 'swordGuard', { pos: [0, 0.1, 0] }))
  sword.add(mesh(p.blade(0.95, 0.08, 0.018), m.metal, 'swordBlade', { pos: [0, 0.12, 0] }))
  sword.add(mesh(p.box(0.02, 0.7, 0.02), m.trim, 'swordFuller', { pos: [0, 0.56, -0.01] }))
  right.hand.add(sword)
  root.add(right.arm)

  // Left arm: royal orb.
  const left = buildArm(p, {
    name: 'armL',
    shoulder: [-0.27, 1.2 + LIFT, 0],
    upper: 0.2,
    fore: 0.18,
    rUpper: 0.055,
    rFore: 0.045,
    upperRot: [0, 0, -0.1],
    foreRot: [0.8, 0, 0],
    sleeve: m.plate,
    glove: m.armour,
    pauldron: { radius: 0.15, material: m.armour, trim: m.trim },
  })
  const orb = group('orb', { pos: [0, -0.02, -0.04] })
  orb.add(mesh(p.sphere(0.055, 8, 6), m.trim, 'orbBall'))
  orb.add(mesh(p.box(0.016, 0.08, 0.016), m.trim, 'orbCrossV', { pos: [0, 0.085, 0] }))
  orb.add(mesh(p.box(0.055, 0.016, 0.016), m.trim, 'orbCrossH', { pos: [0, 0.09, 0] }))
  left.hand.add(orb)
  root.add(left.arm)

  return root
}
