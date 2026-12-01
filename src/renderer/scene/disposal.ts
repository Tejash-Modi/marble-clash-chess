import type { BufferGeometry, InstancedMesh, Material, Object3D } from 'three'

interface Renderable extends Object3D {
  geometry: BufferGeometry
  material: Material | Material[]
}

/**
 * Disposes geometry, materials and their textures of every mesh, points or
 * instanced mesh under `root`. Safe to call twice. Uses three.js's `isMesh` /
 * `isPoints` / `isInstancedMesh` flags rather than `instanceof`, so it also works
 * when objects come from another copy of the library.
 */
export function disposeObjectTree(root: Object3D): void {
  const geometries = new Set<BufferGeometry>()
  root.traverse((object) => {
    const o = object as Partial<Renderable> & { isMesh?: boolean; isPoints?: boolean; isInstancedMesh?: boolean }
    if (!(o.isMesh || o.isPoints) || !o.geometry || !o.material) return
    geometries.add(o.geometry)
    const materials = Array.isArray(o.material) ? o.material : [o.material]
    for (const material of materials) {
      ;(material as { map?: { dispose(): void } | null }).map?.dispose()
      material.dispose()
    }
    if (o.isInstancedMesh) (object as InstancedMesh).dispose()
  })
  for (const geometry of geometries) geometry.dispose()
}
