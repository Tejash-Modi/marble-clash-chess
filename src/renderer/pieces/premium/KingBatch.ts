import { BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh } from 'three'
import type { ModelContext } from '../PartBuilders'
import type { KingSlot, PremiumKingFaction } from './PremiumKingMaterials'

/** Swaps the second and third vertex of every triangle (undoes the winding a mirror flips). */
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

/** Concatenates non-indexed geometries that all have position, normal and uv (a tiny stand-in for three's BufferGeometryUtils). */
function mergeNonIndexed(list: readonly BufferGeometry[]): BufferGeometry | null {
  if (list.length === 0) return null
  let count = 0
  for (const g of list) count += g.getAttribute('position').count
  const position = new Float32Array(count * 3)
  const normal = new Float32Array(count * 3)
  const uv = new Float32Array(count * 2)
  let offset = 0
  for (const g of list) {
    const p = g.getAttribute('position')
    position.set(p.array as ArrayLike<number>, offset * 3)
    normal.set(g.getAttribute('normal').array as ArrayLike<number>, offset * 3)
    uv.set(g.getAttribute('uv').array as ArrayLike<number>, offset * 2)
    offset += p.count
  }
  const merged = new BufferGeometry()
  merged.setAttribute('position', new Float32BufferAttribute(position, 3))
  merged.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  merged.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return merged
}

/**
 * Collects many small parts of the Premium King, each tagged with a material
 * SLOT, and merges them into one geometry per slot. The result is cached in the
 * factory's geometry cache under a key, so the white and the black King share
 * every vertex buffer and only differ in the materials assigned to the slots.
 * Mirrored parts (negative-determinant matrices) have their winding repaired.
 */
export class KingBatch {
  private readonly parts = new Map<KingSlot, BufferGeometry[]>()

  /** Adds `geometry` (consumed). */
  add(geometry: BufferGeometry, slot: KingSlot, matrix: Matrix4 = new Matrix4()): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    geometry.dispose()
    g.applyMatrix4(matrix)
    if (matrix.determinant() < 0) flipWinding(g)
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name)
    if (!g.attributes['normal']) g.computeVertexNormals()
    if (!g.attributes['uv']) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(g.attributes['position']!.count * 2), 2))
    const list = this.parts.get(slot) ?? []
    list.push(g)
    this.parts.set(slot, list)
    return this
  }

  /** One merged geometry per slot that has parts. */
  merge(): Record<string, BufferGeometry> {
    const out: Record<string, BufferGeometry> = {}
    for (const [slot, list] of this.parts) {
      const merged = mergeNonIndexed(list)
      for (const g of list) g.dispose()
      if (merged) {
        merged.computeBoundingSphere()
        out[slot] = merged
      }
    }
    this.parts.clear()
    return out
  }
}

export interface SlotGroupOptions {
  /** Slots whose meshes cast shadows (default none: ornaments are too fine to be worth a shadow draw). */
  readonly cast?: readonly KingSlot[]
  /** Slots whose meshes take part in picking (a click or hover on the character). Default none. */
  readonly pick?: readonly KingSlot[]
}

/**
 * Builds (or reuses) the merged geometry set `id` and returns a Group named
 * `name` holding one mesh per slot, with this faction's materials. Mesh names are
 * `${name}-${slot}` so they are unique within a piece as long as `name` is.
 */
export function slotGroup(ctx: ModelContext, id: string, name: string, make: (b: KingBatch) => void, opts: SlotGroupOptions = {}): Group {
  const mats: PremiumKingFaction | undefined = ctx.premium
  if (!mats) throw new Error('slotGroup needs the Premium King materials')
  const set = ctx.parts.geometries.getSet(id, () => {
    const batch = new KingBatch()
    make(batch)
    return batch.merge()
  })
  const group = new Group()
  group.name = name
  for (const [slot, geometry] of Object.entries(set)) {
    const mesh = new Mesh(geometry, mats[slot as KingSlot])
    mesh.name = `${name}-${slot}`
    mesh.receiveShadow = true
    mesh.castShadow = opts.cast?.includes(slot as KingSlot) ?? false
    if (!opts.pick?.includes(slot as KingSlot)) mesh.raycast = () => {}
    group.add(mesh)
  }
  return group
}
