import type { Group } from 'three'
import { group, mesh, uprightRotation } from '../PartBuilders'
import type { ModelContext, Vec3 } from '../PartBuilders'
import { buildArm } from './humanoid'

/**
 * BISHOP: battle priest. A long robe with a gold-trimmed chasuble carrying a
 * cross on both the front and the back (so it reads from either side), a tall
 * pointed mitre with a cross, one hand raised in blessing and the other
 * holding a processional staff topped with a cross. About 1.85 tall, 2.1 with
 * the staff.
 */
export function buildBishop(ctx: ModelContext): Group {
  const { parts: p, mat: m } = ctx
  const root = group('bishop')

  const robe = [
    [0, 0],
    [0.3, 0],
    [0.31, 0.04],
    [0.27, 0.3],
    [0.2, 0.7],
    [0.15, 1.0],
    [0.18, 1.18],
    [0.2, 1.3],
    [0.12, 1.4],
    [0.07, 1.42],
  ] as const
  const torso = group('torso')
  torso.add(mesh(p.lathe('bishop-robe', robe, 14), m.cloth, 'robe'))
  const chasuble = [
    [0.285, 0.34],
    [0.255, 0.55],
    [0.2, 0.9],
    [0.19, 1.2],
    [0.23, 1.32],
    [0.17, 1.4],
  ] as const
  torso.add(mesh(p.lathe('bishop-chasuble', chasuble, 14), m.clothAccent, 'chasuble'))
  torso.add(mesh(p.cyl(0.287, 0.287, 0.05, 14), m.trim, 'chasubleHem', { pos: [0, 0.36, 0] }))
  torso.add(mesh(p.cyl(0.318, 0.318, 0.04, 14), m.trim, 'robeHem', { pos: [0, 0.03, 0] }))
  // Cross on the chest and on the back.
  for (const [side, z] of [['Front', -0.215], ['Back', 0.215]] as const) {
    torso.add(mesh(p.box(0.05, 0.4, 0.03), m.trim, `chestCrossV${side}`, { pos: [0, 0.98, z] }))
    torso.add(mesh(p.box(0.2, 0.05, 0.03), m.trim, `chestCrossH${side}`, { pos: [0, 1.08, z] }))
  }
  torso.add(mesh(p.cyl(0.15, 0.2, 0.08, 12), m.trim, 'collar', { pos: [0, 1.36, 0] }))
  root.add(torso)

  const head = group('head', { pos: [0, 1.42, 0] })
  head.add(mesh(p.cyl(0.05, 0.06, 0.05, 8), m.skin, 'neck'))
  head.add(mesh(p.sphere(0.092, 10, 8), m.skin, 'face', { pos: [0, 0.12, 0] }))
  head.add(mesh(p.sphere(0.05, 6, 5), m.hair, 'beard', { pos: [0, 0.07, -0.065], scale: [1, 1.2, 0.7] }))
  const mitre = [
    [-0.115, 0],
    [0.115, 0],
    [0.115, 0.13],
    [0.045, 0.3],
    [0, 0.36],
    [-0.045, 0.3],
    [-0.115, 0.13],
  ] as const
  head.add(mesh(p.extrude('bishop-mitre', mitre, 0.15, 0.008), m.cloth, 'mitre', { pos: [0, 0.18, 0], scale: [1.1, 1.16, 1.05] }))
  head.add(mesh(p.cyl(0.108, 0.108, 0.03, 10), m.trim, 'mitreBand', { pos: [0, 0.195, 0], scale: [1, 1, 1.1] }))
  for (const [side, z] of [['Front', -0.083], ['Back', 0.083]] as const) {
    head.add(mesh(p.box(0.022, 0.15, 0.015), m.trim, `mitreCrossV${side}`, { pos: [0, 0.405, z] }))
    head.add(mesh(p.box(0.085, 0.022, 0.015), m.trim, `mitreCrossH${side}`, { pos: [0, 0.43, z] }))
  }
  head.add(mesh(p.sphere(0.022, 6, 5), m.trim, 'mitreTip', { pos: [0, 0.605, 0] }))
  root.add(head)

  // Right arm raised in blessing.
  const right = buildArm(p, {
    name: 'armR',
    shoulder: [0.19, 1.28, 0],
    upper: 0.15,
    fore: 0.14,
    rUpper: 0.05,
    rFore: 0.06,
    upperRot: [0, 0, 0.6],
    foreRot: [0, 0, 0.9],
    sleeve: m.clothAccent,
    glove: m.skin,
  })
  root.add(right.arm)

  // Left arm holds the staff, kept vertical however the arm is posed.
  const upperL: Vec3 = [0, 0, -0.2]
  const foreL: Vec3 = [1.0, 0, 0]
  const left = buildArm(p, {
    name: 'armL',
    shoulder: [-0.19, 1.28, 0],
    upper: 0.17,
    fore: 0.15,
    rUpper: 0.05,
    rFore: 0.06,
    upperRot: upperL,
    foreRot: foreL,
    sleeve: m.clothAccent,
    glove: m.skin,
  })
  const staff = group('weapon', { rot: uprightRotation([upperL, foreL]) })
  staff.add(mesh(p.cyl(0.02, 0.02, 1.5, 6), m.wood, 'staffShaft', { pos: [0, -0.22, 0] }))
  staff.add(mesh(p.cone(0.025, 0.07, 6), m.trim, 'staffFerrule', { pos: [0, -0.99, 0], rot: [Math.PI, 0, 0] }))
  staff.add(mesh(p.sphere(0.06, 8, 6), m.trim, 'staffBoss', { pos: [0, 0.55, 0] }))
  staff.add(mesh(p.box(0.04, 0.28, 0.04), m.trim, 'staffCrossV', { pos: [0, 0.73, 0] }))
  staff.add(mesh(p.box(0.17, 0.04, 0.04), m.trim, 'staffCrossH', { pos: [0, 0.79, 0] }))
  staff.add(mesh(p.sphere(0.028, 6, 5), m.trim, 'staffCrossTip', { pos: [0, 0.89, 0] }))
  left.hand.add(staff)
  root.add(left.arm)

  return root
}
