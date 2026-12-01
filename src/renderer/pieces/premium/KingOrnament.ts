import { BufferGeometry, CatmullRomCurve3, ExtrudeGeometry, Matrix4, OctahedronGeometry, Shape, SphereGeometry, TubeGeometry, Vector3 } from 'three'
import { xform } from './KingMath'
import type { KingBatch } from './KingBatch'
import type { SkirtSpec } from './ClothGeometry'
import { skirtColumn, skirtPoint, skirtRow, tubeAlong } from './ClothGeometry'

/** A leaf: a pointed lens along +X, length 1, with a raised rim. */
export function leaf(curveSegments = 3): BufferGeometry {
  const s = new Shape()
  s.moveTo(0, 0)
  s.quadraticCurveTo(0.3, 0.34, 1, 0)
  s.quadraticCurveTo(0.3, -0.34, 0, 0)
  return new ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.005, bevelSegments: 1, curveSegments })
}

/** A tendril spiralling inwards from (0, 0): eye above the start, setting off towards +X. */
export function spiral(radius: number, tube: number, steps = 7, turns = 1.5, radial = 3): BufferGeometry {
  const pts: Vector3[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const a = -Math.PI / 2 + turns * Math.PI * 2 * t
    const r = radius * (1 - 0.84 * t ** 0.9)
    pts.push(new Vector3(Math.cos(a) * r, radius + Math.sin(a) * r, 0))
  }
  return new TubeGeometry(new CatmullRomCurve3(pts), steps, tube, radial, false)
}

/**
 * Frame whose Z axis points along `normal` and whose Y axis is as close to world up as possible, at `p`:
 * ornaments built in the XY plane (facing +Z) lie flat on the cloth there.
 */
export function surfaceMatrix(p: Vector3, normal: Vector3, push = 0.004): Matrix4 {
  const z = normal.clone().normalize()
  const up = Math.abs(z.y) > 0.95 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0)
  const x = new Vector3().crossVectors(up, z).normalize()
  const y = new Vector3().crossVectors(z, x)
  const m = new Matrix4().makeBasis(x, y, z)
  m.setPosition(p.clone().addScaledVector(z, push))
  return m
}

/** Outward horizontal normal of a skirt-like cloth at a point (good enough for embroidery on drapes). */
export function radialNormal(p: Vector3, tilt = 0.15): Vector3 {
  const n = new Vector3(p.x, 0, p.z)
  if (n.lengthSq() < 1e-8) n.set(0, 0, -1)
  n.normalize()
  n.y = tilt
  return n.normalize()
}

/**
 * An embroidered border running down the cloth at angle `a` (from `v0` to `v1`): a chain of gold lozenges joined
 * by a thin line, with a pair of small scrolls between every two lozenges.
 */
export function embroideredColumn(b: KingBatch, spec: SkirtSpec, a: number, v0: number, v1: number, step = 0.055, scale = 1): void {
  const line = skirtColumn(spec, a, 40, v0, v1)
  b.add(tubeAlong(line.map((p) => p.clone().addScaledVector(radialNormal(p, 0), 0.003)), 0.0022 * scale, 3, false, 28), 'gold')
  const n = Math.max(2, Math.floor(Math.abs(line[0]!.y - line[line.length - 1]!.y) / step))
  for (let i = 0; i <= n; i++) {
    const v = v0 + ((v1 - v0) * i) / n
    const p = skirtPoint(spec, a, v)
    const nrm = radialNormal(p)
    const base = surfaceMatrix(p, nrm, 0.006)
    b.add(new OctahedronGeometry(0.0125 * scale, 0), 'goldBright', new Matrix4().multiplyMatrices(base, xform(0, 0, 0, 0, 0, 0, 0.8, 1.35, 0.5)))
    if (i < n) {
      const vm = v + (v1 - v0) / n / 2
      const pm = skirtPoint(spec, a, vm)
      const mm = surfaceMatrix(pm, radialNormal(pm), 0.004)
      for (const s of [-1, 1]) b.add(spiral(0.014 * scale, 0.0018 * scale, 6, 1.3, 3), 'gold', new Matrix4().multiplyMatrices(mm, xform(s * 0.006, -0.012, 0, 0, 0, 0, s, 1, 1)))
    }
  }
}

/** A band along the cloth at height fraction `v`: two thin rails with small gold beads and leaves between them. */
export function embroideredBand(b: KingBatch, spec: SkirtSpec, v: number, count: number, gap = 0.028, scale = 1): void {
  const rowA = skirtRow(spec, v, count * 2)
  const rowB = skirtRow(spec, Math.min(0.995, v + gap / Math.max(0.2, Math.abs(spec.yBottom - spec.yTop))), count * 2)
  b.add(tubeAlong(rowA.map((p) => p.clone().addScaledVector(radialNormal(p, 0), 0.003)), 0.0028 * scale, 3, false, count * 2), 'goldBright')
  b.add(tubeAlong(rowB.map((p) => p.clone().addScaledVector(radialNormal(p, 0), 0.003)), 0.0022 * scale, 3, false, count * 2), 'gold')
  for (let i = 1; i < count; i++) {
    const p = skirtPoint(spec, spec.a0 + ((spec.a1 - spec.a0) * (i + 0.5)) / count, v + gap / 2 / Math.max(0.2, Math.abs(spec.yBottom - spec.yTop)))
    const m = surfaceMatrix(p, radialNormal(p), 0.005)
    if (i % 2 === 0) b.add(new SphereGeometry(0.0075 * scale, 6, 5), 'ruby', new Matrix4().multiplyMatrices(m, xform(0, 0, 0, 0, 0, 0, 1, 1, 0.6)))
    else b.add(leaf(2), 'goldBright', new Matrix4().multiplyMatrices(m, xform(-0.011, 0, 0, 0, 0, Math.PI / 2, 0.026 * scale, 0.026 * scale, 1)))
  }
}
