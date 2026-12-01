import { BoxGeometry, BufferGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, Matrix4, SphereGeometry, TorusGeometry, TubeGeometry, Vector3 } from 'three'
import { xform } from './KingMath'
import { uprightRotation } from '../PartBuilders'
import type { ModelContext } from '../PartBuilders'
import { drapedSkirt, skirtRow, tubeAlong } from './ClothGeometry'
import type { SkirtSpec } from './ClothGeometry'
import { slotGroup } from './KingBatch'
import type { KingBatch } from './KingBatch'
import { ARM_FORE, ARM_REST, ARM_UPPER, GRIP_L_Y, GRIP_R_Y, GRIP_Z, SHOULDER_X, SHOULDER_Y, SWORD_TILT } from './KingLayout'
import { leaf, spiral, surfaceMatrix } from './KingOrnament'

type Side = 'armR' | 'armL'

const UPPER_SLEEVE: SkirtSpec = { a0: -Math.PI, a1: Math.PI, yTop: 0.03, yBottom: -ARM_UPPER + 0.01, rTop: 0.075, rBottom: 0.098, curve: 1.2, folds: 8, foldAmp: 0.07, twist: 0.5, phase: 0.4, hemWave: 0.004, radial: 28, rows: 6 }
const BELL_SLEEVE: SkirtSpec = { a0: -Math.PI, a1: Math.PI, yTop: 0.0, yBottom: -ARM_FORE + 0.03, rTop: 0.062, rBottom: 0.125, curve: 1.3, folds: 7, foldAmp: 0.055, twist: 0.5, phase: 1.1, hemWave: 0.006, radial: 32, rows: 10 }

/** Layered silver shoulder armour: three overlapping shells with gold rims and an embossed gold rosette and scrolls. */
function buildPauldron(b: KingBatch, r: number): void {
  const shells = [
    { y: 0.05, rad: r * 0.86, sy: 0.55 },
    { y: 0.0, rad: r * 0.98, sy: 0.5 },
    { y: -0.05, rad: r * 1.1, sy: 0.46 },
  ]
  for (const sh of shells) {
    b.add(new SphereGeometry(sh.rad, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), 'silver', xform(0, sh.y, 0, 0, 0, 0, 1.08, sh.sy, 1.0))
    b.add(new TorusGeometry(sh.rad * 1.0, 0.0065, 5, 28), 'goldBright', xform(0, sh.y + 0.001, 0, Math.PI / 2, 0, 0, 1.08, 1.0, 1.0 / 1.08 * 1.0))
  }
  // Embossed ornament on the crown of the shell.
  const top = shells[0]!
  b.add(new SphereGeometry(0.02, 12, 8), 'ruby', xform(0, top.y + top.rad * top.sy + 0.004, 0, 0, 0, 0, 1, 0.8, 1))
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    b.add(leaf(2), 'goldBright', new Matrix4().multiplyMatrices(xform(0, top.y + top.rad * top.sy - 0.002, 0, 0, -a, 0), xform(0.016, 0, 0, 0, 0, -0.05, 0.05, 0.05, 1)))
  }
  // Six scrolls curling over the shoulder, each lying on the shell.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2
    const phi = 0.78
    const pos = new Vector3(Math.sin(phi) * Math.cos(a) * top.rad * 1.08, top.y + Math.cos(phi) * top.rad * top.sy, Math.sin(phi) * Math.sin(a) * top.rad)
    const nrm = new Vector3(Math.sin(phi) * Math.cos(a) / 1.08, Math.cos(phi) / top.sy, Math.sin(phi) * Math.sin(a)).normalize()
    b.add(spiral(0.026, 0.0035, 8, 1.4), 'gold', new Matrix4().multiplyMatrices(surfaceMatrix(pos, nrm, 0.003), xform(-0.01, -0.014, 0)))
  }
}

function buildUpperArm(b: KingBatch): void {
  b.add(new CylinderGeometry(0.052, 0.046, ARM_UPPER, 12), 'silver', xform(0, -ARM_UPPER / 2, 0))
  b.add(drapedSkirt(UPPER_SLEEVE), 'robe')
  b.add(tubeAlong(skirtRow(UPPER_SLEEVE, 1, 40), 0.004, 5, true), 'goldBright')
  b.add(tubeAlong(skirtRow(UPPER_SLEEVE, 0.9, 40), 0.0028, 4, true), 'goldDark')
  b.add(new SphereGeometry(0.056, 12, 8), 'robeShade', xform(0, -ARM_UPPER, 0))
}

function buildBellSleeve(b: KingBatch): void {
  b.add(drapedSkirt(BELL_SLEEVE), 'robe')
  b.add(tubeAlong(skirtRow(BELL_SLEEVE, 1, 48), 0.0045, 5, true), 'goldBright')
  b.add(tubeAlong(skirtRow(BELL_SLEEVE, 0.92, 48), 0.003, 4, true), 'gold')
  b.add(tubeAlong(skirtRow(BELL_SLEEVE, 0.1, 40), 0.0035, 4, true), 'gold')
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const p = skirtRow(BELL_SLEEVE, 0.84, 12)[i]!
    b.add(new SphereGeometry(0.0055, 6, 5), i % 3 === 0 ? 'ruby' : 'goldBright', xform(p.x * 1.01, p.y, p.z * 1.01))
    void a
  }
}

/** The armoured forearm inside the sleeve, the gauntlet cuff and the string of gold beads round the wrist. */
function buildVambrace(b: KingBatch): void {
  b.add(new CylinderGeometry(0.042, 0.034, ARM_FORE - 0.02, 12), 'silver', xform(0, -(ARM_FORE - 0.02) / 2 - 0.02, 0))
  const wristY = -ARM_FORE + 0.045
  b.add(new CylinderGeometry(0.04, 0.036, 0.05, 14), 'silverDark', xform(0, wristY, 0))
  for (const y of [wristY + 0.027, wristY - 0.027]) b.add(new TorusGeometry(0.039, 0.005, 6, 20), 'goldBright', xform(0, y, 0, Math.PI / 2))
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2
    b.add(new SphereGeometry(0.0072, 8, 6), 'goldBright', xform(Math.cos(a) * 0.048, wristY + 0.045, Math.sin(a) * 0.048))
  }
}

/** A gripping fist round a vertical grip (hand-local: the grip axis is +Y through the origin; the back of the hand faces +Z). */
function buildFist(b: KingBatch, side: 1 | -1): void {
  // Four fingers wrapped round the grip, each with a knuckle stud on the outside, and a thumb across the top.
  for (let i = 0; i < 4; i++) {
    const y = -0.03 + i * 0.02
    b.add(new TorusGeometry(0.0235, 0.0105, 8, 18, Math.PI * 1.55), 'silverDark', xform(0, y, 0, Math.PI / 2, 0, -Math.PI * 0.2 * side + (side > 0 ? 0 : Math.PI * 0.2)))
    b.add(new SphereGeometry(0.0075, 6, 5), 'goldDark', xform(side * 0.026, y, -0.012))
  }
  b.add(new TorusGeometry(0.0225, 0.0105, 8, 12, Math.PI * 1.1), 'silver', xform(0, 0.056, 0, Math.PI / 2, 0, Math.PI * 0.7))
  // The back of the hand: an armoured plate over the knuckles with a gold edge.
  b.add(new BoxGeometry(0.052, 0.088, 0.016), 'silver', xform(0, 0.012, 0.026, 0.0, 0, 0))
  b.add(new BoxGeometry(0.056, 0.006, 0.02), 'goldBright', xform(0, 0.057, 0.026))
  b.add(new BoxGeometry(0.056, 0.006, 0.02), 'goldBright', xform(0, -0.033, 0.026))
  b.add(new SphereGeometry(0.008, 8, 6), 'ruby', xform(0, 0.012, 0.036, 0, 0, 0, 1, 1, 0.6))
}

function bladeGeometry(length: number): BufferGeometry {
  const stations = 30
  const positions: number[] = []
  const wAt = (t: number): number => (t < 0.82 ? 0.027 - 0.003 * t : 0.0245 * (1 - ((t - 0.82) / 0.18) ** 1.2))
  const tAt = (t: number): number => (t < 0.88 ? 0.0062 : 0.0062 * (1 - (t - 0.88) / 0.12))
  const ring = (t: number): Vector3[] => {
    const y = -t * length
    const w = wAt(t)
    const th = tAt(t)
    return [new Vector3(-w, y, 0), new Vector3(0, y, th), new Vector3(w, y, 0), new Vector3(0, y, -th)]
  }
  for (let i = 0; i < stations; i++) {
    const a = ring(i / stations)
    const c = ring((i + 1) / stations)
    for (let k = 0; k < 4; k++) {
      const p0 = a[k]!
      const p1 = a[(k + 1) % 4]!
      const q0 = c[k]!
      const q1 = c[(k + 1) % 4]!
      positions.push(p0.x, p0.y, p0.z, q0.x, q0.y, q0.z, p1.x, p1.y, p1.z, p1.x, p1.y, p1.z, q0.x, q0.y, q0.z, q1.x, q1.y, q1.z)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.computeVertexNormals()
  return g
}

/** The ceremonial greatsword in the sword frame: origin at the right fist, +Y up the grip, the blade pointing down. */
function buildSword(b: KingBatch): void {
  // Grip with gold wire rings, pommel, guard.
  b.add(new CylinderGeometry(0.0135, 0.0135, 0.23, 12), 'grip', xform(0, 0.04, 0))
  for (let i = 0; i < 8; i++) b.add(new TorusGeometry(0.0145, 0.0023, 5, 14), 'gold', xform(0, -0.06 + i * 0.027, 0, Math.PI / 2))
  b.add(new SphereGeometry(0.03, 14, 10), 'goldBright', xform(0, 0.185, 0, 0, 0, 0, 1, 0.9, 1))
  b.add(new TorusGeometry(0.026, 0.006, 6, 18), 'gold', xform(0, 0.16, 0, Math.PI / 2))
  b.add(new ConeGeometry(0.012, 0.03, 8), 'goldBright', xform(0, 0.225, 0))
  b.add(new SphereGeometry(0.009, 8, 6), 'ruby', xform(0, 0.188, -0.027, 0, 0, 0, 1, 1, 0.6))
  // Cross-guard: a block, two recurved arms ending in scrolls, jewels and downward quillons.
  b.add(new BoxGeometry(0.052, 0.036, 0.034), 'gold', xform(0, -0.1, 0))
  b.add(new SphereGeometry(0.014, 10, 8), 'ruby', xform(0, -0.1, -0.021, 0, 0, 0, 1, 1, 0.6))
  for (const s of [-1, 1]) {
    const arm = new CatmullRomCurve3([new Vector3(s * 0.02, -0.1, 0), new Vector3(s * 0.075, -0.108, 0), new Vector3(s * 0.125, -0.094, 0), new Vector3(s * 0.15, -0.062, 0)])
    b.add(new TubeGeometry(arm, 16, 0.0085, 6, false), 'goldBright')
    b.add(new SphereGeometry(0.0125, 8, 6), 'gold', xform(s * 0.152, -0.058, 0))
    b.add(spiral(0.011, 0.0028, 8, 1.3), 'gold', xform(s * 0.062, -0.128, 0, 0, 0, 0, s, 1, 1))
    b.add(leaf(2), 'goldBright', xform(s * 0.03, -0.118, 0, 0, 0, s > 0 ? -1.2 : Math.PI + 1.2, 0.07, 0.07, 1))
  }
  // Blade: a faceted lens section, a gold fuller on each face, a gold ricasso block and engraved lozenges.
  const length = 0.93
  b.add(bladeGeometry(length), 'blade', xform(0, -0.118, 0))
  for (const z of [-1, 1]) b.add(new BoxGeometry(0.007, length * 0.74, 0.0016), 'gold', xform(0, -0.118 - length * 0.42, z * 0.0072))
  b.add(new BoxGeometry(0.056, 0.03, 0.016), 'goldDark', xform(0, -0.135, 0))
  for (let i = 0; i < 4; i++) for (const z of [-1, 1]) b.add(new ConeGeometry(0.006, 0.02, 4), 'goldBright', xform(0, -0.19 - i * 0.045, z * 0.0075))
}

export interface BuiltKingArm {
  readonly arm: Group
  readonly hand: Group
}

/**
 * One arm: pauldron, upper sleeve, elbow, bell sleeve, armoured forearm with bead bracelet and a gripping fist,
 * in the rest pose that brings both fists to the sword grip. Named parts: `armR`/`armL` (shoulder pivot),
 * `armXFore` (elbow), `armXHand` (fist), `armXPauldron`, `armXUpper`, `armXSleeve`, `armXBrace`, `armXFist`.
 */
export function buildKingArm(ctx: ModelContext, name: Side): BuiltKingArm {
  const side: 1 | -1 = name === 'armR' ? 1 : -1
  const rest = ARM_REST[name]
  const arm = new Group()
  arm.name = name
  arm.position.set(side * SHOULDER_X, SHOULDER_Y, 0)
  arm.rotation.set(rest.upper[0], rest.upper[1], rest.upper[2])

  const pauldron = slotGroup(ctx, `pk-${name}-pauldron`, `${name}Pauldron`, (b) => buildPauldron(b, 0.15), { cast: ['silver'], pick: ['silver'] })
  const upright = uprightRotation([rest.upper])
  pauldron.rotation.set(upright[0], upright[1], upright[2])
  pauldron.position.set(side * 0.012, 0.015, 0)
  arm.add(pauldron)
  arm.add(slotGroup(ctx, `pk-${name}-upper`, `${name}Upper`, buildUpperArm, { cast: ['robe'] }))

  const fore = new Group()
  fore.name = `${name}Fore`
  fore.position.y = -ARM_UPPER
  fore.rotation.set(rest.fore[0], rest.fore[1], rest.fore[2])
  fore.add(slotGroup(ctx, `pk-${name}-sleeve`, `${name}Sleeve`, buildBellSleeve, { cast: ['robe'] }))
  fore.add(slotGroup(ctx, `pk-${name}-brace`, `${name}Brace`, buildVambrace))
  const hand = new Group()
  hand.name = `${name}Hand`
  hand.position.y = -ARM_FORE
  // Keep the fist (and the sword it holds) upright and tilted with the sword whatever the arm does at rest.
  const handRot = uprightRotation([rest.upper, rest.fore], [SWORD_TILT, 0, 0])
  hand.rotation.set(handRot[0], handRot[1], handRot[2])
  hand.add(slotGroup(ctx, `pk-${name}-fist`, `${name}Fist`, (b) => buildFist(b, side)))
  fore.add(hand)
  arm.add(fore)
  return { arm, hand }
}

/** The sword, attached to the right hand (`weapon`): its blade points down, planted in front of the robes. */
export function buildKingSword(ctx: ModelContext): Group {
  const sword = slotGroup(ctx, 'pk-sword', 'weapon', buildSword, { cast: ['blade', 'gold', 'goldBright'] })
  return sword
}

/** World-space check helpers used by tests: where the fists and the sword tip should be. */
export const SWORD_LAYOUT = {
  gripR: new Vector3(0, GRIP_R_Y, GRIP_Z),
  gripL: new Vector3(0, GRIP_L_Y, GRIP_Z),
  bladeLength: 0.93 + 0.118,
}
