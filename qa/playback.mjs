// Live playback QA for capture battles.
//   node qa/playback.mjs                 analyse every attacker in full + reduced mode (no images)
//   node qa/playback.mjs --strips        also write filmstrips to qa/screenshots/playback-*.png
//   node qa/playback.mjs --only=rook     one attacker
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import { analyze, recordPlayback } from './playback-lib.mjs'

export const SETUPS = {
  pawn: { fen: '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', move: ['e4', 'd5'] },
  knight: { fen: '4k3/8/8/3p4/8/4N3/8/4K3 w - - 0 1', move: ['e3', 'd5'] },
  bishop: { fen: '4k3/8/8/3n4/8/1B6/8/4K3 w - - 0 1', move: ['b3', 'd5'] },
  rook: { fen: '4k3/8/8/3b4/8/8/8/3RK3 w - - 0 1', move: ['d1', 'd5'] },
  queen: { fen: '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1', move: ['d1', 'd5'] },
  king: { fen: '8/8/8/3q4/4K3/8/8/7k w - - 0 1', move: ['e4', 'd5'] },
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const strips = process.argv.includes('--strips')
  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7)
  const server = await createServer({ server: { port: 5188, strictPort: true }, logLevel: 'error' })
  await server.listen()
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: 'new', args: ['--ignore-gpu-blocklist'], defaultViewport: { width: 1500, height: 900 },
  })
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log('[pageerror]', e.message))
  await page.goto('http://localhost:5188/#/play')
  await new Promise((r) => setTimeout(r, 2500))
  const frameRoot = path.join(here, 'frames-tmp')
  const report = {}
  for (const mode of ['full', 'reduced']) {
    for (const [type, setup] of Object.entries(SETUPS)) {
      if (only && only !== type) continue
      const frameDir = path.join(frameRoot, `${type}-${mode}`)
      if (strips) fs.mkdirSync(frameDir, { recursive: true })
      const rec = await recordPlayback(page, { ...setup, mode, shotEvery: strips ? (mode === 'full' ? 4 : 2) : 0, frameDir })
      const a = analyze(rec)
      report[`${type}-${mode}`] = a
      if (process.argv.includes('--verbose')) for (const k of ['attacker','defender']) for (const sp of a.spikes[k]) console.log('   spike', k, rec.samples[sp.index].t.toFixed(2), rec.samples[sp.index].phase, sp.step.toFixed(2))
      console.log(`${mode.padEnd(7)} ${type.padEnd(7)} ${a.duration.toFixed(2)}s impact@${a.impactAt?.toFixed(2)} (${((a.impactFraction ?? 0) * 100).toFixed(0)}%) cam[step ${a.camera.maxStep.toFixed(2)}m rot ${a.camera.maxRotStep.toFixed(2)} minY ${a.camera.minHeight.toFixed(2)} close ${a.camera.closest.toFixed(2)} pillar ${a.pillars.closest.toFixed(1)}/${a.pillars.blockedSamples}] atk[move ${a.attackerStep.move.toFixed(2)} rot ${a.attackerStep.rot.toFixed(2)}] def[move ${a.defenderStep.move.toFixed(2)} rot ${a.defenderStep.rot.toFixed(2)} pre ${a.defenderBeforeImpact.toFixed(3)} react ${a.defenderReactionDisplacement.toFixed(2)}] gap ${a.minAttackerDefender.toFixed(2)} bystander ${a.minAttackerBystander.toFixed(2)} silh[${a.silhouette.minScreenHeight.toFixed(2)}-${a.silhouette.maxScreenHeight.toFixed(2)} crop ${a.silhouette.croppedSamples}] hidden@${a.defenderHiddenAt?.toFixed(2)} spikes[cam ${a.spikes.camera.length}/${a.spikes.cameraRotation.length} atk ${a.spikes.attacker.length} def ${a.spikes.defender.length}]`)
      if (strips && rec.frames.length) {
        const sp = await browser.newPage()
        await sp.setViewport({ width: 1900, height: 1000 })
        await sp.goto('http://localhost:5188/qa/playback-strip.html')
        const cols = mode === 'full' ? 6 : 5
        await sp.evaluate((t, f, c) => window.renderStrip(t, f, c), `${type} capture - ${mode} - ${rec.duration.toFixed(2)}s, a frame every ${mode === 'full' ? 4 : 2} steps of 1/30 s`, rec.frames.map((f) => ({ ...f, file: '/' + path.relative(path.resolve(here, '..'), f.file).split(path.sep).join('/') })), cols)
        await sp.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0))
        await sp.screenshot({ path: path.join(here, 'screenshots', `playback-${type}-${mode}.png`), fullPage: true })
        await sp.close()
      }
    }
  }
  fs.writeFileSync(path.join(here, 'playback-report.json'), JSON.stringify(report, null, 2))
  if (strips && !process.argv.includes('--keep')) fs.rmSync(frameRoot, { recursive: true, force: true })
  await browser.close()
  await server.close()
}
