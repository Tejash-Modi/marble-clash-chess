import type { CameraManager } from '../../renderer/scene/CameraManager'
import type { SceneManager } from '../../renderer/scene/SceneManager'
import { CLASSIC_MODE } from './ClassicModeConfig'
import type { ModeConfig, QualityLevel, VisualModeId } from './ModeConfig'
import { PREMIUM_MODE } from './PremiumModeConfig'

export const MODE_CONFIGS: Readonly<Record<VisualModeId, ModeConfig>> = {
  classic: CLASSIC_MODE,
  premium: PREMIUM_MODE,
}

export function modeConfigFor(id: VisualModeId): ModeConfig {
  return MODE_CONFIGS[id]
}

export interface ModeTargets {
  readonly scene: SceneManager
  readonly camera: CameraManager
  /** Sets the renderer's tone-mapping exposure. */
  readonly setExposure: (exposure: number) => void
}

export type ModeListener = (config: ModeConfig) => void

/**
 * Applies a visual mode to the things that present it, and tells listeners
 * (the game view, which adapts battle presentation) when it changes.
 *
 * It owns no game state: the chess session, the pieces, the AI and the battle
 * system are shared by every mode, so switching is only a presentation change
 * and the position, selection, history and any running AI search are untouched.
 */
export class VisualModeManager {
  private current: ModeConfig
  private readonly targets: ModeTargets
  private readonly listeners = new Set<ModeListener>()

  constructor(targets: ModeTargets, initial: VisualModeId = 'classic') {
    this.targets = targets
    this.current = MODE_CONFIGS[initial]
    this.applyToTargets(false)
  }

  get config(): ModeConfig {
    return this.current
  }

  get id(): VisualModeId {
    return this.current.id
  }

  /** Switches presentation. Returns false (and does nothing) when `id` is already active. */
  set(id: VisualModeId): boolean {
    if (id === this.current.id) return false
    this.current = MODE_CONFIGS[id]
    this.applyToTargets(true)
    for (const listener of [...this.listeners]) listener(this.current)
    return true
  }

  /** Quality fallback for the active mode (see SceneManager.setQuality). */
  setQuality(level: QualityLevel): void {
    this.targets.scene.setQuality(level)
  }

  subscribe(listener: ModeListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private applyToTargets(rebuildScene: boolean): void {
    const c = this.current
    if (rebuildScene) this.targets.scene.applyMode(c)
    this.targets.camera.configure(c.camera)
    this.targets.setExposure(c.exposure)
  }
}
