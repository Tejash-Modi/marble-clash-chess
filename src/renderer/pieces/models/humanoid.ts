import type { Group, Material } from 'three'
import { group, mesh } from '../PartBuilders'
import type { ModelContext, Parts, Vec3 } from '../PartBuilders'

export interface ArmSpec {
  name: 'armL' | 'armR'
  /** Shoulder joint position in the piece's space. */
  shoulder: Vec3
  upper: number
  fore: number
  rUpper: number
  rFore: number
  /** Rotation of the whole arm at the shoulder (about X: forward/back, about Z: out/in). */
  upperRot: Vec3
  /** Extra rotation of the forearm at the elbow. */
  foreRot: Vec3
  sleeve: Material
  glove: Material
  /** Optional shoulder armour: radius of a squashed pauldron sphere. */
  pauldron?: { radius: number; material: Material; trim?: Material }
}

export interface BuiltArm {
  /** Pivots at the shoulder. Contains the upper arm and (nested) the forearm. */
  arm: Group
  /** Pivots at the elbow. */
  fore: Group
  /** Empty group at the wrist: attach held items here. */
  hand: Group
}

/** Two-segment arm: `armX` > `armXFore` > `armXHand`. */
export function buildArm(p: Parts, s: ArmSpec): BuiltArm {
  const arm = group(s.name, { pos: s.shoulder, rot: s.upperRot })
  arm.add(mesh(p.limb(s.rUpper, s.rUpper * 0.82, s.upper), s.sleeve, `${s.name}Upper`))
  arm.add(mesh(p.sphere(s.rUpper * 1.05, 8, 6), s.sleeve, `${s.name}Elbow`, { pos: [0, -s.upper, 0] }))
  if (s.pauldron) {
    const { radius, material, trim } = s.pauldron
    arm.add(mesh(p.sphere(radius, 10, 7), material, `${s.name}Pauldron`, { pos: [0, 0.01, 0], scale: [1.05, 0.75, 1.05] }))
    if (trim) arm.add(mesh(p.cyl(radius * 0.7, radius * 0.9, radius * 0.18, 10), trim, `${s.name}PauldronTrim`, { pos: [0, -radius * 0.3, 0] }))
  }
  const fore = group(`${s.name}Fore`, { pos: [0, -s.upper, 0], rot: s.foreRot })
  fore.add(mesh(p.limb(s.rFore, s.rFore * 0.8, s.fore), s.sleeve, `${s.name}ForeBone`))
  fore.add(mesh(p.sphere(s.rFore * 1.25, 8, 6), s.glove, `${s.name}Fist`, { pos: [0, -s.fore, 0] }))
  const hand = group(`${s.name}Hand`, { pos: [0, -s.fore, 0] })
  fore.add(hand)
  arm.add(fore)
  return { arm, fore, hand }
}

export interface LegSpec {
  hipY: number
  spread: number
  rTop: number
  rBottom: number
  leg: Material
  boot: Material
  /** Optional shin armour. */
  greave?: Material
  bootLength?: number
}

/** Legs pivot at the hip and end in a boot whose sole is at y = 0. */
export function buildLegs(p: Parts, s: LegSpec): { legL: Group; legR: Group } {
  const bootH = 0.08
  const length = s.hipY - bootH
  const bootLen = s.bootLength ?? 0.2
  const make = (name: 'legL' | 'legR', sign: -1 | 1): Group => {
    const leg = group(name, { pos: [sign * s.spread, s.hipY, 0] })
    leg.add(mesh(p.limb(s.rTop, s.rBottom, length), s.leg, `${name}Bone`))
    if (s.greave) {
      leg.add(mesh(p.cyl(s.rBottom * 1.25, s.rBottom * 1.1, length * 0.42, 8), s.greave, `${name}Greave`, { pos: [0, -length * 0.72, 0] }))
      leg.add(mesh(p.sphere(s.rBottom * 1.3, 8, 6), s.greave, `${name}Knee`, { pos: [0, -length * 0.5, -s.rBottom * 0.4] }))
    }
    leg.add(mesh(p.box(s.rBottom * 2.5, bootH, bootLen), s.boot, `${name}Boot`, { pos: [0, -length - bootH / 2, -bootLen * 0.2] }))
    return leg
  }
  return { legL: make('legL', -1), legR: make('legR', 1) }
}

/** Pointed kite shield, `scale` 1 = 0.26 wide x 0.5 tall. Face points to -Z. */
export function buildKiteShield(ctx: ModelContext, name: string, scale = 1): Group {
  const { parts: p, mat: m } = ctx
  const g = group(name, { scale: [scale, scale, scale] })
  const outline = [
    [-0.13, 0.24],
    [0.13, 0.24],
    [0.13, 0.04],
    [0, -0.26],
    [-0.13, 0.04],
  ] as const
  const face = [
    [-0.095, 0.2],
    [0.095, 0.2],
    [0.095, 0.05],
    [0, -0.2],
    [-0.095, 0.05],
  ] as const
  g.add(mesh(p.extrude('kite-border', outline, 0.035, 0.008), m.plate, `${name}Border`))
  g.add(mesh(p.extrude('kite-face', face, 0.05, 0.006), m.clothAccent, `${name}Face`, { pos: [0, 0, -0.004] }))
  g.add(mesh(p.box(0.035, 0.3, 0.012), m.trim, `${name}Stripe`, { pos: [0, 0.02, -0.032] }))
  g.add(mesh(p.sphere(0.04, 8, 6), m.trim, `${name}Boss`, { pos: [0, 0.1, -0.03], scale: [1, 1, 0.6] }))
  return g
}
