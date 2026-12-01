import { ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, Matrix4, Shape, SphereGeometry, TorusGeometry } from 'three'
import type { BufferGeometry } from 'three'
import { xform } from '../Ornaments'
import { OrnamentBatch } from './OrnamentBatch'
import type { PremiumBoardMaterials } from './PremiumBoardMaterials'
import { addVineStrip, leafGeometry, VINE_FINE } from './PremiumFiligree'
import type { VineStyle } from './PremiumFiligree'

/** The crown: a five-pointed outline in the XY plane, facing +Z, about 0.38 wide. */
function crownGeometry(): BufferGeometry {
  const s = new Shape()
  s.moveTo(-0.18, -0.08)
  s.lineTo(0.18, -0.08)
  s.lineTo(0.19, 0.0)
  s.lineTo(0.18, 0.13)
  s.lineTo(0.135, 0.04)
  s.lineTo(0.09, 0.17)
  s.lineTo(0.045, 0.05)
  s.lineTo(0.0, 0.22)
  s.lineTo(-0.045, 0.05)
  s.lineTo(-0.09, 0.17)
  s.lineTo(-0.135, 0.04)
  s.lineTo(-0.18, 0.13)
  s.lineTo(-0.19, 0.0)
  s.closePath()
  return new ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 2, curveSegments: 1 })
}

const WING: VineStyle = { amplitude: 0.05, period: 0.5, stem: 0.019, curl: 0.068, leaf: 0.12, detail: VINE_FINE }

/**
 * The Premium crown medallion: a beaded gold ring and a raised inner rim around
 * an obsidian field, a laurel wreath, a jewelled five-point crown, a fleuron
 * above and a pendant below, flanked by symmetric gold vine wings. Faces +Z;
 * about 2.3 wide (the wings) and 0.9 tall. Built as a few merged meshes.
 */
export function buildCrownMedallion(m: PremiumBoardMaterials): Group {
  const b = new OrnamentBatch()
  const R = 0.36
  // Rings and field.
  b.add(new TorusGeometry(R, 0.032, 10, 48), m.goldBright)
  b.add(new TorusGeometry(R - 0.065, 0.02, 8, 48), m.goldDeep)
  b.add(new TorusGeometry(R - 0.1, 0.012, 6, 48), m.gold)
  const field = new CylinderGeometry(R - 0.09, R - 0.09, 0.035, 40)
  field.rotateX(Math.PI / 2)
  b.add(field, m.obsidian, xform(0, 0, -0.012))
  // A bead on the outer ring every 12 degrees.
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2
    b.add(new SphereGeometry(0.019, 8, 6), m.gold, xform(Math.cos(a) * R, Math.sin(a) * R, 0.026))
  }
  // Four cardinal jewels on the ring.
  for (const a of [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2]) {
    b.add(new SphereGeometry(0.035, 10, 8), a === Math.PI / 2 ? m.pearl : m.ruby, xform(Math.cos(a) * R, Math.sin(a) * R, 0.036, 0, 0, 0, 1, 1, 0.7))
  }
  // Laurel wreath up both sides of the field.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + side * (0.25 + i * 0.2)
      const r = R - 0.15
      b.add(leafGeometry(), m.goldAged, xform(Math.cos(a) * r, Math.sin(a) * r, 0.002, 0, 0, a + side * (Math.PI / 2 - 0.45), 0.085, 0.085, 1))
    }
  }
  // The crown, its band and jewels.
  b.add(crownGeometry(), m.goldBright, xform(0, 0.03, -0.01))
  b.add(new SphereGeometry(0.02, 8, 6), m.pearl, xform(0, 0.265, 0.03))
  for (const [x, y] of [
    [-0.18, 0.175],
    [-0.09, 0.215],
    [0.09, 0.215],
    [0.18, 0.175],
  ] as const) {
    b.add(new SphereGeometry(0.017, 8, 6), m.pearl, xform(x, y + 0.03, 0.03))
  }
  for (const [x, mat] of [
    [-0.1, m.ruby],
    [0, m.pearl],
    [0.1, m.ruby],
  ] as const) {
    b.add(new SphereGeometry(0.026, 10, 8), mat, xform(x, -0.02, 0.05, 0, 0, 0, 1, 1, 0.6))
  }
  b.add(new CylinderGeometry(0.02, 0.02, 0.4, 8), m.gold, xform(0, -0.06, 0.04, 0, 0, Math.PI / 2))
  // Fleuron above and a pendant below the ring.
  b.add(new ConeGeometry(0.06, 0.16, 5), m.goldBright, xform(0, R + 0.1, 0.01))
  b.add(new SphereGeometry(0.035, 8, 6), m.goldBright, xform(0, R + 0.2, 0.01))
  b.add(new ConeGeometry(0.055, 0.15, 4), m.gold, xform(0, -R - 0.1, 0.01, 0, 0, Math.PI))
  b.add(new SphereGeometry(0.032, 10, 8), m.ruby, xform(0, -R - 0.2, 0.012))
  // Vine wings, mirrored about the crown.
  for (const side of [-1, 1]) {
    const mirror = xform(0, 0, 0.005, 0, 0, 0, side, 1, 1)
    addVineStrip(b, m.gold, WING, R + 0.1, 1.18, mirror, m.goldAged, m.goldBright)
    addVineStrip(b, m.goldAged, WING, R + 0.3, 1.18, new Matrix4().multiplyMatrices(mirror, xform(0, -0.04, -0.004, 0, 0, 0, 1, -1, 1)), m.gold, m.goldBright)
  }
  const group = b.build('premium-crown-medallion', false, true)
  group.userData['triangles'] = b.triangles
  return group
}
