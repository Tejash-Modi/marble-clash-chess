import type { ModeConfig } from './ModeConfig'

/**
 * Premium: the same game in a cinematic royal chamber. Gothic arches, fluted
 * columns, banners, a throne on its dais, four torches, light shafts and
 * drifting embers; warmer and more contrasty lighting; reflective black marble;
 * a lower, longer-lens camera; and battles that spotlight the fighters and
 * flash on impact. Only presentation differs: the chess, pieces, battles and AI
 * are the shared ones.
 */
export const PREMIUM_MODE: ModeConfig = {
  id: 'premium',
  label: 'Premium',
  tagline: 'Step into a world of cinematic chess.',
  environment: 'chamber',
  background: 0x070504,
  fog: { color: 0x0d0906, density: 0.016 },
  exposure: 1.12,
  environmentIntensity: 0.55,
  shadowMapSize: 2048,
  lighting: {
    sunColor: 0xffd9a0,
    sunIntensity: 3.5,
    sunElevationDeg: 40,
    hemiSky: 0xc9bfae,
    hemiGround: 0x3a2a1c,
    hemiIntensity: 0.38,
    rimColor: 0xffc98a,
    rimIntensity: 1.6,
    fillColor: 0xffcf9c,
    fillIntensity: 0.45,
    torchColor: 0xff8f3a,
    torchIntensity: 95,
    torchCount: 4,
  },
  camera: { elevationDeg: 33, fovDeg: 19, fill: 0.95 },
  board: { explicit: true, ivoryEnv: 0.5, darkEnv: 0.03, darkClearcoat: 0, darkSpecular: 0.03, goldEnv: 0.95 },
  battle: { fovDeg: 26, distance: 6.4, elevationDeg: 19, lightFocus: 1, impactScale: 1.5, flashLight: 55 },
  particles: 220,
}
