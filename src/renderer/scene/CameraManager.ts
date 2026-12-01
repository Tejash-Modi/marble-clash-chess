import { PerspectiveCamera, Vector3 } from 'three'
import { LAYOUT } from '../board/BoardGeometry'

/**
 * The locked camera. All tunables live here.
 *
 * Tuned against the reference screenshot: the board's far edge
 * is ~84% as wide as its near edge and its on-screen height is ~0.6 of its
 * width. That means an elevation of ~38 degrees and a LONG lens (a narrow
 * field of view, so weak perspective convergence), with the camera far away.
 */
export const CAMERA_SETTINGS = {
  /** Elevation above the board plane, degrees. */
  elevationDeg: 55,
  /** Vertical field of view, degrees. */
  fovDeg: 28,
  near: 0.5,
  far: 100,
  /** Fraction of the half-viewport the framed board may occupy at zoom 1. */
  fill: 0.95,
} as const

/** Look-at offsets tried when fitting (metres along the board towards White, and up). */
const TARGET_OFFSETS_Z: readonly number[] = [0]
const TARGET_OFFSETS_Y: readonly number[] = [0]

/** World height of the tallest character's top, used for framing. */
const PIECE_HEADROOM = 2.25

const { elevationDeg: ELEVATION_DEG, fovDeg: FOV_DEG, near: NEAR, far: FAR, fill: FILL } = CAMERA_SETTINGS

/**
 * Points that must be visible at zoom 1: the frame's outer corners at the base
 * of the board, and the top of the corner finials. The plinth steps are
 * allowed to crop slightly; the board itself must never be.
 */
const FIT_POINTS: readonly Vector3[] = [
  ...[-LAYOUT.cornerOuter, LAYOUT.cornerOuter].flatMap((x) =>
    [-LAYOUT.cornerOuter, LAYOUT.cornerOuter].flatMap((z) => [
      new Vector3(x, LAYOUT.slabBottom, z),
      new Vector3(x, LAYOUT.postTop + 0.8, z),
    ]),
  ),
  // The two front lions: their bodies must be in view (torso height); the pedestal bases and plinth may crop at the bottom edge.
  ...[-1, 1].map((s) => new Vector3(s * (LAYOUT.lionX + LAYOUT.pedestalHalf), -0.15, LAYOUT.lionZ + LAYOUT.pedestalHalf)),
  // Headroom for the tallest characters (bishop ~2.2, knight with lance ~2.2) on the far rank.
  ...[-3.5, 3.5].map((x) => new Vector3(x, PIECE_HEADROOM, -3.5)),
]

/** Height the framing must clear above the far rank so Black's tallest characters are not cut off. */
export const PIECE_HEADROOM_Y = PIECE_HEADROOM

/**
 * Locked board camera: centred on the board, looking down from
 * the near (white) side at a fixed three-quarter elevation. The only free
 * parameter is zoom (dolly distance). At zoom 1 the whole board is visible
 * for any viewport aspect.
 */
export class CameraManager {
  readonly camera = new PerspectiveCamera(FOV_DEG, 1, NEAR, FAR)

  private readonly target = new Vector3(0, 0, 0)
  private readonly direction = new Vector3(0, Math.sin((ELEVATION_DEG * Math.PI) / 180), Math.cos((ELEVATION_DEG * Math.PI) / 180))
  private fovDeg: number = FOV_DEG
  private fill: number = FILL
  private readonly scratch = new Vector3()
  private fitDistance = 20
  private zoom = 1

  constructor() {
    this.place()
  }

  /**
   * Takes on a visual mode's gameplay camera (elevation, lens, framing). The
   * view is re-fitted so the whole board is still visible, and the user's zoom
   * is kept.
   */
  configure(c: { elevationDeg: number; fovDeg: number; fill: number }): void {
    const el = (c.elevationDeg * Math.PI) / 180
    this.direction.set(0, Math.sin(el), Math.cos(el))
    this.fovDeg = c.fovDeg
    this.fill = c.fill
    this.camera.fov = c.fovDeg
    this.camera.updateProjectionMatrix()
    this.fitDistance = this.computeFitDistance()
    this.place()
  }

  /** The current gameplay elevation in degrees (for tests). */
  get elevationDeg(): number {
    return (Math.asin(this.direction.y) * 180) / Math.PI
  }

  /** Called when the drawing-area aspect ratio changes. */
  setViewport(width: number, height: number): void {
    if (width <= 0 || height <= 0) return
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.fitDistance = this.computeFitDistance()
    this.place()
  }

  /**
   * Distance from the camera to whatever it is looking at, for the renderer's
   * distance-dependent cues. Normally the gameplay dolly distance; a battle
   * camera overrides it while it has taken the camera over.
   */
  get distance(): number {
    return this.overrideDistance ?? this.fitDistance / this.zoom
  }

  /** Set by a camera controller that has temporarily taken over the camera; null = gameplay camera. */
  overrideDistance: number | null = null

  /**
   * Puts the camera back exactly where the gameplay rules say it belongs
   * (current zoom and viewport), including lens, and clears any override.
   * Always safe to call; idempotent.
   */
  applyGameplayPose(): void {
    this.overrideDistance = null
    this.camera.fov = this.fovDeg
    this.camera.updateProjectionMatrix()
    this.place()
  }

  setZoom(zoom: number): void {
    this.zoom = Math.max(0.1, zoom)
    this.place()
  }

  private place(): void {
    const distance = this.fitDistance / this.zoom
    this.camera.position.copy(this.target).addScaledVector(this.direction, distance)
    this.camera.lookAt(this.target)
    this.camera.updateMatrixWorld()
  }

  /**
   * Chooses where the camera looks and how far back it stands: of a small set of
   * look-at offsets along the board (towards either player, a little up), the one
   * that lets the camera come closest while every fit point is still inside the
   * frame. Tall pieces on the far rank and the front lions otherwise force a
   * zoom-out that leaves the board small. Returns the dolly distance.
   */
  private computeFitDistance(): number {
    let best = Infinity
    const bestTarget = new Vector3()
    for (const dz of TARGET_OFFSETS_Z) {
      for (const dy of TARGET_OFFSETS_Y) {
        this.target.set(0, dy, dz)
        const d = this.fitDistanceForTarget()
        if (d < best - 1e-6) {
          best = d
          bestTarget.copy(this.target)
        }
      }
    }
    this.target.copy(bestTarget)
    return best
  }

  /** Smallest dolly distance at which every fit point projects inside the frame, for the current target. */
  private fitDistanceForTarget(): number {
    let near = 4
    let far = 200
    for (let i = 0; i < 28; i++) {
      const mid = (near + far) / 2
      this.camera.position.copy(this.target).addScaledVector(this.direction, mid)
      this.camera.lookAt(this.target)
      this.camera.updateMatrixWorld()
      const fits = FIT_POINTS.every((p) => {
        this.scratch.copy(p).project(this.camera)
        return Math.abs(this.scratch.x) <= this.fill && Math.abs(this.scratch.y) <= this.fill
      })
      if (fits) far = mid
      else near = mid
    }
    return far
  }
}
