import { rep } from './_patch.mjs'
rep('qa/run.mjs', [
  ["{\n  const { runSiteBrowserTests } = await import('./task11-browser.mjs')", "{\n  const { runClassicBrowserTests } = await import('./task12-browser.mjs')\n  await runClassicBrowserTests({ launch, openPage, BASE, check, info, sleep, setSection: (n) => (section = n) })\n}\n\n{\n  const { runSiteBrowserTests } = await import('./task11-browser.mjs')"],
])
