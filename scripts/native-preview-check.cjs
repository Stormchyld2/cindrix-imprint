// Drives the REAL Tauri app through WebView2's remote-debugging port (CI on Windows). Requires playwright-core and the app
// started with WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222. Exit code 1 if the preview does not work.
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); } const { chromium } = pw; const fs = require('fs');
const out = []; const log = (m) => { out.push(m); console.log(m); };
(async () => {
  let ok = true; const check = (name, pass, extra = '') => { log(`${pass ? 'PASS' : 'FAIL'} ${name} ${extra}`); ok = ok && pass; };
  let browser; for (let i = 0; i < 40 && !browser; i++) { try { browser = await chromium.connectOverCDP('http://127.0.0.1:9222'); } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  if (!browser) { log('FAIL could not attach to WebView2 on port 9222'); fs.writeFileSync(process.argv[2] || 'native-check.txt', out.join('\n')); process.exit(1); }
  const page = browser.contexts()[0].pages()[0];
  const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  log('app url: ' + page.url() + ' | user agent: ' + await page.evaluate(() => navigator.userAgent));
  await page.getByRole('button', { name: /Workspace/ }).first().click();
  const info = async () => (await page.textContent('.page-info').catch(() => '')) ?? '';
  const frame = () => page.frames().find((f) => f.url().includes('preview-frame') && f !== page.mainFrame());
  const pagesIn = async () => { const f = frame(); return f ? await f.evaluate(() => ({ pages: document.querySelectorAll('.pagedjs_page').length, text: document.body.innerText.length })).catch(() => ({ pages: 0, text: 0 })) : { pages: 0, text: 0 }; };
  await page.waitForFunction(() => /pages? ·|could not be rendered/.test(document.body.innerText), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1500);
  let s = await pagesIn(); const banner = (await page.locator('.banner.error').allTextContents()).join(' ');
  check('pages appear automatically when the workspace opens', s.pages > 0 && s.text > 100, `pages=${s.pages} chars=${s.text} info="${await info()}" error="${banner}"`);
  check('no insertRule or CSP error', !/insertRule|Content Security Policy/.test(banner + errors.join(' ')), errors.slice(0, 3).join(' | '));
  await page.locator('.editor-slot:not([hidden]) .cm-content').click(); await page.keyboard.press('Control+End'); await page.keyboard.type('\n\nNATIVEPREVIEWCHECK typed without saving.\n');
  await page.waitForTimeout(4000);
  const typed = await frame().evaluate(() => document.body.innerText.includes('NATIVEPREVIEWCHECK')).catch(() => false);
  check('typing updates the pages without saving', typed);
  await page.getByRole('button', { name: /Refresh page preview/ }).click(); await page.waitForTimeout(3000);
  s = await pagesIn(); check('manual Render refreshes the pages', s.pages > 0 && !(await page.locator('.banner.error').count()), `pages=${s.pages} info="${await info()}"`);
  const mapped = await frame().evaluate(() => document.querySelectorAll('[data-src]').length).catch(() => 0); check('source-line mapping present', mapped > 3, `blocks=${mapped}`);
  await page.screenshot({ path: (process.argv[2] || 'native-check.txt').replace(/\.txt$/, '.png') }).catch(() => {});
  log(ok ? 'NATIVE PREVIEW CHECK PASSED' : 'NATIVE PREVIEW CHECK FAILED'); log('page errors: ' + JSON.stringify(errors.slice(0, 5)));
  fs.writeFileSync(process.argv[2] || 'native-check.txt', out.join('\n')); await browser.close().catch(() => {}); process.exit(ok ? 0 : 1);
})();
