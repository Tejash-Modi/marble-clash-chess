import type { Object3D } from 'three'
import type { Piece } from '../pieces/Piece'
import type { PieceType } from '../pieces/PieceTypes'

/**
 * One idling part of a character. Amplitudes are small offsets from the part's
 * rest pose (radians for rotations, metres for `py`, a scale factor for `sy`):
 * `rx` follows a sine, `ry` / `rz` follow a slower, shifted cosine so the
 * motion never looks like a metronome. `freq` is cycles per second.
 */
export interface IdleChannel {
  readonly part: string
  readonly freq: number
  readonly rx?: number
  readonly ry?: number
  readonly rz?: number
  readonly py?: number
  readonly sy?: number
}

/**
 * Subtle per-character idle motion. The point is personality at a glance, not
 * movement: every amplitude is a few hundredths of a radian, so a piece never
 * looks restless and chess readability is untouched. Part names are the
 * models' own; a part a model lacks is simply skipped.
 */
export const IDLE_SPECS: Readonly<Record<PieceType, readonly IdleChannel[]>> = {
  // Alert soldier: weight shifts, sword arm and head fidget a little.
  pawn: [
    { part: 'armR', freq: 0.27, rx: 0.04, rz: 0.02 },
    { part: 'armL', freq: 0.21, rz: 0.03 },
    { part: 'head', freq: 0.17, ry: 0.07, py: 0.004 },
  ],
  // Horse breathes, tosses its head, swishes its tail; the rider's plume sways.
  knight: [
    { part: 'horseHead', freq: 0.3, rx: 0.06, ry: 0.04 },
    { part: 'horseTail', freq: 0.45, rx: 0.1, rz: 0.09 },
    { part: 'horseNeck', freq: 0.3, rx: 0.02 },
    { part: 'horseMane', freq: 0.3, rx: 0.02 },
    { part: 'legFL', freq: 0.12, rx: 0.035 },
    { part: 'head', freq: 0.17, ry: 0.06 },
    { part: 'plume', freq: 0.4, rx: 0.07, rz: 0.05 },
  ],
  // Calm and measured: the staff sways, the head turns slowly, the blessing hand drifts.
  bishop: [
    { part: 'armL', freq: 0.2, rx: 0.03 },
    { part: 'armR', freq: 0.23, rz: 0.06, rx: 0.02 },
    { part: 'head', freq: 0.15, ry: 0.08, py: 0.003 },
  ],
  // Heavy breathing: the whole chest swells, the hammer arm barely moves.
  rook: [
    { part: 'torso', freq: 0.25, sy: 0.012 },
    { part: 'head', freq: 0.25, py: 0.008 },
    { part: 'armR', freq: 0.19, rx: 0.02 },
    { part: 'armL', freq: 0.25, rx: 0.015 },
  ],
  // Poised: the cape flutters, the staff arm and head move with confidence.
  queen: [
    { part: 'cape', freq: 0.33, rx: 0.06, rz: 0.03 },
    { part: 'armL', freq: 0.18, rx: 0.03 },
    { part: 'armR', freq: 0.22, rz: 0.04 },
    { part: 'head', freq: 0.14, ry: 0.06 },
  ],
  // Commanding: slow cape, a measured head turn, the sword hand shifts its grip.
  king: [
    { part: 'cape', freq: 0.28, rx: 0.045, rz: 0.02 },
    { part: 'head', freq: 0.12, ry: 0.05 },
    { part: 'armR', freq: 0.17, rx: 0.025 },
    { part: 'armL', freq: 0.2, rx: 0.02 },
  ],
}

interface RestTransform {
  readonly obj: Object3D
  readonly rx: number
  readonly ry: number
  readonly rz: number
  readonly py: number
  readonly sy: number
}

interface Rig {
  readonly channels: ReadonlyArray<{ readonly spec: IdleChannel; readonly rest: RestTransform }>
  readonly phase: number
}

/** Stable pseudo-random phase in [0, 1) from a piece id (so identical pieces never move in unison). */
export function phaseOf(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 10000) / 10000
}

/**
 * Applies idle motion to every piece from a clock, and undoes it exactly.
 *
 * Contract with the rest of the animation system:
 *  - It records each part's rest pose the first time it animates a piece, and
 *    `reset()` writes those rest values back bit for bit, then forgets them.
 *  - Anything else that animates a piece (a move, a battle) records ITS rest
 *    pose from the piece's current transforms. So the owner calls `reset()`
 *    BEFORE any such animation starts, and resumes `update()` only once the
 *    animation system is idle again. A piece that is selected stands still.
 *  - The motion is a pure function of (piece id, time), so it is deterministic
 *    and costs a handful of multiplications per piece per frame; nothing is
 *    allocated per frame.
 */
export class IdleAnimator {
  private readonly rigs = new Map<Piece, Rig>()

  /** Pieces currently carrying idle offsets. */
  get activePieces(): number {
    return this.rigs.size
  }

  /** Applies idle motion at `time` seconds to every piece except `still`. */
  update(time: number, pieces: Iterable<Piece>, still?: Piece | null): void {
    const TWO_PI = Math.PI * 2
    for (const piece of pieces) {
      if (!piece.visible) continue
      if (piece === still) {
        this.resetPiece(piece)
        continue
      }
      let rig = this.rigs.get(piece)
      if (!rig) {
        rig = this.rig(piece)
        this.rigs.set(piece, rig)
      }
      for (const { spec, rest } of rig.channels) {
        const arg = TWO_PI * (spec.freq * time + rig.phase)
        const s = Math.sin(arg)
        const c = Math.cos(arg * 0.73 + 1.3)
        const o = rest.obj
        o.rotation.set(rest.rx + (spec.rx ?? 0) * s, rest.ry + (spec.ry ?? 0) * c, rest.rz + (spec.rz ?? 0) * c)
        if (spec.py) o.position.y = rest.py + spec.py * s
        if (spec.sy) o.scale.y = rest.sy * (1 + spec.sy * s)
      }
    }
  }

  /** Puts one piece back exactly at rest. */
  resetPiece(piece: Piece): void {
    const rig = this.rigs.get(piece)
    if (!rig) return
    for (const { rest } of rig.channels) restore(rest)
    this.rigs.delete(piece)
  }

  /** Puts every piece back exactly at rest and forgets all rest poses. */
  reset(): void {
    for (const rig of this.rigs.values()) for (const { rest } of rig.channels) restore(rest)
    this.rigs.clear()
  }

  dispose(): void {
    this.reset()
  }

  private rig(piece: Piece): Rig {
    const channels: Array<{ spec: IdleChannel; rest: RestTransform }> = []
    for (const spec of IDLE_SPECS[piece.pieceType]) {
      const obj = piece.parts.get(spec.part)
      if (!obj) continue
      channels.push({
        spec,
        rest: { obj, rx: obj.rotation.x, ry: obj.rotation.y, rz: obj.rotation.z, py: obj.position.y, sy: obj.scale.y },
      })
    }
    return { channels, phase: phaseOf(piece.pieceId || `${piece.side}-${piece.pieceType}`) }
  }
}

function restore(rest: RestTransform): void {
  rest.obj.rotation.set(rest.rx, rest.ry, rest.rz)
  rest.obj.position.y = rest.py
  rest.obj.scale.y = rest.sy
}
