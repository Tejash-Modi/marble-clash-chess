/**
 * Visual presentation modes. A mode is pure configuration: it changes how the
 * SAME game looks (environment, lighting, camera, board materials, battle
 * presentation, effects) and never touches chess, the session, piece identity,
 * the AI or the battle system itself. Both modes share all of those.
 */
export type VisualModeId = 'classic' | 'premium'

export const VISUAL_MODE_IDS: readonly VisualModeId[] = ['classic', 'premium']

export function isVisualMode(value: unknown): value is VisualModeId {
  return value === 'classic' || value === 'premium'
}

export interface LightingConfig {
  readonly sunColor: number
  readonly sunIntensity: number
  readonly sunElevationDeg: number
  readonly hemiSky: number
  readonly hemiGround: number
  readonly hemiIntensity: number
  readonly rimColor: number
  readonly rimIntensity: number
  readonly fillColor: number
  readonly fillIntensity: number
  readonly torchColor: number
  readonly torchIntensity: number
  /** 2 = the two back-wall torches; 4 adds the two side-pillar torches. */
  readonly torchCount: 2 | 4
}

export interface ModeConfig {
  readonly id: VisualModeId
  readonly label: string
  readonly tagline: string
  /** Which backdrop is built around the board. */
  readonly environment: 'hall' | 'chamber'
  readonly background: number
  /** Exponential fog, or null for none. */
  readonly fog: { readonly color: number; readonly density: number } | null
  /** Tone-mapping exposure. */
  readonly exposure: number
  /** Strength of the reflection environment. */
  readonly environmentIntensity: number
  readonly shadowMapSize: number
  readonly lighting: LightingConfig
  /** Gameplay camera defaults. */
  readonly camera: { readonly elevationDeg: number; readonly fovDeg: number; readonly fill: number }
  /** Board material response. */
  readonly board: {
    /**
     * true: the marble and golds are bound to the reflection environment
     * explicitly and use the absolute intensities below. false: they use the
     * scene's environment intensity like everything else (the original look).
     */
    readonly explicit: boolean
    readonly ivoryEnv: number
    readonly darkEnv: number
    readonly darkClearcoat: number
    /** Specular strength of the black marble (lower = a deeper black under the rim and fill lights). */
    readonly darkSpecular: number
    readonly goldEnv: number
  }
  /** How capture battles are presented. */
  readonly battle: {
    readonly fovDeg: number
    readonly distance: number
    readonly elevationDeg: number
    /** 0 = battle lighting unchanged; 1 = full battle spotlighting (key up, fill down). */
    readonly lightFocus: number
    /** Multiplier on the impact flash size. */
    readonly impactScale: number
    /** Peak intensity of the impact flash light (0 = none). */
    readonly flashLight: number
  }
  /** Floating dust motes / embers (0 = none). */
  readonly particles: number
}

export type QualityLevel = 'high' | 'balanced'
