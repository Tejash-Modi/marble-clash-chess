// Tiny dev helper for scripted multi-line edits (line-ending safe). Not part of the QA suite.
import fs from 'node:fs'

/** Replaces every `[from, to]` pair in file `p`; throws if a `from` is missing. Normalises CRLF to LF. */
export function rep(p, pairs) {
  let s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
  for (const [a, b] of pairs) {
    if (!s.includes(a)) throw new Error(`${p}: not found: ${a.slice(0, 90)}`)
    s = s.split(a).join(b)
  }
  fs.writeFileSync(p, s)
}
