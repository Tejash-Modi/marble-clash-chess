import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, PointsMaterial } from 'three'
import { rng } from '../board/MarbleTexture'

/**
 * Drifting dust motes and embers for the Premium chamber: one Points object,
 * one draw call. Motion is a pure function of (particle, simulated time), updated
 * on the CPU into a single position buffer (a few hundred points: negligible).
 */
export class AmbientParticles {
  readonly points: Points
  private readonly base: Float32Array
  private readonly speed: Float32Array
  private readonly phase: Float32Array
  private readonly positions: Float32Array
  private readonly geometry = new BufferGeometry()
  private readonly material: PointsMaterial
  readonly count: number

  constructor(count: number) {
    this.count = count
    const r = rng(2024)
    this.base = new Float32Array(count * 3)
    this.speed = new Float32Array(count)
    this.phase = new Float32Array(count)
    this.positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      this.base[i * 3] = (r() - 0.5) * 26
      this.base[i * 3 + 1] = -1 + r() * 10
      this.base[i * 3 + 2] = -14 + r() * 24
      this.speed[i] = 0.12 + r() * 0.25
      this.phase[i] = r() * Math.PI * 2
    }
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3))
    this.material = new PointsMaterial({ size: 0.07, color: 0xffd9a0, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending, sizeAttenuation: true, fog: false })
    this.points = new Points(this.geometry, this.material)
    this.points.name = 'ambient-particles'
    this.points.frustumCulled = false
    this.points.raycast = () => {}
    this.update(0)
  }

  update(time: number): void {
    const p = this.positions
    for (let i = 0; i < this.count; i++) {
      const rise = (this.base[i * 3 + 1]! + 1 + time * this.speed[i]!) % 10
      const a = time * 0.3 + this.phase[i]!
      p[i * 3] = this.base[i * 3]! + Math.sin(a) * 0.35
      p[i * 3 + 1] = rise - 1
      p[i * 3 + 2] = this.base[i * 3 + 2]! + Math.cos(a * 0.8) * 0.3
    }
    this.geometry.attributes['position']!.needsUpdate = true
  }

  dispose(): void {
    this.points.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
  }
}
