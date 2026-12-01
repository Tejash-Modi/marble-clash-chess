import {
  BoxGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Matrix4,
  Mesh,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import type { BufferGeometry, Material } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Collects many small parts (each with its own transform) and merges them into
 * ONE mesh per material. A whole ornate frame therefore costs a handful of draw
 * calls instead of hundreds, and everything is built once.
 */
export class PartBatch {
  private readonly parts = new Map<Material, BufferGeometry[]>()
  /** Geometries created here (the merged results are what the scene keeps). */
  triangles = 0

  /** Adds `geometry` (not kept: it is transformed, copied into the merge and disposed). */
  add(geometry: BufferGeometry, material: Material, matrix: Matrix4 = new Matrix4()): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    geometry.dispose()
    g.applyMatrix4(matrix)
    // Keep only the attributes every part has, so mergeGeometries accepts them.
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name)
    if (!g.attributes['uv']) g.setAttribute('uv', g.attributes['position']!.clone())
    const list = this.parts.get(material) ?? []
    list.push(g)
    this.parts.set(material, list)
    return this
  }

  /** One merged mesh per material, in a group. `cast`/`receive` set shadow flags. */
  build(name: string, cast = true, receive = true): Group {
    const group = new Group()
    group.name = name
    for (const [material, list] of this.parts) {
      const merged = mergeGeometries(list, false)
      for (const g of list) g.dispose()
      if (!merged) continue
      this.triangles += merged.attributes['position']!.count / 3
      const mesh = new Mesh(merged, material)
      mesh.name = `${name}-${material.name || 'part'}`
      mesh.castShadow = cast
      mesh.receiveShadow = receive
      mesh.raycast = () => {} // ornaments are never picked and never block the picker
      group.add(mesh)
    }
    this.parts.clear()
    return group
  }
}

const Q = new Quaternion()
const V = new Vector3()
const S = new Vector3()

/** Compose a matrix from position, Euler-ish rotations (x, y, z radians) and scale. */
export function xform(px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): Matrix4 {
  Q.setFromEuler(new Euler(rx, ry, rz, 'YXZ'))
  return new Matrix4().compose(V.set(px, py, pz), Q, S.set(sx, sy, sz))
}

// ---------------------------------------------------------------- filigree

/** A spiral scroll lying in the XY plane (z = 0), curling about (0,0) with a tail running to +X. Radius ~0.1. */
export function scrollGeometry(tube = 0.013, tubular = 20): BufferGeometry {
  const points: Vector3[] = []
  const turns = 1.55
  const steps = 14
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const a = Math.PI * 2 * turns * (1 - t) + 0.6
    const r = 0.012 + 0.105 * t ** 0.9
    points.push(new Vector3(Math.cos(a) * r, Math.sin(a) * r, 0))
  }
  // Tail leaving the outside of the spiral.
  const last = points[points.length - 1]!
  points.push(new Vector3(last.x + 0.09, last.y - 0.035, 0), new Vector3(last.x + 0.18, last.y - 0.01, 0))
  return new TubeGeometry(new CatmullRomCurve3(points), tubular, tube, 5, false)
}

/** Adds a mirrored scroll pair (an S/lyre motif) centred at the origin of `matrix`, in the XY plane. */
export function addScrollPair(batch: PartBatch, material: Material, matrix: Matrix4, bud?: Material): void {
  for (const flip of [1, -1]) {
    const m = new Matrix4().multiplyMatrices(matrix, xform(flip * 0.2, 0, 0, 0, 0, 0, flip, 1, 1))
    batch.add(scrollGeometry(), material, m)
  }
  // Join the two tails with a small bead, and a bud at each curl.
  batch.add(new SphereGeometry(0.022, 8, 6), bud ?? material, new Matrix4().multiplyMatrices(matrix, xform(0, -0.02, 0)))
}

// ------------------------------------------------------------------ spires

/** A turned finial: bulb, neck, collar, then a long needle with a ball at the tip. Base at y = 0. */
export function spireGeometry(height = 0.78): BufferGeometry {
  const h = height
  const profile = [
    [0.0, 0.0],
    [0.24, 0.0],
    [0.28, 0.04],
    [0.2, 0.09],
    [0.12, 0.13],
    [0.16, 0.18],
    [0.2, 0.25], // bulb
    [0.16, 0.32],
    [0.07, 0.38],
    [0.05, 0.42],
    [0.09, 0.45], // collar
    [0.05, 0.49],
    [0.03, h * 0.7],
    [0.012, h - 0.05],
    [0.0, h],
  ].map(([x, y]) => new Vector2(x as number, y as number))
  return new LatheGeometry(profile, 14)
}

// ------------------------------------------------------------------- crown

/** The crown emblem: extruded outline in the XY plane, facing +Z, about 0.4 wide. */
export function crownGeometry(): BufferGeometry {
  const s = new Shape()
  s.moveTo(-0.17, -0.09)
  s.lineTo(0.17, -0.09)
  s.lineTo(0.17, 0.0)
  s.lineTo(0.2, 0.15)
  s.lineTo(0.1, 0.06)
  s.lineTo(0.0, 0.2)
  s.lineTo(-0.1, 0.06)
  s.lineTo(-0.2, 0.15)
  s.lineTo(-0.17, 0.0)
  s.closePath()
  return new ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 1 })
}

export interface OrnamentMaterials {
  readonly gold: Material
  readonly goldBright: Material
  readonly goldDeep: Material
  readonly bronze: Material
  readonly blackMetal: Material
  readonly darkStone: Material
  readonly ivoryStone: Material
  readonly lionTan: Material
}

/** The central crown medallion: ring, dark field, crown, jewels and flanking scrollwork. Faces +Z, ~1.1 wide. */
export function buildMedallion(m: OrnamentMaterials): Group {
  const b = new PartBatch()
  b.add(new TorusGeometry(0.3, 0.04, 8, 36), m.gold)
  b.add(new TorusGeometry(0.37, 0.014, 6, 36), m.goldDeep)
  const disc = new CylinderGeometry(0.28, 0.28, 0.03, 32)
  disc.rotateX(Math.PI / 2)
  b.add(disc, m.blackMetal, xform(0, 0, -0.012))
  // crown + band jewels
  b.add(crownGeometry(), m.goldBright, xform(0, 0.02, 0.0))
  for (const [x, y] of [
    [-0.2, 0.15],
    [0, 0.2],
    [0.2, 0.15],
  ] as const) {
    b.add(new SphereGeometry(0.026, 8, 6), m.goldBright, xform(x, y + 0.02, 0.04))
  }
  for (const x of [-0.09, 0, 0.09]) b.add(new SphereGeometry(0.02, 8, 6), m.ivoryStone, xform(x, -0.05, 0.05))
  // studs on the ring
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    b.add(new SphereGeometry(0.02, 6, 5), m.goldBright, xform(Math.cos(a) * 0.37, Math.sin(a) * 0.37, 0.012))
  }
  // lower finial and top fleuron
  b.add(new ConeGeometry(0.05, 0.14, 4), m.gold, xform(0, -0.43, 0.01, 0, 0, Math.PI))
  b.add(new SphereGeometry(0.04, 8, 6), m.goldBright, xform(0, 0.43, 0.01))
  // flanking scrollwork
  for (const side of [-1, 1]) {
    for (const dy of [0.05, -0.09]) {
      addScrollPair(b, m.gold, xform(side * 0.62, dy, 0.01, 0, 0, 0, 0.95 * side, 0.95, 0.95), m.goldBright)
    }
  }
  return b.build('crown-medallion')
}

// -------------------------------------------------------------------- lion

/**
 * A seated lion facing +Z, ~0.95 tall and ~0.55 long, built only from
 * primitives: silhouette-first (upright chest, raised head, shaggy mane, folded
 * hind legs, curled tail). Pivot at the base centre.
 */
export function buildLion(m: OrnamentMaterials): Group {
  const b = new PartBatch()
  const body = m.lionTan
  const sphere = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, mat: Material = body): void => {
    b.add(new SphereGeometry(r, 14, 10), mat, xform(x, y, z, 0, 0, 0, sx, sy, sz))
  }
  // Powerful rear and an upright, deep chest.
  sphere(0.24, 0, 0.3, -0.14, 1.05, 0.95, 1.25) // haunch / rear body
  sphere(0.23, 0, 0.5, 0.04, 1.05, 1.25, 1) // chest
  for (const s of [-1, 1]) {
    sphere(0.12, s * 0.2, 0.13, -0.02, 0.8, 1, 1.7) // folded hind leg
    b.add(new CylinderGeometry(0.075, 0.085, 0.5, 10), body, xform(s * 0.12, 0.25, 0.2)) // thick foreleg
    sphere(0.095, s * 0.12, 0.04, 0.27, 1.05, 0.6, 1.5) // paw
    for (const c of [-1, 0, 1]) sphere(0.02, s * 0.12 + c * 0.04, 0.03, 0.37, 1, 0.8, 1.4, m.goldDeep) // claws
  }
  b.add(new CylinderGeometry(0.15, 0.2, 0.22, 12), body, xform(0, 0.67, 0.08)) // neck
  // Mane: a big shaggy mass behind and around the head, ringed with tufts; the face stands clear in front.
  b.add(new IcosahedronGeometry(0.3, 1), m.goldDeep, xform(0, 0.78, -0.06, 0, 0, 0, 1.15, 1.2, 0.72))
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2
    const dir = new Vector3(Math.cos(a), Math.sin(a), -0.15).normalize()
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir)
    const pos = new Vector3(Math.cos(a) * 0.34, 0.8 + Math.sin(a) * 0.34, -0.03)
    b.add(new ConeGeometry(0.075, 0.22, 5), m.gold, new Matrix4().compose(pos, q, new Vector3(1, 1, 1)))
  }
  // Head with a strong muzzle, brow and ears.
  sphere(0.16, 0, 0.8, 0.1, 1.08, 0.95, 0.95) // head
  sphere(0.1, 0, 0.74, 0.25, 1.35, 0.78, 1.3) // broad muzzle
  b.add(new BoxGeometry(0.075, 0.045, 0.045), m.blackMetal, xform(0, 0.785, 0.35)) // nose
  b.add(new IcosahedronGeometry(0.22, 1), m.goldDeep, xform(0, 0.58, 0.07, 0, 0, 0, 1.25, 0.85, 0.8)) // chest ruff
  b.add(new BoxGeometry(0.28, 0.04, 0.08), body, xform(0, 0.875, 0.22, 0.25, 0, 0)) // brow ridge
  for (const s of [-1, 1]) {
    sphere(0.027, s * 0.07, 0.83, 0.27, 1, 1, 1, m.blackMetal) // eye
    sphere(0.045, s * 0.14, 0.95, 0.04, 1, 1, 0.7, m.gold) // ear
  }
  // Tail: curls out from the rear, tufted in gold.
  const tail = new CatmullRomCurve3([new Vector3(0, 0.14, -0.32), new Vector3(0.16, 0.05, -0.44), new Vector3(0.3, 0.12, -0.4), new Vector3(0.32, 0.3, -0.3)])
  b.add(new TubeGeometry(tail, 12, 0.035, 6, false), body)
  sphere(0.06, 0.32, 0.34, -0.28, 0.9, 1.4, 0.9, m.gold)
  const group = b.build('lion')
  group.scale.setScalar(1.1)
  return group
}

/** A carved pedestal for a lion: stepped block with gold bands. */
export function buildPedestal(m: OrnamentMaterials, half: number, bottom: number, top: number): Group {
  const b = new PartBatch()
  const h = top - bottom
  b.add(new BoxGeometry(half * 2, h, half * 2), m.darkStone, xform(0, bottom + h / 2, 0))
  b.add(new BoxGeometry(half * 2 + 0.1, 0.07, half * 2 + 0.1), m.gold, xform(0, bottom + 0.035, 0))
  b.add(new BoxGeometry(half * 2 + 0.12, 0.08, half * 2 + 0.12), m.gold, xform(0, top - 0.04, 0))
  b.add(new BoxGeometry(half * 2 + 0.05, 0.03, half * 2 + 0.05), m.goldBright, xform(0, top - 0.11, 0))
  return b.build('pedestal')
}
