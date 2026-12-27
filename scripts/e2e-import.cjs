// IMP-007 UI acceptance run (Chromium, Tauri calls mocked): importing an existing Markdown folder (consolidated file,
// missing artwork, reordering, nothing auto-imported), single-file open, per-document picture resolution, visible library
// refresh feedback, Change Library Location from the Library screen and a dialog that never answers ("Stop waiting").
// The real discovery/import code is covered by cargo tests and by the native Windows check. Run: npx vite preview --port 4173 &  node scripts/e2e-import.cjs
const zlib = require('zlib'); const { chromium } = require('playwright');
function png(w, h) { const raw = Buffer.alloc((w * 3 + 1) * h); const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); }
let all = true; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); all = all && !!c; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1500, height: 950 } }); const errs = [];
  page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.addInitScript(({ P }) => {
    window.__calls = []; window.__imports = []; window.__reads = []; let libCalls = 0; window.__stuck = false;
    const f = (path, title, words, images, overlaps = []) => ({ path, bytes: 100, title, words, headings: [title], images, overlaps });
    const img = (src, resolved, status) => ({ src, resolved, status });
    const files = [f('My Novel/Part 1/chapter 1.md', 'One', 30, [img('../../art/pic.png', 'art/pic.png', 'ok')]), f('My Novel/Part 1/chapter 2.md', 'Two', 40, [img('gone.png', null, 'missing')]), f('My Novel/Part 2/intro.md', 'Intro', 10, []), f('whole-book.md', 'Whole', 80, [], ['One', 'Two', 'Intro'])];
    const report = (root, native = false) => ({ root, native, suggestedTitle: 'My Novel', files, imageFiles: ['art/pic.png'], unsupported: ['old.docx'], skipped: [], truncated: false });
    const lib = (n) => ({ root: '/lib', books: Array.from({ length: n }, (_, i) => ({ id: 'b' + i, title: 'Book ' + i, root: '/lib/b' + i, rel: 'b' + i })), warnings: [], candidates: [{ root: '/lib/My Novel', rel: 'My Novel', mdFiles: 3 }], foldersScanned: 7 + n });
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, a) => { window.__calls.push(cmd); switch (cmd) {
      case 'load_library': return lib(1); case 'refresh_library': libCalls++; await new Promise((r) => setTimeout(r, 50)); return lib(1 + libCalls);
      case 'choose_library_location': if (window.__stuck) return new Promise(() => {}); return lib(2);
      case 'choose_manuscript_folder': return '/m/My Novel'; case 'choose_markdown_file': return '/m/My Novel/Part 1/chapter 2.md';
      case 'scan_manuscripts': { window.__scan = a.path; const r = report(a.path); if (a.path.endsWith('Part 1')) r.files = [f('chapter 1.md', 'One', 30, []), f('chapter 2.md', 'Two', 40, [])]; return r; }
      case 'import_manuscript': { window.__imports.push(a); const book = { schemaVersion: 1, id: 'imp', title: a.title, css: '.imprint/book.css', sections: a.picks.map((p) => ({ path: p.path, type: 'chapter', title: p.title })) };
        const drafts = a.picks.map((p) => p.path.endsWith('chapter 1.md') ? '# One\n\nHello world.\n\n![pic](../../art/pic.png)\n' : '# ' + p.title + '\n\nText.\n');
        return { book, drafts, stylesheet: '@page{size:letter;margin:0.75in}body{font:11pt/1.35 serif}', root: a.root, manifest: '{}' }; }
      case 'list_images': return ['art/pic.png']; case 'read_image': window.__reads.push(a.path); return P; case 'artwork_list': return [{ path: 'art/pic.png', size: 1, modified: 1 }];
      case 'get_settings': return {}; case 'load_workspace_state': return null; case 'save_workspace_state': return null; case 'external_changes': return []; default: return null; } } };
  }, { P: [...png(60, 40)] });
  await page.goto('http://127.0.0.1:4173/'); await page.waitForTimeout(800);
  // 1 dashboard offers both new entry points
  ok(await page.getByRole('button', { name: /Import manuscript folder/ }).first().isVisible(), 'dashboard offers "Import manuscript folder"');
  ok(await page.getByRole('button', { name: /Open Markdown file/ }).first().isVisible(), 'dashboard offers "Open Markdown file"');
  // 2 folder import dialog
  await page.getByRole('button', { name: /Import manuscript folder/ }).first().click(); await page.waitForSelector('.modal.import');
  const rows = await page.locator('.imp-files li').count(); const checked = await page.locator('.imp-files li input[type=checkbox]:checked').count();
  ok(rows === 4 && checked === 3, `four Markdown files listed, the three chapters preselected (${checked}/${rows})`);
  ok(await page.locator('.imp-files li.off .imp-warn').count() === 1, 'the consolidated manuscript is unselected and explained');
  const txt = await page.locator('.modal.import').innerText();
  ok(/Your files are not changed/.test(txt) && /book\.json/.test(txt) && /\.imprint\/book\.css/.test(txt), 'the dialog states exactly what Imprint will add');
  ok(/1 picture reference.*not found/.test(txt) && /gone\.png/.test(txt), 'a missing picture is reported without blocking the import');
  ok(/old\.docx/.test(txt), 'unsupported files are listed, not imported');
  await page.getByRole('button', { name: /Move Part 2\/intro\.md up|Move My Novel\/Part 2\/intro\.md up/ }).click();
  await page.getByRole('button', { name: 'Import and open' }).click(); await page.waitForSelector('.modal.import', { state: 'detached' }); await page.waitForTimeout(1800);
  const imp = await page.evaluate(() => window.__imports[0]);
  ok(imp && imp.root === '/m/My Novel' && imp.picks.map((p) => p.path).join('|') === 'My Novel/Part 1/chapter 1.md|My Novel/Part 2/intro.md|My Novel/Part 1/chapter 2.md', 'import sends the chosen files in the chosen order and only those');
  ok(await page.evaluate(() => window.__reads.includes('art/pic.png')), 'a picture referenced as ../../art/pic.png is read by its folder-relative path');
  ok(await page.locator('.preview-pane, .page, iframe').count() > 0 && !(await page.locator('.banner.error').count()), 'the imported book opens in the workspace');
  // 3 single file: only that file preselected
  await page.reload(); await page.waitForTimeout(800);
  await page.getByRole('button', { name: /Open Markdown file/ }).first().click(); await page.waitForSelector('.modal.import');
  const only = await page.locator('.imp-files li input[type=checkbox]:checked').count();
  ok(only === 1 && (await page.evaluate(() => window.__scan)) === '/m/My Novel/Part 1', 'opening a single .md file scans its folder but preselects only that file');
  await page.getByRole('button', { name: 'Cancel' }).click();
  // 4 library: candidates, refresh feedback, change location from the Library screen
  await page.getByRole('button', { name: /Open Library/ }).first().click(); await page.waitForSelector('.cand-list');
  ok(/My Novel/.test(await page.locator('.cand-list').innerText()), 'a folder with Markdown but no book.json is offered for import, not imported automatically');
  await page.getByRole('button', { name: /Refresh library/i }).last().click(); await page.waitForSelector('[data-testid=scan-info]');
  await page.waitForFunction(() => /1 new/.test(document.querySelector('[data-testid=scan-info]')?.textContent || ''), null, { timeout: 5000 });
  ok(/Scanned \/lib at .*2 books.*1 new, 0 no longer there/.test(await page.locator('[data-testid=scan-info]').innerText()), 'Refresh Library shows what it scanned and what changed');
  await page.getByRole('button', { name: /Change library location/i }).last().click(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => window.__calls.includes('choose_library_location')) && /2 books.*folders checked/.test(await page.locator('[data-testid=scan-info]').innerText()), 'Change Library Location works from the Library screen and reports the result');
  // 5 a dialog that never answers must not lock the app
  await page.evaluate(() => { window.__stuck = true; });
  await page.getByRole('button', { name: /Change library location/i }).last().click(); await page.waitForTimeout(300);
  ok(await page.getByRole('button', { name: 'Stop waiting' }).first().isVisible(), 'a pending native dialog is announced with a Stop waiting button');
  ok(await page.getByRole('button', { name: /Refresh library/i }).last().isDisabled(), 'other buttons wait while the dialog is open');
  await page.getByRole('button', { name: 'Stop waiting' }).first().click(); await page.waitForTimeout(200);
  ok(!(await page.getByRole('button', { name: /Refresh library/i }).last().isDisabled()), 'after Stop waiting every button works again without restarting');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(all ? 'ALL PASSED' : 'SOME FAILED'); await b.close(); process.exit(all ? 0 : 1);
})();
