import type { Group } from 'three'
import { group, mesh, uprightRotation } from '../PartBuilders'
import type { ModelContext, Vec3 } from '../PartBuilders'
import { buildArm, buildLegs } from './humanoid'

/**
 * ROOK: fortress guardian. A squat, broad-shouldered warrior in heavy plate:
 * crenellated great helm (a castle battlement on his head), pauldrons topped
 * with merlons, a tower shield with a battlemented top edge, and a
 * warhammer held upright. About 1.65 tall, the widest of the humanoids.
 */
export function buildRook(ctx: ModelContext): Group {
  const { parts: p, mat: m } = ctx
  const root = group('rook')

  const { legL, legR } = buildLegs(p, {
    hipY: 0.55,
    spread: 0.13,
    rTop: 0.1,
    rBottom: 0.082,
    leg: m.plate,
    boot: m.armour,
    greave: m.armour,
    bootLength: 0.24,
  })
  root.add(legL, legR)

  const torso = group('torso', { pos: [0, 0.55, 0] })
  torso.add(mesh(p.cyl(0.3, 0.22, 0.56, 12), m.armour, 'chest', { pos: [0, 0.3, 0], scale: [1, 1, 0.8] }))
  torso.add(mesh(p.cyl(0.24, 0.3, 0.2, 12), m.plate, 'tassets', { pos: [0, -0.03, 0], scale: [1, 1, 0.85] }))
  torso.add(mesh(p.cyl(0.235, 0.235, 0.06, 12), m.trim, 'belt', { pos: [0, 0.1, 0], scale: [1, 1, 0.82] }))
  torso.add(mesh(p.cyl(0.295, 0.295, 0.035, 12), m.trim, 'chestBand', { pos: [0, 0.45, 0], scale: [1, 1, 0.8] }))
  torso.add(mesh(p.box(0.14, 0.2, 0.03), m.trim, 'emblemFront', { pos: [0, 0.3, -0.24] }))
  torso.add(mesh(p.box(0.14, 0.2, 0.03), m.trim, 'emblemBack', { pos: [0, 0.3, 0.24] }))
  torso.add(mesh(p.cyl(0.14, 0.2, 0.1, 10), m.plate, 'gorget', { pos: [0, 0.62, 0] }))
  torso.add(p.crenels('tassetMerlon', m.plate, 0.27, 8, 0.1, 0.07, 0.05, -0.14))
  root.add(torso)

  const head = group('head', { pos: [0, 1.18, 0] })
  head.add(mesh(p.cyl(0.125, 0.14, 0.24, 12), m.armour, 'helm', { pos: [0, 0.14, 0] }))
  head.add(mesh(p.cyl(0.145, 0.145, 0.035, 12), m.trim, 'helmBand', { pos: [0, 0.27, 0] }))
  head.add(mesh(p.box(0.17, 0.028, 0.03), m.dark, 'visorSlit', { pos: [0, 0.17, -0.135] }))
  head.add(mesh(p.box(0.028, 0.14, 0.03), m.dark, 'visorBreath', { pos: [0, 0.08, -0.135] }))
  head.add(p.crenels('helmMerlon', m.armour, 0.1, 6, 0.065, 0.075, 0.045, 0.325))
  root.add(head)

  // Right arm: warhammer.
  const upperR: Vec3 = [0, 0, 0.08]
  const foreR: Vec3 = [0.95, 0, 0]
  const right = buildArm(p, {
    name: 'armR',
    shoulder: [0.3, 1.07, 0],
    upper: 0.22,
    fore: 0.2,
    rUpper: 0.06,
    rFore: 0.05,
    upperRot: upperR,
    foreRot: foreR,
    sleeve: m.plate,
    glove: m.armour,
    pauldron: { radius: 0.165, material: m.armour, trim: m.trim },
  })
  const hammer = group('weapon', { pos: [-0.09, 0, 0.02], rot: uprightRotation([upperR, foreR], [0.05, 0, -0.1]) })
  hammer.add(mesh(p.cyl(0.02, 0.02, 0.8, 6), m.wood, 'hammerShaft', { pos: [0, 0.22, 0] }))
  hammer.add(mesh(p.box(0.24, 0.17, 0.13), m.metal, 'hammerHead', { pos: [0, 0.66, 0] }))
  hammer.add(mesh(p.cone(0.05, 0.15, 6), m.trim, 'hammerSpike', { pos: [0, 0.8, 0] }))
  hammer.add(mesh(p.sphere(0.03, 6, 5), m.trim, 'hammerPommel', { pos: [0, -0.2, 0] }))
  right.hand.add(hammer)
  root.add(right.arm)

  // Left arm: tower shield with a battlemented top.
  const left = buildArm(p, {
    name: 'armL',
    shoulder: [-0.3, 1.07, 0],
    upper: 0.22,
    fore: 0.2,
    rUpper: 0.06,
    rFore: 0.05,
    upperRot: [0, 0, 0.12],
    foreRot: [0.95, 0, 0],
    sleeve: m.plate,
    glove: m.armour,
    pauldron: { radius: 0.14, material: m.armour, trim: m.trim },
  })
  const shield = group('shield', { pos: [0.1, 0.08, -0.09], rot: [0, 0.1, 0], scale: [0.9, 0.9, 0.9] })
  const tower = [
    [-0.15, -0.3],
    [0.15, -0.3],
    [0.15, 0.3],
    [0.1, 0.3],
    [0.1, 0.37],
    [0.05, 0.37],
    [0.05, 0.3],
    [-0.05, 0.3],
    [-0.05, 0.37],
    [-0.1, 0.37],
    [-0.1, 0.3],
    [-0.15, 0.3],
  ] as const
  shield.add(mesh(p.extrude('tower-shield', tower, 0.045, 0.01), m.plate, 'shieldPlate'))
  shield.add(mesh(p.box(0.2, 0.46, 0.012), m.clothAccent, 'shieldFace', { pos: [0, 0, -0.03] }))
  shield.add(mesh(p.box(0.04, 0.6, 0.014), m.trim, 'shieldBar', { pos: [0, 0, -0.04] }))
  shield.add(mesh(p.box(0.2, 0.04, 0.014), m.trim, 'shieldCross', { pos: [0, 0.1, -0.04] }))
  left.hand.add(shield)
  root.add(left.arm)

  return root
}
