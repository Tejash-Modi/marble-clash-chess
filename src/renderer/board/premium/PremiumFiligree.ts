import { BufferGeometry, CatmullRomCurve3, ExtrudeGeometry, Matrix4, Shape, SphereGeometry, TubeGeometry, Vector3 } from 'three'
import type { Material } from 'three'
import { xform } from '../Ornaments'
import { OrnamentBatch } from './OrnamentBatch'

/** Level of detail of a vine: tube roundness and sampling. */
export interface VineDetail {
  readonly radial: number
  /** Tube samples per metre of stem. */
  readonly density: number
  /** Samples along a tendril. */
  readonly curlSteps: number
  /** Sphere segments (width) of the beads and leaves' curve resolution. */
  readonly bead: number
}

export const VINE_FINE: VineDetail = { radial: 5, density: 20, curlSteps: 14, bead: 6 }
export const VINE_LIGHT: VineDetail = { radial: 3, density: 14, curlSteps: 9, bead: 5 }

export interface VineStyle {
  /** Half height of the stem's wave. */
  readonly amplitude: number
  /** Length of one full wave. */
  readonly period: number
  /** Tube radius of the stem. */
  readonly stem: number
  /** Radius of the curling tendrils. */
  readonly curl: number
  /** Length of the leaves. */
  readonly leaf: number
  readonly detail: VineDetail
  /** A tendril on every n-th crest or trough (default 1: all of them). */
  readonly curlEvery?: number
}

/** One leaf: a pointed lens, length ~1 along +X, with a raised rim. */
export function leafGeometry(curveSegments = 5): BufferGeometry {
  const s = new Shape()
  s.moveTo(0, 0)
  s.quadraticCurveTo(0.3, 0.34, 1, 0)
  s.quadraticCurveTo(0.3, -0.34, 0, 0)
  return new ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.006, bevelSegments: 1, curveSegments })
}

/**
 * A tendril: a tube spiralling inwards from (0,0), where it leaves the stem, to
 * its eye. The eye lies above the start (+Y) and the tendril sets off towards +X.
 */
function curlGeometry(radius: number, tube: number, detail: VineDetail, turns = 1.55): BufferGeometry {
  const points: Vector3[] = []
  const steps = detail.curlSteps
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const a = -Math.PI / 2 + turns * Math.PI * 2 * t
    const r = radius * (1 - 0.84 * t ** 0.9)
    points.push(new Vector3(Math.cos(a) * r, radius + Math.sin(a) * r, 0))
  }
  return new TubeGeometry(new CatmullRomCurve3(points), steps, tube, detail.radial, false)
}

/** The curl's eye in curl-local coordinates (where the bead goes). */
function curlEye(radius: number, turns = 1.55): Vector3 {
  const a = -Math.PI / 2 + turns * Math.PI * 2
  const r = radius * (1 - 0.84)
  return new Vector3(Math.cos(a) * r, radius + Math.sin(a) * r, 0)
}

/**
 * Adds a running vine (flowing wavy stem, leaves at every crossing, a curling
 * tendril and a bead at every crest and trough) lying in the XY plane facing
 * +Z, from x = x0 to x = x1. `matrix` places the whole strip; `bud` is the
 * material of the small beads, `leafMaterial` that of the leaves.
 */
export function addVineStrip(
  batch: OrnamentBatch,
  material: Material,
  style: VineStyle,
  x0: number,
  x1: number,
  matrix: Matrix4,
  leafMaterial: Material = material,
  bud: Material = material,
): void {
  const { amplitude: A, period: P, stem, curl, leaf, detail } = style
  const every = style.curlEvery ?? 1
  const leafCurves = detail.bead > 5 ? 4 : 2
  const place = (local: Matrix4): Matrix4 => new Matrix4().multiplyMatrices(matrix, local)
  const yAt = (x: number): number => A * Math.sin(((x - x0) / P) * Math.PI * 2)

  // Stem.
  const stemPoints: Vector3[] = []
  const samples = Math.max(8, Math.ceil((x1 - x0) * detail.density))
  for (let i = 0; i <= samples; i++) {
    const x = x0 + ((x1 - x0) * i) / samples
    stemPoints.push(new Vector3(x, yAt(x), 0))
  }
  batch.add(new TubeGeometry(new CatmullRomCurve3(stemPoints), samples, stem, detail.radial, false), material, matrix)

  // Crests and troughs: a tendril and a bead each. Zero crossings: leaves.
  let k = 0
  for (let x = x0 + P * 0.25; x < x1 - curl * 1.2; x += P * 0.5, k++) {
    if (k % every !== 0) continue
    const up = k % 2 === 0 ? 1 : -1
    const reach = k % 4 < 2 ? 1 : -1 // tendrils alternately lead forwards and backwards
    const y = up * A
    batch.add(curlGeometry(curl, stem * 0.85, detail), material, place(xform(x, y, 0, 0, 0, 0, reach, up, 1)))
    const eye = curlEye(curl)
    batch.add(new SphereGeometry(stem * 1.5, detail.bead, detail.bead - 2), bud, place(xform(x + eye.x * reach, y + eye.y * up, 0.004)))
    batch.add(new SphereGeometry(stem * 1.4, detail.bead, detail.bead - 2), bud, place(xform(x, y, 0.004)))
  }
  k = 0
  for (let x = x0 + P * 0.5; x < x1 - leaf; x += P * 0.5, k++) {
    const side = k % 2 === 0 ? 1 : -1
    // Leaves grow along the stem's direction of travel, fanning to alternate sides.
    const slope = Math.atan2(yAt(x + 0.01) - yAt(x - 0.01), 0.02)
    batch.add(leafGeometry(leafCurves), leafMaterial, place(xform(x, yAt(x), 0, 0, 0, slope + side * 0.95, leaf, leaf, 1)))
    batch.add(leafGeometry(leafCurves), leafMaterial, place(xform(x, yAt(x), 0, 0, 0, slope - side * 0.55, leaf * 0.62, leaf * 0.62, 1)))
  }
}

/** A rosette (round jewel in a toothed gold collar) in the XY plane facing +Z. */
export function addRosette(batch: OrnamentBatch, gold: Material, bright: Material, jewel: Material, matrix: Matrix4, radius = 0.09): void {
  const place = (local: Matrix4): Matrix4 => new Matrix4().multiplyMatrices(matrix, local)
  batch.add(new SphereGeometry(radius * 0.62, 12, 8), jewel, place(xform(0, 0, radius * 0.1, 0, 0, 0, 1, 1, 0.55)))
  const petals = 8
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2
    batch.add(leafGeometry(), gold, place(xform(Math.cos(a) * radius * 0.55, Math.sin(a) * radius * 0.55, 0, 0, 0, a, radius * 0.75, radius * 0.75, 1)))
  }
  batch.add(new SphereGeometry(radius * 0.2, 8, 6), bright, place(xform(0, 0, radius * 0.38)))
}
