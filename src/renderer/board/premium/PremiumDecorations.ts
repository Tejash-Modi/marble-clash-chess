import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { BOARD_SQUARES, SQUARE_SIZE } from '../BoardCoordinates'
import { createBeveledRingGeometry, FLOOR_Y, LAYOUT } from '../BoardGeometry'
import { xform } from '../Ornaments'
import { buildCrownMedallion } from './PremiumCrown'
import { addRosette, addVineStrip, VINE_FINE, VINE_LIGHT } from './PremiumFiligree'
import type { VineStyle } from './PremiumFiligree'
import { buildPremiumLion } from './PremiumLion'
import { OrnamentBatch } from './OrnamentBatch'
import type { PremiumBoardMaterials } from './PremiumBoardMaterials'
import { buildCornerPosts, buildLionPedestal } from './PremiumPillars'

/**
 * A ring whose top surface slopes from `yInner` at `innerHalf` to `yOuter` at
 * `outerHalf` (four flat trapezoids): the decorative bevel around the playing area.
 */
export function slopedRingGeometry(innerHalf: number, outerHalf: number, yInner: number, yOuter: number): BufferGeometry {
  const pos: number[] = []
  const up = new Vector3(0, 1, 0)
  const tri = (a: Vector3, b: Vector3, c: Vector3): void => {
    const n = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a))
    const [p, q] = n.dot(up) < 0 ? [c, b] : [b, c]
    pos.push(a.x, a.y, a.z, p.x, p.y, p.z, q.x, q.y, q.z)
  }
  for (let k = 0; k < 4; k++) {
    const rot = new Matrix4().makeRotationY((k * Math.PI) / 2)
    const pt = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).applyMatrix4(rot)
    const a = pt(-innerHalf, yInner, innerHalf)
    const b = pt(innerHalf, yInner, innerHalf)
    const c = pt(outerHalf, yOuter, outerHalf)
    const d = pt(-outerHalf, yOuter, outerHalf)
    tri(a, b, c)
    tri(a, c, d)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

/** Vine on the raised inner and outer frame bands. */
const BAND_VINE: VineStyle = { amplitude: 0.04, period: 0.5, stem: 0.0105, curl: 0.032, leaf: 0.06, detail: VINE_LIGHT, curlEvery: 2 }
/** Vine filling the carved fascia, either side of the crown. */
const FASCIA_VINE: VineStyle = { amplitude: 0.05, period: 0.6, stem: 0.021, curl: 0.075, leaf: 0.14, detail: VINE_FINE }

/** Half length of the straight vine runs on the top bands (the corner posts own the corners). */
const BAND_RUN = LAYOUT.cornerCenter - LAYOUT.cornerHalf - 0.1
/** Half width of the fascia panel between the posts. */
const PANEL_HALF = LAYOUT.cornerCenter - LAYOUT.cornerHalf - 0.25

const FASCIA_MID = (LAYOUT.fasciaTop + LAYOUT.slabBottom) / 2

/**
 * Everything ornamental on the Premium board, built once and merged into a few
 * meshes per material:
 *
 *  - gold grid between the squares, an inlay ring, a sloped inner bevel, cornice
 *    with dentils, base mouldings
 *  - filigree: running gold vines on the raised inner band, the outer band and
 *    the carved fascia of all four sides, framed fascia panels, jewels
 *  - four corner posts with panels, capitals and jewelled finials
 *  - a crown medallion on the front and back fascia (the front one is the focal
 *    point) and jewelled roundels on the two sides
 *  - four guardian lions on carved pedestals, one at every corner
 *
 * None of it is ever raycast, so it can never be picked or block a click.
 */
export class PremiumDecorations {
  readonly group = new Group()
  /** Triangles in all merged ornament meshes. */
  triangles = 0
  /** Guardian lions: front-left, front-right, rear-left, rear-right. */
  readonly lions: Group[] = []
  readonly pedestals: Group[] = []
  /** Crown medallions (front then back). */
  readonly medallions: Group[] = []
  /** Side roundels (left, right). */
  readonly roundels: Group[] = []
  readonly corners: Group
  readonly filigree: Group

  private readonly m: PremiumBoardMaterials

  constructor(materials: PremiumBoardMaterials) {
    this.m = materials
    this.group.name = 'premium-decorations'
    this.group.add(this.count(this.buildGridAndMouldings()))
    this.filigree = this.count(this.buildFiligree())
    this.group.add(this.filigree)
    this.corners = this.count(buildCornerPosts(materials))
    this.group.add(this.corners)
    this.addCentrepieces()
    this.addLions()
  }

  private count(group: Group): Group {
    group.traverse((o) => {
      if (o instanceof Mesh) this.triangles += o.geometry.attributes['position']!.count / 3
    })
    return group
  }

  private buildGridAndMouldings(): Group {
    const m = this.m
    const b = new OrnamentBatch()
    const half = (BOARD_SQUARES * SQUARE_SIZE) / 2
    // Gold lines between the squares.
    for (let i = 0; i <= BOARD_SQUARES; i++) {
      const c = -half + i * SQUARE_SIZE
      b.add(new BoxGeometry(0.024, 0.006, half * 2), m.gold, xform(c, 0.003, 0))
      b.add(new BoxGeometry(half * 2, 0.006, 0.024), m.gold, xform(0, 0.003, c))
    }
    // Inner gold border and its decorative bevel, rising to the raised band.
    b.add(createBeveledRingGeometry(LAYOUT.inlayInner, LAYOUT.inlayOuter, -0.05, LAYOUT.inlayTop + 0.01, 0.01), m.goldBright)
    b.add(slopedRingGeometry(LAYOUT.inlayOuter, LAYOUT.inlayOuter + 0.12, LAYOUT.inlayTop + 0.01, LAYOUT.innerBandTop), m.goldAged)
    // Beaded fillet on the raised band's inner edge and a fillet on its outer edge.
    b.add(createBeveledRingGeometry(LAYOUT.innerBandOuter - 0.05, LAYOUT.innerBandOuter, LAYOUT.fasciaTop, LAYOUT.innerBandTop + 0.035, 0.01), m.gold)
    // Gold trim ring: a second, raised highlight line on top of the trim.
    b.add(createBeveledRingGeometry(LAYOUT.trimOuter - 0.065, LAYOUT.trimOuter - 0.035, LAYOUT.trimTop - 0.01, LAYOUT.trimTop + 0.025, 0.008), m.goldBright)
    // Cornice, dentils and base mouldings of the apron.
    b.add(createBeveledRingGeometry(LAYOUT.frameOuter - 0.02, LAYOUT.frameOuter + 0.07, LAYOUT.fasciaTop - 0.09, LAYOUT.fasciaTop, 0.02), m.gold)
    b.add(createBeveledRingGeometry(LAYOUT.frameOuter - 0.02, LAYOUT.frameOuter + 0.04, LAYOUT.fasciaTop - 0.115, LAYOUT.fasciaTop - 0.09, 0.008), m.goldDeep)
    b.add(createBeveledRingGeometry(LAYOUT.frameOuter - 0.02, LAYOUT.frameOuter + 0.06, LAYOUT.slabBottom, LAYOUT.slabBottom + 0.07, 0.02), m.goldAged)
    b.add(createBeveledRingGeometry(LAYOUT.frameOuter - 0.02, LAYOUT.frameOuter + 0.03, LAYOUT.slabBottom + 0.07, LAYOUT.slabBottom + 0.1, 0.008), m.goldBright)
    for (let side = 0; side < 4; side++) {
      const rot = xform(0, 0, 0, 0, (side * Math.PI) / 2)
      for (let x = -PANEL_HALF; x <= PANEL_HALF + 0.001; x += 0.16) {
        b.add(new BoxGeometry(0.07, 0.04, 0.028), m.goldDeep, new Matrix4().multiplyMatrices(rot, xform(x, LAYOUT.fasciaTop - 0.045, LAYOUT.frameOuter + 0.075)))
      }
    }
    // Plinth edge trim.
    b.add(createBeveledRingGeometry(LAYOUT.plinth1Half - 0.02, LAYOUT.plinth1Half + 0.03, LAYOUT.plinth1Bottom + 0.02, LAYOUT.slabBottom + 0.02, 0.01), m.goldAged)
    b.add(createBeveledRingGeometry(LAYOUT.plinth2Half - 0.02, LAYOUT.plinth2Half + 0.02, FLOOR_Y, FLOOR_Y + 0.07, 0.008), m.goldDeep)
    return b.build('premium-grid-and-mouldings', false, true)
  }

  private buildFiligree(): Group {
    const m = this.m
    const b = new OrnamentBatch()
    const sideRot = (side: number): Matrix4 => xform(0, 0, 0, 0, (side * Math.PI) / 2)
    const withSide = (side: number, local: Matrix4): Matrix4 => new Matrix4().multiplyMatrices(sideRot(side), local)

    for (let side = 0; side < 4; side++) {
      // --- Raised inner band and outer band: a running vine lying flat on each ---------
      const flat = (radius: number, y: number): Matrix4 => withSide(side, xform(0, y, radius, -Math.PI / 2))
      addVineStrip(b, m.gold, BAND_VINE, -BAND_RUN, BAND_RUN, flat((LAYOUT.inlayOuter + 0.12 + LAYOUT.innerBandOuter) / 2, LAYOUT.innerBandTop + 0.003), m.goldAged, m.goldBright)
      addVineStrip(b, m.goldDeep, BAND_VINE, -BAND_RUN, BAND_RUN, flat((LAYOUT.trimOuter + LAYOUT.frameOuter) / 2, LAYOUT.outerBandTop + 0.004), m.goldAged, m.gold)

      // --- Carved fascia: a framed panel with a symmetric vine either side of the centrepiece ---
      const z = LAYOUT.frameOuter + 0.012
      const panelH = LAYOUT.fasciaTop - LAYOUT.slabBottom - 0.24
      const place = (local: Matrix4): Matrix4 => withSide(side, local)
      b.add(new BoxGeometry(PANEL_HALF * 2, 0.03, 0.03), m.gold, place(xform(0, FASCIA_MID + panelH / 2, z)))
      b.add(new BoxGeometry(PANEL_HALF * 2, 0.03, 0.03), m.gold, place(xform(0, FASCIA_MID - panelH / 2, z)))
      b.add(new BoxGeometry(PANEL_HALF * 2, 0.012, 0.022), m.goldBright, place(xform(0, FASCIA_MID + panelH / 2 - 0.035, z)))
      b.add(new BoxGeometry(PANEL_HALF * 2, 0.012, 0.022), m.goldBright, place(xform(0, FASCIA_MID - panelH / 2 + 0.035, z)))
      for (const e of [-1, 1]) {
        b.add(new BoxGeometry(0.03, panelH, 0.03), m.gold, place(xform(e * PANEL_HALF, FASCIA_MID, z)))
        addRosette(b, m.goldAged, m.goldBright, m.ruby, place(xform(e * (PANEL_HALF - 0.12), FASCIA_MID, z + 0.006)), 0.075)
      }
      const start = side % 2 === 0 ? 1.28 : 0.55
      for (const e of [-1, 1]) {
        // Two interleaved heavy vines (one flipped and half a wave out of phase) fill the panel like the reference's dense scrollwork.
        addVineStrip(b, m.gold, FASCIA_VINE, start, PANEL_HALF - 0.32, place(xform(0, FASCIA_MID + 0.045, z + 0.006, 0, 0, 0, e, 1, 1)), m.goldAged, m.goldBright)
        addVineStrip(b, m.goldAged, FASCIA_VINE, start + FASCIA_VINE.period * 0.5, PANEL_HALF - 0.32, place(xform(0, FASCIA_MID - 0.045, z + 0.004, 0, 0, 0, e, -1, 1)), m.gold, m.goldBright)
      }
      // A thin secondary vine underneath, in darker gold, for depth.
      for (const e of [-1, 1]) {
        addVineStrip(b, m.goldDeep, { ...FASCIA_VINE, amplitude: 0.03, period: 0.43, curl: 0.026, leaf: 0.05, stem: 0.008, detail: VINE_LIGHT }, start + 0.2, PANEL_HALF - 0.45, place(xform(0, FASCIA_MID - 0.005, z + 0.002, 0, 0, 0, e, 1, 1)), m.goldDeep, m.gold)
      }
    }
    // Four ruby cabochons on the gold trim ring, one at the middle of every side.
    for (let side = 0; side < 4; side++) {
      b.add(new SphereGeometry(0.05, 10, 8), m.ruby, withSide(side, xform(0, LAYOUT.trimTop + 0.02, (LAYOUT.innerBandOuter + LAYOUT.trimOuter) / 2, 0, 0, 0, 1.2, 0.7, 1.2)))
    }
    // Pearls on the trim ring at every file/rank boundary, like jewelled studs.
    for (let n = 0; n <= BOARD_SQUARES; n++) {
      const c = (n - BOARD_SQUARES / 2) * SQUARE_SIZE
      for (const side of [-1, 1]) {
        for (const [x, zz] of [
          [c, side * ((LAYOUT.innerBandOuter + LAYOUT.trimOuter) / 2)],
          [side * ((LAYOUT.innerBandOuter + LAYOUT.trimOuter) / 2), c],
        ] as const) {
          if (Math.abs(x) < 0.01 || Math.abs(zz) < 0.01) continue
          b.add(new SphereGeometry(0.022, 8, 6), m.pearl, xform(x, LAYOUT.trimTop + 0.012, zz))
        }
      }
    }
    return b.build('premium-filigree', false, true)
  }

  private addCentrepieces(): void {
    const m = this.m
    const y = FASCIA_MID
    for (const rotY of [0, Math.PI]) {
      const medallion = buildCrownMedallion(m)
      medallion.scale.setScalar(1.12)
      medallion.position.set(0, 0, LAYOUT.frameOuter + 0.075)
      const holder = new Group()
      holder.name = 'premium-medallion-holder'
      holder.rotation.y = rotY
      holder.position.y = y
      holder.add(medallion)
      this.group.add(holder)
      this.medallions.push(medallion)
      this.count(medallion)
    }
    // Side roundels: a jewelled ring around a gold rosette.
    for (const rotY of [Math.PI / 2, -Math.PI / 2]) {
      const b = new OrnamentBatch()
      b.add(new TorusGeometry(0.25, 0.025, 8, 40), m.goldBright)
      b.add(new TorusGeometry(0.19, 0.014, 6, 36), m.goldDeep)
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2
        b.add(new SphereGeometry(0.016, 6, 5), m.gold, xform(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0.022))
      }
      addRosette(b, m.gold, m.goldBright, m.ruby, xform(0, 0, 0.02), 0.19)
      const roundel = b.build('premium-roundel', false, true)
      roundel.position.set(0, 0, LAYOUT.frameOuter + 0.05)
      const holder = new Group()
      holder.name = 'premium-roundel-holder'
      holder.rotation.y = rotY
      holder.position.y = y
      holder.add(roundel)
      this.group.add(holder)
      this.roundels.push(roundel)
      this.count(roundel)
    }
  }

  private addLions(): void {
    const m = this.m
    let n = 0
    for (const sz of [1, -1]) {
      for (const sx of [-1, 1]) {
        const pedestal = buildLionPedestal(m, LAYOUT.pedestalHalf, FLOOR_Y, LAYOUT.pedestalTop)
        pedestal.position.set(sx * LAYOUT.lionX, 0, sz * LAYOUT.lionZ)
        const lion = buildPremiumLion(m, 7 + n * 13)
        lion.name = `premium-lion-${sz > 0 ? 'front' : 'rear'}-${sx < 0 ? 'left' : 'right'}`
        lion.position.set(sx * LAYOUT.lionX, LAYOUT.pedestalTop, sz * LAYOUT.lionZ)
        // Each lion faces away from the board's centre line... then turns its head slightly in towards it.
        lion.rotation.y = sz > 0 ? -sx * 0.4 : Math.PI + sx * 0.4
        this.group.add(pedestal, lion)
        this.lions.push(lion)
        this.pedestals.push(pedestal)
        this.count(pedestal)
        this.count(lion)
        n++
      }
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose()
    })
  }
}
