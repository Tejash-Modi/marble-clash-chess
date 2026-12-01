import type { RenderSettings } from '../../types/renderer'

export const DEFAULT_RENDER_SETTINGS: RenderSettings = {
  zoom: 1,
  animate: true,
  lightAngle: 150,
  lightIntensity: 1,
}

export interface Limit {
  readonly min: number
  readonly max: number
  readonly step: number
}

export const SETTING_LIMITS = {
  zoom: { min: 0.5, max: 2.5, step: 0.05 },
  lightAngle: { min: 0, max: 360, step: 1 },
  lightIntensity: { min: 0, max: 2, step: 0.05 },
} as const satisfies Record<string, Limit>
