import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  Quaternion,
  Shape,
  SphereGeometry,
  Vector2,
} from 'three'
import type { Material, Object3D } from 'three'
import type { FactionMaterials } from './PieceMaterials'
import type { PremiumKingFaction } from './premium/PremiumKingMaterials'

export type Vec3 = readonly [number, number, number]
export type Point = readonly [number, number]

export interface Placement {
  pos?: Vec3
  rot?: Vec3
  scale?: Vec3
}

export interface ModelContext {
  readonly parts: Parts
  readonly mat: FactionMaterials
  /** Premium-only: the richer material set of this faction (present when the Premium King is being built). */
  readonly premium?: PremiumKingFaction
}

export function place<T extends Object3D>(object: T, p?: Placement): T {
  if (p?.pos) object.position.set(p.pos[0], p.pos[1], p.pos[2])
  if (p?.rot) object.rotation.set(p.rot[0], p.rot[1], p.rot[2])
  if (p?.scale) object.scale.set(p.scale[0], p.scale[1], p.scale[2])
  return object
}

/**
 * Meshes whose bounding radius is below this (world units) do not cast
 * shadows. A crown spike or tassel throws a shadow too small to see, so it
 * costs a draw call in the shadow pass for no visible result. With ~1,900
 * meshes on the board this halves the shadow pass.
 */
export const MIN_SHADOW_CASTER_RADIUS = 0.075

/** A mesh that receives shadows, and casts them unless tiny. `name` must be unique within a piece. */
export function mesh(geometry: BufferGeometry, material: Material, name: string, p?: Placement): Mesh {
  const m = new Mesh(geometry, material)
  m.name = name
  m.receiveShadow = true
  place(m, p)
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  const scale = Math.max(m.scale.x, m.scale.y, m.scale.z)
  m.castShadow = (geometry.boundingSphere?.radius ?? 0) * scale >= MIN_SHADOW_CASTER_RADIUS
  return m
}

export function group(name: string, p?: Placement): Group {
  const g = new Group()
  g.name = name
  return place(g, p)
}

/**
 * Euler rotation that makes a child point along `tilt` in world space no
 * matter how its ancestors are rotated (used to keep held weapons upright
 * while the arm bends). `parents` are the ancestors' Euler rotations, outermost first.
 */
export function uprightRotation(parents: readonly Vec3[], tilt: Vec3 = [0, 0, 0]): Vec3 {
  const q = new Quaternion()
  for (const p of parents) q.multiply(new Quaternion().setFromEuler(new Euler(p[0], p[1], p[2])))
  q.invert().multiply(new Quaternion().setFromEuler(new Euler(tilt[0], tilt[1], tilt[2])))
  const e = new Euler().setFromQuaternion(q)
  return [e.x, e.y, e.z]
}

/** Geometry shared by every piece that asks for the same key. Owned by the PieceFactory. */
export class GeometryCache {
  private readonly geometries = new Map<string, BufferGeometry>()

  get(key: string, make: () => BufferGeometry): BufferGeometry {
    let geometry = this.geometries.get(key)
    if (!geometry) {
      geometry = make()
      this.geometries.set(key, geometry)
    }
    return geometry
  }

  /**
   * A named set of geometries built together (one per material slot of a merged part), shared by every piece that asks
   * for the same key. The first call builds it; later calls (the other faction) reuse it.
   */
  getSet(key: string, make: () => Record<string, BufferGeometry>): Record<string, BufferGeometry> {
    let set = this.sets.get(key)
    if (!set) {
      set = make()
      this.sets.set(key, set)
    }
    return set
  }

  private readonly sets = new Map<string, Record<string, BufferGeometry>>()

  get size(): number {
    let n = this.geometries.size
    for (const s of this.sets.values()) n += Object.keys(s).length
    return n
  }

  dispose(): void {
    for (const g of this.geometries.values()) g.dispose()
    this.geometries.clear()
    for (const s of this.sets.values()) for (const g of Object.values(s)) g.dispose()
    this.sets.clear()
  }
}

const key = (...v: Array<number | string>): string => v.map((x) => (typeof x === 'number' ? +x.toFixed(4) : x)).join('|')

/**
 * Shape vocabulary used by all models. Everything is cached, so sixteen pawns
 * share one set of geometries. Models ask for a base segment count; it is
 * multiplied by SEGMENT_SCALE so curved parts look round at full resolution
 * (still cheap: the geometry is shared, only the GPU pays).
 */
export const SEGMENT_SCALE = 1.6
/** Deliberately faceted shapes (pyramids, hexagonal parts: 6 or fewer sides) keep their silhouette. */
const seg$ = (n: number): number => (n <= 6 ? n : Math.round(n * SEGMENT_SCALE))

export class Parts {
  private readonly cache: GeometryCache

  constructor(cache: GeometryCache) {
    this.cache = cache
  }

  /** The shared geometry cache (for models that build their own merged geometry). */
  get geometries(): GeometryCache {
    return this.cache
  }

  box(w: number, h: number, d: number): BufferGeometry {
    return this.cache.get(key('box', w, h, d), () => new BoxGeometry(w, h, d))
  }

  /** Cylinder centred on its middle. */
  cyl(rTop: number, rBottom: number, h: number, seg = 10, open = false): BufferGeometry {
    return this.cache.get(key('cyl', rTop, rBottom, h, seg, open ? 1 : 0), () => new CylinderGeometry(rTop, rBottom, h, seg$(seg), 1, open))
  }

  /** Half-pipe (180 degrees) facing +Z, for collars and cowls. Rotate to aim it. */
  halfPipe(rTop: number, rBottom: number, h: number, seg = 8): BufferGeometry {
    return this.cache.get(
      key('half', rTop, rBottom, h, seg),
      () => new CylinderGeometry(rTop, rBottom, h, seg$(seg), 1, true, -Math.PI / 2, Math.PI),
    )
  }

  /** Tapered limb whose pivot is its TOP: it hangs down from the joint at the origin. */
  limb(rTop: number, rBottom: number, length: number, seg = 8): BufferGeometry {
    return this.cache.get(key('limb', rTop, rBottom, length, seg), () => {
      const g = new CylinderGeometry(rTop, rBottom, length, seg$(seg))
      g.translate(0, -length / 2, 0)
      return g
    })
  }

  sphere(r: number, ws = 10, hs = 8): BufferGeometry {
    return this.cache.get(key('sphere', r, ws, hs), () => new SphereGeometry(r, seg$(ws), seg$(hs)))
  }

  /** Upper hemisphere (helmets, domes). */
  dome(r: number, ws = 12, hs = 6): BufferGeometry {
    return this.cache.get(key('dome', r, ws, hs), () => new SphereGeometry(r, seg$(ws), seg$(hs), 0, Math.PI * 2, 0, Math.PI / 2))
  }

  cone(r: number, h: number, seg = 8): BufferGeometry {
    return this.cache.get(key('cone', r, h, seg), () => new ConeGeometry(r, h, seg$(seg)))
  }

  /** Surface of revolution. `profile` is (radius, y) pairs from bottom to top. `id` names the shape. */
  lathe(id: string, profile: readonly Point[], seg = 12): BufferGeometry {
    return this.cache.get(key('lathe', id, seg), () => new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), seg$(seg)))
  }

  /** Flat outline extruded along Z and centred on it. Faces point to +/-Z. */
  extrude(id: string, outline: readonly Point[], depth: number, bevel = 0): BufferGeometry {
    return this.cache.get(key('extrude', id, depth, bevel), () => {
      const shape = new Shape()
      outline.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
      shape.closePath()
      const g = new ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: bevel > 0,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 1,
        curveSegments: 1,
      })
      g.translate(0, 0, -depth / 2)
      return g
    })
  }

  /** Double-edged blade standing on the origin, pointing +Y. Flat faces point to +/-Z. */
  blade(length: number, width: number, thickness: number): BufferGeometry {
    const half = width / 2
    return this.extrude(
      key('blade', length, width),
      [
        [-half, 0],
        [half, 0],
        [half, length * 0.88],
        [0, length],
        [-half, length * 0.88],
      ],
      thickness,
    )
  }

  /**
   * A cloth panel hanging from y=0 down to y=-length, widening from `topW` to
   * `botW`, with its hem swinging out to +Z by `flare`. Used for capes. Use
   * a double-sided material.
   */
  cloth(topW: number, botW: number, length: number, flare: number, ripple = 0.03): BufferGeometry {
    return this.cache.get(key('cloth', topW, botW, length, flare, ripple), () => {
      const su = 6
      const sv = 7
      const positions: number[] = []
      const indices: number[] = []
      for (let j = 0; j <= sv; j++) {
        const v = j / sv
        const w = topW + (botW - topW) * v
        for (let i = 0; i <= su; i++) {
          const u = i / su
          positions.push((u - 0.5) * w, -v * length, flare * v * v + ripple * v * Math.sin(u * Math.PI * 3))
        }
      }
      for (let j = 0; j < sv; j++) {
        for (let i = 0; i < su; i++) {
          const a = j * (su + 1) + i
          const b = a + 1
          const c = a + su + 1
          const d = c + 1
          indices.push(a, c, b, b, c, d)
        }
      }
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(positions, 3))
      g.setIndex(indices)
      g.computeVertexNormals()
      return g
    })
  }

  /** `count` evenly spaced merlons around a circle, as a group. Name prefix keeps child names unique. */
  crenels(
    prefix: string,
    material: Material,
    radius: number,
    count: number,
    w: number,
    h: number,
    d: number,
    y: number,
  ): Group {
    const g = group(prefix)
    const geometry = this.box(w, h, d)
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2
      g.add(mesh(geometry, material, `${prefix}${i}`, { pos: [Math.sin(a) * radius, y, Math.cos(a) * radius], rot: [0, a, 0] }))
    }
    return g
  }
}
