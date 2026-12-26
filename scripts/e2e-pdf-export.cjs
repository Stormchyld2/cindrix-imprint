// PDF export in Chromium with mocked Tauri: the app's real export UI builds the job, the real export page (Paged.js) lays it out,
// Chromium prints it (stand-in for WebView2), and the PDF is inspected with pdf.js. Not native proof; scripts/native-pdf-check.cjs does the native part.
const { chromium } = require('playwright'); const fs = require('fs'); const zlib = require('zlib'); const path = require('path');
const OUT = process.env.PDF_OUT || '/tmp/exp/pdf'; fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? ' ' + x : '')); if (!c) fails++; };
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, rgb) { const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(4); o.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([o, b, c]); }; const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1); raw[i] = 0; raw[i + 1 + x * 3] = rgb[0]; raw[i + 2 + x * 3] = rgb[1]; raw[i + 3 + x * 3] = rgb[2]; } const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); }
const SIZES = { letter: [612, 792], a4: [595.28, 841.89], a5: [419.53, 595.28] };
const words = (from, n) => Array.from({ length: n }, (_, i) => 'W' + String(from + i).padStart(6, '0')).join(' ');
function manuscript() {
  let w = 0; const take = (n) => { const s = words(w, n); w += n; return s; };
  const title = `# Export Test Book\n\nTITLEPAGE ${take(30)}\n`;
  const ch1 = `# Chapter One\n\n${take(400)}\n\n${take(400)}\n\n![fig](artwork/fig.png){width=50 align=center caption="Figure caption CAPONE"}\n\n${take(300)}\n\n| Row | Value |\n|---|---|\n${Array.from({ length: 90 }, (_, i) => `| ROW${String(i).padStart(3, '0')} | v${i} |`).join('\n')}\n\n${take(300)}\n`;
  const ch2 = `# Chapter Two\n\nCOLA ${take(60)}\n\\column\nCOLB ${take(60)}\n\n${take(200)}\n\nPGBEFORE ${take(40)}\n\\pagebreak\nPGAFTER ${take(40)}\n\n${take(900)}\n\nENDMARK\n`;
  return { drafts: [title, ch1, ch2], sections: [{ path: 't.md', type: 'title', title: 'Title' }, { path: 'c1.md', type: 'chapter', title: 'Chapter One' }, { path: 'c2.md', type: 'chapter', title: 'Chapter Two' }], total: w };
}
const CSS = `@page { margin: 0.75in; @bottom-center { content: counter(page); } @top-center { content: string(chap); } }\n@page :left { margin-left: 1in; margin-right: 0.5in; }\n@page :right { margin-left: 0.5in; margin-right: 1in; }\nh1 { string-set: chap content(text); }\nbody { font-family: Georgia, serif; font-size: 11pt; }\ntable { width: 100%; border-collapse: collapse; } td, th { border: 1px solid #888; padding: 2px 4px; }\n`;
(async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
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
          case 'read_artwork': return args.path === 'artwork/fig.png' ? art : (() => { throw 'missing'; })();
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
    const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: true }).promise;
    ok(doc.numPages === previewPages, `[${size}] PDF page count equals the preview`, `${doc.numPages} vs ${previewPages}`);
    const [ew, eh] = SIZES[size]; let sizeOk = true, texts = [], items = [], imgs = 0;
    for (let i = 1; i <= doc.numPages; i++) { const p = await doc.getPage(i); const [x0, y0, x1, y1] = p.view; if (Math.abs(x1 - ew) > 1.5 || Math.abs(y1 - eh) > 1.5) sizeOk = false;
      const tc = await p.getTextContent(); items.push(tc.items.filter((t) => t.str.trim())); texts.push(tc.items.map((t) => t.str).join(' '));
      const ops = await p.getOperatorList(); imgs += ops.fnArray.filter((f) => f === pdfjs.OPS.paintImageXObject || f === pdfjs.OPS.paintInlineImageXObject).length; }
    ok(sizeOk, `[${size}] every PDF page is ${ew} x ${eh} pt`);
    const all = texts.join(' ').match(/W\d{6}/g) || [];
    const idx = all.map((t) => Number(t.slice(1))); ok(all.length === m.total && new Set(all).size === m.total, `[${size}] every word is in the PDF exactly once`, `${all.length}/${m.total}`);
    let pageOrder = true, prevMax = -1; for (const t of texts) { const ws = (t.match(/W\d{6}/g) || []).map((x) => Number(x.slice(1))); if (!ws.length) continue; if (Math.min(...ws) < prevMax) pageOrder = false; prevMax = Math.max(...ws); } ok(pageOrder, `[${size}] pages hold the text in reading order`);
    ok(/CAPONE/.test(texts.join(' ')), `[${size}] image caption is in the PDF`); ok(imgs >= 1, `[${size}] the artwork is embedded as an image`, String(imgs));
    const rows = new Set((texts.join(' ').match(/ROW\d{3}/g) || [])); ok(rows.size === 90, `[${size}] all 90 table rows are present`, String(rows.size));
    const footer = items.map((its, i) => i === 0 || its.some((t) => t.str.trim() === String(i + 1) && t.transform[5] < 70)); ok(footer.every(Boolean), `[${size}] every page shows its own book-wide page number`, footer.map((f, i) => f ? '' : i + 1).filter(Boolean).join(','));
    const header = items.slice(1).filter((its) => its.some((t) => /Chapter (One|Two)/.test(t.str) && t.transform[5] > eh - 90)).length; ok(header >= doc.numPages - 3, `[${size}] running headers repeat on the pages`, `${header}/${doc.numPages - 1}`);
    // mirrored margins: recto pages (odd) have the narrow left margin, verso pages (even) the wide one
    const minX = (its) => Math.min(...its.filter((t) => t.transform[5] > 80 && t.transform[5] < eh - 80).map((t) => t.transform[4]));
    const k = ew / 612, a = [3, 5, 7].filter((n) => n <= doc.numPages).map((n) => minX(items[n - 1])), c = [2, 4, 6].filter((n) => n <= doc.numPages).map((n) => minX(items[n - 1]));
    ok(a.length && c.length && Math.min(...c) - Math.max(...a) > 20 * k, `[${size}] mirrored margins: verso inner margin is wider than recto`, `recto x ${a.map((x) => x.toFixed(0))} verso x ${c.map((x) => x.toFixed(0))}`);
    const find = (re) => { for (let i = 0; i < items.length; i++) { const t = items[i].find((t) => re.test(t.str)); if (t) return { page: i + 1, x: t.transform[4], y: t.transform[5] }; } return null; };
    const ca = find(/COLA/), cb = find(/COLB/); ok(ca && cb && ca.page === cb.page && cb.x - ca.x > 80 * k, `[${size}] explicit column break moves text to the second column`, JSON.stringify([ca, cb]));
    const pb = find(/PGBEFORE/), pa = find(/PGAFTER/); ok(pb && pa && pa.page > pb.page && pa.y > eh - 120, `[${size}] explicit page break starts a new page at the top`, JSON.stringify([pb, pa]));
    ok(/ENDMARK/.test(texts[texts.length - 1]), `[${size}] the last page ends with the last text`);
  }
  // UI behaviours: cancelled dialog, failure messages, overwrite flag
  const page = await b.newPage({ viewport: { width: 1700, height: 1000 } }); page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(({ m, CSS }) => { const book = { schemaVersion: 1, id: 't', title: 'Export Test', css: 'book.css', layout: { columns: 1, columnGap: '0.3in', columnRule: false, chapterStart: 'page' }, sections: m.sections }; window.__calls = []; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, args) => { window.__calls.push(cmd); switch (cmd) { case 'open_book': return { book, drafts: m.drafts, stylesheet: CSS, root: '/b', manifest: '{}' }; case 'artwork_list': case 'list_artwork': case 'external_changes': return []; case 'read_artwork': throw 'missing';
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
  ok(errs.length === 0, 'no page errors', errs.slice(0, 2).join(' | '));
  await b.close(); console.log(fails ? 'SOME FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
