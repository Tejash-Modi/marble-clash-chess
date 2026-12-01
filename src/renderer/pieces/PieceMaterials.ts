import { DoubleSide, MeshStandardMaterial } from 'three'
import type { Side } from './PieceTypes'

/**
 * One shared material set per faction (not per piece), so 32 characters use
 * ~11 materials per side. No textures of any kind: colour and roughness only.
 *
 * Both factions keep the same role for each slot, so a model is written once
 * and the faction look follows from the slot:
 *   armour      main plate                       (ivory     | dark steel)
 *   plate       secondary / shadowed plate       (silver    | obsidian)
 *   metal       blades, fittings                 (steel     | muted steel)
 *   trim        accents and ornament             (warm gold | dark red)
 *   cloth       robes, tabards                   (cream     | wine-black)
 *   clothAccent coloured cloth and shield faces  (gold      | dark red)
 *   cape        capes and mantles (double sided) (ivory     | crimson)
 * plus faction-neutral leather, skin, hair, wood and a dark slit colour.
 *
 * Values are tuned for conventional lit rendering: bright enough to read on
 * the ivory marble, dark enough to read as the black faction on black marble.
 */
const PALETTES: Record<Side, Record<MaterialSlot, number>> = {
  white: {
    armour: 0xd9d0bb,
    plate: 0xb6bdc9,
    metal: 0x9aa3b1,
    trim: 0xe0b54a,
    cloth: 0xe4dac2,
    clothAccent: 0xd9ad48,
    cape: 0xddd0b2,
    leather: 0x8c6a44,
    skin: 0xe2b08a,
    hair: 0xe6dab0,
    wood: 0x80583a,
    dark: 0x4a4e5a,
    horse: 0xd8cfb9,
  },
  black: {
    armour: 0x474d62,
    plate: 0x333849,
    metal: 0x9aa0ad,
    trim: 0xc23a48,
    cloth: 0x8a3b4a,
    clothAccent: 0xb03240,
    cape: 0xa02a3a,
    leather: 0x4a362c,
    skin: 0xcf9d7e,
    hair: 0x37323f,
    wood: 0x573b2b,
    dark: 0x14161c,
    horse: 0x6a5557,
  },
}

export type MaterialSlot =
  | 'armour'
  | 'plate'
  | 'metal'
  | 'trim'
  | 'cloth'
  | 'clothAccent'
  | 'cape'
  | 'leather'
  | 'skin'
  | 'hair'
  | 'wood'
  | 'dark'
  | 'horse'

export type FactionMaterials = Readonly<Record<MaterialSlot, MeshStandardMaterial>>

const SURFACE: Record<MaterialSlot, { roughness: number; metalness: number }> = {
  armour: { roughness: 0.5, metalness: 0.2 },
  plate: { roughness: 0.45, metalness: 0.25 },
  metal: { roughness: 0.35, metalness: 0.3 },
  trim: { roughness: 0.38, metalness: 0.3 },
  cloth: { roughness: 0.85, metalness: 0 },
  clothAccent: { roughness: 0.8, metalness: 0 },
  cape: { roughness: 0.85, metalness: 0 },
  leather: { roughness: 0.8, metalness: 0 },
  skin: { roughness: 0.7, metalness: 0 },
  hair: { roughness: 0.8, metalness: 0 },
  wood: { roughness: 0.8, metalness: 0 },
  dark: { roughness: 0.9, metalness: 0 },
  horse: { roughness: 0.75, metalness: 0 },
}

function createFaction(side: Side): FactionMaterials {
  const entries = (Object.keys(SURFACE) as MaterialSlot[]).map((slot) => {
    const material = new MeshStandardMaterial({
      color: PALETTES[side][slot],
      ...SURFACE[slot],
      // Only the cape is double sided; passing `side: undefined` makes three.js warn.
      ...(slot === 'cape' ? { side: DoubleSide } : {}),
    })
    material.name = `${side}-${slot}`
    return [slot, material] as const
  })
  return Object.fromEntries(entries) as FactionMaterials
}

export class PieceMaterials {
  readonly white = createFaction('white')
  readonly black = createFaction('black')

  forSide(side: Side): FactionMaterials {
    return side === 'white' ? this.white : this.black
  }

  dispose(): void {
    for (const set of [this.white, this.black]) {
      for (const material of Object.values(set)) material.dispose()
    }
  }
}
