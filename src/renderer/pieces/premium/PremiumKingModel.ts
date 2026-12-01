import { Group } from 'three'
import type { ModelContext } from '../PartBuilders'
import { buildKingArm, buildKingSword } from './KingArms'
import { buildKingLeg, buildKingPedestal } from './KingBase'
import { buildKingHead } from './KingHead'
import { NECK_Y } from './KingLayout'
import { buildKingCape, buildKingTorso } from './KingRobes'

/**
 * The Premium King: a masked royal warrior in layered ivory (or, for Black, charcoal) robes with gold embroidery,
 * a multi-spire crown, silver pauldrons and gauntlets, holding a long ceremonial sword point-down in both hands,
 * standing on a black-marble pedestal with a crown medallion. All geometry; no images.
 *
 * Parts (all animatable, none merged across parts): pedestal, legL, legR, torso, cape, head (mask, crown, veil),
 * armL, armR (each with Pauldron, Upper, Fore, Sleeve, Brace, Hand, Fist) and weapon (held by armRHand).
 * Same rig names as the Classic King, so every move, battle and idle animation drives it unchanged.
 */
export function buildPremiumKing(ctx: ModelContext): Group {
  const root = new Group()
  root.name = 'king'
  root.add(buildKingPedestal(ctx))
  root.add(buildKingLeg(ctx, 'legL'), buildKingLeg(ctx, 'legR'))
  root.add(buildKingTorso(ctx))
  root.add(buildKingCape(ctx))
  const head = buildKingHead(ctx)
  head.position.y = NECK_Y
  root.add(head)
  const left = buildKingArm(ctx, 'armL')
  const right = buildKingArm(ctx, 'armR')
  right.hand.add(buildKingSword(ctx))
  root.add(left.arm, right.arm)
  return root
}
