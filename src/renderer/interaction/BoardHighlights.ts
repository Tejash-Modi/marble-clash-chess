import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, TorusGeometry } from 'three'
import type { BufferGeometry } from 'three'
import { squareToWorld, worldToSquare } from '../board/BoardCoordinates'
import type { SquareName } from '../board/BoardCoordinates'
import { createBeveledRingGeometry } from '../board/BoardGeometry'

export type HighlightKind =
  | 'selected'
  | 'move'
  | 'capture'
  | 'check'
  | 'selectedHalo'
  | 'checkHalo'
  | 'captureHalo'
  | 'pinStem'
  | 'pinHead'

export interface HighlightTarget {
  readonly square: SquareName
  readonly capture: boolean
  /**
   * Moves only: when the ground marker is hidden behind a character, the world
   * height at which a pin must rise to be seen. 0/undefined = the disc is visible.
   */
  readonly pinHeight?: number
  /** Captures only: height of the target character, so a halo floats above its head. */
  readonly targetHeight?: number
}

export interface HighlightRequest {
  readonly selected: SquareName | null
  readonly targets: readonly HighlightTarget[]
  readonly checkedKing: SquareName | null
  /** Height of the selected / checked character, so its halo floats above the head. */
  readonly selectedHeight?: number
  readonly checkedHeight?: number
  /** The move just played: its squares get a quiet gold frame (not counted among the interactive highlights). */
  readonly lastMove?: { readonly from: SquareName; readonly to: SquareName } | null
}

/**
 * Square highlights as real 3D geometry in the scene (no HTML overlay ever
 * represents a board square):
 *
 *   selected  gold frame on the chosen piece's square, plus a gold halo
 *             floating above its head
 *   move      green disc on an empty legal destination
 *   capture   thick red frame on a legal capture
 *   check     thick red frame on the checked king's square, plus a red halo
 *
 * Sizing is driven by the 14px character grid: one square is ~18 columns by
 * ~5 rows, so a frame must be roughly 0.2 of a square wide to cover 3+
 * columns, and have some height so its side faces catch light and add rows.
 * Halos sit above the character, never in front of its body. Unlit, bright
 * materials keep them readable whatever the scene lighting. Meshes are pooled
 * and reused; showing a new selection allocates nothing.
 *
 * None of this geometry is ever raycast (the picker only tests characters and
 * board squares).
 */
const COLORS: Record<HighlightKind, number> = {
  selected: 0xffd24a,
  move: 0x3dff7a,
  capture: 0xff3b30,
  check: 0xff3b30,
  selectedHalo: 0xffd24a,
  checkHalo: 0xff3b30,
  captureHalo: 0xff3b30,
  pinStem: 0x3dff7a,
  pinHead: 0x3dff7a,
}

const BASE_Y = 0.012
/** Pale gold: quieter than the selection's bright gold, so the last move never competes with the current one. */
const LAST_MOVE_COLOR = 0xc9a24a
/** Frame/disc thickness: tall enough for the side faces to add a row of glyphs. */
export const HIGHLIGHT_HEIGHT = 0.08
/** Halo floats this far above the top of the character. */
export const HALO_CLEARANCE = 0.2

export const ALL_KINDS: readonly HighlightKind[] = ['selected', 'move', 'capture', 'check', 'selectedHalo', 'checkHalo', 'captureHalo', 'pinStem', 'pinHead']

export class BoardHighlights {
  readonly group = new Group()

  private readonly materials: Record<HighlightKind, MeshBasicMaterial>
  private readonly geometries: Record<HighlightKind, BufferGeometry>
  private readonly pool: Record<HighlightKind, Mesh[]>
  private readonly used: Record<HighlightKind, number>
  /** Last-move frames: a thin one on the square left, a thicker one on the square arrived at. */
  private readonly lastMaterial = new MeshBasicMaterial({ color: LAST_MOVE_COLOR, toneMapped: false })
  private readonly lastFromMesh: Mesh
  private readonly lastToMesh: Mesh
  private readonly lastGeometries: BufferGeometry[]

  constructor() {
    this.group.name = 'highlights'
    const mat = (kind: HighlightKind): MeshBasicMaterial => new MeshBasicMaterial({ color: COLORS[kind], toneMapped: false })
    const halo = (): BufferGeometry => new TorusGeometry(0.27, 0.05, 6, 28).rotateX(Math.PI / 2)
    const h = HIGHLIGHT_HEIGHT
    this.geometries = {
      selected: createBeveledRingGeometry(0.28, 0.5, BASE_Y, BASE_Y + h, 0.01),
      move: new CylinderGeometry(0.25, 0.25, h, 20).translate(0, BASE_Y + h / 2, 0),
      capture: createBeveledRingGeometry(0.2, 0.5, BASE_Y, BASE_Y + h * 1.25, 0.01),
      check: createBeveledRingGeometry(0.22, 0.5, BASE_Y + 0.005, BASE_Y + 0.005 + h * 1.25, 0.01),
      selectedHalo: halo(),
      checkHalo: halo(),
      captureHalo: halo(),
      // Unit-height stem scaled per pin, and a downward-pointing cone as its head.
      pinStem: new CylinderGeometry(0.055, 0.055, 1, 6).translate(0, 0.5, 0),
      pinHead: new ConeGeometry(0.22, 0.4, 10).rotateX(Math.PI).translate(0, 0.2, 0),
    }
    this.materials = {
      selected: mat('selected'),
      move: mat('move'),
      capture: mat('capture'),
      check: mat('check'),
      selectedHalo: mat('selectedHalo'),
      checkHalo: mat('checkHalo'),
      captureHalo: mat('captureHalo'),
      pinStem: mat('pinStem'),
      pinHead: mat('pinHead'),
    }
    this.lastGeometries = [createBeveledRingGeometry(0.455, 0.5, 0.006, 0.018, 0.004), createBeveledRingGeometry(0.4, 0.5, 0.006, 0.02, 0.004)]
    this.lastFromMesh = new Mesh(this.lastGeometries[0], this.lastMaterial)
    this.lastToMesh = new Mesh(this.lastGeometries[1], this.lastMaterial)
    for (const [mesh, name] of [[this.lastFromMesh, 'highlight-last-from'], [this.lastToMesh, 'highlight-last-to']] as const) {
      mesh.name = name
      mesh.visible = false
      this.group.add(mesh)
    }
    this.pool = { selected: [], move: [], capture: [], check: [], selectedHalo: [], checkHalo: [], captureHalo: [], pinStem: [], pinHead: [] }
    this.used = { selected: 0, move: 0, capture: 0, check: 0, selectedHalo: 0, checkHalo: 0, captureHalo: 0, pinStem: 0, pinHead: 0 }
  }

  /** Replaces all highlights. */
  show(request: HighlightRequest): void {
    this.clear()
    const { selected, targets, checkedKing } = request
    if (request.lastMove) {
      squareToWorld(request.lastMove.from, 0, this.lastFromMesh.position)
      squareToWorld(request.lastMove.to, 0, this.lastToMesh.position)
      this.lastFromMesh.visible = true
      this.lastToMesh.visible = true
    }
    if (selected) {
      this.place('selected', selected, 0)
      this.place('selectedHalo', selected, (request.selectedHeight ?? 1.5) + HALO_CLEARANCE)
    }
    for (const t of targets) {
      if (t.capture) {
        this.place('capture', t.square, 0)
        this.place('captureHalo', t.square, (t.targetHeight ?? 1.5) + HALO_CLEARANCE)
      } else if (t.pinHeight && t.pinHeight > 0) {
        // Ground disc is hidden by a character in front: raise a pin to clear it.
        const stem = this.place('pinStem', t.square, 0)
        stem.scale.y = Math.max(0.01, t.pinHeight - 0.3)
        this.place('pinHead', t.square, t.pinHeight - 0.3)
      } else {
        this.place('move', t.square, 0)
      }
    }
    if (checkedKing) {
      this.place('check', checkedKing, 0)
      this.place('checkHalo', checkedKing, (request.checkedHeight ?? 2) + HALO_CLEARANCE)
    }
  }

  clear(): void {
    this.lastFromMesh.visible = false
    this.lastToMesh.visible = false
    for (const kind of ALL_KINDS) {
      this.used[kind] = 0
      for (const mesh of this.pool[kind]) mesh.visible = false
    }
  }

  /** Squares currently highlighted with `kind` (for tests and debugging). */
  squares(kind: HighlightKind): SquareName[] {
    return this.pool[kind].slice(0, this.used[kind]).map((m) => m.userData['square'] as SquareName)
  }

  /** The visible meshes of one kind (for tests: geometry extents, world heights). */
  meshes(kind: HighlightKind): readonly Mesh[] {
    return this.pool[kind].slice(0, this.used[kind])
  }

  /** The squares currently framed as the last move, or null (for tests). */
  get lastMoveSquares(): { readonly from: SquareName; readonly to: SquareName } | null {
    if (!this.lastFromMesh.visible || !this.lastToMesh.visible) return null
    return { from: worldToSquare(this.lastFromMesh.position.x, this.lastFromMesh.position.z) as SquareName, to: worldToSquare(this.lastToMesh.position.x, this.lastToMesh.position.z) as SquareName }
  }

  get visibleCount(): number {
    return ALL_KINDS.reduce((n, k) => n + this.used[k], 0)
  }

  private place(kind: HighlightKind, square: SquareName, height: number): Mesh {
    let mesh = this.pool[kind][this.used[kind]]
    if (!mesh) {
      mesh = new Mesh(this.geometries[kind], this.materials[kind])
      mesh.name = `highlight-${kind}`
      mesh.userData['kind'] = kind
      this.pool[kind].push(mesh)
      this.group.add(mesh)
    }
    this.used[kind]++
    mesh.userData['square'] = square
    squareToWorld(square, height, mesh.position)
    mesh.scale.set(1, 1, 1)
    mesh.visible = true
    return mesh
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const g of Object.values(this.geometries)) g.dispose()
    for (const m of Object.values(this.materials)) m.dispose()
    for (const g of this.lastGeometries) g.dispose()
    this.lastMaterial.dispose()
  }
}
