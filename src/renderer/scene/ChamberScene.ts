import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three'
import { FLOOR_Y } from '../board/BoardGeometry'
import { PartBatch, xform } from '../board/Ornaments'
import { ALL_TORCH_POSITIONS, buildFloor, PILLAR_POSITIONS } from './EnvironmentScene'

/** A pointed (gothic) arch outline: straight sides rising `h`, then two curves meeting `point` higher. */
function archPath<T extends Path>(p: T, w: number, h: number, point: number): T {
  p.moveTo(-w / 2, 0)
  p.lineTo(-w / 2, h)
  p.quadraticCurveTo(-w / 2, h + point * 0.62, 0, h + point)
  p.quadraticCurveTo(w / 2, h + point * 0.62, w / 2, h)
  p.lineTo(w / 2, 0)
  p.closePath()
  return p
}

function metal(color: number, roughness: number, metalness: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 1.2 })
}

/**
 * The Premium royal chamber: a grand stone hall behind and around the board.
 * Gothic arches with glowing windows and gold trim along the back wall,
 * crimson banners, fluted columns on the same footprints as the Classic pillars
 * (so the battle camera's clearance logic is unchanged), a throne on a dais, a
 * carpet runner, torch sconces and faint light shafts. Built once from merged
 * geometry (about a dozen draw calls) and disposed with its group.
 */
export function buildChamber(): Group {
  const chamber = new Group()
  chamber.name = 'environment-chamber'
  chamber.add(buildFloor(0x403830, 0x17151a, 0.34, 0.7))

  const stone = new MeshStandardMaterial({ color: 0x2d2823, roughness: 0.88 })
  const stoneLight = new MeshStandardMaterial({ color: 0x4a4137, roughness: 0.8 })
  const gold = metal(0xd2a23a, 0.32, 1)
  const bronze = metal(0x4a3524, 0.5, 0.7)
  const crimson = new MeshStandardMaterial({ color: 0x6b1420, roughness: 0.9, side: DoubleSide })
  const dark = new MeshStandardMaterial({ color: 0x08070a, roughness: 1 })
  const cushion = new MeshStandardMaterial({ color: 0x7a1624, roughness: 0.85 })
  const carpet = new MeshStandardMaterial({ color: 0x5c1019, roughness: 0.95 })

  const b = new PartBatch()
  const wallZ = -15
  // Back wall.
  b.add(new BoxGeometry(46, 13, 1.2), stone, xform(0, FLOOR_Y + 6.5, wallZ))
  b.add(new BoxGeometry(46, 0.5, 1.5), stoneLight, xform(0, FLOOR_Y + 0.25, wallZ + 0.05)) // plinth course
  b.add(new BoxGeometry(46, 0.4, 1.6), gold, xform(0, FLOOR_Y + 6.6, wallZ + 0.08)) // gold string course

  // Five gothic bays: dark recess, gold trim, and a glowing window in the three middle bays.
  const archW = 3.4
  const archH = 4.6
  const archPoint = 2.3
  const glowGeometries: ShapeGeometry[] = []
  for (let i = -2; i <= 2; i++) {
    const x = i * 7.2
    const z = wallZ + 0.62
    b.add(new ShapeGeometry(archPath(new Shape(), archW, archH, archPoint)), dark, xform(x, FLOOR_Y + 0.5, z))
    const outer = archPath(new Shape(), archW + 0.5, archH + 0.1, archPoint + 0.25)
    outer.holes.push(archPath(new Path(), archW, archH, archPoint))
    b.add(new ExtrudeGeometry(outer, { depth: 0.14, bevelEnabled: false, curveSegments: 10 }), gold, xform(x, FLOOR_Y + 0.5, z - 0.02))
    if (Math.abs(i) <= 1) glowGeometries.push(new ShapeGeometry(archPath(new Shape(), archW - 0.9, archH - 0.6, archPoint - 0.5)))
    // Slim columns flanking each bay.
    for (const s of [-1, 1]) b.add(new CylinderGeometry(0.26, 0.3, 9, 14), stoneLight, xform(x + s * (archW / 2 + 0.55), FLOOR_Y + 4.5, z + 0.1))
  }
  // Banners between the bays.
  for (const x of [-10.8, -3.6, 3.6, 10.8]) {
    const z = wallZ + 0.7
    b.add(new PlaneGeometry(1.5, 4.4), crimson, xform(x, FLOOR_Y + 5.9 - 2.2, z))
    b.add(new BoxGeometry(1.9, 0.1, 0.1), gold, xform(x, FLOOR_Y + 5.95, z + 0.03)) // rod
    b.add(new BoxGeometry(1.5, 0.08, 0.04), gold, xform(x, FLOOR_Y + 5.9 - 4.3, z + 0.02)) // hem
    b.add(new BoxGeometry(0.5, 0.5, 0.04), gold, xform(x, FLOOR_Y + 3.9, z + 0.03, 0, 0, Math.PI / 4)) // emblem
    b.add(new SphereGeometry(0.08, 8, 6), gold, xform(x - 0.95, FLOOR_Y + 5.95, z + 0.03))
    b.add(new SphereGeometry(0.08, 8, 6), gold, xform(x + 0.95, FLOOR_Y + 5.95, z + 0.03))
  }

  // Fluted columns on the Classic pillar footprints.
  for (const [x, z] of PILLAR_POSITIONS) {
    b.add(new CylinderGeometry(1.15, 1.25, 0.5, 20), stoneLight, xform(x, FLOOR_Y + 0.25, z)) // base
    b.add(new CylinderGeometry(0.82, 0.88, 7.4, 28), stone, xform(x, FLOOR_Y + 4.2, z)) // shaft
    for (let r = 0; r < 12; r++) {
      const a = (r / 12) * Math.PI * 2
      b.add(new BoxGeometry(0.06, 7.2, 0.08), stoneLight, xform(x + Math.cos(a) * 0.86, FLOOR_Y + 4.2, z + Math.sin(a) * 0.86, 0, -a, 0)) // flutes
    }
    b.add(new TorusGeometry(0.88, 0.07, 8, 24), gold, xform(x, FLOOR_Y + 1.1, z, Math.PI / 2))
    b.add(new TorusGeometry(0.86, 0.07, 8, 24), gold, xform(x, FLOOR_Y + 7.4, z, Math.PI / 2))
    b.add(new CylinderGeometry(1.25, 0.85, 0.7, 20), stoneLight, xform(x, FLOOR_Y + 8.2, z)) // capital
    b.add(new BoxGeometry(2.6, 0.3, 2.6), stone, xform(x, FLOOR_Y + 8.7, z)) // abacus
  }

  // Throne on a stepped dais, with a carpet runner leading to it.
  const tz = -12.6
  b.add(new BoxGeometry(8, 0.35, 4.6), stoneLight, xform(0, FLOOR_Y + 0.175, tz))
  b.add(new BoxGeometry(6, 0.35, 3.4), stone, xform(0, FLOOR_Y + 0.525, tz - 0.2))
  b.add(new BoxGeometry(3, 0.03, 7), carpet, xform(0, FLOOR_Y + 0.02, -8.4))
  b.add(new BoxGeometry(0.12, 0.04, 7), gold, xform(-1.56, FLOOR_Y + 0.03, -8.4))
  b.add(new BoxGeometry(0.12, 0.04, 7), gold, xform(1.56, FLOOR_Y + 0.03, -8.4))
  const seatY = FLOOR_Y + 0.7
  b.add(new BoxGeometry(1.7, 0.7, 1.5), bronze, xform(0, seatY + 0.35, tz - 0.3))
  b.add(new BoxGeometry(1.4, 0.2, 1.2), cushion, xform(0, seatY + 0.8, tz - 0.25))
  for (const s of [-1, 1]) {
    b.add(new BoxGeometry(0.22, 0.7, 1.3), bronze, xform(s * 0.95, seatY + 0.9, tz - 0.3))
    b.add(new SphereGeometry(0.15, 10, 8), gold, xform(s * 0.95, seatY + 1.3, tz + 0.2))
  }
  const back = archPath(new Shape(), 1.9, 2.6, 1.3)
  b.add(new ExtrudeGeometry(back, { depth: 0.3, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 8 }), bronze, xform(0, seatY + 0.7, tz - 0.95))
  const trim = archPath(new Shape(), 1.5, 2.2, 1.0)
  b.add(new ExtrudeGeometry(trim, { depth: 0.05, bevelEnabled: false, curveSegments: 8 }), cushion, xform(0, seatY + 0.9, tz - 0.62))
  b.add(new SphereGeometry(0.14, 10, 8), gold, xform(0, seatY + 4.6, tz - 0.8))

  // Torch brackets.
  for (const p of ALL_TORCH_POSITIONS) {
    b.add(new CylinderGeometry(0.08, 0.12, 0.7, 8), gold, xform(p.x, p.y - 0.45, p.z))
    b.add(new CylinderGeometry(0.22, 0.12, 0.2, 10), gold, xform(p.x, p.y - 0.1, p.z))
  }
  chamber.add(b.build('chamber-architecture', true, true))

  // Windows glow (unlit, so they stay bright) and torch flames.
  const windowMat = new MeshBasicMaterial({ color: 0xffc97a })
  const windowBatch = new PartBatch()
  glowGeometries.forEach((g, i) => windowBatch.add(g, windowMat, xform((i - 1) * 7.2, FLOOR_Y + 0.9, wallZ + 0.64)))
  chamber.add(windowBatch.build('chamber-windows', false, false))
  const flameMat = new MeshBasicMaterial({ color: 0xffa23c })
  const flameGeometry = new SphereGeometry(0.26, 12, 8)
  for (const p of ALL_TORCH_POSITIONS) {
    const flame = new Mesh(flameGeometry, flameMat)
    flame.position.copy(p)
    flame.position.y += 0.15
    chamber.add(flame)
  }

  // Light shafts falling from the windows: faint additive gradient planes (decoration only).
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 128
    const g = c.getContext('2d')
    if (g) {
      const grad = g.createLinearGradient(0, 0, 0, 128)
      grad.addColorStop(0, 'rgba(255,214,150,0.9)')
      grad.addColorStop(1, 'rgba(255,214,150,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, 4, 128)
    }
    const shaftMat = new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, opacity: 0.17, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false })
    const shaftGeometry = new PlaneGeometry(2.8, 11)
    for (const x of [-7.2, 0, 7.2]) {
      const shaft = new Mesh(shaftGeometry, shaftMat)
      shaft.name = 'light-shaft'
      shaft.position.set(x + 1.6, FLOOR_Y + 5, wallZ + 2.8)
      shaft.rotation.set(0.38, 0, -0.32)
      chamber.add(shaft)
    }
  }
  return chamber
}
