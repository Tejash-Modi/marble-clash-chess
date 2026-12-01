import puppeteer from 'puppeteer-core'
import { createServer } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const server = await createServer({ server: { port: 5190, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', defaultViewport: { width: 1900, height: 1000 } })
const page = await browser.newPage()
await page.goto('http://localhost:5190/qa/filmstrip.html')
await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0))
await page.screenshot({ path: path.join(here, 'screenshots', 'battle-contact-sheet.png'), fullPage: true })
await browser.close()
await server.close()
