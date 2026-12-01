import { CylinderGeometry, ExtrudeGeometry, Group, Matrix4, Shape, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { xform } from './KingMath'
import type { ModelContext } from '../PartBuilders'
import { slotGroup } from './KingBatch'
import type { KingBatch } from './KingBatch'
import { HIP_Y, PED_H, PED_RADIUS } from './KingLayout'
import { leaf, spiral, surfaceMatrix } from './KingOrnament'

function crownShape(): Shape {
  const s = new Shape()
  const pts: Array<[number, number]> = [
    [-0.05, -0.02],
    [0.05, -0.02],
    [0.055, 0.0],
    [0.052, 0.035],
    [0.036, 0.01],
    [0.025, 0.05],
    [0.012, 0.014],
    [0, 0.064],
    [-0.012, 0.014],
    [-0.025, 0.05],
    [-0.036, 0.01],
    [-0.052, 0.035],
    [-0.055, 0.0],
  ]
  pts.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)))
  s.closePath()
  return s
}

/**
 * The royal pedestal: a stepped black-marble plinth with gold mouldings, a drum carrying a ring of gold scrolls
 * and a crown medallion at the front, and a gold-rimmed top plate. Radius PED_RADIUS, height PED_H.
 */
function buildPedestal(b: KingBatch): void {
  const R = PED_RADIUS
  // Stone body.
  b.add(new CylinderGeometry(R - 0.015, R, 0.03, 56), 'stone', xform(0, 0.015, 0))
  b.add(new CylinderGeometry(R - 0.04, R - 0.04, 0.055, 56), 'stone', xform(0, 0.0575, 0))
  b.add(new CylinderGeometry(R - 0.05, R - 0.04, 0.02, 56), 'stone', xform(0, 0.095, 0))
  b.add(new CylinderGeometry(R - 0.065, R - 0.055, 0.025, 56), 'stone', xform(0, 0.1175, 0))
  // Gold mouldings.
  b.add(new TorusGeometry(R - 0.006, 0.0085, 6, 44), 'goldBright', xform(0, 0.032, 0, Math.PI / 2))
  b.add(new TorusGeometry(R - 0.04, 0.007, 6, 44), 'gold', xform(0, 0.03, 0, Math.PI / 2))
  b.add(new TorusGeometry(R - 0.04, 0.007, 6, 44), 'gold', xform(0, 0.087, 0, Math.PI / 2))
  b.add(new TorusGeometry(R - 0.05, 0.0075, 6, 44), 'goldBright', xform(0, 0.107, 0, Math.PI / 2))
  b.add(new TorusGeometry(R - 0.067, 0.0085, 6, 44), 'goldBright', xform(0, PED_H - 0.002, 0, Math.PI / 2))
  b.add(new TorusGeometry(R - 0.067, 0.0035, 4, 44), 'goldDark', xform(0, PED_H + 0.004, 0, Math.PI / 2))
  // A ring of gold scrolls round the drum: mirrored spiral pairs joined by a leaf, skipping the medallion at the front.
  const rd = R - 0.04 + 0.003
  const units = 18
  for (let i = 0; i < units; i++) {
    const a = ((i + 0.5) / units) * Math.PI * 2
    const front = Math.min(a, Math.PI * 2 - a) // angular distance from the front (a = 0 is -Z)
    if (front < 0.34) continue
    const pos = new Vector3(Math.sin(a) * rd, 0.0575, -Math.cos(a) * rd)
    const m = surfaceMatrix(pos, new Vector3(pos.x, 0, pos.z), 0.0)
    for (const s of [-1, 1]) b.add(spiral(0.015, 0.0028, 8, 1.3), 'gold', new Matrix4().multiplyMatrices(m, xform(s * 0.006, -0.026, 0, 0, 0, 0, s, 1, 1)))
    b.add(leaf(2), 'goldBright', new Matrix4().multiplyMatrices(m, xform(-0.012, -0.002, 0, 0, 0, 0, 0.026, 0.026, 1)))
  }
  // Crown medallion at the front of the drum: a gold ring round a dark field holding a small gold crown.
  const mf = xform(0, 0.0575, -(rd + 0.002))
  b.add(new TorusGeometry(0.036, 0.0065, 8, 28), 'goldBright', mf)
  b.add(new TorusGeometry(0.047, 0.0032, 6, 28), 'gold', mf)
  const field = new CylinderGeometry(0.034, 0.034, 0.008, 24)
  field.rotateX(Math.PI / 2)
  b.add(field, 'recess', new Matrix4().multiplyMatrices(mf, xform(0, 0, 0.001)))
  b.add(new ExtrudeGeometry(crownShape(), { depth: 0.008, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1, curveSegments: 1 }), 'goldBright', new Matrix4().multiplyMatrices(mf, xform(0, -0.005, -0.012, 0, Math.PI, 0)))
  for (const x of [-0.016, 0, 0.016]) b.add(new SphereGeometry(0.0042, 6, 5), x === 0 ? 'pearl' : 'ruby', new Matrix4().multiplyMatrices(mf, xform(x, -0.014, -0.014)))
  for (const s of [-1, 1]) {
    b.add(spiral(0.014, 0.0026, 8, 1.3), 'gold', new Matrix4().multiplyMatrices(mf, xform(s * 0.05, -0.012, 0, 0, 0, 0, s, 1, 1)))
    b.add(leaf(2), 'goldBright', new Matrix4().multiplyMatrices(mf, xform(s * 0.052, 0.0, 0, 0, 0, s > 0 ? 0.6 : Math.PI - 0.6, 0.03, 0.03, 1)))
  }
  // Four small jewels set into the top plate's rim.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8
    b.add(new SphereGeometry(0.0085, 8, 6), i % 2 ? 'pearl' : 'ruby', xform(Math.sin(a) * (R - 0.067), PED_H + 0.002, -Math.cos(a) * (R - 0.067), 0, 0, 0, 1, 0.7, 1))
  }
}

export function buildKingPedestal(ctx: ModelContext): Group {
  return slotGroup(ctx, 'pk-pedestal', 'pedestal', buildPedestal, { cast: ['stone'], pick: ['stone'] })
}

const ANKLE_Y = PED_H + 0.1

/** An ornate armoured boot and greave, in leg space (the leg pivots at the hip). */
function buildLegPart(b: KingBatch): void {
  const len = HIP_Y - ANKLE_Y
  const toLeg = (worldY: number): number => worldY - HIP_Y
  // Hidden thigh and shin under the robe.
  b.add(new CylinderGeometry(0.07, 0.05, len, 12), 'robeShade', xform(0, -len / 2, 0))
  // Silver greave on the lower shin with gold knee-cop.
  b.add(new CylinderGeometry(0.052, 0.045, 0.3, 14), 'silver', xform(0, toLeg(ANKLE_Y + 0.23), 0))
  b.add(new SphereGeometry(0.058, 12, 8), 'silver', xform(0, toLeg(ANKLE_Y + 0.4), -0.012, 0, 0, 0, 1, 0.8, 1))
  b.add(new TorusGeometry(0.056, 0.0065, 6, 18), 'goldBright', xform(0, toLeg(ANKLE_Y + 0.37), 0, Math.PI / 2))
  b.add(new TorusGeometry(0.05, 0.0065, 6, 18), 'goldBright', xform(0, toLeg(ANKLE_Y + 0.1), 0, Math.PI / 2))
  // Boot: ankle cuff, foot, pointed toe cap with gold edge, sole and straps.
  b.add(new CylinderGeometry(0.047, 0.05, 0.08, 14), 'boot', xform(0, toLeg(ANKLE_Y + 0.045), 0.0))
  b.add(new SphereGeometry(1, 16, 10), 'boot', xform(0, toLeg(PED_H + 0.04), -0.07, 0, 0, 0, 0.05, 0.04, 0.13))
  b.add(new SphereGeometry(1, 12, 8), 'goldBright', xform(0, toLeg(PED_H + 0.04), -0.185, 0, 0, 0, 0.034, 0.03, 0.05))
  b.add(new CylinderGeometry(0.052, 0.054, 0.016, 14), 'goldDark', xform(0, toLeg(PED_H + 0.01), -0.0, 0, 0, 0, 1, 1, 2.2))
  for (const y of [0.025, 0.065]) b.add(new TorusGeometry(0.05, 0.005, 6, 16), 'gold', xform(0, toLeg(ANKLE_Y + y - 0.03), -0.0, Math.PI / 2))
  b.add(new SphereGeometry(0.009, 8, 6), 'ruby', xform(0, toLeg(ANKLE_Y + 0.045), -0.05, 0, 0, 0, 1, 1, 0.6))
}

/** A leg: pivots at the hip (`legL`/`legR`), ends in a boot on the pedestal. */
export function buildKingLeg(ctx: ModelContext, name: 'legL' | 'legR'): Group {
  const side: 1 | -1 = name === 'legR' ? 1 : -1
  const leg = new Group()
  leg.name = name
  leg.position.set(side * 0.1, HIP_Y, 0)
  const body = slotGroup(ctx, `pk-${name}`, `${name}Boot`, buildLegPart, { cast: ['boot', 'silver'] })
  leg.add(body)
  return leg
}
