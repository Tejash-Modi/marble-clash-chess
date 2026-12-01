import { Color, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import type { CanvasTexture, Texture } from 'three'
import { isDarkSquare, parseSquare } from './BoardCoordinates'
import type { SquareName } from './BoardCoordinates'
import { BLACK_MARBLE, createMarbleTexture, IVORY_MARBLE } from './MarbleTexture'

const VARIANTS = 4

/** Stable pseudo-random variant index for a square (no RNG state, same every run). */
function variantOf(square: SquareName): number {
  const index = parseSquare(square)
  if (!index) return 0
  let h = Math.imul(index.file, 374761393) + Math.imul(index.rank, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) % VARIANTS
}

function metal(color: number, roughness: number, metalness = 1, envMapIntensity = 1.3): MeshStandardMaterial {
  return new MeshStandardMaterial({ color: new Color(color), roughness, metalness, envMapIntensity })
}

/**
 * The royal board's material set. Squares are polished marble (procedural
 * textures, 4 variants per colour so no two neighbours look stamped); the frame
 * mixes several golds, dark bronze, blackened metal and stone so ornaments read
 * as separate pieces of craftsmanship instead of one flat colour.
 */
export class BoardMaterials {
  /** Ivory squares. */
  readonly light: readonly MeshPhysicalMaterial[]
  /** Black marble squares. */
  readonly dark: readonly MeshPhysicalMaterial[]

  readonly gold = metal(0xd9ab3c, 0.28)
  readonly goldBright = metal(0xf2cf6a, 0.2, 1, 1.5)
  readonly goldDeep = metal(0xa8781c, 0.36)
  readonly bronze = metal(0x2c2118, 0.6, 0.35, 0.5)
  readonly blackMetal = metal(0x121115, 0.45, 0.5, 0.45)
  readonly darkStone = new MeshStandardMaterial({ color: 0x1c1b21, roughness: 0.5, metalness: 0.15, envMapIntensity: 0.7 })
  /** Lion statues: tan body and face (the mane is deep gold), so they read as lions, not dogs. */
  readonly lionTan = new MeshStandardMaterial({ color: 0xc9a468, roughness: 0.55, metalness: 0.05, envMapIntensity: 0.6 })
  readonly ivoryStone = new MeshStandardMaterial({ color: 0xe6dac0, roughness: 0.42, metalness: 0, envMapIntensity: 0.8 })

  private readonly textures: CanvasTexture[] = []

  constructor() {
    const make = (spec: typeof IVORY_MARBLE, seedBase: number, roughness: number): MeshPhysicalMaterial[] =>
      Array.from({ length: VARIANTS }, (_, i) => {
        const map = createMarbleTexture(spec, seedBase + i * 101, i)
        if (map) this.textures.push(map)
        return new MeshPhysicalMaterial({
          ...(map ? { map } : { color: spec === IVORY_MARBLE ? 0xe8dcc0 : 0x121216 }),
          roughness,
          metalness: 0,
          clearcoat: spec === IVORY_MARBLE ? 0.35 : 0,
          clearcoatRoughness: 0.25,
          envMapIntensity: spec === IVORY_MARBLE ? 0.7 : 0.08,
          specularIntensity: spec === IVORY_MARBLE ? 1 : 0.5,
        })
      })
    this.light = make(IVORY_MARBLE, 11, 0.3)
    this.dark = make(BLACK_MARBLE, 53, 0.4)
  }

  /** Material for a playing square (colour by parity, variant by position). */
  forSquare(square: SquareName): MeshPhysicalMaterial {
    const set = isDarkSquare(square) ? this.dark : this.light
    return set[variantOf(square)] as MeshPhysicalMaterial
  }

  /**
   * A visual mode's material response: how strongly the ivory and black marble
   * and the golds reflect the environment, and the clearcoat on black marble.
   * Gold reflections are scaled from their base values, so Classic (1.0) is
   * always the original look.
   */
  applyPresentation(p: { explicit: boolean; ivoryEnv: number; darkEnv: number; darkClearcoat: number; darkSpecular: number; goldEnv: number }, environment: Texture | null = null): void {
    // three.js ignores material.envMapIntensity while a material has no envMap of its own (it uses
    // scene.environmentIntensity). Explicit presentation binds the environment per material so the
    // intensities below take effect; otherwise the materials follow the scene value.
    const bind = (m: MeshStandardMaterial, intensity: number): void => {
      const envMap = p.explicit ? environment : null
      if (m.envMap !== envMap) {
        m.envMap = envMap
        m.needsUpdate = true
      }
      m.envMapIntensity = intensity
    }
    for (const m of this.light) bind(m, p.ivoryEnv)
    for (const m of this.dark) {
      bind(m, p.darkEnv)
      m.specularIntensity = p.darkSpecular
      const coat = p.explicit ? p.darkClearcoat : 0
      if (m.clearcoat !== coat) {
        m.clearcoat = coat
        m.needsUpdate = true
      }
    }
    for (const m of [this.gold, this.goldBright, this.goldDeep]) bind(m, p.goldEnv)
  }

  /** Every material owned here (for disposal and tests). */
  get all(): readonly (MeshStandardMaterial | MeshPhysicalMaterial)[] {
    return [...this.light, ...this.dark, this.gold, this.goldBright, this.goldDeep, this.bronze, this.blackMetal, this.darkStone, this.ivoryStone, this.lionTan]
  }

  dispose(): void {
    for (const m of this.all) m.dispose()
    for (const t of this.textures) t.dispose()
  }
}
