// PDF export in Chromium with mocked Tauri: the app's real export UI builds the job, the real export page (Paged.js) lays it out,
// Chromium prints it (stand-in for WebView2), and the PDF is inspected with pdf.js. Not native proof; scripts/native-pdf-check.cjs does the native part.
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const OUT = process.env.PDF_OUT || '/tmp/exp/pdf'; fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? ' ' + x : '')); if (!c) fails++; };
const { png, SIZES, manuscript, CSS, verifyPdf } = require('./lib-pdf-fixture.cjs');
(async () => {
  const b = await chromium.launch(); const errs = [];
  const m = manuscript(); const art = [...png(300, 200, [200, 40, 40])];
  for (const size of ['letter', 'a4', 'a5']) {
    const page = await b.newPage({ viewport: { width: 1700, height: 1000 } }); page.on('pageerror', (e) => errs.push(String(e)));
    await page.addInitScript(({ m, CSS, size, art }) => {
      const book = { schemaVersion: 1, id: 't', title: 'Export Test', css: 'book.css', layout: { columns: 2, columnGap: '0.3in', columnRule: false, chapterStart: 'page', pageSize: size }, sections: m.sections };
      window.__calls = []; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
      window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, args) => { window.__calls.push(cmd);
        switch (cmd) { case 'open_book': return { book, drafts: m.drafts, stylesheet: CSS, root: '/b', manifest: '{}' };
          case 'artwork_list': case 'list_artwork': case 'external_changes': return [];
          case 'read_artwork': case 'read_image': return args.path === 'artwork/fig.png' ? art : (() => { throw 'missing'; })();
          case 'pdf_export_choose': return window.__choose === undefined ? { path: 'C:/out/Export Test.pdf', existed: false } : window.__choose;
          case 'pdf_export_run': window.__req = args.request; if (window.__runError) throw window.__runError; return window.__runResult || { cancelled: false, path: args.request.dest, pages: 1, bytes: 1000, widthIn: 8.5, heightIn: 11, layoutMs: 1, writeMs: 1 };
          default: return null; } } };
    }, { m, CSS, size, art });
    await page.goto('http://127.0.0.1:4173/'); await page.getByRole('button', { name: /Open book/ }).first().click();
    await page.locator('select[aria-label="Preview scope"]').selectOption('book');
    await page.waitForFunction(() => /\d+ pages? · rendered/.test(document.querySelector('.page-info').textContent), null, { timeout: 300000 });
    const previewPages = Number(/(\d+) pages? · rendered/.exec(await page.textContent('.page-info'))[1]);
    // the real UI path
    await page.getByRole('button', { name: 'Export PDF' }).first().click();
    await page.waitForFunction(() => window.__req, null, { timeout: 60000 });
    await page.waitForFunction(() => /Exported/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => {});
    const req = await page.evaluate(() => window.__req); fs.writeFileSync(`${OUT}/${size}.req.json`, JSON.stringify(req)); const calls = await page.evaluate(() => window.__calls);
    ok(req.dest === 'C:/out/Export Test.pdf' && req.overwrite === false && req.body.includes('data:image/png;base64,'), `[${size}] export job carries destination, no overwrite, and the artwork as a self-contained data URL`);
    ok(!/blob:/.test(req.body), `[${size}] job contains no blob: URLs (a second window could not read them)`);
    ok(/Exported \d+ page/.test(await page.evaluate(() => document.body.innerText)), `[${size}] the app reports the finished export`);
    await page.close();
    // the export page, as the hidden window runs it
    const ep = await b.newPage(); const rep = []; ep.on('pageerror', (e) => errs.push(String(e)));
    await ep.addInitScript((req) => { window.__reports = []; window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, args) => { if (cmd === 'pdf_export_take_job') return { body: req.body, css: req.css }; if (cmd === 'pdf_export_report') { window.__reports.push(args.report); return null; } return null; } }; }, req);
    await ep.goto('http://127.0.0.1:4173/export-frame.html');
    await ep.waitForFunction(() => window.__reports.length, null, { timeout: 300000 });
    const report = (await ep.evaluate(() => window.__reports))[0]; fs.writeFileSync(`${OUT}/${size}.report.json`, JSON.stringify(report));
    ok(report.ok && report.pages === previewPages, `[${size}] export page count equals the live preview count`, `${report.pages} vs ${previewPages}`);
    const file = `${OUT}/${size}.pdf`; await ep.pdf({ path: file, preferCSSPageSize: true, printBackground: true }); await ep.close();
    await verifyPdf(file, { size, previewPages, total: m.total }, ok);
  }
  // UI behaviours: cancelled dialog, failure messages, overwrite flag
  const page = await b.newPage({ viewport: { width: 1700, height: 1000 } }); page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(({ m, CSS }) => { const book = { schemaVersion: 1, id: 't', title: 'Export Test', css: 'book.css', layout: { columns: 1, columnGap: '0.3in', columnRule: false, chapterStart: 'page' }, sections: m.sections }; window.__calls = []; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, args) => { window.__calls.push(cmd); switch (cmd) { case 'open_book': return { book, drafts: m.drafts, stylesheet: CSS, root: '/b', manifest: '{}' }; case 'artwork_list': case 'list_artwork': case 'external_changes': return []; case 'read_artwork': case 'read_image': throw 'missing';
      case 'pdf_export_choose': return window.__choose === undefined ? { path: 'C:/o/x.pdf', existed: false } : window.__choose; case 'pdf_export_run': window.__req = args.request; if (window.__runError) throw window.__runError; return window.__runResult || { cancelled: false, path: args.request.dest, pages: 5, bytes: 4096, widthIn: 8.5, heightIn: 11, layoutMs: 1, writeMs: 1 }; default: return null; } } }; }, { m, CSS });
  await page.goto('http://127.0.0.1:4173/'); await page.getByRole('button', { name: /Open book/ }).first().click(); await page.waitForTimeout(1500);
  const text = () => page.evaluate(() => document.body.innerText); const exp = () => page.getByRole('button', { name: 'Export PDF' }).first().click();
  await page.evaluate(() => { window.__choose = null; }); await exp(); await page.waitForFunction(() => /cancelled; nothing was written/.test(document.body.innerText), null, { timeout: 5000 }).then(() => ok(true, 'cancelling the save dialog writes nothing and says so'), () => ok(false, 'cancelling the save dialog writes nothing and says so'));
  ok(!(await page.evaluate(() => window.__calls.includes('pdf_export_run'))), 'no export starts after the dialog is cancelled');
  await page.evaluate(() => { window.__choose = { path: 'C:/o/x.pdf', existed: true }; window.__req = null; }); await exp(); await page.waitForFunction(() => window.__req, null, { timeout: 30000 });
  ok((await page.evaluate(() => window.__req.overwrite)) === true, 'replacing a file the user confirmed is passed as overwrite, nothing else is');
  await page.evaluate(() => { window.__choose = undefined; window.__runError = 'Cannot write in C:/o: Windows denied access. Nothing was exported; choose another location and try again.'; }); await exp();
  await page.waitForFunction(() => /PDF export failed\. Cannot write in C:\/o/.test(document.body.innerText), null, { timeout: 30000 }).then(() => ok(true, 'a write failure is shown with the actionable reason'), () => ok(false, 'a write failure is shown with the actionable reason'));
  await page.evaluate(() => { window.__runError = null; window.__runResult = { cancelled: true, path: '', pages: 0, bytes: 0, widthIn: 0, heightIn: 0, layoutMs: 0, writeMs: 0 }; }); await exp();
  await page.waitForFunction(() => /cancelled; no file was written or changed/.test(document.body.innerText), null, { timeout: 30000 }).then(() => ok(true, 'cancelling during the export says nothing was written'), () => ok(false, 'cancelling during the export says nothing was written'));
  // unsaved edits are exported (the export shows what the preview shows)
  await page.evaluate(() => { window.__runError = null; window.__runResult = null; window.__choose = undefined; window.__req = null; });
  await page.locator('.cm-content:visible').first().click(); await page.keyboard.press('Control+End'); await page.keyboard.insertText('\n\nDRAFTONLY123 unsaved words\n');
  await exp(); await page.waitForFunction(() => window.__req, null, { timeout: 30000 });
  ok(/DRAFTONLY123/.test(await page.evaluate(() => window.__req.body)), 'unsaved manuscript edits are part of the exported publication');
  ok(errs.length === 0, 'no page errors', errs.slice(0, 2).join(' | '));
  // Named @page sizes: the layout engine lays every page out at the book's one size, in the preview and in the export alike.
  {
    const ep = await b.newPage(); const req = { body: '<section class="doc"><p>First page text.</p></section><section class="doc wide" style="page:wide"><p>Second size text.</p></section>', css: '@page { size: letter; margin: 0.5in } @page wide { size: a4 landscape; margin: 0.5in } .wide { page: wide; break-before: page }' };
    await ep.addInitScript((req) => { window.__reports = []; window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, args) => { if (cmd === 'pdf_export_take_job') return { body: req.body, css: req.css }; if (cmd === 'pdf_export_report') { window.__reports.push(args.report); return null; } return null; } }; }, req);
    await ep.goto('http://127.0.0.1:4173/export-frame.html'); await ep.waitForFunction(() => window.__reports.length, null, { timeout: 120000 });
    const r = (await ep.evaluate(() => window.__reports))[0]; await ep.close();
    ok(r.ok === true && r.pages === 2 && Math.round(r.widthPx) === 816 && Math.round(r.heightPx) === 1056, 'a named @page size does not change the page size: the export has the one size the preview shows', JSON.stringify(r));
  }
  await b.close(); console.log(fails ? 'SOME FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
