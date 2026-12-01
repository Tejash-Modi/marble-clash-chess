import { Color, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import type { Side } from '../PieceTypes'

/**
 * Material slots of the Premium King. Geometry is built per slot (and shared by
 * both factions); each faction supplies its own material for every slot, so the
 * black King keeps the same design with a darker, contrast-preserving palette.
 */
export type KingSlot =
  | 'robe'
  | 'robeShade'
  | 'veil'
  | 'silver'
  | 'silverDark'
  | 'mask'
  | 'gold'
  | 'goldBright'
  | 'goldDark'
  | 'boot'
  | 'blade'
  | 'grip'
  | 'recess'
  | 'ruby'
  | 'pearl'
  | 'stone'

export const KING_SLOTS: readonly KingSlot[] = ['robe', 'robeShade', 'veil', 'silver', 'silverDark', 'mask', 'gold', 'goldBright', 'goldDark', 'boot', 'blade', 'grip', 'recess', 'ruby', 'pearl', 'stone']

interface SlotSpec {
  readonly color: number
  readonly roughness: number
  readonly metalness: number
  readonly doubleSided?: boolean
}

const WHITE: Record<KingSlot, SlotSpec> = {
  robe: { color: 0xd9d0bb, roughness: 0.78, metalness: 0, doubleSided: true },
  robeShade: { color: 0xb8ae98, roughness: 0.82, metalness: 0, doubleSided: true },
  veil: { color: 0xe6dfcf, roughness: 0.7, metalness: 0, doubleSided: true },
  silver: { color: 0xcdd2db, roughness: 0.34, metalness: 0.65 },
  silverDark: { color: 0x959cab, roughness: 0.42, metalness: 0.6 },
  mask: { color: 0xbfc4ce, roughness: 0.3, metalness: 0.75 },
  gold: { color: 0xcfa237, roughness: 0.3, metalness: 0.92 },
  goldBright: { color: 0xf3d268, roughness: 0.2, metalness: 0.95 },
  goldDark: { color: 0x8d6420, roughness: 0.4, metalness: 0.85 },
  boot: { color: 0xaeb4bf, roughness: 0.4, metalness: 0.55 },
  blade: { color: 0xdde2ea, roughness: 0.18, metalness: 0.85 },
  grip: { color: 0x6b5030, roughness: 0.7, metalness: 0.05 },
  recess: { color: 0x08080a, roughness: 0.9, metalness: 0 },
  ruby: { color: 0x9a1222, roughness: 0.15, metalness: 0 },
  pearl: { color: 0xf3ecdc, roughness: 0.25, metalness: 0 },
  stone: { color: 0x0e0d11, roughness: 0.3, metalness: 0.1 },
}

const BLACK: Record<KingSlot, SlotSpec> = {
  robe: { color: 0x302f38, roughness: 0.8, metalness: 0, doubleSided: true },
  robeShade: { color: 0x1d1c23, roughness: 0.85, metalness: 0, doubleSided: true },
  veil: { color: 0x3b3944, roughness: 0.72, metalness: 0, doubleSided: true },
  silver: { color: 0x5a5f6e, roughness: 0.36, metalness: 0.7 },
  silverDark: { color: 0x353946, roughness: 0.45, metalness: 0.65 },
  mask: { color: 0x474b59, roughness: 0.32, metalness: 0.75 },
  gold: { color: 0xd4a73a, roughness: 0.3, metalness: 0.92 },
  goldBright: { color: 0xf3d268, roughness: 0.2, metalness: 0.95 },
  goldDark: { color: 0x94682a, roughness: 0.4, metalness: 0.85 },
  boot: { color: 0x2b2e38, roughness: 0.42, metalness: 0.6 },
  blade: { color: 0xa3a9b6, roughness: 0.2, metalness: 0.85 },
  grip: { color: 0x3a2a22, roughness: 0.7, metalness: 0.05 },
  recess: { color: 0x040405, roughness: 0.9, metalness: 0 },
  ruby: { color: 0x84101e, roughness: 0.15, metalness: 0 },
  pearl: { color: 0xcfc8b8, roughness: 0.28, metalness: 0 },
  stone: { color: 0x0e0d11, roughness: 0.3, metalness: 0.1 },
}

export type PremiumKingFaction = Readonly<Record<KingSlot, MeshStandardMaterial>>

function create(side: Side): PremiumKingFaction {
  const palette = side === 'white' ? WHITE : BLACK
  const entries = KING_SLOTS.map((slot) => {
    const s = palette[slot]
    const params = { color: new Color(s.color), roughness: s.roughness, metalness: s.metalness, ...(s.doubleSided ? { side: DoubleSide } : {}) }
    const material = slot === 'ruby' || slot === 'pearl' ? new MeshPhysicalMaterial({ ...params, clearcoat: 0.8, clearcoatRoughness: 0.1 }) : new MeshStandardMaterial(params)
    material.name = `premium-king-${side}-${slot}`
    return [slot, material] as const
  })
  return Object.fromEntries(entries) as PremiumKingFaction
}

/** One material set per faction for the Premium King, owned by the PieceFactory (shared by every piece that uses them). */
export class PremiumKingMaterials {
  readonly white = create('white')
  readonly black = create('black')

  forSide(side: Side): PremiumKingFaction {
    return side === 'white' ? this.white : this.black
  }

  dispose(): void {
    for (const set of [this.white, this.black]) for (const m of Object.values(set)) m.dispose()
  }
}
