import { Group, Mesh } from 'three'
import type { BufferGeometry, Vector3 } from 'three'
import { BoardDecorations } from './BoardDecorations'
import {
  ALL_SQUARES,
  BOARD_BOUNDS,
  isDarkSquare,
  isOnBoard,
  parseSquare,
  squareToWorld,
  worldToSquare,
} from './BoardCoordinates'
import type { BoardBounds, SquareName } from './BoardCoordinates'
import {
  createBeveledRingGeometry,
  createSlabGeometry,
  createSquareGeometry,
  LAYOUT,
} from './BoardGeometry'
import { BoardMaterials } from './BoardMaterials'

/**
 * The royal chessboard: 64 individual marble square meshes (alternating black
 * and ivory marble), a layered frame with gold trim, a carved apron, a two-step
 * plinth, and the ornaments of BoardDecorations (filigree, corner spires, crown
 * medallion, lions). See BoardCoordinates.ts for the coordinate convention.
 *
 * Each square mesh is named `square-<name>` and carries `userData.square`, so
 * the interaction layer can raycast to a square or highlight one later.
 */
export class Chessboard extends Group {
  readonly materials = new BoardMaterials()

  private readonly squareMeshes = new Map<SquareName, Mesh>()
  private readonly decorations: BoardDecorations
  private readonly ownedGeometries: BufferGeometry[] = []

  constructor() {
    super()
    this.name = 'chessboard'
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
    this.decorations = new BoardDecorations(materials)
    this.add(this.decorations.group)
  }

  /** Ornament set (corner pillars, medallions, lions), for tests and the renderer. */
  get ornaments(): BoardDecorations {
    return this.decorations
  }

  /** Apron, frame bands and plinth steps (pickable structure; ornaments live in BoardDecorations). */
  private addStructure(): void {
    const { materials } = this
    const part = (name: string, geometry: BufferGeometry, material: Mesh['material'], cast = true): void => {
      const mesh = new Mesh(this.own(geometry), material)
      mesh.name = name
      mesh.castShadow = cast
      mesh.receiveShadow = true
      this.add(mesh)
    }

    part('apron', createSlabGeometry(LAYOUT.frameOuter, LAYOUT.slabBottom, LAYOUT.fasciaTop), materials.darkStone)
    part('frame-inner', createBeveledRingGeometry(LAYOUT.inlayOuter, LAYOUT.innerBandOuter, LAYOUT.fasciaTop, LAYOUT.innerBandTop, 0.03), materials.blackMetal)
    part('frame-trim', createBeveledRingGeometry(LAYOUT.innerBandOuter, LAYOUT.trimOuter, LAYOUT.fasciaTop, LAYOUT.trimTop, 0.03), materials.gold)
    part('frame-outer', createBeveledRingGeometry(LAYOUT.trimOuter, LAYOUT.frameOuter, LAYOUT.fasciaTop, LAYOUT.outerBandTop, 0.03), materials.darkStone)
    part('plinth-1', createSlabGeometry(LAYOUT.plinth1Half, LAYOUT.plinth1Bottom, LAYOUT.slabBottom), materials.bronze)
    part('plinth-2', createSlabGeometry(LAYOUT.plinth2Half, LAYOUT.plinth2Bottom, LAYOUT.plinth1Bottom), materials.darkStone)
  }

  private own<T extends BufferGeometry>(geometry: T): T {
    this.ownedGeometries.push(geometry)
    return geometry
  }

  // --- Interaction-facing API (no chess logic here) ----------------------

  /** Extent of the 8x8 playing area in world units. */
  get bounds(): BoardBounds {
    return BOARD_BOUNDS
  }

  /** The mesh of one square, e.g. for raycast mapping or highlighting. */
  getSquareMesh(square: SquareName): Mesh {
    const mesh = this.squareMeshes.get(square)
    if (!mesh) throw new Error(`Invalid square: ${square}`)
    return mesh
  }

  /** All 64 squares in a1..h8 order. */
  get squares(): readonly SquareName[] {
    return ALL_SQUARES
  }

  /** World-space centre of a square, `height` above the playing surface. */
  squareToWorld(square: SquareName, height = 0, target?: Vector3): Vector3 {
    return squareToWorld(square, height, target)
  }

  /** The square under a world XZ position, or `null` if off the board. */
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
