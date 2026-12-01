import type { MarbleSpec } from '../MarbleTexture'

/**
 * Premium marble. Three differently veined ivory stones and three obsidian
 * stones, each drawn with two seeds (six variants per colour), so the board
 * reads as quarried stone rather than a stamped tile. The squares additionally
 * pick their variant so that no two edge-neighbours ever share one.
 */

/** Warm ivory: cream clouds, soft beige veins, the odd sienna hairline. */
const IVORY_A: MarbleSpec = {
  base: [
    [232, 219, 188],
    [250, 244, 226],
  ],
  vein: [186, 144, 84],
  veinStrength: 0.7,
  hairlines: 6,
  veinWidth: 1.0,
}

/** Paler, creamier stone with broad faint veining. */
const IVORY_B: MarbleSpec = {
  base: [
    [240, 230, 205],
    [252, 248, 234],
  ],
  vein: [201, 170, 118],
  veinStrength: 0.55,
  hairlines: 4,
  veinWidth: 1.5,
}

/** Slightly darker, honey-toned stone with crisp, sparse veins. */
const IVORY_C: MarbleSpec = {
  base: [
    [222, 204, 168],
    [244, 233, 206],
  ],
  vein: [160, 112, 54],
  veinStrength: 0.8,
  hairlines: 9,
  veinWidth: 0.8,
}

/** Obsidian with fine golden veins. */
const OBSIDIAN_A: MarbleSpec = {
  base: [
    [8, 8, 10],
    [30, 29, 31],
  ],
  vein: [212, 170, 80],
  veinStrength: 0.6,
  hairlines: 7,
  veinWidth: 0.6,
}

/** Obsidian with broad, softer gold clouds. */
const OBSIDIAN_B: MarbleSpec = {
  base: [
    [10, 9, 11],
    [36, 33, 32],
  ],
  vein: [176, 134, 62],
  veinStrength: 0.42,
  hairlines: 4,
  veinWidth: 1.2,
}

/** Obsidian with sparse, bright, hairline-thin veins. */
const OBSIDIAN_C: MarbleSpec = {
  base: [
    [6, 6, 8],
    [24, 23, 26],
  ],
  vein: [226, 184, 96],
  veinStrength: 0.7,
  hairlines: 9,
  veinWidth: 0.4,
}

export const PREMIUM_IVORY_SPECS: readonly MarbleSpec[] = [IVORY_A, IVORY_B, IVORY_C, IVORY_A, IVORY_B, IVORY_C]
export const PREMIUM_OBSIDIAN_SPECS: readonly MarbleSpec[] = [OBSIDIAN_A, OBSIDIAN_B, OBSIDIAN_C, OBSIDIAN_A, OBSIDIAN_B, OBSIDIAN_C]

/** Number of marble variants per square colour. */
export const PREMIUM_VARIANTS = 6
