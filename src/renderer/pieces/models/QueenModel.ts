import type { Group } from 'three'
import { group, mesh, uprightRotation } from '../PartBuilders'
import type { ModelContext, Vec3 } from '../PartBuilders'
import { buildArm } from './humanoid'

/**
 * QUEEN: regal sorceress-queen. Where the king is broad and armoured, she is
 * tall and narrow with a flared gown, a radiant spiked crown, a fan-shaped
 * collar, spiked shoulder ornaments and a long hanging mantle. One arm is held
 * open, the other carries a tall ceremonial staff topped with an orb and horns.
 * About 1.95 tall.
 */
export function buildQueen(ctx: ModelContext): Group {
  const { parts: p, mat: m } = ctx
  const root = group('queen')

  const gown = [
    [0, 0],
    [0.36, 0],
    [0.37, 0.03],
    [0.33, 0.25],
    [0.26, 0.55],
    [0.17, 0.85],
    [0.12, 1.02],
    [0.14, 1.1],
    [0.18, 1.22],
    [0.2, 1.3],
    [0.13, 1.38],
    [0.06, 1.42],
  ] as const
  const torso = group('torso')
  torso.add(mesh(p.lathe('queen-gown', gown, 14), m.cloth, 'gown'))
  torso.add(mesh(p.cyl(0.372, 0.372, 0.045, 14), m.trim, 'gownHem', { pos: [0, 0.03, 0] }))
  const bodice = [
    [0.125, 1.0],
    [0.15, 1.1],
    [0.19, 1.22],
    [0.205, 1.3],
    [0.13, 1.4],
  ] as const
  torso.add(mesh(p.lathe('queen-bodice', bodice, 14), m.armour, 'bodice'))
  torso.add(mesh(p.cyl(0.13, 0.13, 0.04, 14), m.trim, 'waistBand', { pos: [0, 1.01, 0] }))
  torso.add(mesh(p.box(0.13, 0.7, 0.02), m.clothAccent, 'gownPanelFront', { pos: [0, 0.62, -0.215], rot: [0.28, 0, 0] }))
  torso.add(mesh(p.box(0.07, 0.2, 0.02), m.trim, 'bodiceEmblem', { pos: [0, 1.22, -0.2] }))
  torso.add(mesh(p.halfPipe(0.24, 0.12, 0.3, 10), m.cloth, 'collarFan', { pos: [0, 1.5, 0.03], rot: [-0.25, 0, 0] }))
  // Spiked shoulder ornaments, fixed to the torso (the arms move separately).
  for (const [name, sign] of [['L', -1], ['R', 1]] as const) {
    torso.add(mesh(p.sphere(0.085, 8, 6), m.plate, `shoulder${name}`, { pos: [sign * 0.21, 1.32, 0], scale: [1, 0.7, 1] }))
    torso.add(mesh(p.cone(0.045, 0.24, 6), m.trim, `shoulderSpike${name}`, { pos: [sign * 0.27, 1.43, 0], rot: [0, 0, -sign * 0.7] }))
    torso.add(mesh(p.cone(0.03, 0.15, 6), m.trim, `shoulderSpikeLow${name}`, { pos: [sign * 0.3, 1.3, 0], rot: [0, 0, -sign * 1.35] }))
  }
  root.add(torso)

  const cape = group('cape', { pos: [0, 1.36, 0.1] })
  cape.add(mesh(p.cloth(0.34, 0.62, 0.98, 0.2), m.cape, 'mantle'))
  root.add(cape)

  const head = group('head', { pos: [0, 1.42, 0] })
  head.add(mesh(p.cyl(0.045, 0.055, 0.06, 8), m.skin, 'neck'))
  head.add(mesh(p.sphere(0.085, 10, 8), m.skin, 'face', { pos: [0, 0.12, 0] }))
  head.add(mesh(p.sphere(0.092, 10, 8), m.hair, 'hairCap', { pos: [0, 0.145, 0.02], scale: [1, 1, 0.95] }))
  head.add(mesh(p.cone(0.105, 0.6, 8), m.hair, 'hairLong', { pos: [0, -0.15, 0.08], rot: [Math.PI, 0, 0], scale: [1, 1, 0.55] }))
  // Radiant crown: a band with a fan of outward-leaning spikes.
  const crown = group('crown', { pos: [0, 0.225, 0] })
  crown.add(mesh(p.cyl(0.1, 0.1, 0.05, 12), m.trim, 'crownBand'))
  const spikes = 9
  for (let i = 0; i < spikes; i++) {
    const pivot = group(`crownPivot${i}`, { rot: [0, (i / spikes) * Math.PI * 2, 0] })
    const tall = i % 2 === 0 ? 0.26 : 0.17
    pivot.add(mesh(p.cone(0.022, tall, 5), m.trim, `crownSpike${i}`, { pos: [0, 0.025 + tall / 2, 0.095], rot: [0.32, 0, 0] }))
    crown.add(pivot)
  }
  crown.add(mesh(p.sphere(0.024, 6, 5), m.clothAccent, 'crownJewel', { pos: [0, 0.01, -0.104] }))
  head.add(crown)
  root.add(head)

  // Right arm held open, wide trumpet sleeve.
  const right = buildArm(p, {
    name: 'armR',
    shoulder: [0.2, 1.3, 0],
    upper: 0.17,
    fore: 0.15,
    rUpper: 0.04,
    rFore: 0.075,
    upperRot: [0, 0, 0.55],
    foreRot: [0.55, 0, 0.2],
    sleeve: m.cloth,
    glove: m.skin,
  })
  root.add(right.arm)

  // Left arm holds the staff.
  const upperL: Vec3 = [0, 0, -0.25]
  const foreL: Vec3 = [0.9, 0, 0]
  const left = buildArm(p, {
    name: 'armL',
    shoulder: [-0.2, 1.3, 0],
    upper: 0.17,
    fore: 0.15,
    rUpper: 0.04,
    rFore: 0.075,
    upperRot: upperL,
    foreRot: foreL,
    sleeve: m.cloth,
    glove: m.skin,
  })
  const staff = group('weapon', { rot: uprightRotation([upperL, foreL]) })
  staff.add(mesh(p.cyl(0.018, 0.018, 1.62, 6), m.plate, 'staffShaft', { pos: [0, -0.14, 0] }))
  staff.add(mesh(p.cone(0.022, 0.06, 6), m.trim, 'staffFerrule', { pos: [0, -0.97, 0], rot: [Math.PI, 0, 0] }))
  staff.add(mesh(p.sphere(0.08, 8, 6), m.clothAccent, 'staffOrb', { pos: [0, 0.74, 0] }))
  staff.add(mesh(p.cyl(0.05, 0.05, 0.03, 8), m.trim, 'staffCollar', { pos: [0, 0.68, 0] }))
  for (const [name, sign] of [['L', -1], ['R', 1]] as const) {
    staff.add(mesh(p.cone(0.034, 0.34, 6), m.trim, `staffHorn${name}`, { pos: [sign * 0.1, 0.86, 0], rot: [0, 0, -sign * 0.55] }))
  }
  staff.add(mesh(p.cone(0.026, 0.14, 6), m.trim, 'staffSpire', { pos: [0, 0.92, 0] }))
  left.hand.add(staff)
  root.add(left.arm)

  return root
}
