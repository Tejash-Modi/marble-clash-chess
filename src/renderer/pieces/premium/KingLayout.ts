/**
 * Vertical and horizontal layout of the Premium King, in model space (origin at the centre of the pedestal base on
 * the ground plane; +Y up; the King faces -Z). Every other module takes its numbers from here.
 */
export const PED_H = 0.13
export const PED_RADIUS = 0.44
/** Hip joint height: legs and torso pivot here. */
export const HIP_Y = PED_H + 0.72
/** The upper body is raised by this much relative to the hips so the King stands tallest of the set. */
export const LIFT = 0.07
export const SHOULDER_Y = PED_H + 1.2 + LIFT
/** Neck: the head group pivots here. */
export const NECK_Y = PED_H + 1.29 + LIFT
export const SHOULDER_X = 0.235
/** Sword grip: world position of the right fist (the sword's origin) and the left fist above it. */
export const GRIP_Z = -0.28
export const GRIP_R_Y = PED_H + 0.97 + LIFT
export const GRIP_L_Y = PED_H + 1.05 + LIFT
export const ARM_UPPER = 0.22
export const ARM_FORE = 0.25
/** The sword leans forward by this angle so its blade clears the front of the robes. */
export const SWORD_TILT = 0.2
/** Upper-arm and elbow rest rotations (Euler XYZ) that bring both fists to the grip, solved offline. */
export const ARM_REST = {
  armR: { upper: [0.872, 0.902, -0.374], fore: [0.834, 0.474, 0] },
  armL: { upper: [0.772, -0.902, 0.262], fore: [1.235, -0.276, 0] },
} as const
