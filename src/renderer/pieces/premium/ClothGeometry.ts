import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, TubeGeometry, Vector3 } from 'three'

/**
 * Draped cloth as real geometry: a skirt-like surface of revolution (full circle or a sector) whose radius is
 * modulated by several fold waves that grow towards the hem, whose hem undulates and can be lifted, and whose
 * folds twist as they fall. Angles are measured from the FRONT (-Z) around the vertical axis: a = 0 is the
 * front, a = PI the back; x = r sin a, z = -r cos a.
 */
export interface SkirtSpec {
  /** Sector start / end angle (end - start = 2 PI makes a full ring). */
  readonly a0: number
  readonly a1: number
  readonly yTop: number
  readonly yBottom: number
  readonly rTop: number
  readonly rBottom: number
  /** Radius profile exponent (> 1 keeps the upper part narrow and flares at the hem). */
  readonly curve?: number
  /** Number of main fold waves around a full circle. */
  readonly folds: number
  /** Fold depth as a fraction of the radius at the hem. */
  readonly foldAmp: number
  /** Twist of the folds with height (radians over the whole height). */
  readonly twist?: number
  readonly phase?: number
  /** Vertical amplitude of the hem's undulation (metres). */
  readonly hemWave?: number
  /** Extra hem raise as a function of the angle (e.g. to show the boots at the front). */
  readonly hemLift?: (a: number) => number
  /** Grid resolution. */
  readonly radial?: number
  readonly rows?: number
}

interface Sample {
  readonly x: number
  readonly y: number
  readonly z: number
}

function sample(s: SkirtSpec, a: number, v: number): Sample {
  const curve = s.curve ?? 1.6
  const tw = (s.twist ?? 0) * v
  const ph = s.phase ?? 0
  const base = s.rTop + (s.rBottom - s.rTop) * v ** curve
  // Two interleaved fold frequencies and a slow modulation make the folds irregular, like real hanging cloth.
  const f1 = Math.sin(s.folds * a + ph + tw)
  const f2 = Math.sin(s.folds * 2.17 * a + ph * 1.7 + tw * 1.4 + 1.1)
  const f3 = Math.sin(s.folds * 0.5 * a + ph * 0.6 - tw * 0.7 + 2.3)
  const fold = (0.58 * f1 + 0.27 * f2 + 0.35 * f3) * s.foldAmp * s.rBottom * v ** 1.25
  const r = Math.max(0.01, base + fold)
  const hem = v ** 2.2 * ((s.hemWave ?? 0) * (0.6 * f1 + 0.4 * f2) + (s.hemLift ? s.hemLift(a) : 0))
  const y = s.yTop + (s.yBottom - s.yTop) * v + hem
  return { x: r * Math.sin(a), y, z: -r * Math.cos(a) }
}

/** The cloth surface. Use a double-sided material. */
export function drapedSkirt(s: SkirtSpec): BufferGeometry {
  const N = s.radial ?? 64
  const M = s.rows ?? 24
  const positions: number[] = []
  const indices: number[] = []
  for (let j = 0; j <= M; j++) {
    const v = j / M
    for (let i = 0; i <= N; i++) {
      const p = sample(s, s.a0 + ((s.a1 - s.a0) * i) / N, v)
      positions.push(p.x, p.y, p.z)
    }
  }
  const full = Math.abs(s.a1 - s.a0 - Math.PI * 2) < 1e-6
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i
      const b = a + 1
      const c = a + N + 1
      const d = c + 1
      indices.push(a, b, c, b, d, c)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  if (full) {
    // Weld the seam's normals so the ring has no visible crease.
    const n = g.getAttribute('normal')
    for (let j = 0; j <= M; j++) {
      const i0 = j * (N + 1)
      const i1 = i0 + N
      const x = (n.getX(i0) + n.getX(i1)) / 2
      const y = (n.getY(i0) + n.getY(i1)) / 2
      const z = (n.getZ(i0) + n.getZ(i1)) / 2
      n.setXYZ(i0, x, y, z)
      n.setXYZ(i1, x, y, z)
    }
  }
  return g
}

/** Points along the cloth at fixed height fraction `v` (0 top, 1 hem), for trims. */
export function skirtRow(s: SkirtSpec, v: number, count = 96): Vector3[] {
  const out: Vector3[] = []
  for (let i = 0; i <= count; i++) {
    const p = sample(s, s.a0 + ((s.a1 - s.a0) * i) / count, v)
    out.push(new Vector3(p.x, p.y, p.z))
  }
  return out
}

/** Points along the cloth at a fixed angle `a`, from top to hem, for vertical edges and borders. */
export function skirtColumn(s: SkirtSpec, a: number, count = 32, v0 = 0, v1 = 1): Vector3[] {
  const out: Vector3[] = []
  for (let i = 0; i <= count; i++) {
    const p = sample(s, a, v0 + ((v1 - v0) * i) / count)
    out.push(new Vector3(p.x, p.y, p.z))
  }
  return out
}

/** A tube following `points` (a gold hem, a border). `lift` moves it outwards from the cloth by a few millimetres. */
export function tubeAlong(points: readonly Vector3[], radius: number, radial = 5, closed = false, segments = points.length * 2): BufferGeometry {
  return new TubeGeometry(new CatmullRomCurve3(points.map((p) => p.clone()), closed), segments, radius, radial, closed)
}

/** The point on the cloth at angle `a`, height fraction `v` (for placing ornaments on it). */
export function skirtPoint(s: SkirtSpec, a: number, v: number): Vector3 {
  const p = sample(s, a, v)
  return new Vector3(p.x, p.y, p.z)
}
