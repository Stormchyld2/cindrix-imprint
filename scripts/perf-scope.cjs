// Long-manuscript benchmark (Chromium, mocked Tauri; the native WebView2 numbers come from the CI harness).
//   CHAPTERS=30 PARAS=14 node scripts/perf-scope.cjs   (60-word paragraphs, two columns, a 30-row table per chapter)
// Reports: cold whole-book render, cold chapter-scoped first paint, background measurement of the whole book,
// warm chapter switches, an edit in the active chapter, and the longest main-thread stall.
const { chromium } = require('playwright');
const N = Number(process.env.CHAPTERS || 30), PARAS = Number(process.env.PARAS || 14), SKIP_BOOK = !!process.env.SKIP_BOOK;
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1700, height: 1000 } });
  let w = 0; const drafts = [];
  for (let c = 0; c < N; c++) { let d = `# Chapter ${c + 1}\n\n`; for (let p = 0; p < PARAS; p++) { let para = ''; for (let i = 0; i < 60; i++) para += 'W' + String(w++).padStart(7, '0') + ' '; d += para.trim() + '\n\n'; if (p === 5) d += '| A | B |\n|---|---|\n' + Array.from({ length: 30 }, (_, r) => `| r${c}-${r} | x |`).join('\n') + '\n\n'; } drafts.push(d); }
  const sections = drafts.map((_, i) => ({ path: `c${i + 1}.md`, type: 'chapter', title: `Chapter ${i + 1}` }));
  await page.addInitScript(({ drafts, sections }) => {
    window.__lag = 0; let last = performance.now(); setInterval(() => { const n = performance.now(); window.__lag = Math.max(window.__lag, n - last - 50); last = n; }, 50);
    const book = { schemaVersion: 1, id: 't', title: 'T', css: 'book.css', layout: { columns: 2, columnGap: '0.3in', columnRule: false, chapterStart: 'page' }, sections };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd) => { switch (cmd) { case 'open_book': return { book, drafts, stylesheet: '', root: '/b', manifest: '{}' }; case 'artwork_list': case 'list_artwork': case 'external_changes': return []; default: return null; } } };
  }, { drafts, sections });
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:4173/'); await page.getByRole('button', { name: /Open book/ }).first().click();
  const info = () => page.textContent('.page-info'); const BASELINE = !(await page.locator('select[aria-label="Preview scope"]').count()); const sel = page.locator('select[aria-label="Preview scope"]');
  const until = (re, t = 900000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('.page-info').textContent), re, { timeout: t });
  const ms = async () => Number(/rendered in (\d+) ms/.exec(await info())[1]);
  const rows = []; const row = (k, v) => { rows.push([k, v]); console.log(k.padEnd(58), v); };
  console.log(`${N} chapters, ${w} words`);
  if (BASELINE) { const t0 = Date.now(); await page.waitForFunction(() => Number((/(\d+) pages? ·/.exec(document.querySelector('.page-info').textContent) || [0, 0])[1]) > 60, null, { timeout: 1800000 }); row('BASELINE (previous build) whole book, cold', `${/(\d+) pages/.exec(await info())[1]} pages, render ${await ms()} ms (wall ${Date.now() - t0} ms)`); await b.close(); return; }
  await sel.selectOption('book'); await page.waitForTimeout(300); let t = Date.now();
  if (!SKIP_BOOK) { await until('\\d+ pages? · rendered(?!.*chapter \\d+ of)'); const pg = Number(/(\d+) pages/.exec(await info())[1]); row('whole book, cold', `${pg} pages, render ${await ms()} ms (wall ${Date.now() - t} ms)`);
    await sel.selectOption('chapter'); await until('chapter 1 of'); await sel.selectOption('book'); await page.waitForFunction(() => Number((/(\d+) pages? ·/.exec(document.querySelector('.page-info').textContent) || [0, 0])[1]) > 60, null, { timeout: 900000 }); await page.waitForTimeout(300); row('whole book, warm (same text rendered again)', `render ${await ms()} ms`); }
  await sel.selectOption('chapter'); t = Date.now(); await until('chapter 1 of'); row('chapter 1 working preview, first paint', `render ${await ms()} ms (wall ${Date.now() - t} ms)`);
  t = Date.now(); await until('every chapter measured', 1800000); const m = /Book: (\d+) pages/.exec(await info()); row('background measurement of every chapter', `${m[1]} pages in ${Math.round((Date.now() - t) / 1000)} s`);
  for (const k of [20, 3, 28, 11]) { t = Date.now(); await page.getByText(`Chapter ${k}`, { exact: true }).first().click(); await until(`chapter ${k} of`); await page.waitForTimeout(200); row(`switch to chapter ${k} (cached page counts)`, `render ${await ms()} ms (wall ${Date.now() - t} ms) ${/pages \d+–\d+/.exec(await info())[0]}`); }
  await page.locator('.cm-content:visible').first().click(); await page.keyboard.press('Control+End'); t = Date.now();
  await page.keyboard.insertText('\n\nEDITED paragraph typed at the end of the active chapter.\n'); await page.waitForTimeout(450); await until('pages? · rendered in \\d+ ms · chapter 11 of'); await page.waitForTimeout(200);
  row('edit in the active chapter: preview refreshed', `render ${await ms()} ms (wall ${Date.now() - t} ms incl. 350 ms debounce)`);
  row('longest main-thread stall', `${Math.round(await page.evaluate(() => window.__lag))} ms`);
  await b.close();
})();
