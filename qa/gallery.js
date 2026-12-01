// Dev-only inspection page: draws the six characters in both factions with
// ordinary shading so silhouettes and proportions can be checked.
// Query: ?flip=1 turns everyone round (shows White's fronts); ?only=knight;
// ?el=38 camera elevation (deg); ?dist=12; ?w=1600&h=800
import { Vector3, AmbientLight, Color, DirectionalLight, GridHelper, HemisphereLight, PerspectiveCamera, PlaneGeometry, Mesh, MeshStandardMaterial, Scene, WebGLRenderer } from 'three'
import { PieceFactory } from '/src/renderer/pieces/PieceFactory.ts'
import { PIECE_TYPES, SIDES } from '/src/renderer/pieces/PieceTypes.ts'

const q = new URLSearchParams(location.search)
const W = +(q.get('w') ?? 1600)
const H = +(q.get('h') ?? 800)
const only = q.get('only')
const flip = q.get('flip') === '1'
const el = (+(q.get('el') ?? 30) * Math.PI) / 180
const types = only ? PIECE_TYPES.filter((t) => t === only) : PIECE_TYPES

const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(W, H)
renderer.shadowMap.enabled = true
document.body.appendChild(renderer.domElement)
const scene = new Scene()
scene.background = new Color(0x2a2f3a)
scene.add(new HemisphereLight(0xbfd0ff, 0x4a3a2a, 1.6))
const sun = new DirectionalLight(0xfff0d8, 3.2)
sun.position.set(-5, 9, 7)
sun.castShadow = true
sun.shadow.camera.left = -9
sun.shadow.camera.right = 9
sun.shadow.camera.top = 6
sun.shadow.camera.bottom = -6
scene.add(sun, new AmbientLight(0xffffff, 0.3))
const floor = new Mesh(new PlaneGeometry(40, 40), new MeshStandardMaterial({ color: 0x555a68, roughness: 1 }))
floor.rotation.x = -Math.PI / 2
floor.receiveShadow = true
scene.add(floor, new GridHelper(40, 40, 0x777777, 0x444444))

const factory = new PieceFactory()
const spacing = 1.5
const report = []
const sideFilter = q.get('side')
;(sideFilter ? SIDES.filter((s) => s === sideFilter) : SIDES).forEach((side, row) => {
  types.forEach((type, i) => {
    const piece = factory.create(type, side)
    {
      const offenders = []
      const v = new Vector3()
      piece.updateMatrixWorld(true)
      piece.traverse((o) => {
        if (!o.isMesh) return
        const pos = o.geometry.getAttribute('position')
        let r2 = 0
        for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); r2 = Math.max(r2, v.x * v.x + v.z * v.z) }
        offenders.push([o.name, +Math.sqrt(r2).toFixed(3)])
      })
      offenders.sort((a, b) => b[1] - a[1])
      window.__offenders ??= {}
      window.__offenders[side + '-' + type] = offenders.slice(0, 6)
    }
    piece.position.set((i - (types.length - 1) / 2) * spacing, 0, row === 0 ? 1.0 : -1.0)
    piece.rotation.y = (side === 'white' ? 0 : Math.PI) + (flip ? Math.PI : 0) + (+(q.get('yaw') ?? 0) * Math.PI) / 180
    scene.add(piece)
    report.push({ side, type, ...piece.stats, bounds: undefined })
  })
})
window.__report = report

const camera = new PerspectiveCamera(+(q.get('fov') ?? 28), W / H, 0.1, 100)
const dist = +(q.get('dist') ?? 13)
camera.position.set(0, Math.sin(el) * dist, Math.cos(el) * dist)
camera.lookAt(0, 0.9, 0)
renderer.render(scene, camera)
window.__done = true
