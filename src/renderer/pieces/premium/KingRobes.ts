import { CylinderGeometry, Group, Matrix4, SphereGeometry, TorusGeometry } from 'three'
import { xform } from './KingMath'
import type { ModelContext } from '../PartBuilders'
import { drapedSkirt, skirtColumn, skirtRow, tubeAlong } from './ClothGeometry'
import type { SkirtSpec } from './ClothGeometry'
import { slotGroup } from './KingBatch'
import type { KingBatch } from './KingBatch'
import { HIP_Y, PED_H, SHOULDER_Y } from './KingLayout'
import { embroideredBand, embroideredColumn, leaf, radialNormal, surfaceMatrix } from './KingOrnament'

const HEM_Y = PED_H + 0.03

/** The inner robe: a full ring that flares to the pedestal, its hem lifted at the front to show the boots. */
const INNER: SkirtSpec = {
  a0: -Math.PI,
  a1: Math.PI,
  yTop: HIP_Y + 0.2,
  yBottom: HEM_Y,
  rTop: 0.17,
  rBottom: 0.335,
  curve: 1.7,
  folds: 15,
  foldAmp: 0.16,
  twist: 0.6,
  phase: 0.3,
  hemWave: 0.03,
  hemLift: (a) => 0.085 * Math.exp(-(a * a) / (2 * 0.34 * 0.34)),
  radial: 56,
  rows: 20,
}

/** The embroidered front tabard: a narrow panel from the chest to the hem, narrower at the hem so the blade clears it. */
const TABARD: SkirtSpec = {
  a0: -0.2 * Math.PI,
  a1: 0.2 * Math.PI,
  yTop: SHOULDER_Y + 0.0,
  yBottom: HEM_Y + 0.045,
  rTop: 0.15,
  rBottom: 0.34,
  curve: 1.6,
  folds: 5,
  foldAmp: 0.04,
  twist: 0.3,
  phase: 1.2,
  hemWave: 0.012,
  radial: 18,
  rows: 28,
}

/** The wide outer robe: open at the front, falling in many folds from the shoulders. */
const OUTER: SkirtSpec = {
  a0: 0.19 * Math.PI,
  a1: 1.81 * Math.PI,
  yTop: SHOULDER_Y + 0.07,
  yBottom: HEM_Y + 0.01,
  rTop: 0.235,
  rBottom: 0.375,
  curve: 1.5,
  folds: 11,
  foldAmp: 0.22,
  twist: 0.9,
  phase: 0.8,
  hemWave: 0.045,
  radial: 52,
  rows: 22,
}

/** The shoulder cowl: a short ring draped over the shoulders and upper arms. */
const COWL: SkirtSpec = {
  a0: -Math.PI,
  a1: Math.PI,
  yTop: SHOULDER_Y + 0.05,
  yBottom: SHOULDER_Y - 0.12,
  rTop: 0.105,
  rBottom: 0.34,
  curve: 0.9,
  folds: 9,
  foldAmp: 0.09,
  twist: 0.4,
  phase: 2.0,
  hemWave: 0.02,
  radial: 56,
  rows: 14,
}

/** The long mantle that hangs from the shoulders down the back (the `cape` part). */
export const MANTLE: SkirtSpec = {
  a0: 0.5 * Math.PI,
  a1: 1.5 * Math.PI,
  yTop: SHOULDER_Y + 0.14,
  yBottom: HEM_Y - 0.005,
  rTop: 0.27,
  rBottom: 0.38,
  curve: 1.35,
  folds: 12,
  foldAmp: 0.21,
  twist: 1.1,
  phase: 0.2,
  hemWave: 0.05,
  radial: 44,
  rows: 24,
}

function trimEdges(b: KingBatch, s: SkirtSpec, columns: boolean, hem = true, radius = 0.0045): void {
  if (hem) {
    b.add(tubeAlong(skirtRow(s, 1, 56), radius, 4, false, 112), 'goldBright')
    b.add(tubeAlong(skirtRow(s, 0.955, 40), radius * 0.6, 3, false, 60), 'goldDark')
  }
  if (columns) for (const a of [s.a0, s.a1]) b.add(tubeAlong(skirtColumn(s, a, 24, 0, 1), radius * 0.9, 4, false, 36), 'gold')
}

function buildInner(b: KingBatch): void {
  b.add(drapedSkirt(INNER), 'robeShade')
  trimEdges(b, INNER, false, true, 0.004)
}

function buildTabard(b: KingBatch): void {
  b.add(drapedSkirt(TABARD), 'robe')
  trimEdges(b, TABARD, true, true, 0.0045)
  // A central embroidered column and two flanking lines of beads; bands at the chest and above the hem.
  embroideredColumn(b, TABARD, 0, 0.06, 0.9, 0.06, 1)
  embroideredBand(b, TABARD, 0.8, 8, 0.03, 0.9)
  embroideredBand(b, TABARD, 0.06, 8, 0.025, 0.9)
}

function buildOuter(b: KingBatch): void {
  b.add(drapedSkirt(OUTER), 'robe')
  trimEdges(b, OUTER, true, true, 0.005)
  embroideredBand(b, OUTER, 0.9, 30, 0.03, 1.1)
  // Embroidery columns down the fold crests on both sides of the opening.
  for (const side of [-1, 1]) {
    const a = side > 0 ? OUTER.a0 + 0.12 : OUTER.a1 - 0.12
    embroideredColumn(b, OUTER, a, 0.05, 0.86, 0.07, 1)
  }
  // A scattering of jewelled bosses down the front edges.
  for (const a of [OUTER.a0, OUTER.a1]) {
    for (let i = 1; i < 6; i++) {
      const col = skirtColumn(OUTER, a, 5, 0.12, 0.8)[i - 1]
      if (!col) continue
      b.add(new SphereGeometry(0.009, 8, 6), i % 2 ? 'ruby' : 'pearl', surfaceMatrix(col, radialNormal(col), 0.005))
    }
  }
}

function buildCowl(b: KingBatch): void {
  b.add(drapedSkirt(COWL), 'veil')
  trimEdges(b, COWL, false, true, 0.0045)
  embroideredBand(b, COWL, 0.82, 26, 0.022, 0.9)
}

/** A shorter under-mantle in the lighter veil cloth, folded out of phase, so the back shows layers of cloth. */
const UNDER: SkirtSpec = { ...MANTLE, a0: 0.42 * Math.PI, a1: 1.58 * Math.PI, yTop: SHOULDER_Y + 0.02, yBottom: HEM_Y + 0.12, rTop: 0.28, rBottom: 0.335, folds: 9, foldAmp: 0.16, twist: -0.9, phase: 2.4, hemWave: 0.04, radial: 44, rows: 20 }

function buildMantle(b: KingBatch): void {
  b.add(drapedSkirt(UNDER), 'veil')
  b.add(tubeAlong(skirtRow(UNDER, 1, 40), 0.0045, 4, false, 80), 'gold')
  b.add(tubeAlong(skirtRow(UNDER, 0.93, 40), 0.003, 3, false, 40), 'goldDark')
  b.add(drapedSkirt(MANTLE), 'robe')
  trimEdges(b, MANTLE, true, true, 0.0055)
  // The embroidered spine down the back: a column with a wide ornate lozenge panel as in the reference.
  embroideredColumn(b, MANTLE, Math.PI, 0.04, 0.92, 0.055, 1.25)
  embroideredBand(b, MANTLE, 0.88, 28, 0.032, 1.2)
  embroideredBand(b, MANTLE, 0.04, 20, 0.03, 1.1)
  // Gold bosses at the shoulders.
  for (const a of [0.6 * Math.PI, 1.4 * Math.PI]) {
    const p = skirtColumn(MANTLE, a, 4, 0.1, 0.1)[0]!
    b.add(new SphereGeometry(0.014, 8, 6), 'goldBright', surfaceMatrix(p, radialNormal(p), 0.006))
  }
  for (let i = 0; i < 6; i++) {
    const a = MANTLE.a0 + ((MANTLE.a1 - MANTLE.a0) * (i + 0.5)) / 6
    const p = skirtColumn(MANTLE, a, 4, 0.5, 0.5)[0]!
    b.add(leaf(2), 'gold', new Matrix4().multiplyMatrices(surfaceMatrix(p, radialNormal(p), 0.006), xform(-0.02, 0, 0, 0, 0, Math.PI / 2, 0.04, 0.04, 1)))
  }
}

function buildChest(b: KingBatch): void {
  // The body under the cloth: a tapered core so gaps between layers never show daylight, a silver gorget and belt.
  const core = new CylinderGeometry(0.13, 0.17, 0.42, 20, 1)
  b.add(core, 'robeShade', xform(0, SHOULDER_Y - 0.21, 0, 0, 0, 0, 1, 1, 0.8))
  b.add(new TorusGeometry(0.115, 0.014, 8, 28), 'silver', xform(0, SHOULDER_Y + 0.07, 0, Math.PI / 2, 0, 0, 1, 1, 0.85))
  b.add(new TorusGeometry(0.12, 0.006, 6, 28), 'goldBright', xform(0, SHOULDER_Y + 0.085, 0, Math.PI / 2, 0, 0, 1, 1, 0.85))
  // Waist sash and buckle.
  b.add(new TorusGeometry(0.205, 0.012, 6, 32), 'gold', xform(0, HIP_Y + 0.12, 0, Math.PI / 2, 0, 0, 1, 1, 0.9))
  b.add(new SphereGeometry(0.022, 10, 8), 'goldBright', xform(0, HIP_Y + 0.12, -0.19, 0, 0, 0, 1.2, 1, 0.5))
  b.add(new SphereGeometry(0.011, 8, 6), 'ruby', xform(0, HIP_Y + 0.12, -0.205))
}

/**
 * The torso: every layer of the robes (inner robe, embroidered tabard, outer robe, shoulder cowl) plus the body core.
 * The group pivots at the hips; the cloth is built in model space and offset back by the pivot.
 */
export function buildKingTorso(ctx: ModelContext): Group {
  const torso = new Group()
  torso.name = 'torso'
  torso.position.y = HIP_Y
  const layers: Array<[string, string, (b: KingBatch) => void, boolean]> = [
    ['pk-chest', 'chest', buildChest, false],
    ['pk-inner', 'robeInner', buildInner, true],
    ['pk-tabard', 'tabard', buildTabard, true],
    ['pk-outer', 'robeOuter', buildOuter, true],
    ['pk-cowl', 'cowl', buildCowl, true],
  ]
  for (const [id, name, make, pick] of layers) {
    const g = slotGroup(ctx, id, name, make, { cast: pick ? ['robe', 'robeShade', 'veil'] : [], pick: pick ? ['robe', 'robeShade', 'veil'] : [] })
    g.position.y = -HIP_Y
    torso.add(g)
  }
  return torso
}

/** The mantle: pivots at the shoulders so the animators can swing it independently (the `cape` part). */
export function buildKingCape(ctx: ModelContext): Group {
  const cape = new Group()
  cape.name = 'cape'
  cape.position.y = SHOULDER_Y + 0.14
  const body = slotGroup(ctx, 'pk-mantle', 'mantle', buildMantle, { cast: ['robe'], pick: ['robe'] })
  body.position.y = -(SHOULDER_Y + 0.14)
  cape.add(body)
  return cape
}
