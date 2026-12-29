// Chapter-scoped working preview vs whole-book rendering (Chromium, mocked Tauri). Not native proof.
const { chromium } = require('playwright');
const N = Number(process.env.CHAPTERS || 12), PARAS = Number(process.env.PARAS || (process.env.MIRROR ? 9 : 14));
let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? ' ' + x : '')); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1700, height: 1000 } });
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  let w = 0; const drafts = [];
  for (let c = 0; c < N; c++) { let d = `# Chapter ${c + 1} CH${c + 1}\n\n`; for (let p = 0; p < PARAS; p++) { let para = ''; for (let i = 0; i < 60; i++) para += 'W' + String(w++).padStart(6, '0') + ' '; d += para.trim() + '\n\n'; if (p === 5) d += '| A | B |\n|---|---|\n' + Array.from({ length: 30 }, (_, r) => `| r${c}-${r} | x |`).join('\n') + '\n\n'; } drafts.push(d); }
  const sections = drafts.map((_, i) => ({ path: `c${i + 1}.md`, type: 'chapter', title: `Chapter ${i + 1}` }));
  await page.addInitScript(({ drafts, sections, MIRROR }) => {
    const book = { schemaVersion: 1, id: 't', title: 'T', css: 'book.css', layout: { columns: 2, columnGap: '0.3in', columnRule: false, chapterStart: 'page' }, sections };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd) => { switch (cmd) { case 'open_book': return { book, drafts, stylesheet: MIRROR, root: '/b', manifest: '{}' }; case 'artwork_list': case 'list_artwork': case 'external_changes': return []; default: return null; } } };
  }, { drafts, sections, MIRROR: process.env.MIRROR ? '@page { size: letter; margin: 0.75in; @bottom-center { content: counter(page); } } @page :left { margin-top: 0.3in; margin-bottom: 0.3in } @page :right { margin-top: 2in; margin-bottom: 2in }' : '' });
  await page.goto('http://127.0.0.1:4173/'); await page.getByRole('button', { name: /Open book/ }).first().click();
  const info = () => page.textContent('.page-info');
  const pagesOf = async () => Number(/(\d+) pages?/.exec(await info())[1]);
  const sel = page.locator('select[aria-label="Preview scope"]');
  await sel.selectOption('book');
  await page.waitForFunction(() => /\d+ pages? · rendered/.test(document.querySelector('.page-info').textContent), null, { timeout: 300000 });
  const full = await pagesOf(); const t = await info(); console.log('whole book:', t.trim().slice(0, 80));
  const fr = page.frameLocator('iframe').first();
  const tokens = async () => (await fr.locator('.pagedjs_page_content').allTextContents()).join(' ').match(/W\d{6}/g) || [];
  const all = await tokens(); ok(all.length === N * PARAS * 60, 'whole book holds every word once', `${all.length}/${N * PARAS * 60}`);
  await sel.selectOption('chapter');
  await page.waitForFunction(() => /chapter 1 of \d+/.test(document.querySelector('.page-info').textContent), null, { timeout: 120000 });
  const ch1 = await info(); ok(/pages 1–\d+/.test(ch1), 'chapter 1 preview starts at page 1', ch1.trim().slice(0, 120));
  await page.waitForFunction(() => /every chapter measured/.test(document.querySelector('.page-info').textContent), null, { timeout: 300000 });
  const m = /Book: (\d+) pages/.exec(await info()); ok(Number(m[1]) === full, 'sum of separately measured chapters equals the whole-book page count', `${m[1]} vs ${full}`);
  // open chapter 7 from the document list
  await page.getByText('Chapter 7', { exact: false }).first().click();
  await page.waitForFunction(() => /chapter 7 of/.test(document.querySelector('.page-info').textContent), null, { timeout: 120000 });
  const ch7 = await info(); const st = Number(/pages (\d+)–/.exec(ch7)[1]); ok(st > 1 && !/provisional/.test(ch7), 'chapter 7 preview carries book-wide page numbers', ch7.trim().slice(0, 150));
  const t7 = await tokens(); const exp7 = Array.from({ length: PARAS * 60 }, (_, i) => 'W' + String(6 * PARAS * 60 + i).padStart(6, '0'));
  ok(t7.length === exp7.length && t7.every((x, i) => x === exp7[i]), 'chapter 7 preview holds exactly its words, in order', t7.length);
  // the page number printed in the footer
  const shown = await fr.locator('.pagedjs_page').first().evaluate(el => { const n = el.dataset.pageNumber; const c = getComputedStyle(el.querySelector('.pagedjs_margin-bottom-center .pagedjs_margin-content') || el, '::after').content; return n + ' ' + c; });
  console.log('first page footer:', shown);
  const foot = fr.locator('.pagedjs_margin-bottom-center').first(); await foot.evaluate(el => el.scrollIntoView({ block: 'center' }));
  const bb = await foot.boundingBox(); await page.screenshot({ path: '/tmp/exp/ch7-footer.png', clip: { x: Math.max(0, bb.x - 150), y: Math.max(0, bb.y - 20), width: bb.width + 300, height: 70 } });
  // Edit early (chapter 2) while chapter 7 is active: later chapters renumber, only the edited chapter is measured again.
  const book0 = Number(/Book: (\d+) pages/.exec(await info())[1]);
  await page.getByText('Chapter 2', { exact: true }).first().click();
  await page.waitForFunction(() => /chapter 2 of/.test(document.querySelector('.page-info').textContent), null, { timeout: 120000 });
  await page.locator('.cm-content:visible').first().click(); await page.keyboard.press('Control+End');
  let extra = ''; for (let i = 0; i < 900; i++) extra += 'EXTRA' + String(i).padStart(4, '0') + ' ';
  await page.keyboard.insertText('\n\n' + extra.trim() + '\n');
  await page.waitForFunction((b) => { const t = document.querySelector('.page-info').textContent; const m = /Book: (\d+) pages, every/.exec(t); return m && Number(m[1]) > b; }, book0, { timeout: 120000 });
  const book1 = Number(/Book: (\d+) pages/.exec(await info())[1]);
  await page.getByText('Chapter 7', { exact: true }).first().click();
  await page.waitForFunction(() => /chapter 7 of/.test(document.querySelector('.page-info').textContent), null, { timeout: 120000 });
  const st2 = Number(/pages (\d+)–/.exec(await info())[1]);
  ok(st2 > st && st2 - st === book1 - book0, 'an early edit renumbers later chapters by the exact added pages', `chapter 7 start ${st} -> ${st2}, book ${book0} -> ${book1}`);
  await sel.selectOption('book');
  await page.waitForFunction(() => Number((/(\d+) pages? · rendered/.exec(document.querySelector('.page-info').textContent) || [0, 0])[1]) > 20 && !/chapter \d+ of/.test(document.querySelector('.page-info').textContent), null, { timeout: 60000 }).catch(async (e) => { console.log('STUCK page-info:', await info()); throw e; });
  const full2 = await pagesOf(); ok(full2 === book1, 'whole-book render of the edited manuscript agrees with the chapter-scoped total', `${full2} vs ${book1}`);
  const all2 = await tokens(); const extraN = ((await fr.locator('.pagedjs_page_content').allTextContents()).join(' ').match(/EXTRA\d{4}/g) || []);
  ok(all2.length === N * PARAS * 60 && new Set(all2).size === all2.length && extraN.length === 900 && new Set(extraN).size === 900, 'edited whole book has no lost or duplicated words', `${all2.length} + ${extraN.length}`);
  ok(errs.length === 0, 'no page errors', errs.slice(0, 2).join('|'));
  await b.close(); console.log(fails ? 'SOME FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
