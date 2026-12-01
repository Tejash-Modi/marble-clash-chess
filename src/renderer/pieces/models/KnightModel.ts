import type { Group } from 'three'
import { group, mesh, uprightRotation } from '../PartBuilders'
import type { ModelContext, Vec3 } from '../PartBuilders'
import { buildArm, buildKiteShield } from './humanoid'

/** The mount is shifted back so its head, not its rump, takes the forward overhang. */
const HORSE_Z = 0.09
/** Neck leans forward by this angle from vertical; the head droops from its tip. */
const NECK_TILT = 0.5
const NECK_LEN = 0.36
const NECK_BASE: Vec3 = [0, 0.8, -0.2]

/**
 * KNIGHT: armoured lancer on a barded warhorse. The horse has a body, arched
 * neck with mane, head with ears and bridle, a tail and four separately
 * jointed legs under a caparison. The rider has a plumed armet, breastplate,
 * a kite shield on the left arm and an upright lance with a pennant in the
 * right. About 1.95 tall to the plume, 2.1 to the lance tip. Every vertex stays
 * within 0.49 of the origin axis so the mount fits its square at any yaw.
 */
export function buildKnight(ctx: ModelContext): Group {
  const { parts: p, mat: m } = ctx
  const root = group('knight')

  // ---- Horse --------------------------------------------------------------
  const horse = group('horse', { pos: [0, 0, HORSE_Z] })
  const body = group('horseBody')
  body.add(mesh(p.sphere(0.2, 12, 8), m.horse, 'barrel', { pos: [0, 0.69, 0.0], scale: [0.9, 0.98, 1.6] }))
  body.add(mesh(p.sphere(0.175, 10, 8), m.horse, 'horseChest', { pos: [0, 0.75, -0.2], scale: [0.9, 1.1, 0.9] }))
  body.add(mesh(p.sphere(0.185, 10, 8), m.horse, 'rump', { pos: [0, 0.74, 0.19], scale: [0.9, 1.0, 0.95] }))
  // Caparison: cloth flaps hanging at both flanks, trimmed, with a hem of tassels.
  for (const [side, x] of [['L', -0.172], ['R', 0.172]] as const) {
    body.add(mesh(p.box(0.03, 0.22, 0.4), m.clothAccent, `flap${side}`, { pos: [x, 0.66, 0.01], rot: [0, 0, -Math.sign(x) * 0.08] }))
    body.add(mesh(p.box(0.036, 0.03, 0.4), m.trim, `flapTrim${side}`, { pos: [x * 1.04, 0.55, 0.01] }))
    for (let i = 0; i < 5; i++) {
      body.add(mesh(p.cone(0.02, 0.07, 5), m.trim, `tassel${side}${i}`, { pos: [x * 1.04, 0.51, -0.15 + i * 0.075], rot: [Math.PI, 0, 0] }))
    }
  }
  body.add(mesh(p.box(0.28, 0.03, 0.46), m.clothAccent, 'blanket', { pos: [0, 0.87, 0.01] }))
  body.add(mesh(p.box(0.15, 0.05, 0.2), m.leather, 'saddle', { pos: [0, 0.9, 0.03] }))
  body.add(mesh(p.box(0.15, 0.1, 0.04), m.leather, 'saddleBack', { pos: [0, 0.94, 0.13] }))
  horse.add(body)

  // Neck leans forward along d = (0, cos t, -sin t).
  const dir: Vec3 = [0, Math.cos(NECK_TILT), -Math.sin(NECK_TILT)]
  const neckMid: Vec3 = [NECK_BASE[0], NECK_BASE[1] + dir[1] * (NECK_LEN / 2), NECK_BASE[2] + dir[2] * (NECK_LEN / 2)]
  const neckTop: Vec3 = [NECK_BASE[0], NECK_BASE[1] + dir[1] * NECK_LEN, NECK_BASE[2] + dir[2] * NECK_LEN]
  const neck = group('horseNeck')
  neck.add(mesh(p.cyl(0.085, 0.14, NECK_LEN, 9), m.horse, 'neckBone', { pos: neckMid, rot: [-NECK_TILT, 0, 0] }))
  neck.add(mesh(p.box(0.19, 0.04, 0.05), m.trim, 'collarStrap', { pos: [neckMid[0], neckMid[1] - 0.05, neckMid[2] + 0.0], rot: [-NECK_TILT, 0, 0] }))
  horse.add(neck)

  const mane = group('horseMane')
  for (let i = 0; i < 8; i++) {
    const t = 0.05 + (i / 7) * 0.9
    // Crest direction: up and back, perpendicular to the neck.
    const c: Vec3 = [0, Math.sin(NECK_TILT), Math.cos(NECK_TILT)]
    const py = NECK_BASE[1] + dir[1] * NECK_LEN * t + c[1] * 0.085
    const pz = NECK_BASE[2] + dir[2] * NECK_LEN * t + c[2] * 0.085
    mane.add(mesh(p.cone(0.046, 0.19, 5), m.hair, `maneTuft${i}`, { pos: [0, py, pz], rot: [NECK_TILT + 0.5, 0, 0] }))
  }
  horse.add(mane)

  // Head droops forward-down from the neck tip along h = (0, -0.8, -0.6).
  const horseHead = group('horseHead', { pos: neckTop })
  const headLen = 0.24
  const hd: Vec3 = [0, -0.8, -0.6]
  const headTilt = Math.atan2(0.6, 0.8)
  horseHead.add(mesh(p.cyl(0.085, 0.052, headLen, 8), m.horse, 'skull', { pos: [0, (hd[1] * headLen) / 2, (hd[2] * headLen) / 2], rot: [headTilt, 0, 0] }))
  horseHead.add(mesh(p.sphere(0.056, 7, 5), m.horse, 'muzzle', { pos: [0, hd[1] * headLen, hd[2] * headLen] }))
  horseHead.add(mesh(p.cyl(0.075, 0.075, 0.022, 8), m.trim, 'bridle', { pos: [0, hd[1] * headLen * 0.62, hd[2] * headLen * 0.62], rot: [headTilt, 0, 0] }))
  horseHead.add(mesh(p.box(0.08, 0.16, 0.015), m.metal, 'chamfron', { pos: [0, hd[1] * headLen * 0.4, hd[2] * headLen * 0.4 - 0.035], rot: [headTilt, 0, 0] }))
  for (const [side, x] of [['L', -0.045], ['R', 0.045]] as const) {
    horseHead.add(mesh(p.cone(0.032, 0.125, 5), m.horse, `ear${side}`, { pos: [x, 0.06, 0.03] }))
    horseHead.add(mesh(p.sphere(0.012, 5, 4), m.dark, `eye${side}`, { pos: [x * 1.6, -0.03, -0.04] }))
  }
  horse.add(horseHead)

  const tail = group('horseTail', { pos: [0, 0.82, 0.27] })
  tail.add(mesh(p.limb(0.06, 0.018, 0.42, 6), m.hair, 'tailCore', { rot: [-0.2, 0, 0] }))
  tail.add(mesh(p.limb(0.045, 0.014, 0.36, 6), m.hair, 'tailSide', { pos: [0.025, 0, 0.01], rot: [-0.25, 0, 0.12] }))
  horse.add(tail)

  const legSpec: ReadonlyArray<readonly [string, number, number]> = [
    ['legFL', -0.09, -0.19],
    ['legFR', 0.09, -0.19],
    ['legBL', -0.09, 0.19],
    ['legBR', 0.09, 0.19],
  ]
  for (const [name, x, z] of legSpec) {
    const leg = group(name, { pos: [x, 0.62, z] })
    leg.add(mesh(p.limb(0.088, 0.058, 0.3, 8), m.horse, `${name}Upper`))
    const lower = group(`${name}Lower`, { pos: [0, -0.3, 0] })
    lower.add(mesh(p.sphere(0.056, 7, 5), m.horse, `${name}Joint`))
    lower.add(mesh(p.limb(0.05, 0.04, 0.27, 8), m.horse, `${name}Cannon`))
    lower.add(mesh(p.cyl(0.045, 0.058, 0.05, 8), m.dark, `${name}Hoof`, { pos: [0, -0.295, 0] }))
    leg.add(lower)
    horse.add(leg)
  }
  root.add(horse)

  // ---- Rider --------------------------------------------------------------
  const rider = group('rider', { pos: [0, 0, HORSE_Z - 0.02] })

  const torso = group('torso', { pos: [0, 0.95, 0] })
  torso.add(mesh(p.cyl(0.175, 0.13, 0.42, 10), m.armour, 'chest', { pos: [0, 0.25, 0], scale: [1, 1, 0.75] }))
  torso.add(mesh(p.cyl(0.14, 0.17, 0.12, 10), m.plate, 'faulds', { pos: [0, -0.01, 0], scale: [1, 1, 0.8] }))
  torso.add(mesh(p.box(0.17, 0.3, 0.02), m.clothAccent, 'surcoatFront', { pos: [0, 0.2, -0.108] }))
  torso.add(mesh(p.box(0.17, 0.3, 0.02), m.clothAccent, 'surcoatBack', { pos: [0, 0.2, 0.108] }))
  torso.add(mesh(p.cyl(0.14, 0.14, 0.04, 10), m.trim, 'belt', { pos: [0, 0.08, 0], scale: [1, 1, 0.78] }))
  rider.add(torso)

  const cape = group('cape', { pos: [0, 1.36, 0.1] })
  cape.add(mesh(p.cloth(0.26, 0.42, 0.55, 0.14), m.cape, 'cloak'))
  rider.add(cape)

  for (const [name, sign] of [['legL', -1], ['legR', 1]] as const) {
    const thigh = group(name, { pos: [sign * 0.13, 0.95, 0], rot: [1.15, 0, sign * 0.5] })
    thigh.add(mesh(p.limb(0.062, 0.048, 0.26, 7), m.plate, `${name}Thigh`))
    const shin = group(`${name}Shin`, { pos: [0, -0.26, 0], rot: [-1.2, 0, -sign * 0.45] })
    shin.add(mesh(p.limb(0.048, 0.04, 0.26, 7), m.armour, `${name}Greave`))
    shin.add(mesh(p.box(0.08, 0.07, 0.17), m.armour, `${name}Boot`, { pos: [0, -0.28, -0.04] }))
    thigh.add(shin)
    rider.add(thigh)
  }

  const head = group('head', { pos: [0, 1.38, 0] })
  head.add(mesh(p.cyl(0.05, 0.06, 0.05, 8), m.plate, 'gorget'))
  const armet = [
    [0.085, 0.02],
    [0.105, 0.09],
    [0.1, 0.18],
    [0.065, 0.26],
    [0.0, 0.29],
  ] as const
  head.add(mesh(p.lathe('knight-armet', armet, 10), m.armour, 'armet'))
  head.add(mesh(p.box(0.12, 0.025, 0.03), m.dark, 'visorSlit', { pos: [0, 0.15, -0.098] }))
  head.add(mesh(p.box(0.03, 0.1, 0.03), m.metal, 'visorBar', { pos: [0, 0.1, -0.098] }))
  const plume = group('plume', { pos: [0, 0.28, 0.02] })
  const feathers = [m.trim, m.clothAccent, m.cape, m.trim] as const
  feathers.forEach((material, i) => {
    plume.add(mesh(p.sphere(0.04, 6, 5), material, `plume${i}`, { pos: [0, 0.05 + i * 0.045, 0.04 + i * 0.05], scale: [0.55, 1.3, 1.1] }))
  })
  head.add(plume)
  rider.add(head)

  // Right arm: lance, kept upright with a slight forward lean.
  const upperR: Vec3 = [0, 0, 0.4]
  const foreR: Vec3 = [1.0, 0, 0]
  const right = buildArm(p, {
    name: 'armR',
    shoulder: [0.21, 1.3, 0],
    upper: 0.16,
    fore: 0.15,
    rUpper: 0.042,
    rFore: 0.036,
    upperRot: upperR,
    foreRot: foreR,
    sleeve: m.plate,
    glove: m.armour,
    pauldron: { radius: 0.085, material: m.armour },
  })
  const lance = group('weapon', { rot: uprightRotation([upperR, foreR], [-0.1, 0, 0]) })
  lance.add(mesh(p.cyl(0.016, 0.024, 1.25, 6), m.wood, 'lanceShaft', { pos: [0, 0.225, 0] }))
  lance.add(mesh(p.cone(0.026, 0.14, 6), m.metal, 'lanceHead', { pos: [0, 0.92, 0] }))
  lance.add(mesh(p.cone(0.065, 0.09, 8), m.trim, 'lanceGuard', { pos: [0, 0.1, 0], rot: [Math.PI, 0, 0] }))
  const pennant = [
    [0, 0],
    [0, 0.14],
    [-0.22, 0.07],
  ] as const
  lance.add(mesh(p.extrude('lance-pennant', pennant, 0.012), m.clothAccent, 'pennant', { pos: [0, 0.72, 0] }))
  right.hand.add(lance)
  rider.add(right.arm)

  // Left arm: shield turned to show its face to the side.
  const upperL: Vec3 = [0, 0, -0.3]
  const foreL: Vec3 = [0.7, 0, 0]
  const left = buildArm(p, {
    name: 'armL',
    shoulder: [-0.21, 1.3, 0],
    upper: 0.16,
    fore: 0.15,
    rUpper: 0.042,
    rFore: 0.036,
    upperRot: upperL,
    foreRot: foreL,
    sleeve: m.plate,
    glove: m.armour,
    pauldron: { radius: 0.085, material: m.armour },
  })
  const shield = buildKiteShield(ctx, 'shield', 0.95)
  shield.rotation.set(...uprightRotation([upperL, foreL], [0, Math.PI / 2, 0]))
  shield.position.set(-0.03, -0.01, -0.01)
  left.hand.add(shield)
  rider.add(left.arm)

  root.add(rider)
  return root
}
