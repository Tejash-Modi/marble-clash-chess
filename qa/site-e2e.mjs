// Runs only the Task 010 browser suite (website, lobby, both modes, lifecycle, screenshots): node qa/site-e2e.mjs
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { instrument } from './instrument.mjs'
import { runSiteBrowserTests } from './task11-browser.mjs'

const PORT = 5198
const BASE = `http://localhost:${PORT}`
const shots = path.join(path.dirname(fileURLToPath(import.meta.url)), 'screenshots')
fs.mkdirSync(shots, { recursive: true })
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' })
await server.listen()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let section = ''
let pass = 0
const failed = []
const check = (name, ok, detail = '') => {
  if (ok) pass++
  else failed.push(name)
  console.log(`${ok ? 'PASS' : 'FAIL'} [${section}] ${name}${!ok && detail ? ' -> ' + detail : ''}`)
}
const info = (name, d) => console.log(`INFO ${name}: ${JSON.stringify(d)}`)
const launch = () =>
  puppeteer.launch({
    executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: 'new',
    args: ['--ignore-gpu-blocklist', '--enable-webgl'],
    defaultViewport: { width: 1440, height: 900 },
  })
const openPage = async (browser, url, opts = {}) => {
  const page = await browser.newPage()
  const problems = []
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text().slice(0, 240)}`) })
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message))
  await page.evaluateOnNewDocument(instrument, opts)
  await page.goto(url, { waitUntil: 'load' })
  return { page, problems }
}
await runSiteBrowserTests({ launch, openPage, BASE, check, info, sleep, setSection: (n) => (section = n), shots })
console.log(`\n${pass} passed, ${failed.length} failed`)
for (const f of failed) console.log('  FAILED:', f)
await server.close()
process.exit(failed.length ? 1 : 0)
