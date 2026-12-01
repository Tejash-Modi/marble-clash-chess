import { Euler, Matrix4, Quaternion, Vector3 } from 'three'

const Q = new Quaternion()
const V = new Vector3()
const S = new Vector3()

/** Matrix from a position, Euler rotations (x, y, z radians, applied in YXZ order) and a scale. */
export function xform(px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): Matrix4 {
  Q.setFromEuler(new Euler(rx, ry, rz, 'YXZ'))
  return new Matrix4().compose(V.set(px, py, pz), Q, S.set(sx, sy, sz))
}
