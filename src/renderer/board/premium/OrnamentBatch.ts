import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three'
import type { Material } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Swaps the second and third vertex of every triangle of a non-indexed geometry (undoes the winding a mirror flips). */
function flipWinding(g: BufferGeometry): void {
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name]!
    const n = a.itemSize
    const arr = a.array as Float32Array
    for (let t = 0; t + 2 < a.count; t += 3) {
      for (let k = 0; k < n; k++) {
        const i1 = (t + 1) * n + k
        const i2 = (t + 2) * n + k
        const tmp = arr[i1]!
        arr[i1] = arr[i2]!
        arr[i2] = tmp
      }
    }
  }
}

/**
 * Collects many small ornament parts, each with its own transform, and merges
 * them into ONE mesh per material, so an ornate frame costs a handful of draw
 * calls. Unlike the Classic `PartBatch` it repairs triangle winding when a part
 * is mirrored (negative-determinant matrix), so symmetric filigree is lit and
 * culled correctly. Merged meshes never take part in raycasting.
 */
export class OrnamentBatch {
  private readonly parts = new Map<Material, BufferGeometry[]>()
  /** Triangles in everything built so far. */
  triangles = 0

  /** Adds `geometry` (consumed: transformed, copied into the merge and disposed). */
  add(geometry: BufferGeometry, material: Material, matrix: Matrix4 = new Matrix4()): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    geometry.dispose()
    g.applyMatrix4(matrix)
    if (matrix.determinant() < 0) flipWinding(g)
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name)
    if (!g.attributes['uv']) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(g.attributes['position']!.count * 2), 2))
    const list = this.parts.get(material) ?? []
    list.push(g)
    this.parts.set(material, list)
    return this
  }

  /** One merged, non-pickable mesh per material, in a named group. */
  build(name: string, cast = true, receive = true): Group {
    const group = new Group()
    group.name = name
    for (const [material, list] of this.parts) {
      const merged = mergeGeometries(list, false)
      for (const g of list) g.dispose()
      if (!merged) continue
      this.triangles += merged.attributes['position']!.count / 3
      const mesh = new Mesh(merged, material)
      mesh.name = `${name}-${material.name || 'part'}`
      mesh.castShadow = cast
      mesh.receiveShadow = receive
      mesh.raycast = () => {}
      group.add(mesh)
    }
    this.parts.clear()
    return group
  }
}

const Q = new Quaternion()
const UP = new Vector3(0, 1, 0)

/** Matrix placing a unit-height, Y-aligned cylinder between two points (for tapered limbs and rods). */
export function segmentMatrix(a: Vector3, b: Vector3): Matrix4 {
  const dir = new Vector3().subVectors(b, a)
  const length = dir.length()
  Q.setFromUnitVectors(UP, dir.normalize())
  return new Matrix4().compose(new Vector3().addVectors(a, b).multiplyScalar(0.5), Q, new Vector3(1, length, 1))
}

/** A tapered limb from `a` (radius `ra`) to `b` (radius `rb`). */
export function addLimb(batch: OrnamentBatch, material: Material, a: Vector3, b: Vector3, ra: number, rb: number, radial = 8): void {
  batch.add(new CylinderGeometry(rb, ra, 1, radial, 1), material, segmentMatrix(a, b))
}
