import { BoxGeometry, ConeGeometry, Group, Mesh, MeshBasicMaterial, PointLight, SphereGeometry, Vector3 } from 'three'
import { easeOutCubic, lerp } from '../../animation/AnimationEasing'

const SPIKES = 12
const DUST_PUFFS = 7
const SPARKS = 14
/** Seconds the sparks fly (their arc is physical time, whatever the burst's own length). */
const SPARK_FLIGHT = 0.42

/**
 * The impact effect, all of it ordinary scene geometry from a few pooled
 * meshes built once and reused for every capture (no allocation per frame, no
 * images, no sprites):
 *   - a ring of bright spikes that fly outward and shrink (the flash)
 *   - a few low dust puffs that bloom out along the floor and fade
 *   - a handful of gold sparks thrown up and out under gravity
 *   - optionally a warm point light that pulses with the flash (visual modes)
 * Deliberately restrained: this is not a particle system, and the whole thing
 * is over in about a third of a second.
 */
export class ImpactBurst {
  readonly group = new Group()

  private readonly geometry = new ConeGeometry(0.12, 0.5, 4)
  private readonly material = new MeshBasicMaterial({ color: 0xfff2a8, toneMapped: false })
  private readonly spikes: Mesh[] = []
  private readonly directions: Vector3[] = []

  private readonly dustGeometry = new SphereGeometry(0.14, 7, 5)
  private readonly dustMaterial = new MeshBasicMaterial({ color: 0xcfc3a6, transparent: true, opacity: 0.5, depthWrite: false })
  private readonly dust: Mesh[] = []
  private readonly dustDirections: Vector3[] = []

  private readonly sparkGeometry = new BoxGeometry(0.025, 0.025, 0.11)
  private readonly sparkMaterial = new MeshBasicMaterial({ color: 0xffd45a, toneMapped: false })
  private readonly sparks: Mesh[] = []
  private readonly sparkVelocities: Vector3[] = []

  /** Size multiplier and peak flash-light intensity, set by the visual mode (Classic: 1 and none). */
  private sizeScale = 1
  private flash: PointLight | null = null
  private flashPeak = 0
  private readonly tmp = new Vector3()

  constructor() {
    this.group.name = 'impact-burst'
    const up = new Vector3(0, 1, 0)
    for (let i = 0; i < SPIKES; i++) {
      // A fixed fan of directions: spread around the vertical axis, alternating up/level.
      const a = (i / SPIKES) * Math.PI * 2
      const elevation = i % 2 === 0 ? 0.55 : 0.1
      const dir = new Vector3(Math.cos(a), elevation, Math.sin(a)).normalize()
      const spike = new Mesh(this.geometry, this.material)
      spike.name = `burst-spike-${i}`
      spike.quaternion.setFromUnitVectors(up, dir)
      spike.visible = false
      this.directions.push(dir)
      this.spikes.push(spike)
      this.group.add(spike)
    }
    for (let i = 0; i < DUST_PUFFS; i++) {
      const a = (i / DUST_PUFFS) * Math.PI * 2 + 0.4
      const puff = new Mesh(this.dustGeometry, this.dustMaterial)
      puff.name = `burst-dust-${i}`
      puff.visible = false
      this.dustDirections.push(new Vector3(Math.cos(a), 0, Math.sin(a)))
      this.dust.push(puff)
      this.group.add(puff)
    }
    for (let i = 0; i < SPARKS; i++) {
      const a = (i / SPARKS) * Math.PI * 2 + (i % 2) * 0.22
      const out = 0.9 + (i % 3) * 0.45
      const spark = new Mesh(this.sparkGeometry, this.sparkMaterial)
      spark.name = `burst-spark-${i}`
      spark.visible = false
      this.sparkVelocities.push(new Vector3(Math.cos(a) * out, 1.5 + (i % 4) * 0.45, Math.sin(a) * out))
      this.sparks.push(spark)
      this.group.add(spark)
    }
  }

  /**
   * Visual-mode presentation: `scale` grows the flash, `flashLight` > 0 adds a
   * warm point light that pulses with it. The light exists (at intensity 0) for
   * as long as the mode wants it, so the scene's light count never changes mid-game.
   */
  configure(scale: number, flashLight: number): void {
    this.sizeScale = scale
    this.flashPeak = flashLight
    if (flashLight > 0 && !this.flash) {
      this.flash = new PointLight(0xffd9a0, 0, 9, 2)
      this.flash.name = 'impact-flash-light'
      this.group.add(this.flash)
    } else if (flashLight <= 0 && this.flash) {
      this.flash.removeFromParent()
      this.flash.dispose()
      this.flash = null
    }
  }

  /** Shows the burst at `origin` for progress p in (0, 1); hides it at 0 and 1. */
  show(origin: Vector3, p: number): void {
    if (p <= 0 || p >= 1) {
      this.hide()
      return
    }
    const radius = (0.2 + 0.9 * easeOutCubic(p)) * this.sizeScale
    const scale = lerp(1.1, 0.15, p) * this.sizeScale
    if (this.flash) {
      this.flash.position.copy(origin)
      this.flash.intensity = this.flashPeak * (1 - p) * (1 - p)
    }
    for (let i = 0; i < SPIKES; i++) {
      const spike = this.spikes[i] as Mesh
      const dir = this.directions[i] as Vector3
      spike.position.set(origin.x + dir.x * radius, origin.y + dir.y * radius, origin.z + dir.z * radius)
      spike.scale.setScalar(scale)
      spike.visible = true
    }

    // Dust: low puffs that bloom outward along the floor and thin out.
    const spread = easeOutCubic(p)
    const puffScale = lerp(0.5, 1.9, spread) * this.sizeScale
    this.dustMaterial.opacity = 0.5 * (1 - p) * (1 - p)
    for (let i = 0; i < DUST_PUFFS; i++) {
      const puff = this.dust[i] as Mesh
      const dir = this.dustDirections[i] as Vector3
      const reach = (0.25 + 0.7 * spread) * this.sizeScale
      puff.position.set(origin.x + dir.x * reach, 0.07 + 0.12 * spread, origin.z + dir.z * reach)
      puff.scale.set(puffScale, puffScale * 0.55, puffScale)
      puff.visible = true
    }

    // Sparks: thrown out and up, pulled down by gravity, gone before they land.
    const t = p * SPARK_FLIGHT
    for (let i = 0; i < SPARKS; i++) {
      const spark = this.sparks[i] as Mesh
      const v = this.sparkVelocities[i] as Vector3
      const y = origin.y + v.y * t - 4.9 * t * t
      if (y < 0.03) {
        spark.visible = false
        continue
      }
      spark.position.set(origin.x + v.x * t * this.sizeScale, y, origin.z + v.z * t * this.sizeScale)
      // Point the spark along its velocity.
      this.tmp.set(v.x, v.y - 9.8 * t, v.z)
      spark.lookAt(spark.position.x + this.tmp.x, spark.position.y + this.tmp.y, spark.position.z + this.tmp.z)
      spark.scale.setScalar(lerp(1, 0.4, p))
      spark.visible = true
    }
  }

  hide(): void {
    if (this.flash) this.flash.intensity = 0
    for (const s of this.spikes) s.visible = false
    for (const d of this.dust) d.visible = false
    for (const s of this.sparks) s.visible = false
  }

  get visible(): boolean {
    return this.spikes.some((s) => s.visible)
  }

  get spikeCount(): number {
    return this.spikes.length
  }

  /** Pooled effect meshes (spikes, dust, sparks), for resource tests. */
  get poolSize(): number {
    return this.spikes.length + this.dust.length + this.sparks.length
  }

  dispose(): void {
    this.flash?.dispose()
    this.group.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
    this.dustGeometry.dispose()
    this.dustMaterial.dispose()
    this.sparkGeometry.dispose()
    this.sparkMaterial.dispose()
  }
}
