// Runs only the Node-level suites (no browser): node qa/node-tests.mjs
import { createServer } from 'vite'
const server = await createServer({ server: { port: 5186, strictPort: true }, logLevel: 'error' })
await server.listen()
let section = ''
let pass = 0
const failed = []
const check = (name, ok, detail = '') => {
  if (ok) pass++
  else failed.push(`[${section}] ${name} -> ${detail}`)
  if (!ok || process.argv.includes('--verbose')) console.log(`${ok ? 'PASS' : 'FAIL'} [${section}] ${name}${detail ? ' -> ' + detail : ''}`)
}
const info = () => {}
const set = (s) => (section = s)
for (const file of ['chess-rules.mjs', 'animation-tests.mjs', 'task8-tests.mjs', 'task9-tests.mjs', 'task10-tests.mjs', 'task11-tests.mjs', 'task12-tests.mjs', 'premium-board-tests.mjs', 'premium-king-tests.mjs']) {
  const mod = await import('./' + file).catch((e) => (file.startsWith('task') ? Promise.reject(e) : Promise.reject(e)))
  if (!mod) continue
  const fn = Object.values(mod).find((v) => typeof v === 'function')
  await fn(server, check, info, set)
}
console.log(`${pass} passed, ${failed.length} failed`)
await server.close()
process.exit(failed.length ? 1 : 0)
