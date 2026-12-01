import { BoxGeometry, CatmullRomCurve3, ConeGeometry, Group, IcosahedronGeometry, Matrix4, Quaternion, SphereGeometry, TubeGeometry, Vector3 } from 'three'
import type { Material } from 'three'
import { rng } from '../MarbleTexture'
import { xform } from '../Ornaments'
import { addLimb, OrnamentBatch } from './OrnamentBatch'
import type { PremiumBoardMaterials } from './PremiumBoardMaterials'

/** How big a lion is relative to the model units below. */
export const LION_SCALE = 1.3

/**
 * The Premium guardian lion: a seated, upright, regal statue facing +Z, about
 * 1.2 tall before `LION_SCALE`, pivot at the centre of its base. Cream-stone
 * body; a full mane of 80 overlapping flame-shaped locks in three golds that
 * frames a recognisable lion face (heavy brow, narrow dark eyes, broad flat
 * muzzle, wide dark nose, downturned mouth, small ears) and streams onto the
 * chest; a lean torso with straight, muscular forelegs, defined paws, toes and
 * gold claws; folded haunches; a tufted tail. Merged into a few meshes; never raycast.
 */
export function buildPremiumLion(m: PremiumBoardMaterials, seed = 7): Group {
  const b = new OrnamentBatch()
  const rand = rng(seed)
  const body = m.lionTan
  const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, mat: Material = body, rx = 0, rz = 0): void => {
    b.add(new SphereGeometry(r, 11, 8), mat, xform(x, y, z, rx, 0, rz, sx, sy, sz))
  }
  const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z)
  const up = new Vector3(0, 1, 0)

  // --- Haunches, torso, chest ---------------------------------------------------
  for (const s of [-1, 1]) {
    ball(0.22, s * 0.17, 0.25, -0.2, 0.95, 1.05, 1.2) // thigh
    ball(0.095, s * 0.19, 0.06, 0.04, 0.95, 0.55, 1.9) // hind paw
    ball(0.14, s * 0.2, 0.15, -0.08, 0.8, 1, 1.5) // hock
  }
  addLimb(b, body, v(0, 0.3, -0.24), v(0, 0.6, 0.04), 0.24, 0.25, 14) // torso
  ball(0.26, 0, 0.6, 0.05, 1.05, 1.2, 1.0) // chest
  ball(0.19, 0, 0.42, 0.0, 1.05, 1.3, 1.0) // belly
  addLimb(b, m.goldAged, v(0, 0.54, -0.28), v(0, 0.86, -0.12), 0.02, 0.016, 5) // spine ridge

  // --- Forelegs, paws, toes, claws ---------------------------------------------------
  for (const s of [-1, 1]) {
    ball(0.12, s * 0.17, 0.58, 0.1, 1, 1.2, 1) // shoulder
    addLimb(b, body, v(s * 0.15, 0.58, 0.1), v(s * 0.15, 0.1, 0.27), 0.105, 0.068, 10)
    ball(0.085, s * 0.15, 0.075, 0.31, 1.15, 0.6, 1.6) // paw
    for (const c of [-1, 0, 1]) {
      ball(0.026, s * 0.15 + c * 0.05, 0.05, 0.43, 1, 0.8, 1.2) // toe
      b.add(new ConeGeometry(0.011, 0.045, 5), m.goldBright, xform(s * 0.15 + c * 0.05, 0.035, 0.475, Math.PI / 2 + 0.3, 0, 0))
    }
  }

  // --- Neck and head ---------------------------------------------------------------
  addLimb(b, body, v(0, 0.66, 0.08), v(0, 0.9, 0.17), 0.19, 0.15, 12)
  const hx = 0
  const hy = 0.97
  const hz = 0.25
  ball(0.15, hx, hy, hz, 1.08, 0.98, 1.0) // skull
  for (const s of [-1, 1]) {
    ball(0.06, s * 0.1, hy - 0.05, hz + 0.07) // cheek
    ball(0.03, s * 0.05, hy - 0.075, hz + 0.18, 1.2, 0.8, 1) // muzzle pad
    ball(0.02, s * 0.066, hy + 0.035, hz + 0.138, 1.7, 0.7, 0.7, m.blackMetal) // narrow eye
    b.add(new BoxGeometry(0.095, 0.034, 0.055), body, xform(s * 0.068, hy + 0.072, hz + 0.125, -0.25, 0, s * -0.3)) // heavy brow
    ball(0.034, s * 0.125, hy + 0.1, hz - 0.01, 1, 1, 0.5, body) // ear
  }
  ball(0.07, hx, hy - 0.055, hz + 0.155, 1.35, 0.8, 1.2) // broad flat muzzle
  b.add(new BoxGeometry(0.07, 0.12, 0.05), body, xform(hx, hy + 0.0, hz + 0.17, 0.55, 0, 0)) // nose bridge
  ball(0.03, hx, hy - 0.02, hz + 0.245, 1.7, 0.8, 0.85, m.blackMetal) // wide nose
  b.add(new BoxGeometry(0.012, 0.045, 0.012), m.blackMetal, xform(hx, hy - 0.075, hz + 0.235)) // philtrum
  for (const s of [-1, 1]) {
    const mouth = new CatmullRomCurve3([v(0, hy - 0.098, hz + 0.235), v(s * 0.045, hy - 0.115, hz + 0.22), v(s * 0.095, hy - 0.1, hz + 0.18)])
    b.add(new TubeGeometry(mouth, 6, 0.005, 4, false), m.blackMetal)
  }
  ball(0.038, hx, hy - 0.145, hz + 0.18, 1.2, 0.7, 1.1) // chin

  // --- Mane: four staggered rings of flame-shaped locks around the face and a core behind ---------------
  const cz = hz - 0.015
  b.add(new IcosahedronGeometry(0.26, 1), m.goldDeep, xform(hx, hy - 0.04, cz - 0.17, 0, 0, 0, 1.2, 1.25, 0.7))
  const rings: Array<[number, number, number, number, Material]> = [
    [0.165, 14, 0.085, 0.05, m.goldAged],
    [0.225, 18, 0.105, 0.058, m.gold],
    [0.3, 22, 0.115, 0.064, m.goldBright],
    [0.37, 26, 0.105, 0.062, m.goldAged],
  ]
  rings.forEach(([radius, count, halfLen, width, mat], ring) => {
    for (let i = 0; i < count; i++) {
      const a = ((i + ring * 0.5) / count) * Math.PI * 2 + (rand() - 0.5) * 0.1
      const below = Math.max(0, -Math.sin(a) - 0.2) // locks under the chin stream down longer
      const len = halfLen * (0.9 + rand() * 0.3) * (1 + below * 0.6)
      const dir = new Vector3(Math.cos(a), Math.sin(a), -0.2 - ring * 0.1).normalize()
      const centre = new Vector3(hx + Math.cos(a) * (radius + len * 0.6), hy - 0.03 + Math.sin(a) * (radius + len * 0.6) * 1.02, cz - ring * 0.03)
      const q = new Quaternion().setFromUnitVectors(up, dir)
      b.add(new SphereGeometry(1, 7, 5), mat, new Matrix4().compose(centre, q, new Vector3(width, len, width * 0.55)))
    }
  })
  // A back ring of locks, so the mane is full from behind too (the rear lions are seen from the back).
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + (rand() - 0.5) * 0.1
    const dir = new Vector3(Math.cos(a) * 0.7, Math.sin(a) * 0.7, -1).normalize()
    const centre = new Vector3(hx + Math.cos(a) * 0.2, hy - 0.04 + Math.sin(a) * 0.22, cz - 0.2)
    b.add(new SphereGeometry(1, 7, 5), i % 2 ? m.goldAged : m.gold, new Matrix4().compose(centre, new Quaternion().setFromUnitVectors(up, dir), new Vector3(0.07, 0.15, 0.04)))
  }
  // Chest ruff: locks streaming down the front of the chest.
  for (let i = 0; i < 9; i++) {
    const s = (i / 8 - 0.5) * 2
    const pos = v(s * 0.16, 0.66 - Math.abs(s) * 0.05, 0.27)
    const dir = new Vector3(s * 0.3, -1, 0.25).normalize()
    b.add(new SphereGeometry(1, 7, 5), i % 2 ? m.gold : m.goldAged, new Matrix4().compose(pos, new Quaternion().setFromUnitVectors(up, dir), new Vector3(0.045, 0.13 + (1 - Math.abs(s)) * 0.06, 0.03)))
  }

  // --- Tail --------------------------------------------------------------------------
  const tail = new CatmullRomCurve3([v(0, 0.12, -0.38), v(0.18, 0.05, -0.5), v(0.36, 0.14, -0.44), v(0.38, 0.38, -0.32)])
  b.add(new TubeGeometry(tail, 14, 0.03, 6, false), body)
  b.add(new SphereGeometry(1, 7, 5), m.gold, new Matrix4().compose(v(0.38, 0.5, -0.3), new Quaternion(), new Vector3(0.055, 0.12, 0.05)))

  const group = b.build('premium-lion')
  group.scale.setScalar(LION_SCALE)
  group.userData['triangles'] = b.triangles
  return group
}
