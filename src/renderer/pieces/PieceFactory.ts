import type { Group } from 'three'
import { GeometryCache, Parts } from './PartBuilders'
import { PremiumKingMaterials } from './premium/PremiumKingMaterials'
import { buildPremiumKing } from './premium/PremiumKingModel'
import { Piece } from './Piece'
import { PieceMaterials } from './PieceMaterials'
import { PIECE_DEFINITIONS } from './PieceRegistry'
import type { PieceType, Side } from './PieceTypes'

/** Which set of character designs the factory builds. Only the King has a Premium design so far. */
export type CharacterStyle = 'classic' | 'premium'

/**
 * Builds characters. Owns the shared resources: one geometry cache (so all
 * sixteen pawns, say, reuse the same vertex buffers) and one material set per
 * faction. `dispose()` releases them; pieces must not be used afterwards.
 */
export class PieceFactory {
  readonly materials = new PieceMaterials()
  readonly geometries = new GeometryCache()
  private readonly parts = new Parts(this.geometries)
  private premiumMaterials: PremiumKingMaterials | null = null
  /** The design set new characters are built in (changed by the visual mode). */
  style: CharacterStyle = 'classic'

  /** Builds a character's model for the current style (without wrapping it in a Piece). */
  buildModel(type: PieceType, side: Side): Group {
    if (type === 'king' && this.style === 'premium') {
      this.premiumMaterials ??= new PremiumKingMaterials()
      return buildPremiumKing({ parts: this.parts, mat: this.materials.forSide(side), premium: this.premiumMaterials.forSide(side) })
    }
    return PIECE_DEFINITIONS[type].build({ parts: this.parts, mat: this.materials.forSide(side) })
  }

  create(type: PieceType, side: Side): Piece {
    return new Piece(type, side, this.buildModel(type, side))
  }

  dispose(): void {
    this.geometries.dispose()
    this.materials.dispose()
    this.premiumMaterials?.dispose()
    this.premiumMaterials = null
  }
}
