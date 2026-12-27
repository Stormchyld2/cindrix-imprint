// IMP-007 native validation on the REAL Tauri app (WebView2 over CDP) with the REAL Windows file system: an existing Markdown
// publication (nested folders, spaces and Unicode in names, artwork at several levels, a consolidated manuscript next to its
// chapters, a missing picture) is discovered from the remembered library, imported through the real dialog, previewed with its
// pictures, and every source file is hashed before and after. A native file-open dialog cannot be driven by a script, so the
// check starts from the library (the same scan and import commands the folder and file pickers call).
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); } const { chromium } = pw;
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const { png } = require('./lib-pdf-fixture.cjs');
const ROOT = process.env.IMPRINT_VALIDATION_ROOT, REPORT = process.argv[2] || 'native-import.txt';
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
  const errors = []; page.on('pageerror', (e) => { errors.push(String(e)); log('pageerror: ' + (e.stack || e)); }); page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); log('console: ' + m.text()); } });
  const shot = (name) => page.screenshot({ path: REPORT.replace(/\.txt$/, '') + '.' + name + '.png' }).catch(() => {});
  const wait = (ms) => page.waitForTimeout(ms);
  const until = async (fn, arg, timeout = 30000) => { const end = Date.now() + timeout; for (;;) { if (await page.evaluate(fn, arg)) return true; if (Date.now() > end) throw new Error('timed out waiting for ' + fn.toString().replace(/\s+/g, ' ').slice(0, 160)); await wait(300); } };
  const section = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: steps ran`, false, String(e.message || e).split('\n').slice(0, 4).join(' | ').slice(0, 700)); await shot('FAILED-' + name.replace(/\W+/g, '-')); } };
  const LIB = path.join(ROOT, 'library');
  const put = (rel, data) => { const p = path.join(LIB, ...rel.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); };
  const hashes = (dir) => { const h = {}; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else h[path.relative(dir, p).replace(/\\/g, '/')] = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); } }; walk(dir); return h; };
  const N = 'Spaced Ünï Novel';
  // ---- fixture: an existing publication the way an author keeps it (no book.json, arbitrary names, mixed depths)
  put(`${N}/Part 1/chapter 1.md`, '# The Beginning\n\nIt began in the rain.\n\n![Map](../art/map.png)\n\n![Local](<pics/local one.png>)\n');
  put(`${N}/Part 1/chapter 2.md`, '# The Middle\r\n\r\nThings happened.\r\n\r\n![Gone](gone.png)\r\n');
  put(`${N}/Part 1/chapter 10.md`, '# The End\n\nIt ended.\n');
  put(`${N}/Part 2/intro.md`, '# Intro to Part Two\n\nBack again.\n\n![Deep](../art/map.png)\n');
  put(`${N}/whole-book.md`, '# The Beginning\n\nIt began in the rain.\n\n# The Middle\n\nThings happened.\n\n# The End\n\nIt ended.\n');
  put(`${N}/art/map.png`, png(300, 200, [40, 90, 160])); put(`${N}/Part 1/pics/local one.png`, png(120, 80, [200, 60, 60])); put(`${N}/notes.docx`, 'not markdown');
  put('Loose Story/story.md', '# A Short Story\n\nJust one file.\n');
  const before = { [N]: hashes(path.join(LIB, N)), 'Loose Story': hashes(path.join(LIB, 'Loose Story')) };
  const goDashboard = async () => { await page.getByRole('button', { name: /Dashboard/ }).first().click(); await wait(500); };
  const openLibrary = async () => { await goDashboard(); await page.getByRole('button', { name: /Open Library/ }).first().click(); await wait(500); };

  await section('discovery and refresh', async () => {
    await page.reload(); await wait(2500); await openLibrary();
    await page.getByRole('button', { name: /Refresh library/i }).last().click();
    await until(() => /Scanned .* at /.test(document.querySelector('[data-testid=scan-info]')?.textContent || ''));
    const info = await page.locator('[data-testid=scan-info]').innerText(); check('Refresh Library from the Library screen shows what it scanned', /book/.test(info) && /Markdown not imported yet/.test(info), info);
    const cands = await page.locator('.cand-list').innerText();
    check('the existing publication folder is offered as one candidate', cands.includes(N) && !/Part 1|Part 2/.test(cands), cands.replace(/\s+/g, ' '));
    check('the single-file folder is offered too', cands.includes('Loose Story'));
    check('the native package is still listed as a book', (await page.locator('.book-grid button', { hasText: 'Native Art' }).count()) === 1);
    check('discovery changed no source file', JSON.stringify(hashes(path.join(LIB, N))) === JSON.stringify(before[N]) && !fs.existsSync(path.join(LIB, N, 'book.json')));
    put('Added Later/more.md', '# Added\n\nLater.\n');
    await page.getByRole('button', { name: /Refresh library/i }).last().click(); await wait(900);
    check('a manuscript folder added on disk appears after Refresh Library', (await page.locator('.cand-list').innerText()).includes('Added Later'));
    for (let i = 0; i < 3; i++) { await page.getByRole('button', { name: /Refresh library/i }).last().click(); await wait(600); }
    check('Refresh Library keeps answering on repeated use', /Scanned/.test(await page.locator('[data-testid=scan-info]').innerText()) && !(await page.getByRole('button', { name: /Refresh library/i }).last().isDisabled()));
    await goDashboard();
    for (const label of [/New book/, /New collection/]) { await page.getByRole('button', { name: label }).first().click(); await wait(400); check(`dashboard card ${label} responds`, (await page.locator('.new-book form, .new-book').count()) > 0); await page.getByRole('button', { name: 'Cancel' }).first().click(); await wait(300); }
  });

  await section('import the existing publication', async () => {
    await openLibrary();
    await page.locator('.cand-list li', { hasText: N }).getByRole('button', { name: /Import/ }).click(); await page.waitForSelector('.modal.import', { timeout: 20000 });
    const titles = await page.locator('.imp-files li .imp-main span.muted').allInnerTexts();
    const order = titles.map((t) => t.split(' · ')[0]);
    check('files are in natural reading order (chapter 2 before chapter 10)', order.join('|') === ['Part 1/chapter 1.md', 'Part 1/chapter 2.md', 'Part 1/chapter 10.md', 'Part 2/intro.md', 'whole-book.md'].join('|'), order.join('|'));
    check('the consolidated manuscript is unselected and flagged; the four chapters are selected', (await page.locator('.imp-files li input[type=checkbox]:checked').count()) === 4 && (await page.locator('.imp-files li.off .imp-warn').count()) === 1);
    const txt = await page.locator('.modal.import').innerText();
    check('the missing picture and the unsupported file are reported', /gone\.png/.test(txt) && /notes\.docx/.test(txt));
    check('the dialog says nothing of the source is changed', /Your files are not changed/.test(txt));
    await shot('import-dialog');
    await page.getByRole('button', { name: 'Import and open' }).click(); await page.waitForSelector('.modal.import', { state: 'detached', timeout: 30000 });
    await wait(1500);
    const after = hashes(path.join(LIB, N)), added = Object.keys(after).filter((k) => !(k in before[N])).sort();
    check('the only new files are book.json and .imprint/book.css', JSON.stringify(added) === JSON.stringify(['.imprint/book.css', 'book.json']), JSON.stringify(added));
    check('every source file is byte-identical after import (SHA-256)', Object.keys(before[N]).every((k) => after[k] === before[N][k]));
    const bj = JSON.parse(fs.readFileSync(path.join(LIB, N, 'book.json'), 'utf8'));
    check('book.json lists the chosen chapters in order with their original paths', bj.sections.map((s) => s.path).join('|') === 'Part 1/chapter 1.md|Part 1/chapter 2.md|Part 1/chapter 10.md|Part 2/intro.md', bj.sections.map((s) => s.path).join('|'));
    check('the book opened in the workspace', (await page.locator('.library .nav-row').count()) >= 4 || (await page.locator('.cm-content').count()) > 0);
    await until(() => /pages? ·/.test(document.querySelector('.page-info')?.textContent || ''), null, 90000);
    await wait(1500);
    const pics = await (async () => { const h = await page.locator('iframe[src*="preview-frame"][style*="visibility: visible"]').first().elementHandle({ timeout: 8000 }); const f = await h.contentFrame(); return f.evaluate(() => [...document.querySelectorAll('img')].map((i) => [i.getAttribute('data-path'), i.complete && i.naturalWidth])); })();
    check('pictures referenced from different folder levels render in the native preview', pics.some(([p, w]) => /art\/map\.png$/.test(p || '') && w > 0) && pics.some(([p, w]) => /local%20one\.png$/.test(p || '') && w > 0), JSON.stringify(pics));
    const edit = page.locator('.editor-slot:not([hidden]) .cm-content'); await edit.click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' Edited in Imprint.'); await page.keyboard.press('Control+S'); await wait(1500);
    check('saving writes to the original chapter file in place', /Edited in Imprint\./.test(fs.readFileSync(path.join(LIB, N, 'Part 1', 'chapter 1.md'), 'utf8')) || /Edited in Imprint\./.test(fs.readdirSync(path.join(LIB, N, 'Part 1')).map((f) => fs.readFileSync(path.join(LIB, N, 'Part 1', f), 'utf8')).join('')));
    check('the original files in other folders still have the same bytes', ['Part 2/intro.md', 'whole-book.md', 'art/map.png'].every((k) => hashes(path.join(LIB, N))[k] === before[N][k]));
  });

  await section('single standalone file', async () => {
    await openLibrary();
    await page.getByRole('button', { name: /Refresh library/i }).last().click(); await wait(900);
    await page.locator('.cand-list li', { hasText: 'Loose Story' }).getByRole('button', { name: /Import/ }).click(); await page.waitForSelector('.modal.import', { timeout: 20000 });
    check('a single Markdown file is listed and selected', (await page.locator('.imp-files li').count()) === 1 && (await page.locator('.imp-files li input[type=checkbox]:checked').count()) === 1);
    await page.getByRole('button', { name: 'Import and open' }).click(); await page.waitForSelector('.modal.import', { state: 'detached', timeout: 30000 }); await wait(1500);
    const a = hashes(path.join(LIB, 'Loose Story'));
    check('standalone import leaves story.md untouched and adds only the package files', a['story.md'] === before['Loose Story']['story.md'] && Object.keys(a).sort().join('|') === '.imprint/book.css|book.json|story.md', Object.keys(a).join('|'));
  });

  await section('after a refresh both publications are library books', async () => {
    await openLibrary(); await page.getByRole('button', { name: /Refresh library/i }).last().click(); await wait(1000);
    const grid = await page.locator('.book-grid').innerText();
    check('imported publications are now listed as books, native packages unchanged', grid.includes('Native Art') && /Spaced/.test(grid) && /Loose Story|A Short Story/.test(grid), grid.replace(/\s+/g, ' ').slice(0, 200));
    check('no duplicate candidate remains for imported folders', !(await page.locator('.cand-list').innerText().catch(() => '')).includes(N));
  });

  check('no unexpected page or console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await shot('final');
  log(ok ? 'NATIVE IMPORT CHECK PASSED' : 'NATIVE IMPORT CHECK FAILED');
  fs.writeFileSync(REPORT, out.join('\n')); await browser.close().catch(() => {}); process.exit(ok ? 0 : 3);
})().catch((e) => { console.log('failure: ' + e); try { fs.writeFileSync(REPORT, out.concat(['failure: ' + e]).join('\n')); } catch {} process.exit(/listener/i.test(String(e)) ? 1 : /No Imprint application page/.test(String(e)) ? 2 : 3); });
