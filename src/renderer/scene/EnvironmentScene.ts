import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three'
import { FLOOR_Y } from '../board/BoardGeometry'

/** Pillar centres (x, z), exported so a camera can keep clear of them. Shared by every environment. */
export const PILLAR_POSITIONS: ReadonlyArray<readonly [number, number]> = [
  [-10.5, -10.2],
  [10.5, -10.2],
  [-11, -5.5],
  [11, -5.5],
]

/** Where the two wall torches burn in the Classic hall. LightingManager puts point lights here. */
export const TORCH_POSITIONS: readonly Vector3[] = [new Vector3(-10.5, 3.6, -10.2), new Vector3(10.5, 3.6, -10.2)]

/** The Classic pair plus the two side-pillar torches the Premium chamber adds. */
export const ALL_TORCH_POSITIONS: readonly Vector3[] = [...TORCH_POSITIONS, new Vector3(-11, 3.6, -5.5), new Vector3(11, 3.6, -5.5)]

/** A checkered floor of 18x18 tiles (two InstancedMeshes: light/dark), centred on the board. */
export function buildFloor(light: number, dark: number, roughness: number, envMapIntensity = 1): Group {
  const group = new Group()
  group.name = 'floor'
  const n = 18
  const tile = 2
  const thickness = 0.4
  const tileGeometry = new BoxGeometry(tile, thickness, tile)
  const mat = (hex: number): MeshStandardMaterial => new MeshStandardMaterial({ color: new Color(hex), roughness, envMapIntensity })
  const lightMesh = new InstancedMesh(tileGeometry, mat(light), (n * n) / 2)
  const darkMesh = new InstancedMesh(tileGeometry, mat(dark), (n * n) / 2)
  lightMesh.receiveShadow = true
  darkMesh.receiveShadow = true
  const m = new Matrix4()
  let li = 0
  let di = 0
  const origin = -(n * tile) / 2 + tile / 2
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      m.makeTranslation(origin + col * tile, FLOOR_Y - thickness / 2, origin + row * tile)
      if ((col + row) % 2 === 0) darkMesh.setMatrixAt(di++, m)
      else lightMesh.setMatrixAt(li++, m)
    }
  }
  group.add(lightMesh, darkMesh)
  return group
}

/**
 * The Classic castle hall: a large checkered flagstone floor, a back wall,
 * four pillars and two torches. Purely backdrop for depth and atmosphere.
 */
export function buildHall(): Group {
  const hall = new Group()
  hall.name = 'environment-hall'
  hall.add(buildFloor(0x4d4438, 0x2b251f, 0.9))

  const stone = new MeshStandardMaterial({ color: 0x3c352d, roughness: 0.92 })
  const wall = new Mesh(new BoxGeometry(40, 10, 1.2), stone)
  wall.position.set(0, FLOOR_Y + 5, -15)
  wall.receiveShadow = true
  hall.add(wall)

  const pillarGeometry = new CylinderGeometry(0.75, 0.9, 8, 16)
  for (const [x, z] of PILLAR_POSITIONS) {
    const pillar = new Mesh(pillarGeometry, stone)
    pillar.position.set(x, FLOOR_Y + 4, z)
    pillar.castShadow = true
    pillar.receiveShadow = true
    hall.add(pillar)
  }

  // Torch flames: unlit emissive spheres so they glow regardless of lighting.
  const flameGeometry = new SphereGeometry(0.28, 12, 8)
  const flameMaterial = new MeshBasicMaterial({ color: 0xffa23c })
  for (const position of TORCH_POSITIONS) {
    const flame = new Mesh(flameGeometry, flameMaterial)
    flame.position.copy(position)
    hall.add(flame)
  }
  return hall
}
