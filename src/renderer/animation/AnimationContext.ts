import type { BattleCameraController } from './BattleCameraController'
import type { ImpactBurst } from './ImpactBurst'

/**
 * Everything a capture timeline needs from the outside world, passed in rather
 * than reached for, so the timeline builder has no global state and can be
 * driven by tests with fakes.
 */
export interface AnimationContext {
  readonly camera: BattleCameraController
  readonly burst: ImpactBurst
}
