// Drives the REAL Tauri app through WebView2's remote-debugging port (CI on Windows). Requires playwright-core and the app
// started with an isolated WebView2 profile and dynamic debugging port. Exit code 1 if the preview does not work.
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); } const { chromium } = pw; const fs = require('fs');
const out = []; const log = (m) => { out.push(m); console.log(m); };
(async () => {
  let ok = true; const check = (name, pass, extra = '') => { log(`${pass ? 'PASS' : 'FAIL'} ${name} ${extra}`); ok = ok && pass; };
  const path = require('path');
  const profile = process.env.WEBVIEW2_USER_DATA_FOLDER;
  if (!profile) throw new Error('Missing isolated WebView2 profile');
  const findPort = (dir, depth = 0) => {
    if (depth > 4) return null;
    try {
      const file = path.join(dir, 'DevToolsActivePort');
      if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) {
        const found = findPort(path.join(dir, e.name), depth + 1); if (found) return found;
      }
    } catch { /* profile still starting */ }
    return null;
  };
  let browser, lastError = 'DevToolsActivePort not created';
  for (let i = 0; i < 60 && !browser; i++) {
    const port = findPort(profile);
    if (port && /^\d+$/.test(port[0])) {
      try { browser = await chromium.connectOverCDP('http://127.0.0.1:' + port[0], { timeout: 3000 }); }
      catch (e) { lastError = String(e); }
    }
    if (!browser) await new Promise(r => setTimeout(r, 1000));
  }
  if (!browser) throw new Error('Could not attach to isolated WebView2: ' + lastError);
  let page;
  for (let i = 0; i < 30 && !page; i++) {
    page = browser.contexts().flatMap(c => c.pages()).find(p => /^(https?:\/\/tauri\.localhost|tauri:\/\/localhost)/.test(p.url()));
    if (!page) await new Promise(r => setTimeout(r, 1000));
  }
  if (!page) throw new Error('No Imprint application page found');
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
  const waitPages = async () => {
    await page.waitForFunction(() => /pages? ·/.test(document.querySelector('.page-info')?.textContent ?? '') &&
      [...document.querySelectorAll('iframe')].some(f => f.style.visibility === 'visible'), null, {timeout:60000});
  };
  const fits = async () => frame().evaluate(() => {
    const pages = [...document.querySelectorAll('.pagedjs_page')];
    return pages.length > 0 && pages.every(p => { const r=p.getBoundingClientRect(); return r.left>=-1 && r.right<=innerWidth+1; });
  });
  await page.getByRole('button', { name: 'Fit Width', exact: true }).click();
  await waitPages();
  check('Fit Width keeps pages within viewport', await fits());
  await page.getByRole('button', {name:'Fit Page',exact:true}).click();
  await page.waitForTimeout(300);
  check('Fit Page fits page dimensions', await frame().evaluate(() => {const r=document.querySelector('.pagedjs_page').getBoundingClientRect();return r.width<=innerWidth+1 && r.height<=innerHeight+1;}));
  await page.getByLabel('Page zoom', {exact:true}).selectOption('100');
  await page.waitForTimeout(300);
  check('manual zoom applies', await frame().evaluate(() => Number(getComputedStyle(document.querySelector('.pagedjs_pages')).zoom)===1));
  await page.getByRole('button', {name:'Fit Width',exact:true}).click();
  await page.getByRole('tab', {name:'PDF viewer'}).click();
  await page.getByRole('tab', {name:'Pages'}).click();
  await waitPages();
  check('PDF tab round trip restores current manuscript', await frame().evaluate(() => document.body.innerText.includes('NATIVEPREVIEWCHECK')));
  await page.getByRole('button', {name:'Toggle preview'}).click();
  await page.getByRole('button', {name:'Toggle preview'}).click();
  await waitPages();
  check('preview remount restores current manuscript and fit', await fits() && await frame().evaluate(() => document.body.innerText.includes('NATIVEPREVIEWCHECK')));
  await page.screenshot({ path: (process.argv[2] || 'native-check.txt').replace(/\.txt$/, '.png') }).catch(() => {});
  log(ok ? 'NATIVE PREVIEW CHECK PASSED' : 'NATIVE PREVIEW CHECK FAILED'); log('page errors: ' + JSON.stringify(errors.slice(0, 5)));
  fs.writeFileSync(process.argv[2] || 'native-check.txt', out.join('\n')); await browser.close().catch(() => {}); process.exit(ok ? 0 : 1);
})().catch(e => { log('FAIL ' + (e.stack || String(e))); fs.writeFileSync(process.argv[2] || 'native-check.txt', out.join('\n')); process.exit(1); });
