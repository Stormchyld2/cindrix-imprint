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
    page = browser.contexts().flatMap(c => c.pages()).find(p => new RegExp(process.env.IMPRINT_PAGE_URL_RE || '^(https?:\\/\\/tauri\\.localhost|tauri:\\/\\/localhost)').test(p.url()));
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
  check('manual zoom applies', await (await frame()).evaluate(() => Number(document.querySelector('.pagedjs_pages').dataset.scale)===1));
  await page.getByRole('button', {name:'Fit Width',exact:true}).click();
  await page.getByRole('tab', {name:'PDF viewer'}).click();
  { // the PDF viewer (pdfjs-dist 6.x) must open and draw a real PDF in WebView2
    const tmp = require('path').join(require('os').tmpdir(), 'imprint-native.pdf'); require('fs').writeFileSync(tmp, require('./minimal-pdf.cjs')());
    await page.locator('input[type=file][accept="application/pdf"]').setInputFiles(tmp);
    await page.waitForSelector('canvas', { timeout: 20000 }); await page.waitForTimeout(1500);
    const px = await page.evaluate(() => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100) dark++; return { w: c.width, dark }; });
    check('PDF viewer opens and draws a PDF', px.w > 100 && px.dark > 200, JSON.stringify(px));
  }
  await page.getByRole('tab', {name:'Pages'}).click();
  await waitPages();
  check('PDF tab round trip restores current manuscript', await (await frame()).evaluate(() => document.body.innerText.includes('NATIVEPREVIEWCHECK')));
  await page.getByRole('button', {name:'Toggle preview'}).click();
  await page.getByRole('button', {name:'Toggle preview'}).click();
  await waitPages();
  check('preview remount restores current manuscript and fit', await fits() && await (await frame()).evaluate(() => document.body.innerText.includes('NATIVEPREVIEWCHECK')));

  // ---- layout, styling and workspace checks on the real WebView2 (added for the manual acceptance remediation) ----------
  let n = 0; const wd = (k = 50) => Array.from({ length: k }, () => 'W' + String(n++).padStart(5, '0')).join(' ');
  const tbl = (name, rows) => '| Name | Value |\n|---|---|\n' + Array.from({ length: rows }, (_, i) => `| ${name}${String(i).padStart(3, '0')} | ${i} |`).join('\n');
  const fixture = [`# Layout chapter`, wd(), `{{callout\n**Callout** ${wd(10)}\n}}`, `Plain {{highlight marked}} and {{color:#c00000 red}} text.`, wd(20), '\\column', `COLUMNMARK ${wd()}`, tbl('COLT', 6), wd(), '\\column', `COLUMN2MARK ${wd(30)}`, wd(), wd(), wd(), wd(), wd(), `{{full\n${tbl('FULLT', 60)}\n}}`, wd(), wd(), wd(), wd(), tbl('LONGCOL', 40), wd(), wd(), wd(), '\\pagebreak', `PAGEMARK ${wd()}`, wd(), wd()].join('\n\n') + '\n';
  const srcTokens = [...fixture.matchAll(/(W\d{5}|[A-Z]+\d{3}\b|COLUMN2?MARK|PAGEMARK)/g)].map((m) => m[0]);
  await page.getByRole('button', { name: /Settings/ }).first().click();
  check('Settings view renders no manuscript preview', await page.locator('iframe[src*="preview-frame"]').count() === 0);
  await page.getByLabel('Columns').first().selectOption('2');
  check('Settings offers the built-in stylesheet', (await page.getByLabel('Base stylesheet').inputValue()) === '');
  await page.getByRole('button', { name: /Workspace/ }).first().click();
  await page.locator('.library').getByRole('button', { name: /chapter\.md/ }).first().click(); // a chapter, not the full-width title page
  log('before insert: ' + await page.locator('.panel-header h1').first().textContent() + ' visible slots=' + await page.locator('.editor-slot:not([hidden])').count());
  await page.locator('.editor-slot:not([hidden]) .cm-content').click(); await page.keyboard.press('Control+a'); await page.keyboard.insertText(fixture);
  log('after insert docs lengths: ' + await page.evaluate(() => [...document.querySelectorAll('.footer, footer')].map((f) => f.textContent).join(' | ')));
  await waitPages('PAGEMARK');
  await page.waitForTimeout(1500);
  await page.locator('.library').getByRole('button', { name: /title\.md/ }).first().click(); await page.waitForTimeout(500);
  log('title doc lines: ' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.editor-slot:not([hidden]) .cm-line')].map((l) => l.textContent).slice(0, 12))));
  await page.locator('.library').getByRole('button', { name: /chapter\.md/ }).first().click();
  log('editors: ' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.editor-slot')].map((e) => [e.hidden, (e.querySelector('.cm-content')?.textContent || '').slice(0, 30), (e.querySelector('.cm-content')?.textContent || '').length]))));
  const geo = await (await frame()).evaluate(() => {
    const pages = [...document.querySelectorAll('.pagedjs_page')], tokens = [], vis = [], theads = [], tables = []; let clipped = 0;
    pages.forEach((pg, pi) => {
      const c = pg.querySelector('.pagedjs_page_content'), cr = c.getBoundingClientRect(), w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
      for (let t; (t = w.nextNode());) { const re = /(W\d{5}|[A-Z]+\d{3}\b|COLUMN2?MARK|PAGEMARK)/g; let m; while ((m = re.exec(t.textContent))) { const rg = document.createRange(); rg.setStart(t, m.index); rg.setEnd(t, m.index + m[0].length); const q = rg.getClientRects()[0]; if (!q) continue; tokens.push(m[0]); const bad = q.bottom > cr.bottom + 2 || q.right > cr.right + 2 || q.left < cr.left - 2; vis.push({ tok: m[0], page: pi, x: q.left - cr.left, y: q.top - cr.top, w: q.width, clip: bad ? [Math.round(q.bottom - cr.bottom), Math.round(q.right - cr.right)] : null }); if (bad) clipped++; } }
      theads.push(c.querySelectorAll('thead').length);
      for (const tb of c.querySelectorAll('table')) tables.push({ page: pi, w: Math.max(...[...tb.getClientRects()].map((q) => q.width)), cw: cr.width, first: (tb.querySelector('tbody td') || {}).textContent });
    });
    const col = (sel, p) => { const e = document.querySelector(sel); return e ? getComputedStyle(e)[p] : null; };
    return { pages: pages.length, tokens, vis, theads, tables, clipped, cw: pages[0].querySelector('.pagedjs_page_content').getBoundingClientRect().width,
      cols: getComputedStyle(document.querySelector('.pagedjs_page_content > div')).columnCount, calloutBorder: col('.block.callout', 'borderTopWidth'), highlight: col('span.highlight', 'backgroundColor'), inline: col('span[style*="color"]', 'color'), h1: col('.pagedjs_page_content h1', 'color') };
  });
  const seen = new Map(); geo.tokens.forEach((t) => seen.set(t, (seen.get(t) || 0) + 1));
  const lost = [...new Set(srcTokens)].filter((t) => !seen.has(t)), dup = [...seen].filter(([, v]) => v > 1).map(([k]) => k);
  check('two columns: page content is a two-column container', geo.cols === '2', `column-count=${geo.cols} pages=${geo.pages}`);
  check('two columns: nothing lost, duplicated or clipped', !lost.length && !dup.length && geo.clipped === 0, `lost=${lost.slice(0, 3)} dup=${dup.slice(0, 3)} clipped=${geo.clipped} at=${JSON.stringify(geo.vis.filter((v) => v.clip).map((v) => [v.tok, v.page, v.clip]))} tokens=${new Set(srcTokens).size} where=${JSON.stringify(geo.vis.filter((v) => dup.slice(0, 2).includes(v.tok)).map((v) => [v.tok, v.page, Math.round(v.x), Math.round(v.y)]))}`);
  const right = geo.vis.filter((v) => /^W/.test(v.tok) && v.x > geo.cw / 2 - 4);
  check('two columns: text continues from the left column into the right column', right.length > 20, `rightColumnWords=${right.length}`);
  log('p2 early: ' + JSON.stringify(geo.vis.filter((v) => v.page === 1 && v.y < 260).map((v) => [v.tok, Math.round(v.x), Math.round(v.y)]).filter((_, i) => i % 6 === 0)) + ' clippedAt=' + JSON.stringify(geo.vis.filter((v) => v.clip)));
  log('rules: ' + JSON.stringify(await (await frame()).evaluate(() => [...document.styleSheets].flatMap((sh) => { try { return [...sh.cssRules].filter((r) => /column-break|page-break/.test(r.cssText)).map((r) => r.cssText.slice(0, 120)); } catch { return ['x']; } }))));
  log('colbreak dom: ' + JSON.stringify(await (await frame()).evaluate(() => { const e = document.querySelector('.column-break'); if (!e) return 'none'; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return [e.outerHTML, e.parentElement.className, cs.breakAfter, cs.display, Math.round(r.left), Math.round(r.top), (e.nextElementSibling || {}).outerHTML?.slice(0, 60)]; })));
  log('p4: ' + JSON.stringify(geo.vis.filter((v) => v.page === 3 && /^FULLT/.test(v.tok)).map((v) => [v.tok, Math.round(v.x), Math.round(v.y)])) + ' p3: ' + JSON.stringify(geo.vis.filter((v) => v.page === 2 && /^FULLT/.test(v.tok)).map((v) => [v.tok, Math.round(v.x), Math.round(v.y)]).filter((_, i, a) => i % 6 === 0 || i === a.length - 1)));
  if (process.env.DBG_ROW) log('row49: ' + JSON.stringify(await (await frame()).evaluate(() => { const td = [...document.querySelectorAll('td')].find((t) => t.textContent.trim() === 'FULLT049'); if (!td) return 'nf'; const tr = td.parentElement, tb = tr.closest('table'), c = tr.closest('.pagedjs_page_content').getBoundingClientRect(); const R = (e) => [...e.getClientRects()].map((r) => [Math.round(r.left - c.left), Math.round(r.top - c.top), Math.round(r.width), Math.round(r.height)]); return { tr: R(tr), td: R(td), tbody: R(tr.parentElement), table: R(tb), cw: c.width, prev: R(tr.previousElementSibling), cs: getComputedStyle(tb.closest('.pagedjs_page_content > div') || tb).columnCount, wrapper: R(tb.parentElement), wrapcls: tb.parentElement.className, attrs: [...tr.attributes].map((a) => a.name + '=' + a.value.slice(0, 20)), pageAttrs: [...tr.closest('.pagedjs_page').attributes].map((a) => a.name + '=' + a.value.slice(0, 20)), sw: [tr.closest('.pagedjs_page_content > div').scrollWidth, tr.closest('.pagedjs_page_content > div').clientWidth], ov: getComputedStyle(tr.closest('.pagedjs_page_content > div')).overflow, nextrow: tr.nextElementSibling && tr.nextElementSibling.textContent.slice(0, 20) }; })));
  const cm = geo.vis.find((v) => v.tok === 'COLUMNMARK'); const colTop = Math.min(...geo.vis.filter((v) => v.page === (cm || {}).page && v.x < geo.cw / 2 - 4 && /^W/.test(v.tok)).map((v) => v.y));
  check('column break starts the next column at its top', !!cm && cm.x > geo.cw / 2 - 4 && cm.y <= colTop + 2, JSON.stringify({ cm, colTop }));
  const c2 = geo.vis.find((v) => v.tok === 'COLUMN2MARK'), lastW = geo.vis.filter((v) => /^W/.test(v.tok) && srcTokens.indexOf(v.tok) < srcTokens.indexOf('COLUMN2MARK')).pop();
  const c2Top = c2 ? Math.min(...geo.vis.filter((v) => v.page === c2.page && /^W/.test(v.tok)).map((v) => v.y)) : 0;
  check('column break in the last column advances to the next page, first column', !!c2 && !!lastW && c2.page > lastW.page && c2.x < geo.cw / 2 - 4 && c2.y <= c2Top + 2, JSON.stringify({ c2, lastPage: lastW && lastW.page }));
  const pm = geo.vis.find((v) => v.tok === 'PAGEMARK'); const before = geo.vis.filter((v) => /^W/.test(v.tok) && srcTokens.indexOf(v.tok) < srcTokens.indexOf('PAGEMARK')).pop();
  check('page break starts a new page', !!pm && pm.y < 60 && before.page < pm.page, `PAGEMARK page ${pm && pm.page + 1}, last earlier word page ${before && before.page + 1}`);
  const full = geo.tables.filter((t) => /^FULLT/.test(t.first || '')), colT = geo.tables.filter((t) => /^LONGCOL|^COLT/.test(t.first || ''));
  check('full-width table spans the page and repeats its header', full.length >= 2 && full.every((t) => t.w >= t.cw - 6) && [...new Set(full.map((t) => t.page))].every((p) => geo.theads[p] >= 1), `fragments=${full.length} widths=${full.map((t) => Math.round(t.w) + '/' + Math.round(t.cw))}`);
  check('column tables stay inside one column', colT.length >= 1 && colT.every((t) => t.w < t.cw * 0.6), `widths=${colT.map((t) => Math.round(t.w) + '/' + Math.round(t.cw))}`);
  check('built-in stylesheet is applied (callout, highlight, inline style)', geo.calloutBorder !== '0px' && geo.highlight !== 'rgba(0, 0, 0, 0)' && /rgb\(192, 0, 0\)/.test(geo.inline), JSON.stringify({ b: geo.calloutBorder, h: geo.highlight, i: geo.inline }));
  // heading level and bold toggle in the real editor
  await page.locator('.editor-slot:not([hidden]) .cm-content').click(); await page.keyboard.press('Control+Home');
  const headingSelect = page.locator('.editor-slot:not([hidden]) select[aria-label="Heading level"]'); await headingSelect.selectOption('3');
  const firstLine = await page.locator('.editor-slot:not([hidden]) .cm-line').first().textContent();
  check('heading level control sets H3 without piling up markers', firstLine === '### Layout chapter', firstLine);
  await headingSelect.selectOption('1');
  // workspace state: scroll the editor, leave and return
  await page.evaluate(() => { document.querySelector('.editor-slot:not([hidden]) .cm-scroller').scrollTop = 1500; });
  await page.waitForTimeout(500);
  const topBefore = await page.evaluate(() => document.querySelector('.editor-slot:not([hidden]) .cm-scroller').scrollTop);
  await page.getByRole('button', { name: /Settings/ }).first().click(); await page.waitForTimeout(300);
  await page.getByRole('button', { name: /Workspace/ }).first().click(); await page.waitForTimeout(800);
  const topAfter = await page.evaluate(() => document.querySelector('.editor-slot:not([hidden]) .cm-scroller').scrollTop);
  check('editor scroll position survives leaving and returning', topBefore > 500 && Math.abs(topAfter - topBefore) < 5, `${topBefore} -> ${topAfter}`);
  await waitPages();
  check('preview shows the current manuscript after returning', await (await frame()).evaluate(() => document.body.innerText.includes('PAGEMARK')));
  // ---- long manuscript: chapter-scoped working preview versus whole-book rendering (Remediation Package 01, performance) ----
  // Builds a six-chapter book of about 100 pages in the real app and records cold and warm times on the real WebView2.
  try {
    const CH = 6, WORDS = Number(process.env.IMPRINT_BENCH_WORDS || 9000); let bw = 0;
    const chapterText = (k) => { let t = `# Bench ${k} BENCH${k}\n\n`; for (let p = 0; p < WORDS / 60; p++) t += Array.from({ length: 60 }, () => 'B' + String(bw++).padStart(6, '0')).join(' ') + '\n\n'; return t; };
    for (let k = 1; k <= CH; k++) {
      log(`bench: adding chapter ${k}`);
      await page.getByRole('button', { name: 'Add chapter' }).click({ timeout: 30000 });
      const dlg = page.getByRole('dialog', { name: 'Add' });
      await dlg.waitFor({ state: 'visible', timeout: 30000 }).catch(async (e) => { throw new Error('Add chapter dialog did not open: ' + (await page.locator('.app-status').innerText().catch(() => '?')) + ' ' + String(e).slice(0, 80)); });
      await dlg.locator('input').first().fill(`Bench ${k}`, { timeout: 30000 });
      await dlg.getByRole('button', { name: 'Add', exact: true }).click();
      await dlg.waitFor({ state: 'detached', timeout: 60000 });
      await page.locator('.library').getByText(`Bench ${k}`, { exact: false }).first().click();
      await page.locator('.editor-slot:not([hidden]) .cm-content').click(); await page.keyboard.press('Control+a'); await page.keyboard.insertText(chapterText(k));
    }
    const scope = page.getByLabel('Preview scope');
    const t0 = Date.now(); await scope.selectOption('book');
    const pagesNow = async () => Number((/(\d+) pages? ·/.exec(await info()) || [0, 0])[1]);
    const stats = async () => /rendered in (\d+) ms/.exec(await info())?.[1];
    let cold = 0; for (let i = 0; i < 600; i++) { if (await pagesNow() > 60 && !/chapter \d+ of/.test(await info())) break; await page.waitForTimeout(500); }
    cold = Date.now() - t0; const full = await pagesNow(); log(`BENCH whole book: ${full} pages, render ${await stats()} ms, wall ${cold} ms (cold, 6 chapters x ${WORDS} words)`);
    check('whole book renders a long manuscript natively', full > 60, `pages=${full}`);
    const words = async (re) => ((await (await frame()).locator('.pagedjs_page_content').allTextContents()).join(' ').match(re) || []);
    const allWords = await words(/B\d{6}/g);
    check('whole book holds every benchmark word once', allWords.length === CH * WORDS && new Set(allWords).size === allWords.length, `${allWords.length}/${CH * WORDS}`);
    const t1 = Date.now(); await scope.selectOption('chapter');
    for (let i = 0; i < 600; i++) { if (/every chapter measured/.test(await info())) break; await page.waitForTimeout(500); }
    const measured = Date.now() - t1; const note = await info(); const total = Number((/Book: (\d+) pages/.exec(note) || [0, 0])[1]);
    log(`BENCH chapter mode: ${note.trim().slice(0, 160)}; book measured in ${measured} ms (background)`);
    check('chapter-measured book total equals the whole-book page count', total === full, `${total} vs ${full}`);
    for (const k of [4, 2, 6, 3]) {
      const t2 = Date.now(); await page.locator('.library').getByText(`Bench ${k}`, { exact: false }).first().click();
      for (let i = 0; i < 240; i++) { if (new RegExp(`chapter ${k + 1} of`).test(await info()) && /pages? · rendered/.test(await info())) break; await page.waitForTimeout(250); }
      const n = await info(); const first = Number((/pages (\d+)–/.exec(n) || [0, 0])[1]);
      log(`BENCH chapter ${k + 1}: ${n.trim().slice(0, 110)} wall ${Date.now() - t2} ms`);
      const got = await words(/B\d{6}/g), want = Array.from({ length: WORDS }, (_, i) => 'B' + String((k - 1) * WORDS + i).padStart(6, '0'));
      check(`chapter ${k} preview holds exactly its words in order, numbered from the book`, first > 1 && got.length === want.length && got.every((w, i) => w === want[i]), `first page ${first}`);
    }
  } catch (e) { check('long-manuscript benchmark steps ran', false, String(e).slice(0, 300)); }
  await page.screenshot({ path: (process.argv[2] || 'native-check.txt').replace(/\.txt$/, '.png') }).catch(() => {});
  check('no unexpected page or console errors', errors.length === 0, errors.join(' | '));
  log(ok ? 'NATIVE PREVIEW CHECK PASSED' : 'NATIVE PREVIEW CHECK FAILED'); log('page errors: ' + JSON.stringify(errors.slice(0, 5)));
  fs.writeFileSync(process.argv[2] || 'native-check.txt', out.join('\n')); await browser.close().catch(() => {}); process.exit(ok ? 0 : 3);
})().catch(e => { log('failure_subtype=' + (/EvalError|unsafe-eval/.test(String(e)) ? 'harness_csp_eval_error' : /Pagination timeout/.test(String(e)) ? 'pagination_timeout' : 'execution_error')); log('FAIL ' + stage + ': ' + (e.stack || String(e))); fs.writeFileSync(process.argv[2] || 'native-check.txt', out.join('\n')); process.exit(stage === 'cdp-listener-initialization-failure' ? 1 : stage === 'cdp-attachment-failure' ? 2 : 3); });
