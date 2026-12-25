// Drives the REAL Tauri app through WebView2's remote-debugging port (CI on Windows). Requires playwright-core and the app
// started with an isolated WebView2 profile and dynamic debugging port. Exit code 1 if the preview does not work.
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); } const { chromium } = pw; const fs = require('fs');
let stage = 'cdp-listener-initialization-failure';
const out = []; const log = (m) => { out.push(m); console.log(m); };
(async () => {
  let ok = true; const check = (name, pass, extra = '') => { log(`${pass ? 'PASS' : 'FAIL'} ${name} ${extra}`); ok = ok && pass; if (!pass) log('failure_subtype=functional_assertion'); };
  const port = Number(process.env.IMPRINT_CDP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid validation port');
  const endpoint = 'http://127.0.0.1:' + port;
  let version;
  for (let i = 0; i < 45; i++) {
    try {
      const response = await fetch(endpoint + '/json/version', { signal: AbortSignal.timeout(1500) });
      if (response.ok) { const value = await response.json(); if (value.webSocketDebuggerUrl) { version = value; break; } }
    } catch {}
    await new Promise(r => setTimeout(r, 1000));
  }
  if (!version) throw new Error('CDP listener initialization failure');
  log('CDP endpoint: ' + JSON.stringify(version));
  stage = 'cdp-attachment-failure';
  const browser = await chromium.connectOverCDP(endpoint, { timeout: 15000 });
  let page;
  for (let i = 0; i < 30 && !page; i++) {
    page = browser.contexts().flatMap(c => c.pages()).find(p => /^(https?:\/\/tauri\.localhost|tauri:\/\/localhost)/.test(p.url()));
    if (!page) await new Promise(r => setTimeout(r, 1000));
  }
  if (!page) throw new Error('No Imprint application page found');
  stage = 'application-regression-failure';
  const errors = []; const record = m => { errors.push(m); log(m); }; page.on('pageerror', e => record('pageerror: ' + (e.stack || String(e)))); page.on('console', m => { if (m.type() === 'error') record('console: ' + m.text() + ' ' + JSON.stringify(m.location())); });
  log('app url: ' + page.url() + ' | user agent: ' + await page.evaluate(() => navigator.userAgent));
  await page.getByRole('button', { name: /Workspace/ }).first().click();
  const info = async () => (await page.locator('.page-info').allTextContents()).join(' ');
  const visible = () => page.locator('iframe[src*="preview-frame"][style*="visibility: visible"]');
  const frame = async () => {
    const handle = await visible().first().elementHandle({timeout: 1000});
    const f = await handle.contentFrame();
    await handle.dispose();
    if (!f) throw new Error('Visible preview frame unavailable');
    return f;
  };
  const pagesIn = async () => {
    const f = await frame();
    return { pages: await f.locator('.pagedjs_page').count(), text: (await f.locator('body').innerText({timeout:1000})).length };
  };
  const waitPages = async (marker = '', previousFrame = null) => {
    const deadline = Date.now() + 60000;
    let state = {};
    while (Date.now() < deadline) {
      const status = await info();
      const banner = (await page.locator('.banner.error').allTextContents()).join(' ');
      if (banner) throw new Error('Preview error: ' + banner);
      state = { status, visible: await visible().count(), pages: 0 };
      if (state.visible === 1) {
        try {
          state = {...state, ...await pagesIn()};
          if (marker) state.marker = (await (await frame()).locator('body').innerText({timeout:1000})).includes(marker);
          if (/pages? ·/.test(status) && state.pages > 0 && state.text > 100 && (!marker || state.marker) && (!previousFrame || (await frame()) !== previousFrame)) return;
        } catch (e) {
          if (!/detached|Timeout|Execution context was destroyed|Visible preview frame unavailable/i.test(String(e))) throw e;
          state.transient = String(e);
        }
      }
      await page.waitForTimeout(250);
    }
    throw new Error('Pagination timeout: ' + JSON.stringify(state));
  };
  await waitPages();
  let s = await pagesIn(); const banner = (await page.locator('.banner.error').allTextContents()).join(' ');
  check('pages appear automatically when the workspace opens', s.pages > 0 && s.text > 100, `pages=${s.pages} chars=${s.text} info="${await info()}" error="${banner}"`);
  check('no insertRule or CSP error', !/insertRule|Content Security Policy/.test(banner + errors.join(' ')), errors.slice(0, 3).join(' | '));
  await page.locator('.editor-slot:not([hidden]) .cm-content').click(); await page.keyboard.press('Control+End'); await page.keyboard.type('\n\nNATIVEPREVIEWCHECK typed without saving.\n');
  await waitPages('NATIVEPREVIEWCHECK');
  const typed = await (await frame()).evaluate(() => document.body.innerText.includes('NATIVEPREVIEWCHECK'));
  check('typing updates the pages without saving', typed);
  const previousFrame = await frame();
  await page.getByRole('button', { name: /Refresh page preview/ }).click(); await waitPages('NATIVEPREVIEWCHECK', previousFrame);
  s = await pagesIn(); check('manual Render refreshes the pages', s.pages > 0 && !(await page.locator('.banner.error').count()), `pages=${s.pages} info="${await info()}"`);
  const mapped = await (await frame()).evaluate(() => document.querySelectorAll('[data-src]').length); check('source-line mapping present', mapped > 3, `blocks=${mapped}`);
  const fits = async () => (await frame()).evaluate(() => {
    const pages = [...document.querySelectorAll('.pagedjs_page')];
    return pages.length > 0 && pages.every(p => { const r=p.getBoundingClientRect(); return r.left>=-1 && r.right<=innerWidth+1; });
  });
  await page.getByRole('button', { name: 'Fit Width', exact: true }).click();
  await waitPages();
  check('Fit Width keeps pages within viewport', await fits());
  await page.getByRole('button', {name:'Fit Page',exact:true}).click();
  await page.waitForTimeout(300);
  check('Fit Page fits page dimensions', await (await frame()).evaluate(() => {const r=document.querySelector('.pagedjs_page').getBoundingClientRect();return r.width<=innerWidth+1 && r.height<=innerHeight+1;}));
  await page.getByLabel('Page zoom', {exact:true}).selectOption('100');
  await page.waitForTimeout(300);
  check('manual zoom applies', await (await frame()).evaluate(() => Number(getComputedStyle(document.querySelector('.pagedjs_pages')).zoom)===1));
  await page.getByRole('button', {name:'Fit Width',exact:true}).click();
  await page.getByRole('tab', {name:'PDF viewer'}).click();
  await page.getByRole('tab', {name:'Pages'}).click();
  await waitPages();
  check('PDF tab round trip restores current manuscript', await (await frame()).evaluate(() => document.body.innerText.includes('NATIVEPREVIEWCHECK')));
  await page.getByRole('button', {name:'Toggle preview'}).click();
  await page.getByRole('button', {name:'Toggle preview'}).click();
  await waitPages();
  check('preview remount restores current manuscript and fit', await fits() && await (await frame()).evaluate(() => document.body.innerText.includes('NATIVEPREVIEWCHECK')));
  await page.screenshot({ path: (process.argv[2] || 'native-check.txt').replace(/\.txt$/, '.png') }).catch(() => {});
  check('no unexpected page or console errors', errors.length === 0, errors.join(' | '));
  log(ok ? 'NATIVE PREVIEW CHECK PASSED' : 'NATIVE PREVIEW CHECK FAILED'); log('page errors: ' + JSON.stringify(errors.slice(0, 5)));
  fs.writeFileSync(process.argv[2] || 'native-check.txt', out.join('\n')); await browser.close().catch(() => {}); process.exit(ok ? 0 : 3);
})().catch(e => { log('failure_subtype=' + (/EvalError|unsafe-eval/.test(String(e)) ? 'harness_csp_eval_error' : /Pagination timeout/.test(String(e)) ? 'pagination_timeout' : 'execution_error')); log('FAIL ' + stage + ': ' + (e.stack || String(e))); fs.writeFileSync(process.argv[2] || 'native-check.txt', out.join('\n')); process.exit(stage === 'cdp-listener-initialization-failure' ? 1 : stage === 'cdp-attachment-failure' ? 2 : 3); });
