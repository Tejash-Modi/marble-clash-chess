import { BoxGeometry, Group, Matrix4, Mesh } from 'three'
import { BOARD_SQUARES, SQUARE_SIZE } from './BoardCoordinates'
import { createBeveledRingGeometry, FLOOR_Y, LAYOUT } from './BoardGeometry'
import type { BoardMaterials } from './BoardMaterials'
import { addScrollPair, buildLion, buildMedallion, buildPedestal, PartBatch, spireGeometry, xform } from './Ornaments'

/**
 * Everything ornamental on the royal board. All of it is built once, merged into
 * a few meshes per material (a handful of draw calls in total) and none of it
 * is ever raycast, so it can never be picked or block a click.
 *
 *  - gold grid between the squares and a gold inlay ring around them
 *  - gold cornice and base rings on the carved apron
 *  - filigree: scrollwork lying on the frame and relief scrollwork on the apron
 *  - four corner pillars with gold bands and turned spires
 *  - a crown medallion on the front (and back) fascia
 *  - two seated lions on pedestals at the front corners
 */
export class BoardDecorations {
  readonly group = new Group()
  /** Triangles in all merged ornament meshes. */
  triangles = 0
  /** Lion groups (front-left, front-right). */
  readonly lions: Group[] = []
  readonly medallions: Group[] = []
  readonly corners: Group

  private readonly materials: BoardMaterials

  constructor(materials: BoardMaterials) {
    this.materials = materials
    this.group.name = 'board-decorations'
    this.group.add(this.buildGridAndRings())
    this.group.add(this.buildFiligree())
    this.corners = this.buildCorners()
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

  /** Gold lines between squares, the inlay ring, and the gold cornice/base rings of the apron. */
  private buildGridAndRings(): Group {
    const m = this.materials
    const b = new PartBatch()
    const half = (BOARD_SQUARES * SQUARE_SIZE) / 2
    for (let i = 0; i <= BOARD_SQUARES; i++) {
      const c = -half + i * SQUARE_SIZE
      b.add(new BoxGeometry(0.028, 0.006, half * 2), m.goldDeep, xform(c, 0.003, 0))
      b.add(new BoxGeometry(half * 2, 0.006, 0.028), m.goldDeep, xform(0, 0.003, c))
    }
    b.add(createBeveledRingGeometry(LAYOUT.inlayInner, LAYOUT.inlayOuter, -0.05, LAYOUT.inlayTop, 0.01), m.goldBright)
    // Cornice overhang and base ring of the apron.
    b.add(createBeveledRingGeometry(LAYOUT.frameOuter - 0.02, LAYOUT.frameOuter + 0.07, LAYOUT.fasciaTop - 0.09, LAYOUT.fasciaTop + 0.0, 0.02), m.gold)
    b.add(createBeveledRingGeometry(LAYOUT.frameOuter - 0.02, LAYOUT.frameOuter + 0.05, LAYOUT.slabBottom, LAYOUT.slabBottom + 0.1, 0.02), m.goldDeep)
    // Plinth edge trim.
    b.add(createBeveledRingGeometry(LAYOUT.plinth1Half - 0.02, LAYOUT.plinth1Half + 0.03, LAYOUT.plinth1Bottom + 0.02, LAYOUT.slabBottom + 0.02, 0.01), m.bronze)
    return this.count(b.build('gold-grid', false, true))
  }

  /** Scroll relief along the four fascia faces and lying on the top of the frame. */
  private buildFiligree(): Group {
    const m = this.materials
    const b = new PartBatch()
    const yMid = (LAYOUT.fasciaTop + LAYOUT.slabBottom) / 2
    const panelH = LAYOUT.fasciaTop - LAYOUT.slabBottom - 0.2
    const panelW = LAYOUT.frameOuter * 2 - 1.0
    for (let side = 0; side < 4; side++) {
      const sideRot = xform(0, 0, 0, 0, (side * Math.PI) / 2)
      const place = (local: Matrix4): Matrix4 => new Matrix4().multiplyMatrices(sideRot, local)
      // Gold frame of the recessed fascia panel.
      const z = LAYOUT.frameOuter + 0.012
      b.add(new BoxGeometry(panelW, 0.03, 0.03), m.gold, place(xform(0, yMid + panelH / 2, z)))
      b.add(new BoxGeometry(panelW, 0.03, 0.03), m.gold, place(xform(0, yMid - panelH / 2, z)))
      for (const sx of [-1, 1]) b.add(new BoxGeometry(0.03, panelH, 0.03), m.gold, place(xform(sx * panelW / 2, yMid, z)))
      // Scroll pairs along the panel (the middle of the front/back panel is left for the medallion).
      for (let i = -3; i <= 3; i++) {
        const x = i * 1.15
        if ((side === 0 || side === 2) && Math.abs(x) < 1.0) continue
        addScrollPair(b, m.gold, place(xform(x, yMid, z + 0.005, 0, 0, 0, 1.15)), m.goldBright)
      }
      // Scrollwork lying on the outer frame band.
      const band = (LAYOUT.trimOuter + LAYOUT.frameOuter) / 2
      for (let i = -3; i <= 3; i++) {
        const x = i * 1.1
        const flat = xform(x, LAYOUT.outerBandTop + 0.006, band, -Math.PI / 2, 0, 0, 0.8)
        addScrollPair(b, m.goldDeep, place(flat), m.gold)
      }
    }
    // Studs on the inner band: one at the centre of every file and rank (they double as coordinate markers).
    const rail = (LAYOUT.inlayOuter + LAYOUT.innerBandOuter) / 2
    for (let n = 0; n < BOARD_SQUARES; n++) {
      const c = (n - (BOARD_SQUARES - 1) / 2) * SQUARE_SIZE
      for (const side of [-1, 1]) {
        for (const [x, z] of [
          [c, side * rail],
          [side * rail, c],
        ] as const) {
          b.add(new BoxGeometry(0.1, 0.05, 0.1), m.goldBright, xform(x, LAYOUT.innerBandTop + 0.01, z, 0, Math.PI / 4, 0))
        }
      }
    }
    return this.count(b.build('filigree'))
  }

  private buildCorners(): Group {
    const m = this.materials
    const b = new PartBatch()
    const h = LAYOUT.cornerHalf
    const body = LAYOUT.postTop - 0.12
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const x = sx * LAYOUT.cornerCenter
        const z = sz * LAYOUT.cornerCenter
        const bottom = FLOOR_Y
        b.add(new BoxGeometry(h * 2, body - bottom, h * 2), m.darkStone, xform(x, (body + bottom) / 2, z))
        for (const y of [bottom + 0.06, -0.55, -0.08, body - 0.04]) b.add(new BoxGeometry(h * 2 + 0.08, 0.06, h * 2 + 0.08), m.gold, xform(x, y, z))
        // vertical gold fillets on the four edges
        for (const ex of [-1, 1]) for (const ez of [-1, 1]) b.add(new BoxGeometry(0.05, body - bottom, 0.05), m.goldDeep, xform(x + ex * h, (body + bottom) / 2, z + ez * h))
        // face panels
        for (const [fx, fz, w, d] of [
          [0, h, h * 1.3, 0.02],
          [0, -h, h * 1.3, 0.02],
          [h, 0, 0.02, h * 1.3],
          [-h, 0, 0.02, h * 1.3],
        ] as const) {
          b.add(new BoxGeometry(w, 0.9, d), m.bronze, xform(x + fx, -0.1, z + fz))
        }
        b.add(new BoxGeometry(h * 2 + 0.2, 0.12, h * 2 + 0.2), m.goldBright, xform(x, LAYOUT.postTop - 0.06, z)) // cap
        b.add(new BoxGeometry(h * 1.5, 0.06, h * 1.5), m.bronze, xform(x, LAYOUT.postTop + 0.03, z))
        b.add(spireGeometry(), m.goldBright, xform(x, LAYOUT.postTop, z))
      }
    }
    return this.count(b.build('corner-pillars'))
  }

  private addCentrepieces(): void {
    for (const rotY of [0, Math.PI]) {
      const medallion = buildMedallion(this.materials)
      medallion.position.set(0, (LAYOUT.fasciaTop + LAYOUT.slabBottom) / 2, 0)
      medallion.position.z = LAYOUT.frameOuter + 0.035
      medallion.scale.setScalar(0.8)
      const holder = new Group()
      holder.name = 'medallion-holder'
      holder.rotation.y = rotY
      holder.add(medallion)
      this.group.add(holder)
      this.medallions.push(medallion)
      this.count(medallion)
    }
  }

  private addLions(): void {
    for (const sx of [-1, 1]) {
      const pedestal = buildPedestal(this.materials, LAYOUT.pedestalHalf, FLOOR_Y, LAYOUT.pedestalTop)
      pedestal.position.set(sx * LAYOUT.lionX, 0, LAYOUT.lionZ)
      const lion = buildLion(this.materials)
      lion.name = sx < 0 ? 'lion-left' : 'lion-right'
      lion.position.set(sx * LAYOUT.lionX, LAYOUT.pedestalTop, LAYOUT.lionZ)
      lion.rotation.y = -sx * 0.28 // outward-facing, turned slightly towards the board
      this.group.add(pedestal, lion)
      this.lions.push(lion)
      this.count(pedestal)
      this.count(lion)
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose()
    })
  }
}
