import { Color, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import type { CanvasTexture, Texture } from 'three'
import { ALL_SQUARES, isDarkSquare, parseSquare } from '../BoardCoordinates'
import type { SquareName } from '../BoardCoordinates'
import { createMarbleTexture } from '../MarbleTexture'
import { PREMIUM_IVORY_SPECS, PREMIUM_OBSIDIAN_SPECS, PREMIUM_VARIANTS } from './PremiumMarble'

function metal(color: number, roughness: number, metalness = 1, envMapIntensity = 1.3): MeshStandardMaterial {
  return new MeshStandardMaterial({ color: new Color(color), roughness, metalness, envMapIntensity })
}

function hash(file: number, rank: number): number {
  let h = Math.imul(file + 1, 374761393) + Math.imul(rank + 1, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return (h ^ (h >>> 16)) >>> 0
}

/**
 * Chooses a marble variant for every square: a stable pseudo-random pick that is
 * bumped whenever it would equal the variant of the square to its left or below,
 * so no two squares of the same colour that touch (diagonally, through a corner)
 * are ever alike on an edge neighbour either. Pure and deterministic.
 */
export function assignMarbleVariants(variants = PREMIUM_VARIANTS): ReadonlyMap<SquareName, number> {
  const out = new Map<SquareName, number>()
  const at = (file: number, rank: number): number | undefined => {
    const name = ALL_SQUARES.find((s) => {
      const i = parseSquare(s)
      return i !== null && i.file === file && i.rank === rank
    })
    return name === undefined ? undefined : out.get(name)
  }
  // Same-colour squares touch only diagonally; compare against the four diagonal neighbours already assigned
  // and the two-away neighbours on the same rank/file, so a colour's variants are well spread.
  for (const name of ALL_SQUARES) {
    const i = parseSquare(name)!
    let v = hash(i.file, i.rank) % variants
    const taken = new Set<number | undefined>([at(i.file - 1, i.rank - 1), at(i.file + 1, i.rank - 1), at(i.file - 2, i.rank), at(i.file, i.rank - 2)])
    for (let n = 0; n < variants && taken.has(v); n++) v = (v + 1) % variants
    out.set(name, v)
  }
  return out
}

/**
 * The Premium board's material set. Same public surface as the Classic
 * `BoardMaterials` (marble `light`/`dark`, `forSquare`, `applyPresentation`,
 * `all`, `dispose`) so the scene treats both boards alike, plus a larger palette:
 * four golds (antique, highlight, dark bronze, aged), bronze and dark bronze,
 * blackened metal, obsidian and royal-black stone, cream stone, ruby and pearl.
 */
export class PremiumBoardMaterials {
  readonly light: readonly MeshPhysicalMaterial[]
  readonly dark: readonly MeshPhysicalMaterial[]

  /** Primary antique gold. */
  readonly gold = metal(0xcfa237, 0.3)
  /** Highlight gold for raised edges and crowns. */
  readonly goldBright = metal(0xf5d36a, 0.18, 1, 1.5)
  /** Dark bronze gold for recesses and shadow detail. */
  readonly goldDeep = metal(0x8d6420, 0.38)
  /** Subtly aged, softer gold. */
  readonly goldAged = metal(0xb48f3c, 0.46, 0.95, 1.1)
  readonly bronze = metal(0x3a2b1b, 0.55, 0.4, 0.5)
  readonly darkBronze = metal(0x1d150e, 0.6, 0.45, 0.45)
  readonly blackMetal = metal(0x0c0b0e, 0.5, 0.25, 0.2)
  /** Royal black body stone. */
  readonly darkStone = new MeshStandardMaterial({ color: 0x17161b, roughness: 0.8, metalness: 0, envMapIntensity: 0.15 })
  /** Obsidian: glossier, for the fascia panels and corner posts. */
  readonly obsidian = new MeshPhysicalMaterial({ color: 0x0b0a0d, roughness: 0.5, metalness: 0.05, clearcoat: 0.1, clearcoatRoughness: 0.4, envMapIntensity: 0.3 })
  /** Cream stone: the lions' bodies. */
  readonly ivoryStone = new MeshStandardMaterial({ color: 0xe9dec4, roughness: 0.4, metalness: 0, envMapIntensity: 0.8 })
  /** Lion statues: ivory-cream stone body (same slot name as the Classic set). */
  readonly lionTan = new MeshStandardMaterial({ color: 0xe2d4b2, roughness: 0.46, metalness: 0.02, envMapIntensity: 0.75 })
  /** Inlaid jewels. */
  readonly ruby = new MeshPhysicalMaterial({ color: 0x8a0f1c, roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x2a0307, envMapIntensity: 1.4 })
  readonly pearl = new MeshPhysicalMaterial({ color: 0xf3ecdc, roughness: 0.25, metalness: 0, clearcoat: 0.6, envMapIntensity: 1 })

  private readonly textures: CanvasTexture[] = []
  private readonly variants: ReadonlyMap<SquareName, number>

  constructor() {
    const make = (specs: readonly (typeof PREMIUM_IVORY_SPECS)[number][], seedBase: number, ivory: boolean): MeshPhysicalMaterial[] =>
      specs.map((spec, i) => {
        const map = createMarbleTexture(spec, seedBase + i * 137, i)
        if (map) this.textures.push(map)
        return new MeshPhysicalMaterial({
          ...(map ? { map, color: ivory ? 0xd9d0bb : 0xffffff } : { color: ivory ? 0xe0d4b6 : 0x0e0e12 }),
          roughness: ivory ? 0.3 : 0.6,
          metalness: 0,
          clearcoat: ivory ? 0.2 : 0.12,
          clearcoatRoughness: 0.3,
          envMapIntensity: ivory ? 0.75 : 0.2,
          specularIntensity: ivory ? 1 : 0.55,
        })
      })
    this.light = make(PREMIUM_IVORY_SPECS, 211, true)
    this.dark = make(PREMIUM_OBSIDIAN_SPECS, 307, false)
    this.variants = assignMarbleVariants()
  }

  /** Material for a playing square (colour by parity, variant by position). */
  forSquare(square: SquareName): MeshPhysicalMaterial {
    const set = isDarkSquare(square) ? this.dark : this.light
    return set[this.variants.get(square) ?? 0] as MeshPhysicalMaterial
  }

  /** The variant index (0..5) a square uses. */
  variantOf(square: SquareName): number {
    return this.variants.get(square) ?? 0
  }

  /** Same contract as `BoardMaterials.applyPresentation`. */
  applyPresentation(p: { explicit: boolean; ivoryEnv: number; darkEnv: number; darkClearcoat: number; darkSpecular: number; goldEnv: number }, environment: Texture | null = null): void {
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
    for (const m of this.golds) bind(m, p.goldEnv)
    bind(this.obsidian, p.explicit ? p.darkEnv * 2 + 0.05 : 0.3)
  }

  get golds(): readonly MeshStandardMaterial[] {
    return [this.gold, this.goldBright, this.goldDeep, this.goldAged]
  }

  get all(): readonly (MeshStandardMaterial | MeshPhysicalMaterial)[] {
    return [
      ...this.light,
      ...this.dark,
      this.gold,
      this.goldBright,
      this.goldDeep,
      this.goldAged,
      this.bronze,
      this.darkBronze,
      this.blackMetal,
      this.darkStone,
      this.obsidian,
      this.ivoryStone,
      this.lionTan,
      this.ruby,
      this.pearl,
    ]
  }

  dispose(): void {
    for (const m of this.all) m.dispose()
    for (const t of this.textures) t.dispose()
  }
}
