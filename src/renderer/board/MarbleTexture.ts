import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

/**
 * Procedural marble. No image files: a small canvas is filled from layered
 * value noise (clouding), a ridged-noise vein field (soft veins) and a handful
 * of crisp random-walk hairline veins. Everything is seeded, so the board looks
 * identical on every run.
 */
export interface MarbleSpec {
  /** Two base tones the cloud noise blends between, 0-255 RGB. */
  readonly base: readonly [readonly [number, number, number], readonly [number, number, number]]
  /** Vein colour, 0-255 RGB. */
  readonly vein: readonly [number, number, number]
  /** How strongly the soft veins show (0-1). */
  readonly veinStrength: number
  /** Number of crisp hairline veins. */
  readonly hairlines: number
  /** Width multiplier of the soft veins (larger = broader). */
  readonly veinWidth: number
}

const SIZE = 256
const OUT = 512

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const a = hash2(xi, yi, seed)
  const b = hash2(xi + 1, yi, seed)
  const c = hash2(xi, yi + 1, seed)
  const d = hash2(xi + 1, yi + 1, seed)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

function fbm(x: number, y: number, seed: number, octaves: number): number {
  let sum = 0
  let amp = 0.5
  let f = 1
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * f, y * f, seed + i * 31)
    f *= 2.03
    amp *= 0.5
  }
  return sum
}

/** Builds the pixel canvas for one marble tile. */
export function createMarbleCanvas(spec: MarbleSpec, seed: number): HTMLCanvasElement {
  const small = document.createElement('canvas')
  small.width = small.height = SIZE
  const sctx = small.getContext('2d')
  if (!sctx) throw new Error('2D canvas unavailable')
  const img = sctx.createImageData(SIZE, SIZE)
  const [c0, c1] = spec.base
  const { vein } = spec
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const nx = x / SIZE
      const ny = y / SIZE
      // Domain warp gives the swirling, stretched look of real marble.
      const wx = fbm(nx * 3 + 5.2, ny * 3 + 1.3, seed, 3)
      const wy = fbm(nx * 3 + 9.7, ny * 3 + 4.1, seed + 7, 3)
      const cloud = fbm(nx * 4 + wx * 1.6, ny * 4 + wy * 1.6, seed + 13, 4)
      const t = Math.min(1, Math.max(0, (cloud - 0.25) * 2))
      // Ridged noise: a thin band where the warped field crosses 0.5 is a vein.
      const ridge = fbm(nx * 2.2 + wx * 2.4, ny * 2.2 + wy * 2.4, seed + 29, 4)
      const d = Math.abs(ridge - 0.5) / (0.028 * spec.veinWidth)
      const veinAmount = Math.max(0, 1 - d) ** 1.5 * spec.veinStrength
      const i = (y * SIZE + x) * 4
      for (let k = 0; k < 3; k++) {
        const base = (c0[k] as number) * (1 - t) + (c1[k] as number) * t
        img.data[i + k] = base * (1 - veinAmount) + (vein[k] as number) * veinAmount
      }
      img.data[i + 3] = 255
    }
  }
  sctx.putImageData(img, 0, 0)

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = OUT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(small, 0, 0, OUT, OUT)

  // Crisp hairline veins: meandering strokes with occasional branches.
  const rand = rng(seed * 977 + 13)
  ctx.lineCap = 'round'
  const stroke = (x: number, y: number, angle: number, length: number, width: number, alpha: number): void => {
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let s = 0; s < length; s += 6) {
      angle += (rand() - 0.5) * 0.7
      x += Math.cos(angle) * 6
      y += Math.sin(angle) * 6
      ctx.lineTo(x, y)
      if (rand() < 0.035 && width > 0.6) stroke(x, y, angle + (rand() - 0.5) * 1.6, length * 0.3, width * 0.6, alpha * 0.8)
    }
    ctx.strokeStyle = `rgba(${vein[0]},${vein[1]},${vein[2]},${alpha})`
    ctx.lineWidth = width
    ctx.stroke()
  }
  for (let i = 0; i < spec.hairlines; i++) {
    stroke(rand() * OUT, rand() * OUT, rand() * Math.PI * 2, 180 + rand() * 260, 0.7 + rand() * 1.2, 0.35 + rand() * 0.4)
  }
  return canvas
}

/** One marble tile as a GPU texture (sRGB, mipmapped, anisotropic). `quarterTurns` rotates it to hide repetition. */
export function createMarbleTexture(spec: MarbleSpec, seed: number, quarterTurns: number, anisotropy = 8): CanvasTexture | null {
  if (typeof document === 'undefined') return null // no canvas (Node tests): callers fall back to a flat colour
  const texture = new CanvasTexture(createMarbleCanvas(spec, seed))
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = anisotropy
  texture.center.set(0.5, 0.5)
  texture.rotation = (quarterTurns * Math.PI) / 2
  return texture
}

export const IVORY_MARBLE: MarbleSpec = {
  base: [
    [226, 211, 178],
    [247, 240, 220],
  ],
  vein: [176, 128, 62],
  veinStrength: 0.85,
  hairlines: 7,
  veinWidth: 1.1,
}

export const BLACK_MARBLE: MarbleSpec = {
  base: [
    [12, 12, 15],
    [38, 36, 38],
  ],
  vein: [196, 146, 58],
  veinStrength: 0.8,
  hairlines: 8,
  veinWidth: 0.9,
}
