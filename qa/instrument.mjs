/**
 * Injected into every page before any app code runs (evaluateOnNewDocument).
 * Wraps WebGL2 and rAF so tests can count live GPU objects, uploads, program
 * links and animation-frame callbacks, and can simulate hardware limits.
 *
 * `opts`: { noWebgl2, blockExt: string[], breakShaderContaining: string }
 */
export function instrument(opts) {
  // QA default: battles play the STANDARD choreography (the older suites measure it); suites that test the
  // variant system set the director's variantMode to 'auto' themselves.
  window.__ASCII_CHESS_BATTLE_MODE__ = opts.battleMode ?? 'standard'
  Error.stackTraceLimit = 100 // V8 default (10) truncates deep three.js render stacks
  const proto = WebGL2RenderingContext.prototype
  const kinds = ['texture', 'buffer', 'framebuffer', 'renderbuffer', 'program', 'shader', 'query', 'vertexArray', 'sampler']
  const live = Object.fromEntries(kinds.map((k) => [k, new Set()]))
  const stacks = new Map()
  const calls = { texUpload: 0, linkProgram: 0, compileShader: 0, createProgram: 0, rafTotal: 0 }

  for (const kind of kinds) {
    const cap = kind[0].toUpperCase() + kind.slice(1)
    const create = proto['create' + cap]
    const del = proto['delete' + cap]
    proto['create' + cap] = function (...args) {
      const obj = create.apply(this, args)
      if (obj) {
        live[kind].add(obj)
        if (opts.trackStacks) {
          const frames = new Error().stack.split('\n').slice(2, 80)
          stacks.set(obj, frames.map((l) => l.trim().replace(/http:\/\/localhost:\d+/, '')).join(' <- '))
        }
      }
      return obj
    }
    proto['delete' + cap] = function (obj) {
      live[kind].delete(obj)
      return del.call(this, obj)
    }
  }
  for (const name of ['texImage2D', 'texSubImage2D', 'texStorage2D', 'texImage3D']) {
    const orig = proto[name]
    proto[name] = function (...args) {
      calls.texUpload++
      return orig.apply(this, args)
    }
  }
  for (const name of ['linkProgram', 'compileShader', 'createProgram']) {
    const orig = proto[name]
    proto[name] = function (...args) {
      calls[name]++
      return orig.apply(this, args)
    }
  }

  const blocked = new Set(opts.blockExt ?? [])
  const getExt = proto.getExtension
  proto.getExtension = function (name) {
    if (blocked.has(name)) return null
    return getExt.call(this, name)
  }
  if (opts.breakShaderContaining) {
    const shaderSource = proto.shaderSource
    proto.shaderSource = function (shader, src) {
      if (src.includes(opts.breakShaderContaining)) src = src.replace('void main', 'void mainBROKEN')
      return shaderSource.call(this, shader, src)
    }
  }
  if (opts.noWebgl2) {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (type === 'webgl2') return null
      return getContext.call(this, type, ...rest)
    }
  }

  const outstanding = new Set()
  const raf = window.requestAnimationFrame.bind(window)
  const caf = window.cancelAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) => {
    calls.rafTotal++
    const id = raf((t) => {
      outstanding.delete(id)
      cb(t)
    })
    outstanding.add(id)
    return id
  }
  window.cancelAnimationFrame = (id) => {
    outstanding.delete(id)
    caf(id)
  }

  window.__qa = {
    live: () => Object.fromEntries(kinds.map((k) => [k, live[k].size])),
    liveTotal: () => kinds.reduce((n, k) => n + live[k].size, 0),
    calls,
    rafOutstanding: () => outstanding.size,
    leaks: (kind) => [...live[kind]].map((o) => stacks.get(o)),
  }
}
