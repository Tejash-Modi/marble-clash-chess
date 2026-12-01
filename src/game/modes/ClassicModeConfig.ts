import type { ModeConfig } from './ModeConfig'

/**
 * Classic: the standard Marble Clash Chess presentation: castle hall, the royal
 * lighting rig, a three-quarter camera and the Classic battle framing. (Task 011
 * retuned the gameplay camera; see the camera comment below.)
 */
export const CLASSIC_MODE: ModeConfig = {
  id: 'classic',
  label: 'Classic',
  tagline: 'The timeless game. A royal battlefield.',
  environment: 'hall',
  background: 0x0a0807,
  fog: null,
  exposure: 1.0,
  environmentIntensity: 0.5,
  shadowMapSize: 2048,
  lighting: {
    sunColor: 0xffe2b8,
    sunIntensity: 3.4,
    sunElevationDeg: 46,
    hemiSky: 0xd6cfc2,
    hemiGround: 0x4a3a2c,
    hemiIntensity: 0.55,
    rimColor: 0xe0e6ff,
    rimIntensity: 1.1,
    fillColor: 0xffd9b4,
    fillIntensity: 0.9,
    torchColor: 0xff8a35,
    torchIntensity: 60,
    torchCount: 2,
  },
  // Chosen from five candidates (qa/camera-candidates.mjs): high enough that White's pawns are not hidden behind its back rank, wide enough a lens for real depth.
  camera: { elevationDeg: 55, fovDeg: 28, fill: 0.95 },
  board: { explicit: false, ivoryEnv: 0.5, darkEnv: 0.5, darkClearcoat: 0, darkSpecular: 0.5, goldEnv: 0.5 },
  battle: { fovDeg: 25, distance: 6.5, elevationDeg: 22, lightFocus: 0, impactScale: 1, flashLight: 0 },
  particles: 0,
}
