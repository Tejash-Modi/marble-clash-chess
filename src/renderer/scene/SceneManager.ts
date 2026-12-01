import { Color, FogExp2, Group, PMREMGenerator, Scene } from 'three'
import type { WebGLRenderer, WebGLRenderTarget } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { CLASSIC_MODE } from '../../game/modes/ClassicModeConfig'
import type { ModeConfig, QualityLevel } from '../../game/modes/ModeConfig'
import { Chessboard } from '../board/Chessboard'
import { PremiumChessboard } from '../board/premium/PremiumChessboard'
import { PieceSet } from '../pieces/PieceSet'
import { AmbientParticles } from './AmbientParticles'
import { buildChamber } from './ChamberScene'
import { buildHall } from './EnvironmentScene'
import { disposeObjectTree } from './disposal'
import { LightingManager } from './LightingManager'

/** Either royal board: Classic or Premium (same interaction-facing API). */
export type RoyalBoard = Chessboard | PremiumChessboard

export interface SceneParams {
  /** Simulated seconds; frozen while animation is paused. */
  readonly time: number
  readonly lightAngle: number
  readonly lightIntensity: number
}

/** Shadow-map size when a visual mode is running at balanced quality. */
const BALANCED_SHADOW_SIZE = 1024

/**
 * Owns the Three.js scene graph, its lights and the disposal of everything in
 * it: the royal board, the 32 characters, the surrounding environment, lighting,
 * and the image-based reflection environment that gives gold and marble
 * something to reflect.
 *
 * The board, characters and lighting rig are created once. A visual mode
 * (`applyMode`) swaps only presentation: it rebuilds the surrounding
 * environment (castle hall or royal chamber), retunes lighting, fog, exposure
 * inputs and board material response, and starts or stops ambient particles. It
 * can be called any number of times; nothing it replaces is left undisposed.
 */
export class SceneManager {
  readonly scene = new Scene()
  /** Always holds the active board (the picker raycasts against this group, so a board swap needs no rewiring). */
  readonly boardRoot = new Group()
  /** The 32 characters in the standard starting position. */
  readonly pieces = new PieceSet()
  private readonly lighting: LightingManager
  private classicBoard: Chessboard | null = null
  private premiumBoard: PremiumChessboard | null = null
  private activeBoard: RoyalBoard
  private environment: WebGLRenderTarget | null = null
  private surroundings: Group | null = null
  private particles: AmbientParticles | null = null
  private config: ModeConfig = CLASSIC_MODE
  private quality: QualityLevel = 'high'

  constructor(config: ModeConfig = CLASSIC_MODE) {
    this.boardRoot.name = 'board-root'
    this.activeBoard = config.id === 'premium' ? (this.premiumBoard = new PremiumChessboard()) : (this.classicBoard = new Chessboard())
    this.boardRoot.add(this.activeBoard)
    this.scene.add(this.boardRoot)
    this.scene.add(this.pieces)
    this.lighting = new LightingManager(this.scene)
    this.applyMode(config)
  }

  /** The board of the active visual mode, exposed for the interaction / chess integration layer. */
  get board(): RoyalBoard {
    return this.activeBoard
  }

  get mode(): ModeConfig {
    return this.config
  }

  get qualityLevel(): QualityLevel {
    return this.quality
  }

  /** The environment group currently around the board (for tests). */
  get surroundingGroup(): Group | null {
    return this.surroundings
  }

  get hasParticles(): boolean {
    return this.particles !== null
  }

  /** Takes on a visual mode's presentation. Resets quality to high. */
  applyMode(config: ModeConfig): void {
    this.config = config
    this.quality = 'high'
    this.useBoardFor(config)
    this.pieces.setStyle(config.id === 'premium' ? 'premium' : 'classic')
    if (this.surroundings) {
      this.scene.remove(this.surroundings)
      disposeObjectTree(this.surroundings)
    }
    this.surroundings = config.environment === 'chamber' ? buildChamber() : buildHall()
    this.scene.add(this.surroundings)
    this.scene.background = new Color(config.background)
    this.scene.fog = config.fog ? new FogExp2(config.fog.color, config.fog.density) : null
    this.scene.environmentIntensity = config.environmentIntensity
    this.lighting.apply(config.lighting, config.shadowMapSize)
    this.board.materials.applyPresentation(config.board, this.environment?.texture ?? null)
    this.setParticles(config.particles)
  }

  /** Puts the mode's board in the scene. Each board is built once, on first use, and kept for switching back. */
  private useBoardFor(config: ModeConfig): void {
    const next: RoyalBoard = config.id === 'premium' ? (this.premiumBoard ??= new PremiumChessboard()) : (this.classicBoard ??= new Chessboard())
    if (next === this.activeBoard) return
    this.boardRoot.remove(this.activeBoard)
    // The board going out of view keeps its CPU-side data (it is rebuilt-free when switched back to) but gives its GPU buffers
    // and textures back now, so switching modes never accumulates video memory. three.js re-uploads them on the next render.
    disposeObjectTree(this.activeBoard)
    this.boardRoot.add(next)
    this.activeBoard = next
  }

  /**
   * Quality fallback: 'balanced' drops the ambient particles and halves the
   * shadow-map resolution. Gameplay and the look of the board are unaffected.
   */
  setQuality(level: QualityLevel): void {
    if (level === this.quality) return
    this.quality = level
    if (level === 'balanced') {
      this.setParticles(0)
      this.lighting.setShadowMapSize(BALANCED_SHADOW_SIZE)
    } else {
      this.setParticles(this.config.particles)
      this.lighting.setShadowMapSize(this.config.shadowMapSize)
    }
  }

  private setParticles(count: number): void {
    if (this.particles) {
      this.particles.dispose()
      this.particles = null
    }
    if (count > 0) {
      this.particles = new AmbientParticles(count)
      this.scene.add(this.particles.points)
    }
  }

  /**
   * (Re)builds the reflection environment on `renderer`'s context. Called at
   * start and again after a context restore (the old render target is empty).
   */
  setEnvironment(renderer: WebGLRenderer): void {
    this.environment?.dispose()
    const pmrem = new PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    this.environment = pmrem.fromScene(room, 0.04)
    this.scene.environment = this.environment.texture
    this.scene.environmentIntensity = this.config.environmentIntensity
    this.board.materials.applyPresentation(this.config.board, this.environment.texture)
    room.dispose()
    pmrem.dispose()
  }

  /** How strongly the current battle spotlights the fighters (0-1); scaled by the mode's lightFocus. */
  setBattleFocus(amount: number): void {
    this.lighting.setBattleFocus(amount, this.config.battle.lightFocus)
  }

  update({ time, lightAngle, lightIntensity }: SceneParams): void {
    this.lighting.update(time, lightAngle, lightIntensity)
    this.particles?.update(time)
  }

  dispose(): void {
    this.lighting.dispose()
    this.pieces.dispose()
    this.classicBoard?.dispose()
    this.premiumBoard?.dispose()
    this.particles?.dispose()
    this.particles = null
    this.environment?.dispose()
    this.environment = null
    this.scene.environment = null
    disposeObjectTree(this.scene)
    this.scene.clear()
  }
}
