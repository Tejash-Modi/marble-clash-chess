import { ConeGeometry, Group, LatheGeometry, Matrix4, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import { xform } from './KingMath'
import type { ModelContext } from '../PartBuilders'
import { drapedSkirt, skirtColumn, skirtRow, tubeAlong } from './ClothGeometry'
import type { SkirtSpec } from './ClothGeometry'
import { slotGroup } from './KingBatch'
import type { KingBatch } from './KingBatch'

/** Head-space layout (the head group pivots at the base of the neck; +Y up, the face looks towards -Z). */
export const HEAD = {
  /** Centre of the mask ellipsoid. */
  centreY: 0.1,
  rx: 0.09,
  ry: 0.128,
  rz: 0.092,
  /** Where the crown band sits. */
  crownY: 0.205,
} as const

const gauss = (x: number, s: number): number => Math.exp(-(x * x) / (2 * s * s))

/**
 * Sculpts a humanoid mask on an ellipsoid: a brow ridge, a nose with a bridge and tip, sunken eye sockets,
 * cheekbones with hollow cheeks, a mouth line and a chin. (u, w) are the face coordinates, both -1..1.
 */
function relief(u: number, w: number): number {
  let d = 0
  d += 0.016 * gauss(u, 0.1) * gauss(w + 0.02, 0.4) // nose bridge and body
  d += 0.017 * gauss(u, 0.16) * gauss(w + 0.24, 0.1) // nose tip
  for (const s of [-1, 1]) {
    d -= 0.02 * gauss(u - s * 0.43, 0.17) * gauss(w - 0.17, 0.11) // eye sockets
    d += 0.017 * gauss(u - s * 0.62, 0.16) * gauss(w + 0.1, 0.16) // cheekbones
    d -= 0.011 * gauss(u - s * 0.5, 0.16) * gauss(w + 0.45, 0.14) // hollow cheeks
    d += 0.01 * gauss(u - s * 0.2, 0.12) * gauss(w + 0.34, 0.08) // nostril wings
  }
  d += 0.02 * gauss(w - 0.34, 0.07) * Math.min(1, 1.4 - Math.abs(u)) // brow ridge
  d -= 0.008 * gauss(w + 0.56, 0.035) * gauss(u, 0.4) // mouth line
  d += 0.008 * gauss(w + 0.62, 0.08) * gauss(u, 0.3) // lips
  d += 0.02 * gauss(w + 0.82, 0.1) * gauss(u, 0.3) // chin
  return d
}

/** A point on the face surface for face coordinates (u, w), lifted off it by `lift`. */
function maskPoint(u: number, w: number, lift = 0): Vector3 {
  const nx = u * 0.8
  const ny = w * 0.95
  const nz = -Math.sqrt(Math.max(0.0001, 1 - nx * nx - ny * ny))
  const dir = new Vector3(nx, ny, nz).normalize()
  const d = relief(u, w) + lift
  return new Vector3(dir.x * (HEAD.rx + d), HEAD.centreY + dir.y * (HEAD.ry + d), dir.z * (HEAD.rz + d))
}

function maskGeometry(): BufferGeometry {
  const geo = new SphereGeometry(1, 44, 32)
  const pos = geo.getAttribute('position')
  const v = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const front = Math.min(1, Math.max(0, (-v.z - 0.1) / 0.5)) // 0 at the sides and back, 1 at the front
    const u = Math.max(-1, Math.min(1, v.x / 0.8))
    const w = Math.max(-1, Math.min(1, v.y / 0.95))
    const d = front * relief(u, w)
    pos.setXYZ(i, v.x * (HEAD.rx + d), HEAD.centreY + v.y * (HEAD.ry + d), v.z * (HEAD.rz + d))
  }
  geo.computeVertexNormals()
  return geo
}

function arc(b: KingBatch, slot: 'gold' | 'goldBright' | 'goldDark', pts: Array<[number, number]>, radius = 0.0028, lift = 0.0035): void {
  b.add(tubeAlong(pts.map(([u, w]) => maskPoint(u, w, lift)), radius, 4, false, pts.length * 3), slot)
}

function buildMaskPart(b: KingBatch): void {
  b.add(maskGeometry(), 'mask')
  // Eye recesses (dark) and the gold rims around them.
  for (const s of [-1, 1]) {
    const c = maskPoint(s * 0.43, 0.17, -0.002)
    b.add(new SphereGeometry(0.0215, 12, 8), 'recess', xform(c.x, c.y, c.z + 0.001, 0, 0, s * 0.2, 1.45, 0.62, 0.34))
    const rim: Array<[number, number]> = []
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      rim.push([s * 0.43 + Math.cos(a) * 0.17, 0.17 + Math.sin(a) * 0.075])
    }
    b.add(tubeAlong(rim.map(([u, w]) => maskPoint(u, w, 0.003)), 0.0016, 4, true, 36), 'gold')
  }
  // Brow band and forehead filigree.
  arc(b, 'goldBright', [[-0.86, 0.36], [-0.5, 0.42], [0, 0.45], [0.5, 0.42], [0.86, 0.36]], 0.0032)
  arc(b, 'gold', [[0, 0.5], [0, 0.66], [0, 0.82]], 0.0026)
  for (const s of [-1, 1]) {
    arc(b, 'gold', [[s * 0.06, 0.56], [s * 0.2, 0.62], [s * 0.34, 0.7], [s * 0.4, 0.82]], 0.0022)
    arc(b, 'gold', [[s * 0.08, 0.5], [s * 0.28, 0.52], [s * 0.5, 0.58], [s * 0.66, 0.66]], 0.002)
    // Curling cheek ornament.
    const curl: Array<[number, number]> = []
    for (let i = 0; i <= 14; i++) {
      const t = i / 14
      const a = Math.PI * 0.2 + t * Math.PI * 3.1
      const r = 0.2 * (1 - t * 0.82)
      curl.push([s * 0.62 + s * Math.cos(a) * r, -0.12 + Math.sin(a) * r * 0.8])
    }
    b.add(tubeAlong(curl.map(([u, w]) => maskPoint(u, w, 0.004)), 0.0022, 4, false, 40), 'goldBright')
    arc(b, 'gold', [[s * 0.72, 0.1], [s * 0.8, 0.0], [s * 0.82, -0.2], [s * 0.7, -0.45]], 0.002)
  }
  // Lips and the nose ridge line.
  arc(b, 'goldDark', [[-0.16, -0.575], [-0.05, -0.565], [0.05, -0.565], [0.16, -0.575]], 0.0022, 0.0028)
  arc(b, 'gold', [[0, 0.1], [0, -0.05], [0, -0.17]], 0.0018, 0.0075)
  // Neck (a dark steel gorget) and gold collar rings.
  b.add(new SphereGeometry(1, 20, 12), 'silverDark', xform(0, 0.0, 0.0, 0, 0, 0, 0.062, 0.05, 0.062))
  for (const y of [0.014, -0.004]) b.add(new TorusGeometry(0.058, 0.005, 6, 24), 'goldDark', xform(0, y, 0, Math.PI / 2))
}

/** A tall spear-headed crown spire: collar, slim stem and a leaf-shaped head, base at y = 0. */
function spireGeometry(h: number): BufferGeometry {
  const profile = [
    [0, 0],
    [0.017, 0],
    [0.019, 0.008],
    [0.013, 0.016],
    [0.008, 0.026],
    [0.0062, h * 0.4],
    [0.0055, h - 0.085],
    [0.014, h - 0.065],
    [0.02, h - 0.045],
    [0.013, h - 0.022],
    [0.0, h],
  ].map(([x, y]) => new Vector2(x as number, y as number))
  const geo = new LatheGeometry(profile, 10)
  geo.scale(1, 1, 0.55) // flatten into a blade-like head
  return geo
}

function buildCrownPart(b: KingBatch): void {
  const R = 0.105
  const band = [
    [R - 0.006, 0],
    [R + 0.004, 0.004],
    [R + 0.004, 0.011],
    [R - 0.002, 0.015],
    [R - 0.002, 0.034],
    [R + 0.005, 0.038],
    [R + 0.005, 0.047],
    [R - 0.007, 0.052],
  ].map(([x, y]) => new Vector2(x as number, y as number))
  b.add(new LatheGeometry(band, 48), 'gold')
  // Dark recessed band between two gold rails.
  const recess = [
    [R - 0.003, 0.016],
    [R + 0.0005, 0.017],
    [R + 0.0005, 0.033],
    [R - 0.003, 0.034],
  ].map(([x, y]) => new Vector2(x as number, y as number))
  b.add(new LatheGeometry(recess, 48), 'recess')
  // Jewels on the band: rubies at the cardinal points, pearls between.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    const slot = i % 4 === 0 ? 'ruby' : 'pearl'
    b.add(new SphereGeometry(slot === 'ruby' ? 0.0075 : 0.005, 7, 5), slot, xform(Math.sin(a) * (R + 0.002), 0.0255, -Math.cos(a) * (R + 0.002), 0, 0, 0, 1, 1, 0.8))
  }
  // Spires: tall at the front (a = 0 faces -Z), shorter around the back, all fanning outwards.
  const heights = [0.4, 0.33, 0.33, 0.27, 0.27, 0.21, 0.21, 0.17, 0.17, 0.15]
  const angles = [0, 0.42, -0.42, 0.88, -0.88, 1.36, -1.36, 1.9, -1.9, Math.PI]
  angles.forEach((a, i) => {
    const h = heights[i]!
    const lean = i === 0 ? 0.14 : 0.2
    const base = xform(Math.sin(a) * (R + 0.004), 0.047, -Math.cos(a) * (R + 0.004), 0, a, 0)
    b.add(spireGeometry(h), 'goldBright', new Matrix4().multiplyMatrices(base, xform(0, 0, 0, -lean, 0, 0)))
    b.add(new SphereGeometry(0.0085, 7, 5), 'ruby', new Matrix4().multiplyMatrices(base, xform(0, 0.03, -0.006, 0, 0, 0, 1, 1, 0.8)))
  })
  // Small points between the spires.
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2
    b.add(new ConeGeometry(0.01, 0.045, 5), 'gold', xform(Math.sin(a) * (R + 0.002), 0.07, -Math.cos(a) * (R + 0.002)))
  }
}

/** The hood and the veil strands, in head space. */
const HOOD: SkirtSpec = { a0: 0.36 * Math.PI, a1: 1.64 * Math.PI, yTop: 0.2, yBottom: -0.12, rTop: 0.1, rBottom: 0.265, curve: 1.15, folds: 8, foldAmp: 0.09, twist: 0.5, phase: 0.6, hemWave: 0.03, radial: 44, rows: 16 }
const strand = (side: 1 | -1): SkirtSpec => ({
  a0: side > 0 ? 0.36 * Math.PI : -0.66 * Math.PI,
  a1: side > 0 ? 0.66 * Math.PI : -0.36 * Math.PI,
  yTop: 0.03,
  yBottom: -0.4,
  rTop: 0.115,
  rBottom: 0.265,
  curve: 1.2,
  folds: 7,
  foldAmp: 0.1,
  twist: -0.4,
  phase: side * 1.3,
  hemWave: 0.025,
  radial: 14,
  rows: 22,
})

function buildVeilPart(b: KingBatch): void {
  // White cap over the crown of the head.
  b.add(new SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), 'veil', xform(0, 0.215, 0.006, 0, 0, 0, 0.104, 0.1, 0.108))
  b.add(drapedSkirt(HOOD), 'veil')
  for (const side of [-1, 1] as const) b.add(drapedSkirt(strand(side)), 'veil')
  // Gold embroidered edges: the face opening, the hem and the strand borders.
  for (const a of [HOOD.a0, HOOD.a1]) b.add(tubeAlong(skirtColumn(HOOD, a, 20, 0, 1), 0.0034, 4), 'gold')
  b.add(tubeAlong(skirtRow(HOOD, 1, 40), 0.0034, 4), 'goldBright')
  b.add(tubeAlong(skirtRow(HOOD, 0.9, 32), 0.0022, 3), 'goldDark')
  for (const side of [-1, 1] as const) {
    const st = strand(side)
    for (const a of [st.a0, st.a1]) b.add(tubeAlong(skirtColumn(st, a, 14, 0, 1), 0.003, 4), 'gold')
    b.add(tubeAlong(skirtRow(st, 1, 12), 0.0034, 4), 'goldBright')
    const row = skirtRow(st, 0.93, 8)
    for (let i = 1; i < 8; i++) {
      const p = row[i]!
      b.add(new ConeGeometry(0.006, 0.018, 4), 'goldBright', xform(p.x, p.y, p.z, Math.PI, 0, 0))
    }
  }
  // Scalloped beading on the hood hem.
  skirtRow(HOOD, 0.96, 24).forEach((p, i) => {
    if (i % 2 === 0) b.add(new SphereGeometry(0.0052, 5, 4), 'goldBright', xform(p.x, p.y, p.z))
  })
}

/** The Premium King's head: sculpted mask, multi-spire crown, hood and hanging veil. Named parts: `mask`, `crown`, `veil`. */
export function buildKingHead(ctx: ModelContext): Group {
  const head = new Group()
  head.name = 'head'
  head.add(slotGroup(ctx, 'pk-mask', 'mask', buildMaskPart, { pick: ['mask'] }))
  const crown = slotGroup(ctx, 'pk-crown', 'crown', buildCrownPart, { cast: ['gold', 'goldBright'] })
  crown.position.y = HEAD.crownY
  head.add(crown)
  head.add(slotGroup(ctx, 'pk-veil', 'veil', buildVeilPart, { cast: ['veil'], pick: ['veil'] }))
  return head
}
