// Word export through the real UI in Chromium with mocked Tauri: the app builds the .docx, the mock captures the bytes sent to the
// native writer, and the package is inspected. Not native proof; the native check opens the file written by the real app.
const { chromium } = require('playwright'); const fs = require('fs');
const { unzipSync, strFromU8 } = require('fflate');
const OUT = process.env.PDF_OUT || '/tmp/exp/docx'; fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? ' ' + x : '')); if (!c) fails++; };
const { png, manuscript, CSS } = require('./lib-pdf-fixture.cjs');
(async () => {
  const b = await chromium.launch(); const errs = []; const m = manuscript(); const art = [...png(300, 200, [200, 40, 40])];
  const page = await b.newPage({ viewport: { width: 1700, height: 1000 } }); page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(({ m, CSS, art }) => {
    const book = { schemaVersion: 1, id: 't', title: 'Export Test', css: 'book.css', layout: { columns: 2, columnGap: '0.3in', columnRule: false, chapterStart: 'page', pageSize: 'a5' }, sections: m.sections };
    window.__calls = []; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, args, opts) => { window.__calls.push(cmd);
      switch (cmd) { case 'open_book': return { book, drafts: m.drafts, stylesheet: CSS, root: '/b', manifest: '{}' };
        case 'artwork_list': case 'list_artwork': case 'external_changes': return [];
        case 'read_artwork': case 'read_image': return args.path === 'artwork/fig.png' ? art : (() => { throw 'missing'; })();
        case 'docx_choose': return window.__choose === undefined ? { path: 'C:/out/Export Test.docx', existed: false } : window.__choose;
        case 'docx_write': if (window.__writeError) throw window.__writeError; window.__bytes = Array.from(args); window.__hdr = opts && opts.headers; return { path: decodeURIComponent(opts.headers['x-dest']), bytes: args.length };
        default: return null; } } };
  }, { m, CSS, art });
  await page.goto('http://127.0.0.1:4173/'); await page.getByRole('button', { name: /Open book/ }).first().click(); await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /Publishing/ }).first().click();
  await page.getByRole('button', { name: 'Export selected to Word' }).click();
  await page.waitForFunction(() => window.__bytes, null, { timeout: 60000 }).catch(() => {});
  const bytes = await page.evaluate(() => window.__bytes); const hdr = await page.evaluate(() => window.__hdr);
  ok(!!bytes, 'the app builds a Word document and hands it to the native writer'); if (!bytes) { await b.close(); process.exit(1); }
  fs.writeFileSync(OUT + '/export.docx', Buffer.from(bytes));
  const files = unzipSync(Uint8Array.from(bytes)); const doc = strFromU8(files['word/document.xml']);
  ok(decodeURIComponent(hdr['x-dest']) === 'C:/out/Export Test.docx' && hdr['x-overwrite'] === '0', 'destination and no-overwrite reach the writer');
  ok(Object.keys(files).includes('word/document.xml') && /<w:tbl>/.test(doc), 'the file is a real Office Open XML package with an editable table');
  const text = [...doc.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((x) => x[1]).join(' ');
  const words = [...new Set(m.drafts.join(' ').match(/W\d{6}/g))]; const missing = words.filter((w) => !text.includes(w)); const once = words.filter((w) => text.split(w).length - 1 !== 1);
  ok(!missing.length && !once.length, `every manuscript word appears exactly once in the Word text (${words.length})`, `missing=${missing.slice(0, 3)} repeated=${once.slice(0, 3)}`);
  const pos = ['CAPONE', 'COLA', 'COLB', 'PGBEFORE', 'PGAFTER', 'ENDMARK'].map((t) => text.indexOf(t)); ok(pos.every((p) => p >= 0) && [...pos].sort((a, c) => a - c).join() === pos.join(), 'caption, column, page-break markers and the last text are present and in order');
  ok((doc.match(/<w:tr[ >]/g) || []).length >= 90, 'all 90 table rows are native rows'); ok(/<w:br w:type="page"\/>/.test(doc) && /<w:br w:type="column"\/>/.test(doc) && /w:num="2"/.test(doc), 'page and column breaks and the two-column section are native');
  ok(Object.keys(files).some((f) => /^word\/media\//.test(f)), 'the picture is embedded in the file');
  ok(/Exported \d+ documents? to Word/.test(await page.textContent('.app-status .msg')) && (await page.locator('.banner.warn li').count()) > 0, 'the result and the compatibility notes are shown');
  // cancelled dialog and write failure
  await page.evaluate(() => { window.__choose = null; window.__bytes = null; }); await page.getByRole('button', { name: 'Export selected to Word' }).click(); await page.waitForTimeout(800);
  ok(/cancelled; nothing was written/.test(await page.textContent('.app-status .msg')) && !(await page.evaluate(() => window.__bytes)), 'a cancelled save dialog writes nothing');
  await page.evaluate(() => { window.__choose = { path: 'C:/out/x.docx', existed: true }; window.__writeError = 'Could not replace C:/out/x.docx: Windows denied access.'; });
  await page.getByRole('button', { name: 'Export selected to Word' }).click(); await page.waitForTimeout(1500);
  ok(/Word export failed.*denied access/.test(await page.textContent('.app-status .msg')), 'a write failure is reported with its cause');
  ok(!errs.length, 'no page errors', errs.join('|'));
  await b.close(); console.log(fails ? 'SOME FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
