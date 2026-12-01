import { Group, Mesh, MeshBasicMaterial } from 'three'
import type { BufferGeometry } from 'three'
import { squareToWorld } from '../board/BoardCoordinates'
import type { SquareName } from '../board/BoardCoordinates'
import { createBeveledRingGeometry } from '../board/BoardGeometry'

export type HoverKind = 'piece' | 'square'

export interface HoverState {
  readonly square: SquareName
  readonly kind: HoverKind
}

/** Pale, neutral colour: it must not read as any of the gold / green / red meanings. */
const HOVER_COLOR = 0xdff4ff
/** Above the tallest highlight (0.1), so a hovered highlighted square shows both. */
const HOVER_Y = 0.115
const HOVER_HEIGHT = 0.05

/**
 * Subtle hover feedback as scene geometry (drawn by the normal 3D render): a thin pale frame on a hovered empty square, a thicker one under
 * a hovered character. Two meshes are created once and reused; moving the
 * pointer only changes position and visibility. It is never raycast, and it
 * knows nothing about the game, so hovering cannot change chess state.
 */
export class HoverIndicator {
  readonly group = new Group()

  private readonly material = new MeshBasicMaterial({ color: HOVER_COLOR, toneMapped: false })
  private readonly geometries: Record<HoverKind, BufferGeometry>
  private readonly meshes: Record<HoverKind, Mesh>
  private state: HoverState | null = null

  constructor() {
    this.group.name = 'hover'
    this.geometries = {
      square: createBeveledRingGeometry(0.42, 0.5, HOVER_Y, HOVER_Y + HOVER_HEIGHT, 0.008),
      piece: createBeveledRingGeometry(0.34, 0.5, HOVER_Y, HOVER_Y + HOVER_HEIGHT, 0.008),
    }
    this.meshes = {
      square: new Mesh(this.geometries.square, this.material),
      piece: new Mesh(this.geometries.piece, this.material),
    }
    for (const kind of ['square', 'piece'] as const) {
      const mesh = this.meshes[kind]
      mesh.name = `hover-${kind}`
      mesh.visible = false
      this.group.add(mesh)
    }
  }

  get current(): HoverState | null {
    return this.state
  }

  /** Shows hover feedback. Returns false (and does nothing) if it is unchanged. */
  show(next: HoverState): boolean {
    if (this.state?.square === next.square && this.state.kind === next.kind) return false
    this.state = next
    this.meshes.piece.visible = next.kind === 'piece'
    this.meshes.square.visible = next.kind === 'square'
    squareToWorld(next.square, 0, this.meshes[next.kind].position)
    return true
  }

  clear(): boolean {
    if (!this.state) return false
    this.state = null
    this.meshes.piece.visible = false
    this.meshes.square.visible = false
    return true
  }

  /** The currently visible hover mesh, for tests. */
  get visibleMesh(): Mesh | null {
    return this.state ? this.meshes[this.state.kind] : null
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const g of Object.values(this.geometries)) g.dispose()
    this.material.dispose()
  }
}
