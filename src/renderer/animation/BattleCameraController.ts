import { Matrix4, Quaternion, Vector3 } from 'three'
import { lerp } from '../../animation/AnimationEasing'
import { PILLAR_POSITIONS } from '../scene/EnvironmentScene'
import type { CameraManager } from '../scene/CameraManager'

/**
 * Tunables for the battle framing. At the 14px character grid a fighter must be
 * large on screen to read, so the camera comes in to 5.5 m with a wider lens
 * than the long gameplay lens, from a low-ish angle that shows the fighters in
 * profile (the attack happens left-right across the screen). With a 30 degree
 * lens at 5.5 m the view is ~3 m tall, which fits the tallest character (the
 * king, 2.14 m) and makes a fighter fill about two thirds of the screen height.
 */
export const BATTLE_CAMERA = {
  /** Distance from the camera to the fighters' midpoint. */
  distance: 5.3,
  elevationDeg: 22,
  fovDeg: 25,
  /** Height above the board the camera looks at (about chest height). */
  focusHeight: 1.0,
  transitionIn: 0.65,
  transitionOut: 0.65,
} as const

/** True when nothing blocks the line from `from` to `target`. Injected so this class needs no scene knowledge. */
export type SightTest = (from: Vector3, target: Vector3) => boolean

const UP = new Vector3(0, 1, 0)
/** Peak camera shake at impact (metres) and the share of the field of view punched in. Restrained on purpose. */
const IMPACT_SHAKE = 0.045
const IMPACT_PUNCH = 0.045
/** The in/out path is checked at this many points for pillars. */
const PATH_SAMPLES = 10
const PATH_PILLAR_CLEARANCE = 1.3
/** Score lost for a half-turn of orbit (a swing of any size costs proportionally less). */
const AZIMUTH_PENALTY = 6
/** A pillar closer than this to the line of sight counts as blocking it (pillar radius 0.9 + margin). */
const VIEW_PILLAR_CLEARANCE = 1.6
/**
 * The camera cranes up by this much (radians) at the middle of every move, so it looks steeply down at the
 * board while it travels instead of across it at the dark hall beyond; it settles to the battle (or
 * gameplay) elevation at both ends.
 */
const CRANE = (14 * Math.PI) / 180

function distanceToSegment2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const len2 = dx * dx + dz * dz
  const t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2))
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t))
}

function angleBetween(a: number, b: number): number {
  let d = (b - a) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d < -Math.PI) d += 2 * Math.PI
  return d
}

/**
 * Takes the camera from the gameplay view to a close battle framing and back,
 * without ever owning the gameplay camera's state.
 *
 *  - `plan()` snapshots the gameplay pose and chooses the best battle
 *    viewpoint among several candidates.
 *  - `blend(p)` places the camera at p = 0 (gameplay) .. 1 (battle). It is a
 *    pure function of p, so it is safe under skipping and seeking.
 *  - `restore()` hands the camera back by asking the CameraManager to
 *    re-establish the gameplay pose from its own zoom/viewport, so the user's
 *    framing can never drift or be left changed, however the battle ended.
 *
 * The camera stays high (>= ~4 m at the battle end) and the path is a straight
 * line down from the even higher gameplay camera, so it never passes through a
 * character (all are < 2.5 m tall) or the board.
 */
export class BattleCameraController {
  private readonly cameraManager: CameraManager
  private readonly sight: SightTest | undefined
  private readonly startPos = new Vector3()
  private readonly endPos = new Vector3()
  private readonly startQuat = new Quaternion()
  private readonly endQuat = new Quaternion()
  private readonly focus = new Vector3()
  /** Where the gameplay camera looks (its view axis meets the board here). */
  private readonly startFocus = new Vector3()
  private readonly lookAt = new Vector3()
  private readonly lookMatrix = new Matrix4()
  /** Camera offset from its look-at point as (distance, azimuth, elevation), at the start and end of the move. */
  private readonly startPolar = { dist: 1, az: 0, el: 0 }
  private readonly endPolar = { dist: 1, az: 0, el: 0 }
  private startFov = 0
  private startDistance = 0
  private endDistance: number = BATTLE_CAMERA.distance
  /** Battle framing; a visual mode may change it (the transitions and path logic are unchanged). */
  fovDeg: number = BATTLE_CAMERA.fovDeg
  distance: number = BATTLE_CAMERA.distance
  elevationDeg: number = BATTLE_CAMERA.elevationDeg
  private lastFov = 0
  private isActive = false
  /** Progress of the impact shake/punch-in: 1 = none (see `impact`). */
  private impactP = 1

  constructor(cameraManager: CameraManager, sight?: SightTest) {
    this.cameraManager = cameraManager
    this.sight = sight
  }

  get active(): boolean {
    return this.isActive
  }

  /**
   * Impact feel: for progress `p` in (0, 1) after the blow the camera shakes a
   * few centimetres (decaying) and punches in a few percent. It is part of
   * `blend`, never accumulated, so p = 1 (or `restore`) leaves no trace.
   */
  impact(p: number): void {
    this.impactP = p
  }

  /** Where the battle camera will sit (valid after `plan`). */
  get battlePosition(): Readonly<Vector3> {
    return this.endPos
  }

  get battleFocus(): Readonly<Vector3> {
    return this.focus
  }

  /** Chooses the battle viewpoint for fighters standing at `attacker` and `defender`. */
  plan(attacker: Vector3, defender: Vector3): void {
    const cm = this.cameraManager
    const cam = cm.camera
    cm.applyGameplayPose() // start from the exact gameplay pose, never from a leftover
    this.impactP = 1
    this.startPos.copy(cam.position)
    this.startQuat.copy(cam.quaternion)
    this.startFov = cam.fov
    this.startDistance = cm.distance
    this.lastFov = cam.fov
    this.findStartFocus(cam.position, cam.quaternion)
    this.toPolar(this.startPos, this.startFocus, this.startPolar)

    this.focus.set((attacker.x + defender.x) / 2, BATTLE_CAMERA.focusHeight, (attacker.z + defender.z) / 2)
    const axis = new Vector3(defender.x - attacker.x, 0, defender.z - attacker.z)
    if (axis.lengthSq() < 1e-8) axis.set(0, 0, -1)
    axis.normalize()

    const el = (this.elevationDeg * Math.PI) / 180
    const horizontal = this.distance * Math.cos(el)
    const height = this.distance * Math.sin(el)
    const normalAngle = Math.atan2(axis.x, -axis.z) + Math.PI / 2 // direction perpendicular to the attack axis

    const chestA = new Vector3(attacker.x, BATTLE_CAMERA.focusHeight, attacker.z)
    const chestD = new Vector3(defender.x, BATTLE_CAMERA.focusHeight, defender.z)
    let best = -Infinity
    const candidate = new Vector3()
    // Perpendicular on either side (profile view), and 45 degrees either way off each.
    for (const offset of [0, Math.PI, Math.PI / 4, -Math.PI / 4, Math.PI - Math.PI / 4, Math.PI + Math.PI / 4]) {
      const angle = normalAngle + offset
      const ux = Math.sin(angle)
      const uz = -Math.cos(angle)
      candidate.set(this.focus.x + ux * horizontal, this.focus.y + height, this.focus.z + uz * horizontal)
      const score = this.score(candidate, ux, uz, axis, chestA, chestD)
      if (score > best) {
        best = score
        this.endPos.copy(candidate)
      }
    }
    this.toPolar(this.endPos, this.focus, this.endPolar)
    const m = new Matrix4().lookAt(this.endPos, this.focus, UP)
    this.endQuat.setFromRotationMatrix(m)
    this.endDistance = this.endPos.distanceTo(this.focus)
    this.isActive = true
  }

  private toPolar(position: Vector3, target: Vector3, out: { dist: number; az: number; el: number }): void {
    const dx = position.x - target.x
    const dy = position.y - target.y
    const dz = position.z - target.z
    const horizontal = Math.hypot(dx, dz)
    out.dist = Math.hypot(horizontal, dy)
    out.az = Math.atan2(dx, dz)
    out.el = Math.atan2(dy, horizontal)
  }

  /** Camera position at progress t of the orbit, around `target`. */
  private fromPolar(a: { dist: number; az: number; el: number }, b: { dist: number; az: number; el: number }, t: number, target: Vector3, out: Vector3): void {
    const dist = Math.exp(lerp(Math.log(a.dist), Math.log(b.dist), t))
    const az = a.az + angleBetween(a.az, b.az) * t
    const el = lerp(a.el, b.el, t) + CRANE * Math.sin(Math.PI * t)
    const horizontal = dist * Math.cos(el)
    out.set(target.x + Math.sin(az) * horizontal, target.y + dist * Math.sin(el), target.z + Math.cos(az) * horizontal)
  }

  /** Intersects the gameplay camera's view axis with the board plane (y = 0). */
  private findStartFocus(position: Vector3, quaternion: Quaternion): void {
    const dir = new Vector3(0, 0, -1).applyQuaternion(quaternion)
    const t = dir.y < -1e-6 ? -position.y / dir.y : position.length()
    this.startFocus.copy(position).addScaledVector(dir, t)
  }

  private score(pos: Vector3, ux: number, uz: number, axis: Vector3, chestA: Vector3, chestD: Vector3): number {
    let s = 0
    if (this.sight) {
      if (this.sight(pos, chestA)) s += 10
      if (this.sight(pos, chestD)) s += 10
    } else {
      s += 20
    }
    // Keep clear of the hall's pillars and inside the hall, at the destination and along the way in.
    for (const [px, pz] of PILLAR_POSITIONS) if (Math.hypot(pos.x - px, pos.z - pz) < 2.2) s -= 25
    const endPolar = { dist: 1, az: 0, el: 0 }
    this.toPolar(pos, this.focus, endPolar)
    const sample = new Vector3()
    const aim = new Vector3()
    for (let i = 1; i < PATH_SAMPLES; i++) {
      const t = i / PATH_SAMPLES
      aim.lerpVectors(this.startFocus, this.focus, t)
      this.fromPolar(this.startPolar, endPolar, t, aim, sample)
      for (const [px, pz] of PILLAR_POSITIONS) if (Math.hypot(sample.x - px, sample.z - pz) < PATH_PILLAR_CLEARANCE) s -= 25
      if (Math.abs(sample.x) > 12.5 || sample.z > 18 || sample.z < -12) s -= 10
      // A pillar standing between the camera and what it looks at fills the screen with black stone.
      for (const [px, pz] of PILLAR_POSITIONS) if (distanceToSegment2D(px, pz, sample.x, sample.z, aim.x, aim.z) < VIEW_PILLAR_CLEARANCE) s -= 30
    }
    // A shorter swing is calmer: prefer the viewpoint closest to where the player is already looking from.
    s -= (Math.abs(angleBetween(this.startPolar.az, endPolar.az)) / Math.PI) * AZIMUTH_PENALTY
    if (Math.abs(pos.x) > 12.5 || pos.z > 13 || pos.z < -12) s -= 25
    // Prefer a profile view of the fight, and the viewer's side of the board (the gameplay camera's side).
    s -= Math.abs(ux * axis.x + uz * axis.z) * 4
    return s
  }

  /** Places the camera: p = 0 gameplay pose, p = 1 battle pose. Pure in p. */
  blend(p: number): void {
    if (!this.isActive) return
    const cam = this.cameraManager.camera
    if (p <= 0) {
      cam.position.copy(this.startPos)
      cam.quaternion.copy(this.startQuat)
    } else if (p >= 1) {
      cam.position.copy(this.endPos)
      cam.quaternion.copy(this.endQuat)
    } else {
      // The camera orbits and dollies around a point that slides from the gameplay target to the fight,
      // always looking at it. Distance changes geometrically (even apparent speed), azimuth and
      // elevation linearly, so the view turns at a steady rate and stays on the board the whole way;
      // blending position and rotation separately sweeps the view sideways over walls and pillars.
      this.lookAt.lerpVectors(this.startFocus, this.focus, p)
      this.fromPolar(this.startPolar, this.endPolar, p, this.lookAt, cam.position)
      this.lookMatrix.lookAt(cam.position, this.lookAt, UP)
      cam.quaternion.setFromRotationMatrix(this.lookMatrix)
    }
    let fov = lerp(this.startFov, this.fovDeg, p)
    const ip = this.impactP
    if (ip > 0 && ip < 1 && p >= 1) {
      const decay = (1 - ip) * (1 - ip)
      const amp = IMPACT_SHAKE * decay
      cam.position.x += Math.sin(ip * 61) * amp
      cam.position.y += Math.sin(ip * 47 + 1.3) * amp * 0.7
      cam.position.z += Math.sin(ip * 53 + 0.4) * amp * 0.5
      fov -= fov * IMPACT_PUNCH * (1 - ip) * Math.min(1, ip * 10)
    }
    if (fov !== this.lastFov) {
      cam.fov = fov
      cam.updateProjectionMatrix()
      this.lastFov = fov
    }
    // The renderer scales depth fade and outline thresholds by this distance.
    this.cameraManager.overrideDistance = lerp(this.startDistance, this.endDistance, p)
  }

  /** Returns the camera to the gameplay pose exactly. Idempotent. */
  restore(): void {
    this.isActive = false
    this.impactP = 1
    this.cameraManager.applyGameplayPose()
  }
}
