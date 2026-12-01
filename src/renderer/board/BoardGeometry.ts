import { BoxGeometry, ExtrudeGeometry, Path, Shape } from 'three'
import type { BufferGeometry } from 'three'
import { BOARD_HALF, SQUARE_SIZE } from './BoardCoordinates'

/**
 * Vertical layout (world Y). The playing surface is y = 0.
 *
 *    +0.45  corner pillar caps (spires rise from here)
 *    +0.17  gold trim ring
 *    +0.12  inner frame band
 *     0.00  playing surface (top of squares)
 *    -0.25  underside of squares / top of the apron
 *    -0.85  base of the apron (the carved fascia is between -0.25 and -0.85)
 *    -1.00  top of plinth step 2
 *    -1.30  floor level
 */
export const SQUARE_THICKNESS = 0.25
export const FLOOR_Y = -1.3

export const LAYOUT = {
  inlayInner: BOARD_HALF,
  inlayOuter: BOARD_HALF + 0.08,
  innerBandOuter: BOARD_HALF + 0.38,
  trimOuter: BOARD_HALF + 0.48,
  frameOuter: BOARD_HALF + 0.8,
  innerBandTop: 0.12,
  trimTop: 0.17,
  outerBandTop: 0.1,
  inlayTop: 0.02,
  /** Underside of the apron (the carved fascia spans -0.25 down to here). */
  slabBottom: -0.85,
  fasciaTop: -0.25,
  /** Corner pillars: centre offset from the frame corner, half-width, outer reach and cap height. */
  cornerCenter: BOARD_HALF + 0.7,
  cornerHalf: 0.42,
  cornerOuter: BOARD_HALF + 0.7 + 0.42,
  postTop: 0.45,
  plinth1Half: BOARD_HALF + 0.8 + 0.4,
  plinth1Bottom: -1.0,
  plinth2Half: BOARD_HALF + 0.7 + 0.42 + 0.35 + 0.42 + 0.13,
  plinth2Bottom: FLOOR_Y,
  /** Lion pedestals stand on the front corners, in front of the corner pillars. */
  lionX: BOARD_HALF + 0.7,
  lionZ: BOARD_HALF + 0.7 + 0.42 + 0.35,
  pedestalHalf: 0.42,
  pedestalTop: -0.45,
} as const

/** Outer half-extent of the whole structure including the plinth. */
export const BOARD_OUTER_HALF = LAYOUT.plinth2Half

/** One playing square. Top face at y = 0; thickness extends downwards. */
export function createSquareGeometry(): BufferGeometry {
  const geometry = new BoxGeometry(SQUARE_SIZE, SQUARE_THICKNESS, SQUARE_SIZE)
  geometry.translate(0, -SQUARE_THICKNESS / 2, 0)
  return geometry
}

/** Axis-aligned box spanning [-half, half] in X/Z and [bottom, top] in Y. */
export function createSlabGeometry(half: number, bottom: number, top: number): BufferGeometry {
  const geometry = new BoxGeometry(half * 2, top - bottom, half * 2)
  geometry.translate(0, (top + bottom) / 2, 0)
  return geometry
}

/**
 * A square ring (rectangular frame) with beveled edges, spanning
 * [innerHalf, outerHalf] horizontally and [bottom, top] vertically.
 * The bevel is cut inwards, so the stated extents are exact.
 */
export function createBeveledRingGeometry(
  innerHalf: number,
  outerHalf: number,
  bottom: number,
  top: number,
  bevel = 0.05,
): BufferGeometry {
  const shape = new Shape()
  shape.moveTo(-outerHalf + bevel, -outerHalf + bevel)
  shape.lineTo(outerHalf - bevel, -outerHalf + bevel)
  shape.lineTo(outerHalf - bevel, outerHalf - bevel)
  shape.lineTo(-outerHalf + bevel, outerHalf - bevel)
  shape.closePath()

  const hole = new Path()
  hole.moveTo(-innerHalf - bevel, -innerHalf - bevel)
  hole.lineTo(-innerHalf - bevel, innerHalf + bevel)
  hole.lineTo(innerHalf + bevel, innerHalf + bevel)
  hole.lineTo(innerHalf + bevel, -innerHalf - bevel)
  hole.closePath()
  shape.holes.push(hole)

  const geometry = new ExtrudeGeometry(shape, {
    depth: Math.max(0.001, top - bottom - 2 * bevel),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: 0,
    bevelSegments: 1,
    curveSegments: 1,
  })
  // Extrusion runs along +Z; rotate so it runs along +Y, then seat it.
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, bottom + bevel, 0)
  return geometry
}
