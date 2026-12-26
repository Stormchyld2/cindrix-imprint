// Native PDF export validation on the REAL Tauri app (WebView2 over CDP) and the real Windows file system. The exported files are
// opened with pdf.js and checked against the source publication; "the export command succeeded" is never the evidence.
// The cdp-validation build reads the save-dialog answer from <IMPRINT_VALIDATION_ROOT>/export-dialog.json (a script cannot drive a native dialog).
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); } const { chromium } = pw;
const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const { png, manuscript, CSS, verifyPdf } = require('./lib-pdf-fixture.cjs');
const ROOT = process.env.IMPRINT_VALIDATION_ROOT, REPORT = process.argv[2] || 'native-pdf.txt';
const out = []; const log = (m) => { out.push(m); console.log(m); };
(async () => {
  let ok = true; const check = (name, pass, extra = '') => { log(`${pass ? 'PASS' : 'FAIL'} ${name} ${extra}`); ok = ok && !!pass; };
  if (!ROOT) throw new Error('IMPRINT_VALIDATION_ROOT is not set');
  const endpoint = 'http://127.0.0.1:' + Number(process.env.IMPRINT_CDP_PORT);
  let version; for (let i = 0; i < 45 && !version; i++) { try { const r = await fetch(endpoint + '/json/version', { signal: AbortSignal.timeout(1500) }); if (r.ok) { const v = await r.json(); if (v.webSocketDebuggerUrl) version = v; } } catch {} if (!version) await new Promise((r) => setTimeout(r, 1000)); }
  if (!version) throw new Error('CDP listener initialization failure');
  const browser = await chromium.connectOverCDP(endpoint, { timeout: 15000 });
  let page; for (let i = 0; i < 30 && !page; i++) { page = browser.contexts().flatMap((c) => c.pages()).find((p) => /^(https?:\/\/tauri\.localhost|tauri:\/\/localhost)/.test(p.url())); if (!page) await new Promise((r) => setTimeout(r, 1000)); }
  if (!page) throw new Error('No Imprint application page found');
  const errors = [], external = [];
  page.on('pageerror', (e) => { errors.push(String(e)); log('pageerror: ' + (e.stack || e)); }); page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); log('console: ' + m.text()); } });
  // every request any page of the app makes; only the app's own origins, ipc, blob: and data: are allowed
  browser.contexts()[0].on('request', (r) => { const u = r.url(); if (!/^(https?:\/\/(tauri|ipc|asset)\.localhost|tauri:|ipc:|blob:|data:|about:|devtools:|chrome-extension:)/.test(u)) external.push(u); });
  const shot = (name) => page.screenshot({ path: REPORT.replace(/\.txt$/, '') + '.' + name + '.png' }).catch(() => {});
  const wait = (ms) => page.waitForTimeout(ms);
  const until = async (fn, arg, timeout = 60000) => { const end = Date.now() + timeout; for (;;) { if (await page.evaluate(fn, arg)) return true; if (Date.now() > end) throw new Error('timed out waiting for ' + fn.toString().replace(/\s+/g, ' ').slice(0, 110)); await wait(300); } };
  const section = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: steps ran`, false, String(e.message || e).split('\n').slice(0, 4).join(' | ').slice(0, 700)); await shot('FAILED-' + name.replace(/\W+/g, '-')); log('page text: ' + (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500)); } };
  const LIB = path.join(ROOT, 'library'), OUTDIR = path.join(ROOT, 'pdf-out'); fs.mkdirSync(OUTDIR, { recursive: true });
  const BOOK = () => path.join(LIB, fs.readdirSync(LIB).find((d) => fs.existsSync(path.join(LIB, d, 'book.json'))));
  const DIALOG = path.join(ROOT, 'export-dialog.json');
  const dialog = (o) => fs.writeFileSync(DIALOG, JSON.stringify(o));
  const msg = () => page.locator('.app-status .msg').innerText().catch(() => '');
  const settle = async () => { await wait(800); await until(() => /Paged\.js: Rendered/.test(document.querySelector('.header-status')?.textContent || '') && /pages? ·/.test(document.querySelector('.page-info')?.textContent || ''), null, 300000); await wait(400); };
  const writeBook = ({ docs, sections, size, css = CSS, columns = 2 }) => {
    const dir = BOOK(), ed = path.join(dir, 'manuscript', 'export'); fs.rmSync(ed, { recursive: true, force: true }); fs.mkdirSync(ed, { recursive: true }); fs.mkdirSync(path.join(dir, 'artwork'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'artwork', 'fig.png'), png(300, 200, [200, 40, 40]));
    docs.forEach((d, i) => fs.writeFileSync(path.join(ed, sections[i].path), d));
    const bj = JSON.parse(fs.readFileSync(path.join(dir, 'book.json'), 'utf8'));
    bj.sections = sections.map((s) => ({ ...s, path: 'manuscript/export/' + s.path })); bj.layout = { columns, columnGap: '0.3in', columnRule: false, chapterStart: 'page', pageSize: size };
    fs.writeFileSync(path.join(dir, 'book.json'), JSON.stringify(bj, null, 2)); fs.writeFileSync(path.join(dir, 'book.css'), css);
  };
  const openAndSettle = async () => {
    await page.reload(); await wait(2500);
    await page.getByRole('button', { name: /Dashboard/ }).first().click(); await wait(500);
    await page.locator('.book-grid button', { hasText: 'Native Art' }).first().click({ timeout: 30000 });
    await page.getByRole('button', { name: /Workspace/ }).first().click(); await wait(800);
    await page.locator('select[aria-label="Preview scope"]').selectOption('book').catch(() => {});
    await settle();
    return Number(/(\d+) pages?/.exec(await page.locator('.page-info').innerText())[1]);
  };
  const exportNow = async (timeout = 600000) => { const t0 = Date.now(); await page.locator('button[aria-label="Export PDF"]').first().click(); await until(() => /Exported \d+ page|PDF export failed|cancelled/.test(document.querySelector('.app-status .msg')?.textContent || ''), null, timeout); return { text: await msg(), ms: Date.now() - t0 }; };
  const visibleFrame = async () => { const h = await page.locator('iframe[src*="preview-frame"][style*="visibility: visible"]').first().elementHandle({ timeout: 5000 }); const f = await h.contentFrame(); await h.dispose(); return f; };
  const breakFacts = async () => (await visibleFrame()).evaluate(() => { const at = (re) => { const p = [...document.querySelectorAll('.pagedjs_page_content p')].find((e) => re.test(e.textContent)); if (!p) return null; const pg = p.closest('.pagedjs_page'), r = p.getBoundingClientRect(), pr = pg.getBoundingClientRect(); return { page: Number(pg.dataset.pageNumber), x: Math.round(r.left - pr.left), y: Math.round(r.top - pr.top), w: Math.round(r.width) }; }; const br = document.querySelector('.column-break'); const b = br && br.getBoundingClientRect(), pg = br && br.closest('.pagedjs_page').getBoundingClientRect(); return { cola: at(/^COLA/), colb: at(/^COLB/), brk: b && { x: Math.round(b.left - pg.left), y: Math.round(b.top - pg.top), w: Math.round(b.width), h: Math.round(b.height) } }; });
  const pdfTemps = () => fs.readdirSync(OUTDIR).filter((f) => /imprint-export/.test(f));
  const m = manuscript(); const sections = m.sections.map((s, i) => ({ ...s, path: ['00-title.md', '01-one.md', '02-two.md'][i] }));
  let letterPreview = 0;

  for (const size of ['letter', 'a4', 'a5']) {
    await section(`export ${size}`, async () => {
      writeBook({ docs: m.drafts, sections, size });
      const previewPages = await openAndSettle(); if (size === 'letter') letterPreview = previewPages;
      log(`[${size}] preview break facts (page-relative px): ` + JSON.stringify(await breakFacts().catch((e) => String(e))));
      const dest = path.join(OUTDIR, `native-${size}.pdf`); fs.rmSync(dest, { force: true }); dialog({ path: dest });
      const r = await exportNow(); log(`[${size}] export: ${r.text} (${r.ms} ms)`); await shot('export-' + size);
      check(`[${size}] the app reports a finished export`, /Exported \d+ pages?/.test(r.text), r.text);
      check(`[${size}] the PDF file exists, is a real PDF, and no temporary file is left behind`, fs.existsSync(dest) && fs.readFileSync(dest).subarray(0, 5).toString() === '%PDF-' && !pdfTemps().length, fs.existsSync(dest) ? fs.statSync(dest).size + ' bytes' : 'missing');
      if (fs.existsSync(dest)) await verifyPdf(dest, { size, previewPages, total: m.total }, (c, msg, extra) => check(msg, c, extra));
    });
  }

  await section('destination conflicts and write failures', async () => {
    writeBook({ docs: m.drafts, sections, size: 'letter' }); await openAndSettle();
    const dest = path.join(OUTDIR, 'conflict.pdf'); fs.writeFileSync(dest, Buffer.from('%PDF-1.4\nORIGINAL-FILE-CONTENT\n')); const original = fs.readFileSync(dest);
    // 1. a file exists but the user did not confirm replacing it: never silently overwritten
    dialog({ path: dest }); let r = await exportNow();
    check('an existing PDF is not replaced unless the user confirmed it', /failed/.test(r.text) && /already exists/.test(r.text) && fs.readFileSync(dest).equals(original), r.text);
    // 2. confirmed replace works and the new file is a complete PDF
    dialog({ path: dest, confirmedOverwrite: true }); await page.reload(); await openAndSettle(); r = await exportNow();
    check('a confirmed replacement writes the complete new PDF', /Exported \d+ page/.test(r.text) && !fs.readFileSync(dest).equals(original) && fs.readFileSync(dest).subarray(0, 5).toString() === '%PDF-' && !pdfTemps().length, r.text);
    const good = fs.readFileSync(dest);
    // 3. destination folder does not exist
    dialog({ path: path.join(OUTDIR, 'no-such-folder', 'x.pdf') }); await page.reload(); await openAndSettle(); r = await exportNow();
    check('a missing destination folder gives an actionable error and writes nothing', /failed/.test(r.text) && /does not exist/.test(r.text) && !fs.existsSync(path.join(OUTDIR, 'no-such-folder')), r.text);
    // 3b. extended-length destination: a folder path well past 260 characters, written with the \\?\ prefix
    {
      let long = OUTDIR; while (long.length < 300) long = path.join(long, 'extended-length-folder-' + String(long.length).padStart(4, '0'));
      const ext = '\\\\?\\' + long; fs.mkdirSync(ext, { recursive: true });
      const extDest = ext + '\\long-path.pdf'; dialog({ path: extDest }); await page.reload(); await openAndSettle(); r = await exportNow();
      const ok = fs.existsSync(extDest) && fs.readFileSync(extDest).subarray(0, 5).toString() === '%PDF-' && fs.readdirSync(ext).every((f) => !/imprint-export/.test(f));
      check('an extended-length (\\\\?\\, more than 300 characters) destination exports a complete PDF', /Exported \d+ page/.test(r.text) && ok, `${long.length} chars; ${r.text}`);
    }
    // 4. the destination is read-only: replacing fails, the original stays
    fs.chmodSync(dest, 0o444); dialog({ path: dest, confirmedOverwrite: true }); await page.reload(); await openAndSettle(); r = await exportNow();
    check('a read-only destination is reported and the existing file is untouched', /failed/.test(r.text) && fs.readFileSync(dest).equals(good) && !pdfTemps().length, r.text);
    fs.chmodSync(dest, 0o666);
    // 5. the destination is open in another program (exclusive lock)
    const lock = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${dest.replace(/'/g, "''")}','Open','ReadWrite','None'); Start-Sleep -Seconds 60`], { stdio: 'ignore' }); await wait(3000);
    try { dialog({ path: dest, confirmedOverwrite: true }); await page.reload(); await openAndSettle(); r = await exportNow();
      check('a PDF locked by another program is reported (no crash, no partial file) and the original stays', /failed/.test(r.text) && !pdfTemps().length, r.text); } finally { lock.kill(); await wait(1500); }
    check('the locked file still has its previous complete content', fs.readFileSync(dest).equals(good));
    // 6. cancelling the save dialog
    dialog({ cancel: true }); await page.reload(); await openAndSettle(); await page.locator('button[aria-label="Export PDF"]').first().click(); await until(() => /cancelled; nothing was written/.test(document.querySelector('.app-status .msg')?.textContent || ''), null, 30000);
    check('cancelling the save dialog starts no export and writes nothing', true);
    // the app still works after all of that
    const again = path.join(OUTDIR, 'after-errors.pdf'); dialog({ path: again }); await page.reload(); await openAndSettle(); r = await exportNow();
    check('a normal export still works after every failure above', /Exported \d+ page/.test(r.text) && fs.existsSync(again), r.text);
  });

  await section('large publication: performance, cancellation, completeness', async () => {
    const N = Number(process.env.PDF_LARGE_CHAPTERS || 60), PARAS = 14; let w = 0; const docs = [], secs = [];
    for (let c = 0; c < N; c++) { let d = `# Chapter ${c + 1}\n\n`; for (let p = 0; p < PARAS; p++) { d += Array.from({ length: 60 }, () => 'W' + String(w++).padStart(6, '0')).join(' ') + '\n\n'; } docs.push(d); secs.push({ path: `c${String(c + 1).padStart(2, '0')}.md`, type: 'chapter', title: `Chapter ${c + 1}` }); }
    writeBook({ docs, sections: secs, size: 'letter' }); const t0 = Date.now(); const previewPages = await openAndSettle(); log(`large: preview of ${previewPages} pages in ${Date.now() - t0} ms (reload + open + whole-book render)`);
    // cancellation during layout
    const dest = path.join(OUTDIR, 'large-cancelled.pdf'); dialog({ path: dest }); await page.locator('button[aria-label="Export PDF"]').first().click(); await until(() => !!document.querySelector('[aria-label="Exporting PDF"]'), null, 20000);
    check('a progress dialog with a Cancel button is shown while exporting', await page.getByRole('button', { name: 'Cancel export' }).count() === 1); await shot('export-progress');
    await wait(500); await page.getByRole('button', { name: 'Cancel export' }).click({ timeout: 15000 });
    await until(() => /cancelled; no file was written or changed|PDF export failed/.test(document.querySelector('.app-status .msg')?.textContent || ''), null, 120000);
    check('cancelling a running export leaves no PDF and no temporary file', !fs.existsSync(dest) && !pdfTemps().length && /cancelled/.test(await msg()), await msg());
    // the full export
    const full = path.join(OUTDIR, 'large.pdf'); dialog({ path: full }); await page.reload(); await openAndSettle(); const r = await exportNow(1800000); log(`large export: ${r.text} (${r.ms} ms wall)`);
    check(`large publication exports (${previewPages} pages)`, /Exported \d+ pages/.test(r.text) && fs.existsSync(full), r.text);
    if (fs.existsSync(full)) {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(full)), useSystemFonts: true }).promise;
      check('large PDF has as many pages as the preview', doc.numPages === previewPages, `${doc.numPages} vs ${previewPages}`);
      let all = []; for (let i = 1; i <= doc.numPages; i++) { const tc = await (await doc.getPage(i)).getTextContent(); all.push(...(tc.items.map((t) => t.str).join(' ').match(/W\d{6}/g) || [])); }
      let monotone = true, prev = -1; for (let i = 1; i <= doc.numPages; i++) { const tc = await (await doc.getPage(i)).getTextContent(); const ws = (tc.items.map((t) => t.str).join(' ').match(/W\d{6}/g) || []).map((x) => Number(x.slice(1))); if (ws.length) { if (Math.min(...ws) < prev) monotone = false; prev = Math.max(...ws); } }
      check('large PDF holds every word exactly once', all.length === N * PARAS * 60 && new Set(all).size === all.length, `${all.length}/${N * PARAS * 60}`);
      check('large PDF pages are in reading order', monotone);
      if (!monotone) {
        // diagnose: is the disorder already in the live preview's layout, or only in the printed PDF?
        let prev2 = -1; const badPdf = [];
        for (let i = 1; i <= doc.numPages; i++) { const tc = await (await doc.getPage(i)).getTextContent(); const ws = (tc.items.map((t) => t.str).join(' ').match(/W\d{6}/g) || []).map((x) => Number(x.slice(1))); if (!ws.length) continue; if (Math.min(...ws) < prev2) badPdf.push([i, Math.min(...ws), Math.max(...ws), prev2]); prev2 = Math.max(...ws); }
        log('large PDF pages out of order [page, min, max, previous max]: ' + JSON.stringify(badPdf.slice(0, 8)) + ` (${badPdf.length} total)`);
        const dom = await (await visibleFrame()).evaluate(() => { const pg = [...document.querySelectorAll('.pagedjs_page')]; let prev = -1; const bad = []; pg.forEach((p, i) => { const ws = (p.innerText.match(/W\d{6}/g) || []).map((x) => +x.slice(1)); if (!ws.length) return; if (Math.min(...ws) < prev) bad.push([i + 1, Math.min(...ws), Math.max(...ws), prev]); prev = Math.max(...ws); }); return { pages: pg.length, bad: bad.slice(0, 8), n: bad.length }; });
        log('live preview DOM pages out of order: ' + JSON.stringify(dom));
        if (dom.n) { const pn = dom.bad[0][0]; log(`live preview structure of pages ${pn - 2}..${pn} (data-src, split flags, word range, fragment rects page-relative):\n` + (await (await visibleFrame()).evaluate((pn) => [...document.querySelectorAll('.pagedjs_page')].slice(pn - 3, pn).map((p, i) => { const pr = p.getBoundingClientRect(), c = p.querySelector('.pagedjs_page_content'), cr = c.getBoundingClientRect(); const cs = getComputedStyle(c.firstElementChild || c); return 'PAGE ' + (pn - 2 + i) + ' content[' + Math.round(cr.left - pr.left) + ',' + Math.round(cr.top - pr.top) + ',' + Math.round(cr.width) + ',' + Math.round(cr.height) + '] cols=' + cs.columnCount + ' h=' + cs.height + '\n' + [...p.querySelectorAll('.pagedjs_page_content [data-src]')].map((e) => { const ws = e.innerText.match(/W\d{6}/g) || []; return '  ' + e.tagName + '#' + e.dataset.src + (e.dataset.splitFrom ? ' splitFrom' : '') + (e.dataset.splitTo ? ' splitTo' : '') + ' ' + (ws.length ? ws[0] + '..' + ws.at(-1) : '') + ' rects[' + [...e.getClientRects()].map((r) => [Math.round(r.left - pr.left), Math.round(r.top - pr.top), Math.round(r.width), Math.round(r.height)].join(',')).join(' | ') + ']'; }).join('\n'); }).join('\n'), pn)));
        }
        if (badPdf.length) { const pn = badPdf[0][0]; const tc = await (await doc.getPage(pn)).getTextContent(); log(`PDF page ${pn} first/last words by position: ` + JSON.stringify(tc.items.filter((t) => /W\d{6}/.test(t.str)).map((t) => [t.str.slice(0, 7), Math.round(t.transform[4]), Math.round(t.transform[5])]).filter((_, k, a) => k < 6 || k > a.length - 4))); }
      }
      log(`large: ${doc.numPages} pages, ${(fs.statSync(full).size / 1048576).toFixed(2)} MB, export wall time ${r.ms} ms`);
    }
  });

  await section('Word (.docx) export from the real app', async () => {
    const { unzipSync, strFromU8 } = require('fflate');
    const exportWordNow = async (timeout = 900000) => {
      const t0 = Date.now(), prev = await msg();
      await page.getByRole('button', { name: /Publishing/ }).first().click(); await wait(500); await page.getByRole('button', { name: 'Export selected to Word' }).click();
      for (;;) { const t = await msg(); if (t !== prev && /Exported \d+ documents? to Word|Word export failed|cancelled/.test(t)) return { text: t, ms: Date.now() - t0 }; if (Date.now() - t0 > timeout) return { text: 'TIMEOUT: ' + t, ms: Date.now() - t0 }; await wait(300); }
    };
    const inspect = (file, words) => {
      const files = unzipSync(new Uint8Array(fs.readFileSync(file))); const doc = strFromU8(files['word/document.xml']);
      const text = [...doc.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((x) => x[1]).join(' '); const found = text.match(/W\d{6}/g) || [];
      return { files, doc, text, found, once: new Set(found).size === found.length && (!words || found.length === words) };
    };
    // 1. the fixture publication (chapters, columns, table, caption, picture, breaks)
    writeBook({ docs: m.drafts, sections, size: 'a4' }); await openAndSettle();
    const small = path.join(OUTDIR, 'native-fixture.docx'); fs.rmSync(small, { force: true }); dialog({ path: small });
    let r = await exportWordNow(); log(`word fixture: ${r.text} (${r.ms} ms)`);
    check('Word export reports a finished export', /Exported \d+ documents? to Word/.test(r.text), r.text);
    check('the .docx exists and no temporary file is left behind', fs.existsSync(small) && !pdfTemps().length, fs.existsSync(small) ? fs.statSync(small).size + ' bytes' : 'missing');
    if (fs.existsSync(small)) {
      const x = inspect(small); const total = (m.drafts.join(' ').match(/W\d{6}/g) || []).length;
      check('Word file is a real package with the main document, styles and numbering', ['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml'].every((f) => x.files[f]));
      check('every manuscript word is in the Word text exactly once', x.found.length === total && new Set(x.found).size === total, `${x.found.length}/${total}`);
      check('Word text keeps the manuscript order', x.found.every((w, i) => i === 0 || w >= x.found[i - 1]));
      check('Word file has native tables with all 90 rows, a caption, an embedded picture, page and column breaks', (x.doc.match(/<w:tr[ >]/g) || []).length >= 90 && x.text.includes('CAPONE') && Object.keys(x.files).some((f) => /^word\/media\//.test(f)) && /w:type="page"/.test(x.doc) && /w:type="column"/.test(x.doc));
      check('Word file has the A4 page size and two-column section', /w:w="11906"/.test(x.doc) && /w:num="2"/.test(x.doc));
    }
    // 2. an existing file is not replaced without confirmation
    const before = fs.existsSync(small) ? fs.readFileSync(small) : Buffer.alloc(0); dialog({ path: small }); r = await exportWordNow();
    check('Word export does not replace an existing file that was not confirmed', fs.readFileSync(small).equals(before) && /failed|appeared/.test(r.text), r.text);
    dialog({ cancel: true }); r = await exportWordNow(); check('cancelling the Word save dialog writes nothing', /cancelled; nothing was written/.test(r.text), r.text);
    // 3. a 300 to 350 page publication (about 330 pages in the PDF layout)
    const N = Number(process.env.WORD_LARGE_CHAPTERS || 110), PARAS = 14; let w = 0; const docs = [], secs = [];
    for (let c = 0; c < N; c++) { let d = `# Chapter ${c + 1}\n\n`; for (let p = 0; p < PARAS; p++) { d += Array.from({ length: 60 }, () => 'W' + String(w++).padStart(6, '0')).join(' ') + '\n\n'; } docs.push(d); secs.push({ path: `c${String(c + 1).padStart(3, '0')}.md`, title: `Chapter ${c + 1}`, type: 'chapter' }); }
    writeBook({ docs, sections: secs, size: 'letter' }); await openAndSettle();
    const big = path.join(OUTDIR, 'native-large.docx'); fs.rmSync(big, { force: true }); dialog({ path: big });
    r = await exportWordNow(1800000); log(`word large (${N} chapters, ${w} words): ${r.text} (${r.ms} ms)`);
    check(`a ${N}-chapter publication exports to Word`, /Exported \d+ documents? to Word/.test(r.text) && fs.existsSync(big), r.text);
    if (fs.existsSync(big)) { const x = inspect(big, w); check('large Word file holds every word exactly once, in order', x.found.length === w && x.once && x.found.every((q, i) => i === 0 || q >= x.found[i - 1]), `${x.found.length}/${w}`); log(`word large file: ${(fs.statSync(big).size / 1048576).toFixed(2)} MB`); }
  });
  await section('print PDF export from the real app (page boxes, bleed, PDF/X-4 structure, CMYK)', async () => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const icc = path.join(ROOT, 'synthetic-cmyk.icc'); fs.copyFileSync(path.join(__dirname, '..', 'src-tauri', 'tests-data', 'synthetic-cmyk.icc'), icc);
    const setPrint = (pr) => { const f = path.join(BOOK(), 'book.json'), bj = JSON.parse(fs.readFileSync(f, 'utf8')); bj.print = pr; fs.writeFileSync(f, JSON.stringify(bj, null, 2)); };
    const exportPrintNow = async (label, timeout = 900000) => {
      const t0 = Date.now(), prev = await msg();
      await page.getByRole('button', { name: /Publishing/ }).first().click(); await wait(600);
      await page.getByRole('button', { name: label }).click();
      for (;;) { const t = await msg(); if (t !== prev && /Exported \d+ page|PDF export failed|blocked|cancelled/.test(t)) return { text: t, ms: Date.now() - t0 }; if (Date.now() - t0 > timeout) throw new Error('print export timed out'); await wait(500); }
    };
    const inspect = async (file) => {
      const buf = fs.readFileSync(file), raw = buf.toString('latin1');
      const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: false }).promise;
      let text = ''; const views = []; for (let i = 1; i <= doc.numPages; i++) { const p = await doc.getPage(i); views.push(p.view); text += ' ' + (await p.getTextContent()).items.map((x) => x.str).join(' '); }
      const found = text.match(/W\d{6}/g) || [];
      const boxes = (k) => [...raw.matchAll(new RegExp('/' + k + '\\s*\\[([^\\]]+)\\]', 'g'))].map((x) => x[1].trim().split(/\s+/).map(Number));
      return { raw, doc, views, found, trim: boxes('TrimBox'), bleed: boxes('BleedBox') };
    };
    const near = (a, b) => a && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.6);
    const total = (m.drafts.join(' ').match(/W\d{6}/g) || []).length;
    writeBook({ docs: m.drafts, sections, size: 'letter', columns: 1 });
    // A. general print PDF: 6 x 9 in trim, 0.125 in bleed on the top, bottom and outside edges
    setPrint({ profileId: 'general-print', trimW: 6, trimH: 9, bleed: 0.125, inside: null, outside: null, minPpi: null, maxInk: null, iccPath: null }); await openAndSettle();
    const a = path.join(OUTDIR, 'native-print.pdf'); fs.rmSync(a, { force: true }); dialog({ path: a });
    let r = await exportPrintNow(/Export print PDF/); log(`print pdf: ${r.text} (${r.ms} ms)`);
    check('print PDF export reports a finished export and says it is not PDF/X', /Exported \d+ pages?/.test(r.text) && /not PDF\/X/.test(r.text), r.text);
    check('print PDF exists, is a real PDF and no temporary file is left', fs.existsSync(a) && fs.readFileSync(a).subarray(0, 5).toString() === '%PDF-' && !pdfTemps().length && !fs.readdirSync(OUTDIR).some((f) => /finishing/.test(f)));
    if (fs.existsSync(a)) {
      const x = await inspect(a); const n = x.doc.numPages;
      check('every page has a TrimBox and a BleedBox', x.trim.length === n && x.bleed.length === n, `${x.trim.length}/${x.bleed.length} for ${n} pages`);
      check('the trim box is 6 x 9 in (432 x 648 pt) on every page', x.trim.every((t) => Math.abs(t[2] - t[0] - 432) < 0.6 && Math.abs(t[3] - t[1] - 648) < 0.6), JSON.stringify(x.trim.slice(0, 2)));
      check('right-hand pages carry no bleed on the binding edge and left-hand pages none on the right edge', x.bleed.every((b, i) => { const t = x.trim[i]; const left = t[0] - b[0], right = b[2] - t[2]; return i % 2 === 0 ? Math.abs(left) < 0.6 && Math.abs(right - 9) < 0.6 : Math.abs(right) < 0.6 && Math.abs(left - 9) < 0.6; }), JSON.stringify([x.trim[0], x.bleed[0], x.trim[1], x.bleed[1]]));
      check('top and bottom bleed are 0.125 in (9 pt) on every page', x.bleed.every((b, i) => Math.abs(x.trim[i][1] - b[1] - 9) < 0.6 && Math.abs(b[3] - x.trim[i][3] - 9) < 0.6));
      check('page size (media box) equals the bleed box', x.views.every((v, i) => near([v[0], v[1], v[2], v[3]], x.bleed[i])), JSON.stringify(x.views[0]));
      check('every manuscript word is in the print PDF exactly once and in order', x.found.length === total && new Set(x.found).size === total && x.found.every((w, i) => i === 0 || w >= x.found[i - 1]), `${x.found.length}/${total}`);
      check('fonts are embedded', /\/FontFile/.test(x.raw));
    }
    // B. PDF/X-4: structure and CMYK conversion with a test output profile (a synthetic, deliberately crude profile; colour accuracy is not claimed)
    setPrint({ profileId: 'commercial-x4', trimW: 6, trimH: 9, bleed: 0.125, inside: null, outside: null, minPpi: null, maxInk: 280, iccPath: icc }); await openAndSettle();
    const b = path.join(OUTDIR, 'native-x4.pdf'); fs.rmSync(b, { force: true }); dialog({ path: b });
    r = await exportPrintNow(/Export PDF\/X-4/); log(`x4 pdf: ${r.text} (${r.ms} ms)`);
    check('PDF/X-4 export reports structure and CMYK conversion and states it is not independently validated', /Exported \d+ pages?/.test(r.text) && /PDF\/X-4 structure and CMYK conversion applied/.test(r.text) && /Not independently validated/.test(r.text) && /no RGB colour left/.test(r.text), r.text);
    if (fs.existsSync(b)) {
      const x = await inspect(b);
      check('PDF/X-4 file is PDF 1.6 with an output intent and the embedded profile', /^%PDF-1\.6/.test(x.raw) && /\/OutputIntents/.test(x.raw) && /\/GTS_PDFX/.test(x.raw) && /\/DestOutputProfile/.test(x.raw));
      check('PDF/X-4 file has the identification metadata and a trailer ID', /PDF\/X-4/.test(x.raw) && /pdfxid:GTS_PDFXVersion/.test(x.raw) && /\/ID\s*\[/.test(x.raw));
      check('no DeviceRGB colour remains and CMYK is used', !/DeviceRGB/.test(x.raw) && /DeviceCMYK/.test(x.raw));
      check('PDF/X-4 trim and bleed boxes are present on every page', x.trim.length === x.doc.numPages && x.bleed.length === x.doc.numPages);
      check('every manuscript word is in the PDF/X-4 file exactly once and in order', x.found.length === total && new Set(x.found).size === total && x.found.every((w, i) => i === 0 || w >= x.found[i - 1]), `${x.found.length}/${total}`);
    } else check('PDF/X-4 file exists', false, r.text);
    // C. PDF/X-4 without an output profile is refused and writes nothing
    setPrint({ profileId: 'commercial-x4', trimW: 6, trimH: 9, bleed: 0.125, inside: null, outside: null, minPpi: null, maxInk: null, iccPath: null }); await openAndSettle();
    const c = path.join(OUTDIR, 'native-x4-noprofile.pdf'); fs.rmSync(c, { force: true }); dialog({ path: c });
    await page.getByRole('button', { name: /Publishing/ }).first().click(); await wait(600);
    check('PDF/X-4 export is disabled until an output profile is chosen', await page.getByRole('button', { name: /Export PDF\/X-4/ }).isDisabled() && !fs.existsSync(c));
  });

  await section('generated PDF opens in the app PDF viewer', async () => {
    await page.reload(); await wait(2500); await page.getByRole('button', { name: /Dashboard/ }).first().click(); await wait(500);
    await page.locator('.book-grid button', { hasText: 'Native Art' }).first().click(); await page.getByRole('button', { name: /Workspace/ }).first().click(); await wait(800);
    await page.getByRole('tab', { name: 'PDF viewer' }).click(); await wait(500);
    await page.locator('input[type="file"][accept="application/pdf"]').setInputFiles(path.join(OUTDIR, 'native-letter.pdf')); await wait(4000); await shot('pdf-viewer');
    check('the exported PDF opens in the built-in PDF viewer', await page.locator('canvas').count() > 0 && !/could not|failed/i.test(await msg()), await msg());
  });

  check('no external network request was made while exporting (offline)', external.length === 0, external.slice(0, 3).join(' | '));
  log('outbound firewall block for the app and WebView2: ' + (process.env.IMPRINT_OFFLINE_BLOCKED === '1' ? 'ACTIVE during this run' : 'NOT active (request log only)'));
  check('no unexpected page or console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  log(ok ? 'NATIVE PDF CHECK PASSED' : 'NATIVE PDF CHECK FAILED'); fs.writeFileSync(REPORT, out.join('\n')); await browser.close().catch(() => {}); process.exit(ok ? 0 : 3);
})().catch((e) => { console.error(e); out.push('FATAL ' + (e.stack || e)); try { fs.writeFileSync(REPORT, out.join('\n')); } catch {} process.exit(2); });
