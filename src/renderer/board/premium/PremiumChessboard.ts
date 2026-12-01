import { Group, Mesh } from 'three'
import type { BufferGeometry, Vector3 } from 'three'
import { ALL_SQUARES, BOARD_BOUNDS, isDarkSquare, isOnBoard, parseSquare, squareToWorld, worldToSquare } from '../BoardCoordinates'
import type { BoardBounds, SquareName } from '../BoardCoordinates'
import { createBeveledRingGeometry, createSlabGeometry, createSquareGeometry, LAYOUT } from '../BoardGeometry'
import { PremiumBoardMaterials } from './PremiumBoardMaterials'
import { PremiumDecorations } from './PremiumDecorations'

/**
 * The Premium royal chessboard: the same 64 named squares as the Classic board
 * (identical coordinates, identities and surface plane, so pieces, picking,
 * highlights and the battle system work on it unchanged) set in a far more
 * ornate, handcrafted piece of furniture: obsidian and ivory marble in six
 * variants each, a gold inlay border with a sloped bevel, a raised ornamental
 * band, a gold trim, an outer band, a carved fascia with running gold vines and
 * a crown medallion, a stepped plinth, four jewelled corner posts and four
 * guardian lions. See `PremiumDecorations` for the ornament inventory.
 *
 * It exposes the same interaction-facing API as `Chessboard` and is
 * independent of it: the Classic board is never touched by anything here.
 */
export class PremiumChessboard extends Group {
  readonly materials = new PremiumBoardMaterials()

  private readonly squareMeshes = new Map<SquareName, Mesh>()
  private readonly decorations: PremiumDecorations
  private readonly ownedGeometries: BufferGeometry[] = []

  constructor() {
    super()
    this.name = 'chessboard'
    this.userData['premium'] = true
    const { materials } = this

    const squareGeometry = this.own(createSquareGeometry())
    for (const name of ALL_SQUARES) {
      const mesh = new Mesh(squareGeometry, materials.forSquare(name))
      mesh.name = `square-${name}`
      mesh.userData['square'] = name
      mesh.userData['dark'] = isDarkSquare(name)
      mesh.receiveShadow = true
      squareToWorld(name, 0, mesh.position)
      this.squareMeshes.set(name, mesh)
      this.add(mesh)
    }
    this.addStructure()
    this.decorations = new PremiumDecorations(materials)
    this.add(this.decorations.group)
  }

  /** Ornament set (corner posts, medallions, lions, filigree), for tests and the renderer. */
  get ornaments(): PremiumDecorations {
    return this.decorations
  }

  /** Apron, frame bands and plinth steps (pickable structure; ornaments live in PremiumDecorations). */
  private addStructure(): void {
    const { materials } = this
    const part = (name: string, geometry: BufferGeometry, material: Mesh['material'], cast = true): void => {
      const mesh = new Mesh(this.own(geometry), material)
      mesh.name = name
      mesh.castShadow = cast
      mesh.receiveShadow = true
      this.add(mesh)
    }
    part('apron', createSlabGeometry(LAYOUT.frameOuter, LAYOUT.slabBottom, LAYOUT.fasciaTop), materials.obsidian)
    part('frame-inner', createBeveledRingGeometry(LAYOUT.inlayOuter, LAYOUT.innerBandOuter, LAYOUT.fasciaTop, LAYOUT.innerBandTop, 0.03), materials.blackMetal)
    part('frame-trim', createBeveledRingGeometry(LAYOUT.innerBandOuter, LAYOUT.trimOuter, LAYOUT.fasciaTop, LAYOUT.trimTop, 0.03), materials.gold)
    part('frame-outer', createBeveledRingGeometry(LAYOUT.trimOuter, LAYOUT.frameOuter, LAYOUT.fasciaTop, LAYOUT.outerBandTop, 0.03), materials.darkStone)
    part('plinth-1', createSlabGeometry(LAYOUT.plinth1Half, LAYOUT.plinth1Bottom, LAYOUT.slabBottom), materials.darkStone)
    part('plinth-2', createSlabGeometry(LAYOUT.plinth2Half, LAYOUT.plinth2Bottom, LAYOUT.plinth1Bottom), materials.obsidian)
  }

  private own<T extends BufferGeometry>(geometry: T): T {
    this.ownedGeometries.push(geometry)
    return geometry
  }

  // --- Interaction-facing API (identical to Chessboard) --------------------------------

  get bounds(): BoardBounds {
    return BOARD_BOUNDS
  }

  getSquareMesh(square: SquareName): Mesh {
    const mesh = this.squareMeshes.get(square)
    if (!mesh) throw new Error(`Invalid square: ${square}`)
    return mesh
  }

  get squares(): readonly SquareName[] {
    return ALL_SQUARES
  }

  squareToWorld(square: SquareName, height = 0, target?: Vector3): Vector3 {
    return squareToWorld(square, height, target)
  }

  worldToSquare(x: number, z: number): SquareName | null {
    return worldToSquare(x, z)
  }

  isOnBoard(x: number, z: number): boolean {
    return isOnBoard(x, z)
  }

  isValidSquare(name: string): name is SquareName {
    return parseSquare(name) !== null
  }

  dispose(): void {
    for (const g of this.ownedGeometries) g.dispose()
    this.decorations.dispose()
    this.materials.dispose()
  }
}
