import { BoxGeometry, ConeGeometry, Group, LatheGeometry, Matrix4, SphereGeometry, Vector2 } from 'three'
import type { BufferGeometry } from 'three'
import { FLOOR_Y, LAYOUT } from '../BoardGeometry'
import { xform } from '../Ornaments'
import { OrnamentBatch } from './OrnamentBatch'
import type { PremiumBoardMaterials } from './PremiumBoardMaterials'
import { addVineStrip, VINE_LIGHT } from './PremiumFiligree'

/** A royal finial: a stepped base, an urn-shaped bulb, collars, a long needle and a bead. Base at y = 0, height `h`. */
export function finialGeometry(h = 0.78): BufferGeometry {
  const k = h / 0.78
  const profile = [
    [0, 0],
    [0.27, 0],
    [0.31, 0.03],
    [0.3, 0.06],
    [0.22, 0.09],
    [0.13, 0.13],
    [0.19, 0.19],
    [0.26, 0.27],
    [0.27, 0.31],
    [0.22, 0.37],
    [0.12, 0.42],
    [0.07, 0.44],
    [0.13, 0.465],
    [0.13, 0.5],
    [0.07, 0.525],
    [0.05, 0.6],
    [0.032, 0.68],
    [0.018, 0.74],
    [0.0, 0.78],
  ].map(([x, y]) => new Vector2(x as number, (y as number) * k))
  return new LatheGeometry(profile, 18)
}

/** Places something standing on a square post's face: +Z of the local frame points along (nx, nz). */
function faceMatrix(nx: number, nz: number, cx: number, cz: number, half: number): Matrix4 {
  const ry = Math.atan2(nx, nz)
  return xform(cx + nx * half, 0, cz + nz * half, 0, ry)
}

const POST_VINE = { amplitude: 0.05, period: 0.36, stem: 0.01, curl: 0.04, leaf: 0.065, detail: VINE_LIGHT }

/**
 * The four corner posts: a bronze foot, an obsidian shaft with gold bands,
 * corner fillets and a framed panel carrying a vertical gold vine on each
 * outward face, an acanthus capital with volutes, and a jewelled finial.
 * Centres at (+-cornerCenter, +-cornerCenter); the finial tip stays within the
 * camera framing (postTop + 0.8).
 */
export function buildCornerPosts(m: PremiumBoardMaterials): Group {
  const b = new OrnamentBatch()
  const h = LAYOUT.cornerHalf
  const shaft = h - 0.05
  const bottom = FLOOR_Y
  const capBottom = 0.18
  const body = LAYOUT.postTop - 0.1
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * LAYOUT.cornerCenter
      const z = sz * LAYOUT.cornerCenter
      // Foot (bronze) and plinth block.
      b.add(new BoxGeometry(h * 2 + 0.1, 0.22, h * 2 + 0.1), m.bronze, xform(x, bottom + 0.11, z))
      b.add(new BoxGeometry(h * 2 + 0.16, 0.05, h * 2 + 0.16), m.goldAged, xform(x, bottom + 0.245, z))
      b.add(new BoxGeometry(h * 2 + 0.02, 0.26, h * 2 + 0.02), m.obsidian, xform(x, bottom + 0.4, z))
      // Shaft.
      const shaftBottom = bottom + 0.53
      const shaftH = capBottom - shaftBottom
      b.add(new BoxGeometry(shaft * 2, shaftH, shaft * 2), m.obsidian, xform(x, shaftBottom + shaftH / 2, z))
      for (const ex of [-1, 1]) for (const ez of [-1, 1]) b.add(new BoxGeometry(0.045, shaftH, 0.045), m.goldDeep, xform(x + ex * shaft, shaftBottom + shaftH / 2, z + ez * shaft))
      for (const y of [shaftBottom + 0.02, -0.5, -0.04, capBottom - 0.03]) b.add(new BoxGeometry(shaft * 2 + 0.07, 0.05, shaft * 2 + 0.07), m.gold, xform(x, y, z))
      // Panels with vertical vines on the two outward faces.
      for (const [nx, nz] of [
        [sx, 0],
        [0, sz],
      ] as const) {
        const face = faceMatrix(nx, nz, x, z, shaft + 0.004)
        const frameH = shaftH - 0.18
        const yMid = shaftBottom + shaftH / 2
        const place = (local: Matrix4): Matrix4 => new Matrix4().multiplyMatrices(face, local)
        b.add(new BoxGeometry(shaft * 1.5, 0.03, 0.022), m.gold, place(xform(0, yMid + frameH / 2, 0)))
        b.add(new BoxGeometry(shaft * 1.5, 0.03, 0.022), m.gold, place(xform(0, yMid - frameH / 2, 0)))
        for (const e of [-1, 1]) b.add(new BoxGeometry(0.03, frameH, 0.022), m.gold, place(xform(e * shaft * 0.75, yMid, 0)))
        // Vertical vine inside the frame (the strip's local X runs up the post).
        addVineStrip(b, m.goldAged, POST_VINE, yMid - frameH / 2 + 0.07, yMid + frameH / 2 - 0.07, place(xform(0, 0, 0.004, 0, 0, Math.PI / 2)), m.gold, m.goldBright)
      }
      // Capital: flared tiers, acanthus leaves and corner bosses.
      b.add(new BoxGeometry(h * 2 + 0.05, 0.07, h * 2 + 0.05), m.goldAged, xform(x, capBottom + 0.035, z))
      b.add(new BoxGeometry(h * 2 + 0.14, 0.06, h * 2 + 0.14), m.gold, xform(x, capBottom + 0.1, z))
      b.add(new BoxGeometry(h * 2 + 0.2, 0.1, h * 2 + 0.2), m.goldBright, xform(x, body - 0.02, z))
      b.add(new BoxGeometry(h * 1.55, 0.05, h * 1.55), m.bronze, xform(x, LAYOUT.postTop - 0.025, z))
      for (const [nx, nz] of [
        [sx, 0],
        [0, sz],
      ] as const) {
        for (const e of [-0.2, 0, 0.2]) {
          const px = x + nx * (h + 0.03) + (nz !== 0 ? e : 0)
          const pz = z + nz * (h + 0.03) + (nx !== 0 ? e : 0)
          b.add(new ConeGeometry(0.06, 0.2, 5), m.gold, xform(px, capBottom + 0.17, pz, nz * 0.45, 0, -nx * 0.45, 1, 1, 0.6))
        }
      }
      for (const ex of [-1, 1]) for (const ez of [-1, 1]) b.add(new SphereGeometry(0.06, 8, 6), m.goldBright, xform(x + ex * (h + 0.07), body - 0.02, z + ez * (h + 0.07)))
      // Finial.
      b.add(finialGeometry(), m.goldBright, xform(x, LAYOUT.postTop, z))
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4
        b.add(new ConeGeometry(0.06, 0.18, 5), m.gold, xform(x + Math.cos(a) * 0.2, LAYOUT.postTop + 0.1, z + Math.sin(a) * 0.2, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5))
        b.add(new SphereGeometry(0.03, 8, 6), m.pearl, xform(x + Math.cos(a) * 0.26, LAYOUT.postTop + 0.3, z + Math.sin(a) * 0.26))
      }
      b.add(new SphereGeometry(0.045, 10, 8), m.ruby, xform(x, LAYOUT.postTop + 0.455, z, 0, 0, 0, 1.4, 1.4, 1.4))
    }
  }
  const group = b.build('premium-corner-posts')
  group.userData['triangles'] = b.triangles
  return group
}

/** A carved pedestal for a guardian lion: bronze foot, obsidian die with framed panels, a gold cornice. */
export function buildLionPedestal(m: PremiumBoardMaterials, half: number, bottom: number, top: number): Group {
  const b = new OrnamentBatch()
  const hgt = top - bottom
  b.add(new BoxGeometry(half * 2 + 0.14, 0.16, half * 2 + 0.14), m.bronze, xform(0, bottom + 0.08, 0))
  b.add(new BoxGeometry(half * 2 + 0.18, 0.04, half * 2 + 0.18), m.goldAged, xform(0, bottom + 0.18, 0))
  b.add(new BoxGeometry(half * 2, hgt - 0.38, half * 2), m.obsidian, xform(0, bottom + 0.2 + (hgt - 0.38) / 2, 0))
  const panelY = bottom + 0.2 + (hgt - 0.38) / 2
  for (const [nx, nz] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ] as const) {
    const face = faceMatrix(nx, nz, 0, 0, half + 0.004)
    const place = (local: Matrix4): Matrix4 => new Matrix4().multiplyMatrices(face, local)
    const ph = hgt - 0.56
    b.add(new BoxGeometry(half * 1.3, 0.025, 0.02), m.gold, place(xform(0, panelY + ph / 2, 0)))
    b.add(new BoxGeometry(half * 1.3, 0.025, 0.02), m.gold, place(xform(0, panelY - ph / 2, 0)))
    for (const e of [-1, 1]) b.add(new BoxGeometry(0.025, ph, 0.02), m.gold, place(xform(e * half * 0.65, panelY, 0)))
    b.add(new SphereGeometry(0.05, 10, 8), m.ruby, place(xform(0, panelY, 0.01, 0, 0, 0, 1, 1, 0.5)))
  }
  b.add(new BoxGeometry(half * 2 + 0.1, 0.07, half * 2 + 0.1), m.gold, xform(0, top - 0.17, 0))
  b.add(new BoxGeometry(half * 2 + 0.16, 0.09, half * 2 + 0.16), m.goldBright, xform(0, top - 0.065, 0))
  b.add(new BoxGeometry(half * 2 + 0.06, 0.03, half * 2 + 0.06), m.goldDeep, xform(0, top - 0.2, 0))
  const group = b.build('premium-pedestal')
  group.userData['triangles'] = b.triangles
  return group
}
