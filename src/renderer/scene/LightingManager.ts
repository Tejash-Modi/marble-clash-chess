import { Color, DirectionalLight, HemisphereLight, PointLight } from 'three'
import type { Scene } from 'three'
import type { LightingConfig } from '../../game/modes/ModeConfig'
import { CLASSIC_MODE } from '../../game/modes/ClassicModeConfig'
import { ALL_TORCH_POSITIONS } from './EnvironmentScene'

const SUN_DISTANCE = 26

/** Gentle key-light azimuth sweep (degrees), so the highlights on gold and marble visibly live. */
const SWEEP_DEG = 8

/**
 * Lighting for conventional 3D rendering of a medieval royal hall:
 *  - warm directional key light with soft (PCF) shadows
 *  - hemisphere fill (no shadow area is ever black)
 *  - soft warm fill from the front, so the carved fascia, lions and the front rank read
 *  - rim light from behind/above, to separate the board and Black's pieces from the dark hall
 *  - torch point lights with a slow deterministic flicker (two or four, by visual mode)
 * (The image-based reflection environment is added by SceneManager.)
 *
 * Every number comes from the visual mode's LightingConfig (`apply`). A
 * "battle focus" amount (0-1) spotlights the fighters during a capture: the key
 * and rim rise, the fill and torches fall. All time-varying behaviour uses
 * simulated time, so pausing animation freezes it.
 */
export class LightingManager {
  readonly hemisphere = new HemisphereLight(0xffffff, 0x444444, 1)
  readonly sun = new DirectionalLight(0xffffff, 1)
  readonly rim = new DirectionalLight(0xffffff, 1)
  readonly fill = new DirectionalLight(0xffffff, 1)
  /** All four torch lights exist; only the configured number are visible (so the light count is constant within a mode). */
  readonly torches = ALL_TORCH_POSITIONS.map((p) => {
    const light = new PointLight(0xff8a35, 0, 26, 2)
    light.position.copy(p)
    return light
  })

  private config: LightingConfig = CLASSIC_MODE.lighting
  private focus = 0
  private focusStrength = 0

  constructor(scene: Scene) {
    const { sun } = this
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    const cam = sun.shadow.camera
    cam.left = -9
    cam.right = 9
    cam.top = 9
    cam.bottom = -9
    cam.near = 1
    cam.far = 64
    sun.shadow.bias = -0.0003
    sun.shadow.normalBias = 0.03
    sun.shadow.radius = 4 // softer penumbra

    // Rim light: from behind the far (Black) side, high, no shadows.
    this.rim.position.set(0, 12, -22)
    // Front fill: low and wide, no shadows.
    this.fill.position.set(-9, 7, 20)

    scene.add(this.hemisphere, sun, sun.target, this.rim, this.fill, ...this.torches)
    this.apply(this.config)
  }

  /** Takes on a visual mode's lighting. */
  apply(config: LightingConfig, shadowMapSize = this.sun.shadow.mapSize.x): void {
    this.config = config
    this.sun.color = new Color(config.sunColor)
    this.hemisphere.color = new Color(config.hemiSky)
    this.hemisphere.groundColor = new Color(config.hemiGround)
    this.rim.color = new Color(config.rimColor)
    this.fill.color = new Color(config.fillColor)
    this.torches.forEach((torch, i) => {
      torch.color = new Color(config.torchColor)
      torch.visible = i < config.torchCount
    })
    this.setShadowMapSize(shadowMapSize)
  }

  setShadowMapSize(size: number): void {
    if (this.sun.shadow.mapSize.x === size) return
    this.sun.shadow.mapSize.set(size, size)
    this.sun.shadow.map?.dispose() // reallocated at the new size on the next render
    this.sun.shadow.map = null
  }

  /** Battle spotlighting: `amount` 0-1 is how far into a battle the view is; `strength` is the mode's lightFocus. */
  setBattleFocus(amount: number, strength: number): void {
    this.focus = amount
    this.focusStrength = strength
  }

  /**
   * @param time simulated seconds (frozen while animation is paused)
   * @param baseAngleDeg key-light azimuth chosen by the user
   * @param intensity user multiplier for key, rim, fill and torches
   */
  update(time: number, baseAngleDeg: number, intensity: number): void {
    const c = this.config
    const f = this.focus * this.focusStrength
    const azimuth = ((baseAngleDeg + SWEEP_DEG * Math.sin(time * 0.3)) * Math.PI) / 180
    const elevation = (c.sunElevationDeg * Math.PI) / 180
    this.sun.position.set(
      Math.cos(azimuth) * Math.cos(elevation) * SUN_DISTANCE,
      Math.sin(elevation) * SUN_DISTANCE,
      Math.sin(azimuth) * Math.cos(elevation) * SUN_DISTANCE,
    )
    this.sun.intensity = c.sunIntensity * intensity * (1 + 0.3 * f)
    this.rim.intensity = c.rimIntensity * intensity * (1 + 0.6 * f)
    this.fill.intensity = c.fillIntensity * intensity * (1 - 0.5 * f)
    this.hemisphere.intensity = c.hemiIntensity * (1 - 0.45 * f)

    this.torches.forEach((torch, i) => {
      const flicker = 1 + 0.12 * Math.sin(time * 5.1 + i * 2.3) + 0.06 * Math.sin(time * 11.7 + i * 5.1)
      torch.intensity = torch.visible ? c.torchIntensity * intensity * flicker * (1 - 0.3 * f) : 0
    })
  }

  dispose(): void {
    this.sun.dispose()
    this.rim.dispose()
    this.fill.dispose()
    this.hemisphere.dispose()
    for (const torch of this.torches) torch.dispose()
  }
}
