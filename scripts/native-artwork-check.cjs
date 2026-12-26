// Native artwork, editing and chapter validation on the REAL Tauri app (WebView2 over CDP) with the REAL Windows file system.
// The cdp-validation build seeds a publication library and a shared artwork folder under IMPRINT_VALIDATION_ROOT. This script is
// run twice by CI against the same profile: phase 1 drives the workflows, phase 2 runs after a real application restart.
// Every assertion about files reads the disk with node `fs`; nothing here is mocked.
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); } const { chromium } = pw;
const fs = require('fs'); const path = require('path'); const zlib = require('zlib');
const PHASE = process.env.IMPRINT_NATIVE_PHASE || '1', ROOT = process.env.IMPRINT_VALIDATION_ROOT, REPORT = process.argv[2] || 'native-artwork.txt';
const out = []; const log = (m) => { out.push(m); console.log(m); };
const png = (w, h, rgb = [70, 130, 180]) => {
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = rgb[0]; raw[o + 1] = rgb[1]; raw[o + 2] = rgb[2]; } }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};
(async () => {
  let ok = true; const check = (name, pass, extra = '') => { log(`${pass ? 'PASS' : 'FAIL'} ${name} ${extra}`); ok = ok && !!pass; };
  if (!ROOT) throw new Error('IMPRINT_VALIDATION_ROOT is not set');
  const port = Number(process.env.IMPRINT_CDP_PORT); const endpoint = 'http://127.0.0.1:' + port;
  let version; for (let i = 0; i < 45 && !version; i++) { try { const r = await fetch(endpoint + '/json/version', { signal: AbortSignal.timeout(1500) }); if (r.ok) { const v = await r.json(); if (v.webSocketDebuggerUrl) version = v; } } catch {} if (!version) await new Promise((r) => setTimeout(r, 1000)); }
  if (!version) throw new Error('CDP listener initialization failure');
  const browser = await chromium.connectOverCDP(endpoint, { timeout: 15000 });
  let page; for (let i = 0; i < 30 && !page; i++) { page = browser.contexts().flatMap((c) => c.pages()).find((p) => /^(https?:\/\/tauri\.localhost|tauri:\/\/localhost)/.test(p.url())); if (!page) await new Promise((r) => setTimeout(r, 1000)); }
  if (!page) throw new Error('No Imprint application page found');
  const errors = []; page.on('pageerror', (e) => { errors.push(String(e)); log('pageerror: ' + (e.stack || e)); }); page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); log('console: ' + m.text()); } });
  log(`phase ${PHASE}; app url ${page.url()}`);
  const shot = (name) => page.screenshot({ path: REPORT.replace(/\.txt$/, '') + '.' + name + '.png' }).catch(() => {});
  const section = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: steps ran`, false, String(e.message || e).split('\n').filter((l) => l.trim()).slice(0, 5).join(' | ').slice(0, 800)); await shot('FAILED-' + name.replace(/\W+/g, '-')); log('page text: ' + (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600)); } };
  const wait = (ms) => page.waitForTimeout(ms);
  // page.waitForFunction evaluates strings and is refused by the app's content security policy; poll with page.evaluate instead.
  const until = async (fn, arg, timeout = 60000) => { const end = Date.now() + timeout; for (;;) { if (await page.evaluate(fn, arg)) return true; if (Date.now() > end) throw new Error('timed out waiting for ' + fn.toString().replace(/\s+/g, ' ').slice(0, 110)); await wait(300); } };
  const LIB = path.join(ROOT, 'library'), SHARED = path.join(ROOT, 'shared'), INCOMING = path.join(ROOT, 'incoming');
  const BOOK = () => path.join(LIB, fs.readdirSync(LIB).find((d) => fs.existsSync(path.join(LIB, d, 'book.json'))));
  const ART = () => path.join(BOOK(), 'artwork'), CH1 = () => path.join(BOOK(), 'manuscript', 'chapters', '01-introduction.md');
  const files = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile()) : []);
  const readCh1 = () => fs.readFileSync(CH1(), 'utf8');
  const EDITOR = '.editor-slot:not([hidden]) .cm-content';
  const visibleFrame = async () => { const h = await page.locator('iframe[src*="preview-frame"][style*="visibility: visible"]').first().elementHandle({ timeout: 3000 }); const f = await h.contentFrame(); await h.dispose(); if (!f) throw new Error('no preview frame'); return f; };
  const iframeBox = () => page.locator('iframe[src*="preview-frame"][style*="visibility: visible"]').first().boundingBox();
  const settle = async () => { await wait(800); await until(() => /Paged\.js: Rendered/.test(document.querySelector('.header-status')?.textContent || '') && /pages? ·/.test(document.querySelector('.page-info')?.textContent || ''), null, 120000); await wait(400); };
  const goDashboard = async () => { await page.getByRole('button', { name: /Dashboard/ }).first().click(); await wait(500); };
  const openBook = async () => {
    await goDashboard();
    await page.locator('.book-grid button', { hasText: 'Native Art' }).first().click({ timeout: 30000 });
    await page.getByRole('button', { name: /Workspace/ }).first().click(); await wait(800);
  };
  const openIntro = async () => { await page.locator('.library').getByRole('button', { name: /ntroduction/ }).first().click(); await wait(400); };
  const saveAll = async () => { await page.keyboard.press('Control+Shift+S'); await wait(900); };
  const setDoc = async (text) => { await page.locator(EDITOR).click(); await page.keyboard.press('Control+a'); await page.keyboard.insertText(text); await wait(300); await page.keyboard.press('Control+s'); await wait(900); };
  const placementNow = async () => (await visibleFrame()).evaluate(() => { const w = (q) => { const i = document.querySelector(q); if (!i) return null; const pg = i.closest('.pagedjs_page'), r = i.getBoundingClientRect(), pr = pg.getBoundingClientRect(); return { page: [...document.querySelectorAll('.pagedjs_page')].indexOf(pg), right: (r.left + r.width / 2 - pr.left) > pr.width / 2, w: Math.round(r.width) }; }; return { blue: w('img[data-path="artwork/blue.png"]'), cap: w('figure.imprint-fig img[data-path="artwork/dropped.png"]') }; });
  const words = (n, tag = 'W', start = 0) => Array.from({ length: n }, (_, i) => tag + String(start + i).padStart(5, '0')).join(' ');

  if (PHASE === '1') {
    fs.mkdirSync(INCOMING, { recursive: true });
    fs.writeFileSync(path.join(INCOMING, 'red.png'), png(300, 200, [200, 40, 40])); fs.writeFileSync(path.join(INCOMING, 'red-copy.png'), png(300, 200, [200, 40, 40]));
    fs.writeFileSync(path.join(INCOMING, 'blue.png'), png(120, 120, [40, 60, 200])); fs.writeFileSync(path.join(INCOMING, 'tall.png'), png(90, 160, [40, 160, 80]));
    fs.writeFileSync(path.join(SHARED, 'logo.png'), png(80, 60, [230, 190, 40])); fs.writeFileSync(path.join(SHARED, 'frame.png'), png(100, 100, [120, 40, 160]));
    await page.reload(); await wait(2500);

    await section('library and publication', async () => {
      await goDashboard();
      check('seeded publication appears in the remembered library', await page.locator('.book-grid button', { hasText: 'Native Art' }).count() === 1);
      await openBook(); await openIntro();
      const nav = await page.locator('.library').first().innerText(); check('artwork is not listed in the manuscript tree', !/\.png/.test(nav));
    });

    await section('import, duplicates, categories, views', async () => {
      await page.getByRole('button', { name: /^Artwork$/ }).click(); await page.waitForSelector('.artlib');
      const imp = page.locator('input[aria-label="Import artwork files"]');
      await imp.setInputFiles(path.join(INCOMING, 'red.png')); await wait(900);
      await imp.setInputFiles(path.join(INCOMING, 'blue.png')); await wait(900);
      check('import copies files into the publication artwork folder on disk', files(ART()).includes('red.png') && files(ART()).includes('blue.png'), JSON.stringify(files(ART())));
      check('the gallery lists the imported pictures', await page.locator('.artlib .lib-item').count() === 2);
      await imp.setInputFiles(path.join(INCOMING, 'red-copy.png')); await wait(900);
      check('an identical file is not stored twice', !files(ART()).includes('red-copy.png') && files(ART()).length === 2 && /identical/.test(await page.locator('.artlib [role=status]').innerText()), JSON.stringify(files(ART())));
      const dt = await page.evaluateHandle((a) => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(a)], 'dropped.png', { type: 'image/png' })); return d; }, [...png(64, 48, [10, 120, 120])]);
      await page.dispatchEvent('.artlib', 'drop', { dataTransfer: dt }); await wait(1200);
      check('drag and drop import writes the file', files(ART()).includes('dropped.png') && await page.locator('.artlib .lib-item').count() === 3);
      await page.getByRole('button', { name: 'List view' }).click(); check('list view shows a row per picture', await page.locator('.artlib-list tbody tr').count() === 3);
      await page.getByRole('button', { name: 'Gallery view' }).click();
      await page.getByRole('searchbox', { name: 'Search artwork' }).fill('blu'); check('search narrows the gallery', await page.locator('.artlib .lib-item').count() === 1); await page.getByRole('searchbox', { name: 'Search artwork' }).fill('');
      await page.getByLabel('Sort artwork').selectOption('size'); await wait(300); const first = await page.locator('.artlib .lib-item').first().getAttribute('data-path'); check('sorting by size puts the largest file first', /red\.png/.test(first || ''), first || '');
      await page.getByLabel('Sort artwork').selectOption('name');
      await page.locator('.artlib .lib-item[data-path="artwork/red.png"]').click(); const det = await page.locator('.artlib-detail').innerText();
      check('details show format and dimensions', /PNG/.test(det) && /300 × 200/.test(det), det.replace(/\s+/g, ' ').slice(0, 120));
      await page.getByLabel('Artwork category').fill('Maps'); await page.getByLabel('Artwork category').press('Tab'); await wait(700);
      const meta = path.join(ART(), 'library.json'); check('category is saved in artwork/library.json', fs.existsSync(meta) && /"artwork\/red\.png"\s*:\s*"Maps"/.test(fs.readFileSync(meta, 'utf8')), fs.existsSync(meta) ? fs.readFileSync(meta, 'utf8').replace(/\s+/g, '') : 'missing');
      await shot('library-gallery');
    });

    await section('insert at the cursor, preview, undo, remove placement', async () => {
      await page.getByRole('button', { name: /Workspace/ }).first().click(); await wait(500); await openIntro();
      await setDoc(`# Introduction\n\nFirst paragraph before.\n\nSecond paragraph.\n\nThird paragraph after.\n`);
      await settle();
      await page.locator(EDITOR).click(); await page.keyboard.press('Control+Home'); for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('End');
      await page.locator('.editor-slot:not([hidden]) .ribbon-tabs').first().getByRole('tab', { name: 'Insert' }).click(); await page.getByRole('button', { name: 'Insert artwork' }).click(); await page.waitForSelector('.modal.library .lib-item');
      await page.getByRole('button', { name: 'Cancel' }).click(); await wait(300); check('cancelling the selector inserts nothing', !(await page.locator(EDITOR).innerText()).includes('artwork/'));
      await page.getByRole('button', { name: 'Insert artwork' }).click(); await page.waitForSelector('.modal.library .lib-item');
      await page.locator('.modal.library .lib-item[data-path="artwork/red.png"]').click(); await page.getByRole('button', { name: 'Insert', exact: true }).click(); await wait(700);
      await page.keyboard.press('Control+s'); await wait(900); const t = readCh1();
      const at = t.indexOf('![red](artwork/red.png)'), s2 = t.indexOf('Second paragraph.'), t3 = t.indexOf('Third paragraph');
      check('markup is on disk with a relative path, at the preserved cursor position', at > s2 && at < t3, JSON.stringify(t.slice(s2, s2 + 120)));
      check('focus returned to the editor', await page.evaluate(() => !!document.activeElement?.closest('.cm-editor')));
      await settle(); const f = await visibleFrame();
      const loaded = await f.evaluate(() => { const i = document.querySelector('img[data-path="artwork/red.png"]'); return i ? { w: i.naturalWidth, h: i.naturalHeight } : null; });
      check('the preview shows the real file from the Windows disk', loaded && loaded.w === 300 && loaded.h === 200, JSON.stringify(loaded));
      check('the inserted picture is selected with Picture Format tools', await page.getByRole('group', { name: 'Picture Format' }).count() === 1);
      await page.locator(EDITOR).click(); await page.keyboard.press('Control+z'); await wait(500); check('undo removes the insertion', !(await page.locator(EDITOR).innerText()).includes('red.png'));
      await page.keyboard.press('Control+y'); await wait(500); check('redo restores it', (await page.locator(EDITOR).innerText()).includes('red.png')); await page.keyboard.press('Control+s'); await wait(800);
      await settle(); await shot('inserted');
    });

    await section('usage, delete warning, replace usages', async () => {
      await page.getByRole('button', { name: /^Artwork$/ }).click(); await page.waitForSelector('.artlib');
      await page.getByLabel('Filter used or unused').selectOption('used'); await wait(300);
      check('usage count is shown and the used filter lists only the placed picture', await page.locator('.artlib .lib-item').count() === 1 && /used 1/.test(await page.locator('.artlib .lib-item').first().innerText()));
      await page.getByLabel('Filter used or unused').selectOption('all');
      await page.locator('.artlib .lib-item[data-path="artwork/red.png"]').click(); await page.getByRole('button', { name: 'Delete…' }).click();
      const warn = await page.getByRole('alertdialog').innerText(); check('deleting a placed picture warns and names the document', /placed 1 time/.test(warn) && /ntroduction/i.test(warn), warn.replace(/\s+/g, ' ').slice(0, 140));
      await page.getByRole('button', { name: 'Cancel' }).click(); check('cancelling keeps the file on disk', files(ART()).includes('red.png'));
      await page.getByRole('button', { name: 'Replace usages…' }).click(); await page.waitForSelector('.modal.library .lib-item');
      await page.locator('.modal.library .lib-item[data-path="artwork/blue.png"]').click(); await page.getByRole('button', { name: 'Use this artwork' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Replace usages' }).click(); await wait(1200);
      await page.getByRole('button', { name: /Workspace/ }).first().click(); await wait(600); await saveAll(); const t = readCh1(); check('replace usages rewrites the manuscript on disk and keeps the old file', t.includes('artwork/blue.png') && !t.includes('artwork/red.png') && files(ART()).includes('red.png'), t.split('\n').find((l) => /blue/.test(l)) || '');
    });

    await section('remove placement, delete and recover', async () => {
      await page.getByRole('button', { name: /Workspace/ }).first().click(); await wait(700); await settle();
      const f = await visibleFrame(); await f.evaluate(() => document.querySelector('img[data-path="artwork/blue.png"]').scrollIntoView({ block: 'center' })); await wait(300);
      const r = await f.evaluate(() => { const r = document.querySelector('img[data-path="artwork/blue.png"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); const fb = await iframeBox();
      await page.mouse.click(fb.x + r.x, fb.y + r.y); await wait(500); await page.getByRole('button', { name: 'Remove', exact: true }).click(); await wait(600); await page.keyboard.press('Control+s'); await wait(800);
      check('removing a placement edits the manuscript but never deletes the asset file', !readCh1().includes('blue.png') && files(ART()).includes('blue.png'));
      await page.getByRole('button', { name: /^Artwork$/ }).click(); await page.waitForSelector('.artlib');
      await page.locator('.artlib .lib-item[data-path="artwork/red.png"]').click(); await page.getByRole('button', { name: 'Delete…' }).click(); await page.getByRole('button', { name: 'Delete', exact: true }).click(); await wait(1000);
      const trash = path.join(BOOK(), '.imprint-trash'); check('delete moves the file to .imprint-trash (not purged)', !files(ART()).includes('red.png') && files(trash).includes('red.png'), JSON.stringify(files(trash)));
      check('trashed files are not listed', await page.locator('.artlib .lib-item[data-path="artwork/red.png"]').count() === 0);
      fs.copyFileSync(path.join(trash, 'red.png'), path.join(ART(), 'red.png')); await page.getByRole('button', { name: /Workspace/ }).first().click(); await wait(400); await page.getByRole('button', { name: /^Artwork$/ }).click(); await page.waitForSelector('.artlib'); await wait(700);
      check('a file recovered from the trash folder is listed again', await page.locator('.artlib .lib-item[data-path="artwork/red.png"]').count() === 1);
    });

    await section('shared library', async () => {
      await page.getByRole('tab', { name: 'Shared library' }).click(); await wait(700);
      check('the shared library lists the pictures on the shared folder', await page.locator('.artlib .lib-item').count() === 2, String(await page.locator('.artlib .lib-item').count()));
      await page.getByRole('button', { name: /Workspace/ }).first().click(); await wait(400); await openIntro();
      await page.locator(EDITOR).click(); await page.keyboard.press('Control+End');
      await page.locator('.editor-slot:not([hidden]) .ribbon-tabs').first().getByRole('tab', { name: 'Insert' }).click(); await page.getByRole('button', { name: 'Insert artwork' }).click(); await page.waitForSelector('.modal.library');
      await page.locator('.modal.library').getByRole('tab', { name: 'Shared library' }).click(); await wait(500);
      await page.locator('.modal.library .lib-item[data-path="logo.png"]').click(); await page.getByRole('button', { name: 'Insert', exact: true }).click(); await wait(900); await page.keyboard.press('Control+s'); await wait(900);
      const t = readCh1(); const copy = path.join(ART(), 'logo.png');
      check('inserting a shared picture copies it into the publication and references the local copy', t.includes('](artwork/logo.png)') && fs.existsSync(copy) && fs.readFileSync(copy).equals(fs.readFileSync(path.join(SHARED, 'logo.png'))));
      check('the manuscript never refers to the shared folder', !/shared|[A-Za-z]:\\\\|\.\.\//.test(t.replace(/Shared/g, '')));
      await page.getByRole('button', { name: /^Artwork$/ }).click(); await page.waitForSelector('.artlib'); await page.getByRole('tab', { name: 'Shared library' }).click(); await wait(500);
      await page.locator('.artlib .lib-item[data-path="frame.png"]').click(); await page.getByRole('button', { name: 'Delete…' }).click(); await page.getByRole('button', { name: 'Delete', exact: true }).click(); await wait(900);
      check('deleting from the shared library moves the file to its own trash folder', !files(SHARED).includes('frame.png') && files(path.join(SHARED, '.imprint-trash')).includes('frame.png') && files(SHARED).includes('logo.png'));
      check('a publication stays complete when the shared folder changes', fs.existsSync(copy));
      await page.getByRole('tab', { name: 'Publication' }).click().catch(() => {}); await page.getByRole('button', { name: 'List view' }).click(); await page.getByLabel('Sort artwork').selectOption('size'); await wait(1500);
    });

    await section('direct artwork manipulation in two columns', async () => {
      await page.getByRole('button', { name: /Settings/ }).first().click(); await wait(400); await page.getByLabel('Columns').first().selectOption('2'); await wait(1200);
      await page.getByRole('button', { name: /Workspace/ }).first().click(); await wait(500); await openIntro();
      let doc = '# Manipulation\n\n'; for (let i = 0; i < 36; i++) { doc += `P${String(i).padStart(2, '0')} ${words(58, 'M', i * 58)}\n\n`; if (i === 1) doc += '![blue](artwork/blue.png){width=45}\n\n'; if (i === 9) doc += '![dropped](artwork/dropped.png){width=40 caption="Native caption"}\n\n'; }
      await setDoc(doc); await settle();
      const md = async () => { await page.keyboard.press('Control+Shift+S'); await wait(700); return readCh1(); }; // the editor only renders visible lines, so read the saved file
      const mline = async (name) => (await md()).split('\n').find((l) => l.includes(`artwork/${name}`)) || '';
      const index = async (name) => (await md()).split('\n').filter((l) => l.trim()).findIndex((l) => l.includes(`artwork/${name}`));
      const where = async (sel) => (await visibleFrame()).evaluate((q) => { const i = document.querySelector(q); if (!i) return null; const pg = i.closest('.pagedjs_page'), r = i.getBoundingClientRect(), pr = pg.getBoundingClientRect(); return { page: [...document.querySelectorAll('.pagedjs_page')].indexOf(pg), right: (r.left + r.width / 2 - pr.left) > pr.width / 2, w: Math.round(r.width) }; }, sel);
      const reach = async (q) => { const f = await visibleFrame(); await f.evaluate((qq) => document.querySelector(qq).scrollIntoView({ block: 'center', behavior: 'instant' }), q); await wait(350); const r = await f.evaluate((qq) => { const r = document.querySelector(qq).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }, q); const b = await iframeBox(); return { x: b.x + r.x, y: b.y + r.y, w: r.w, h: r.h }; };
      const BLUE = 'img[data-path="artwork/blue.png"]', CAP = 'figure.imprint-fig img[data-path="artwork/dropped.png"]';
      check('both pictures and the caption render', await where(BLUE) !== null && await where(CAP) !== null && /Native caption/.test(await (await visibleFrame()).evaluate(() => document.querySelector('figure.imprint-fig figcaption')?.textContent || '')));
      let c = await reach(BLUE); await page.mouse.click(c.x, c.y); await wait(500);
      const f0 = await visibleFrame();
      check('clicking a picture selects it and shows four resize handles', await f0.evaluate(() => document.querySelector('img.imprint-selected') !== null && document.querySelectorAll('#handles .handle').length === 4));
      // resize with the south-east handle
      const w0 = (await where(BLUE)).w, md0 = await mline('blue.png');
      const hb = await f0.evaluate(() => { const r = document.querySelector('#handles .handle[data-corner=se]').getBoundingClientRect(); return { x: r.left + 6, y: r.top + 6 }; }); let fb = await iframeBox();
      const hit = await f0.evaluate((p) => { const e = document.elementFromPoint(p.x, p.y); return e ? (e.id || '') + '.' + e.className + ' ' + e.tagName : 'none'; }, hb); log(`resize: handle point ${JSON.stringify(hb)} hits ${hit}; iframe box ${JSON.stringify(fb)}; page.info before: ${(await page.locator('.page-info').innerText()).slice(0, 60)}`);
      await page.mouse.move(fb.x + hb.x, fb.y + hb.y); await page.mouse.down(); await page.mouse.move(fb.x + hb.x - 60, fb.y + hb.y - 20, { steps: 8 }); await wait(200); log('resize: width style during drag: ' + await f0.evaluate(() => document.querySelector('img.imprint-selected')?.style.width + ' / ' + (document.querySelector('img.imprint-selected')?.closest('figure')?.style.width || '-'))); await page.mouse.up(); await settle();
      const md1 = await mline('blue.png'), w1 = (await where(BLUE)).w;
      check('dragging a handle resizes the picture and writes the width to the Markdown', w1 < w0 && md1 !== md0 && /width=\d+/.test(md1), `${w0}px -> ${w1}px | ${md0} -> ${md1}`);
      await page.locator(EDITOR).click(); await page.keyboard.press('Control+z'); await settle();
      check('undo restores the previous size', (await mline('blue.png')) === md0 && (await where(BLUE)).w === w0);
      await page.keyboard.press('Control+y'); await settle(); check('redo reapplies it', (await mline('blue.png')) === md1);
      await page.keyboard.press('Control+z'); await settle();
      // drag into the right column of the same page
      const startPos = await where(BLUE), startIdx = await index('blue.png');
      const rightTarget = await (await visibleFrame()).evaluate((pi) => { const pg = document.querySelectorAll('.pagedjs_page')[pi], pr = pg.getBoundingClientRect(); const ps = [...pg.querySelectorAll('.pagedjs_page_content p[data-src]')].filter((p) => p.getBoundingClientRect().left > pr.left + pr.width / 2); return ps.length ? ps[Math.min(2, ps.length - 1)].textContent.slice(0, 3) : null; }, startPos.page);
      const dragTo = async (fromSel, targetLabel) => {
        let a = await reach(fromSel); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 14, a.y + 14, { steps: 4 });
        const f = await visibleFrame(); const sc = await f.evaluate((lbl) => { const p = [...document.querySelectorAll('.pagedjs_page_content p[data-src]')].find((e) => e.textContent.startsWith(lbl)); const y0 = window.scrollY, r = p.getBoundingClientRect(); window.scrollTo({ top: y0 + r.top - window.innerHeight / 2, behavior: 'instant' }); return { y0, y1: window.scrollY, rectTop: Math.round(r.top), innerH: window.innerHeight, docH: document.documentElement.scrollHeight, page: p.closest('.pagedjs_page')?.dataset.pageNumber }; }, targetLabel); log('scroll for ' + targetLabel + ': ' + JSON.stringify(sc)); await wait(500);
        let t = null; for (let k = 0; k < 4; k++) { t = await f.evaluate((lbl) => { const p = [...document.querySelectorAll('.pagedjs_page_content p[data-src]')].find((e) => e.textContent.startsWith(lbl)); let r = p.getBoundingClientRect(); if (r.top < 10 || r.bottom > window.innerHeight - 10) { window.scrollTo({ top: window.scrollY + r.top - window.innerHeight / 2, behavior: 'instant' }); r = p.getBoundingClientRect(); } return { x: r.left + r.width / 2, y: r.top + r.height * 0.8, sy: Math.round(window.scrollY) }; }, targetLabel); log('target try ' + k + ' ' + JSON.stringify(t)); if (t.y > 0 && t.y < 210) break; await wait(300); } fb = await iframeBox();
        await page.mouse.move(fb.x + t.x, fb.y + t.y, { steps: 8 }); await wait(150);
        log(`drag ${fromSel.slice(0, 40)} -> ${targetLabel}: target ${JSON.stringify(t)} over ${await f.evaluate((p) => { const e = document.elementFromPoint(p.x, p.y); return e ? e.tagName + ' ' + (e.getAttribute('data-src') || '') + ' ' + (e.closest('.pagedjs_page')?.dataset.pageNumber || '') : 'none'; }, t)}; ghost ${await f.evaluate(() => [...document.body.children].map((c) => c.id || c.className).join(',').slice(0, 80))}`);
        await page.mouse.up(); await settle();
      };
      check('a right-column paragraph was found on page 1', !!rightTarget, String(rightTarget));
      if (rightTarget) {
        await dragTo(BLUE, rightTarget); const afterCol = await where(BLUE), idx = await index('blue.png');
        check('dragging a picture to another column moves its Markdown block and it re-flows there', idx > startIdx && afterCol.page === startPos.page && afterCol.right === true, `${JSON.stringify(startPos)} -> ${JSON.stringify(afterCol)} line ${startIdx} -> ${idx}`);
        await page.locator(EDITOR).click(); await page.keyboard.press('Control+z'); await settle(); check('undo of the move puts the Markdown block back', (await index('blue.png')) === startIdx);
        await page.keyboard.press('Control+y'); await settle(); check('redo moves it again', (await index('blue.png')) === idx);
      }
      // across pages
      const before = await where(BLUE); await dragTo(BLUE, 'P30'); const after = await where(BLUE), idxPage = await index('blue.png');
      check('dragging a picture to a later page repaginates around it', after.page > before.page && idxPage > startIdx, `${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
      // captions
      const capMd0 = await mline('dropped.png'); check('the caption lives in the Markdown block', /caption="Native caption"/.test(capMd0), capMd0);
      c = await reach(CAP); await page.mouse.click(c.x, c.y); await wait(500);
      check('selecting a captioned picture works', await (await visibleFrame()).evaluate(() => document.querySelector('img.imprint-selected')?.closest('figure.imprint-fig') !== null));
      const cw0 = (await where(CAP)).w; const f1 = await visibleFrame(); const hb2 = await f1.evaluate(() => { const r = document.querySelector('#handles .handle[data-corner=se]').getBoundingClientRect(); return { x: r.left + 6, y: r.top + 6 }; }); fb = await iframeBox();
      await page.mouse.move(fb.x + hb2.x, fb.y + hb2.y); await page.mouse.down(); await page.mouse.move(fb.x + hb2.x - 50, fb.y + hb2.y - 10, { steps: 6 }); await page.mouse.up(); await settle();
      const capMd1 = await mline('dropped.png'); check('resizing a captioned picture keeps its caption', (await where(CAP)).w < cw0 && /caption="Native caption"/.test(capMd1) && capMd1 !== capMd0, capMd1);
      await dragTo(CAP, 'P20'); check('moving a captioned picture keeps the caption attribute and the figure', /caption="Native caption"/.test(await mline('dropped.png')) && await (await visibleFrame()).evaluate(() => !!document.querySelector('figure.imprint-fig figcaption')));
      await page.locator(EDITOR).click(); await page.keyboard.press('Control+s'); await wait(900);
      const disk = readCh1(); check('the Markdown on disk holds both placements and is the only source of the layout', /\!\[blue\]\(artwork\/blue\.png\)\{[^}]*\}/.test(disk) && /\!\[dropped\]\(artwork\/dropped\.png\)\{[^}]*caption="Native caption"[^}]*\}/.test(disk));
      const rec = await placementNow();
      fs.writeFileSync(path.join(ROOT, 'phase1-manipulation.json'), JSON.stringify(rec)); log('recorded ' + JSON.stringify(rec)); await shot('manipulation');
    });

    await section('portable copy', async () => {
      const copy = path.join(ROOT, 'moved-copy'); fs.cpSync(BOOK(), copy, { recursive: true });
      const refs = [...readCh1().matchAll(/\]\((artwork\/[^)\s]+)\)/g)].map((m) => m[1]);
      check('every artwork reference resolves in a copy moved to another folder', refs.length >= 1 && refs.every((r) => fs.existsSync(path.join(copy, r))), JSON.stringify(refs));
    });
  }

  if (PHASE === '1') await section('chapter mode: insert, reorder, delete, geometry, breaks and tables', async () => {
    const scope = page.getByLabel('Preview scope'); const info = async () => (await page.locator('.page-info').allTextContents()).join(' ');
    const para = (i, tag) => `${tag}${String(i).padStart(2, '0')} ${words(58, tag, i * 58)}`;
    const chapterDoc = (name, n, extra = '') => `# ${name} CH${name.toUpperCase()}\n\n` + Array.from({ length: n }, (_, i) => para(i, name[0] + 'x') + '\n\n' + (i === 3 ? extra : '')).join('\n');
    const openDoc = async (re) => { await page.locator('.library').getByRole('button', { name: re }).first().click(); await wait(500); };
    const addChapter = async (title, text) => {
      await page.getByRole('button', { name: 'Add chapter' }).click(); const dlg = page.getByRole('dialog', { name: 'Add' }); await dlg.waitFor({ timeout: 15000 });
      await dlg.locator('input').first().fill(title); await dlg.getByRole('button', { name: 'Add', exact: true }).click(); await dlg.waitFor({ state: 'detached', timeout: 60000 }); await wait(900);
      await openDoc(new RegExp(title, 'i')); await setDoc(text);
    };
    const orderOnDisk = () => JSON.parse(fs.readFileSync(path.join(BOOK(), 'book.json'), 'utf8')).sections.map((x) => path.basename(x.path).replace(/\.md$/, ''));
    const betaFacts = () => ({
      fn: async () => (await visibleFrame()).evaluate(() => {
        const tok = (t) => { for (const e of document.querySelectorAll('.pagedjs_page_content p, .pagedjs_page_content td')) if (e.textContent.includes(t)) return e; return null; };
        const pageOf = (e) => (e ? [...document.querySelectorAll('.pagedjs_page')].indexOf(e.closest('.pagedjs_page')) : -1);
        const col = tok('COLMARK'), pb = tok('PBMARK'), tail = tok('Beta tail before page break'), content = col?.closest('.pagedjs_page_content');
        const colTop = col && content ? Math.round(col.getBoundingClientRect().top - content.getBoundingClientRect().top) : null;
        const colRight = col && content ? col.getBoundingClientRect().left > content.getBoundingClientRect().left + content.getBoundingClientRect().width / 2 - 2 : null;
        return { colTop, colRight, pbAfterTail: pb && tail ? pageOf(pb) - pageOf(tail) : null, tbl: [...document.querySelectorAll('td')].map((t) => t.textContent.trim()).filter((t) => /^TBL\d{3}$/.test(t)), heads: document.querySelectorAll('thead').length, pbFirst: pb ? [...pb.closest('.pagedjs_page_content').querySelectorAll('[data-src]')].find((e) => e.textContent.trim())?.textContent.includes('PBMARK') : null };
      }),
    });
    const bf = betaFacts();
    const settleWhole = async () => { await scope.selectOption('book'); await until(() => !/chapter \d+ of/.test(document.querySelector('.page-info')?.textContent || '') && /pages? · rendered/.test(document.querySelector('.page-info')?.textContent || ''), null, 120000); await settle(); };
    const consistency = async (label, toks) => {
      const t0 = Date.now(); await settleWhole(); const wholeMs = Date.now() - t0; const f = await visibleFrame();
      const total = Number((/(\d+) pages? ·/.exec(await info()) || [0, 0])[1]);
      const where = {}; for (const t of toks) where[t] = await f.evaluate((tt) => { const i = [...document.querySelectorAll('.pagedjs_page')].findIndex((p) => p.textContent.includes(tt)); return i < 0 ? null : i + 1; }, t);
      const wholeBeta = toks.includes('CHBETA') ? await bf.fn() : null;
      const img = await f.evaluate(() => { const g = [...document.querySelectorAll('figure.imprint-fig')].find((x) => x.textContent.includes('Alpha cap')); const i = g && g.querySelector('img'); return i ? [...document.querySelectorAll('.pagedjs_page')].indexOf(i.closest('.pagedjs_page')) + 1 : null; });
      await scope.selectOption('chapter'); await until(() => /every chapter measured/.test(document.querySelector('.page-info')?.textContent || ''), null, 240000);
      const measured = Number((/Book: (\d+) pages/.exec(await info()) || [0, 0])[1]);
      check(`${label}: chapter-measured total equals the whole-book page count`, measured === total && total > 0, `${measured} vs ${total}`);
      for (const t of toks) {
        const re = new RegExp(t.slice(2).charAt(0) + t.slice(3).toLowerCase(), 'i'); const t1 = Date.now();
        await openDoc(t === 'CHINTRODUCTION' ? /ntroduction/i : re);
        await until(() => /chapter \d+ of/.test(document.querySelector('.page-info')?.textContent || '') && document.querySelectorAll('iframe[src*="preview-frame"]').length > 0, null, 120000); await settle();
        const fr = await visibleFrame(); const has = await fr.evaluate((tt) => document.body.textContent.includes(tt), t);
        const start = Number((/pages (\d+)–/.exec(await info()) || [0, 0])[1]);
        check(`${label}: ${t} starts on book page ${where[t]} in chapter mode`, has && start === where[t], `chapter mode ${start}, whole book ${where[t]}, ${Date.now() - t1} ms`);
        if (t === 'CHBETA' && wholeBeta) {
          const cb = await bf.fn();
          check(`${label}: column break, page break and spanning table behave the same in chapter mode`, cb.colTop === wholeBeta.colTop && cb.colTop !== null && cb.colRight === wholeBeta.colRight && cb.colRight !== null && cb.pbAfterTail >= 1 && wholeBeta.pbAfterTail >= 1 && JSON.stringify(cb.tbl) === JSON.stringify(wholeBeta.tbl) && cb.tbl.length === 80 && cb.heads >= 2 && cb.pbFirst === true, JSON.stringify({ chapter: { ...cb, tbl: cb.tbl.length }, whole: { ...wholeBeta, tbl: wholeBeta.tbl.length } }));
        }
        if (t === 'CHALPHA' && img) { const inCh = await fr.evaluate(() => { const g = [...document.querySelectorAll('figure.imprint-fig')].find((x) => x.textContent.includes('Alpha cap')); const i = g && g.querySelector('img'); return { page: i ? [...document.querySelectorAll('.pagedjs_page')].indexOf(i.closest('.pagedjs_page')) + 1 : null, cap: document.querySelector('figure.imprint-fig figcaption')?.textContent, ok: !!i && i.naturalWidth > 0 }; }); check(`${label}: the captioned picture sits on the same book page in chapter mode`, inCh.ok && inCh.cap === 'Alpha cap' && inCh.page + start - 1 === img, JSON.stringify({ inCh, start, whole: img })); }
      }
      log(`BENCH ${label}: whole book ${total} pages rendered in ${wholeMs} ms wall; chapter mode measured ${measured}`);
    };
    // Build: Introduction (manipulation document) + Alpha (caption), Beta (breaks, table), Gamma
    const beta = `# Beta CHBETA\n\n` + Array.from({ length: 12 }, (_, i) => para(i, 'Bx') + '\n').join('\n') + `\nBeta tail before column break\n\\column\nCOLMARK ${words(40, 'C')}\nBeta tail before page break\n\\pagebreak\nPBMARK ${words(30, 'D')}\n\n| H1 | H2 |\n|---|---|\n` + Array.from({ length: 80 }, (_, i) => `| TBL${String(i).padStart(3, '0')} | ${i} |`).join('\n') + '\n';
    await page.getByRole('button', { name: /Workspace/ }).first().click(); await wait(500);
    await addChapter('Alpha', chapterDoc('Alpha', 22, '![blue](artwork/blue.png){width=40 caption="Alpha cap"}\n\n'));
    await addChapter('Beta', beta); await addChapter('Gamma', chapterDoc('Gamma', 27));
    await scope.selectOption('chapter'); await settle();
    const all = ['CHINTRODUCTION', 'CHALPHA', 'CHBETA', 'CHGAMMA'];
    // Introduction has no CH token: give it one without disturbing the manipulation content
    await openDoc(/ntroduction/i); await page.locator(EDITOR).click(); await page.keyboard.press('Control+Home'); await page.keyboard.insertText('CHINTRODUCTION\n\n'); await wait(300); await page.keyboard.press('Control+s'); await wait(800);
    await consistency('initial', all);
    // reorder: Gamma moves up past Beta and Alpha
    await scope.selectOption('chapter'); for (let i = 0; i < 2; i++) { await page.getByRole('button', { name: /Move Gamma.* up/i }).first().click(); await wait(1500); }
    const order1 = orderOnDisk(); check('reordering writes the new order to book.json', order1.indexOf('gamma') < order1.indexOf('alpha') && order1.indexOf('alpha') < order1.indexOf('beta'), JSON.stringify(order1));
    await consistency('after reordering chapters', all);
    // early edit: more text in Gamma
    await openDoc(/Gamma/i); await page.locator(EDITOR).click(); await page.keyboard.press('Control+Home'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    await page.keyboard.insertText(Array.from({ length: 8 }, (_, i) => para(i + 40, 'Ge') + '\n\n').join('')); await wait(300); await page.keyboard.press('Control+s'); await wait(800);
    await consistency('after an early edit (cache invalidation)', all);
    // delete (remove from publication) Alpha
    page.once('dialog', (d) => { log('confirmation: ' + d.message()); void d.accept(); });
    await page.getByRole('button', { name: /Remove Alpha.* from publication/i }).first().click(); await wait(2500);
    const order2 = orderOnDisk(); check('removing a chapter updates book.json and keeps the file', !order2.includes('alpha') && files(path.join(BOOK(), 'manuscript', 'chapters')).some((f) => /alpha/i.test(f)), JSON.stringify(order2));
    const rest = ['CHINTRODUCTION', 'CHBETA', 'CHGAMMA']; await consistency('after removing a chapter', rest);
    // insert a new chapter and move it up to second place
    await addChapter('Delta', chapterDoc('Delta', 9)); for (let i = 0; i < 3; i++) { const up = page.getByRole('button', { name: /Move Delta.* up/i }).first(); if (await up.isEnabled()) { await up.click(); await wait(1300); } }
    check('an inserted chapter takes the chosen position on disk', orderOnDisk().indexOf('delta') >= 0 && orderOnDisk().indexOf('delta') < orderOnDisk().indexOf('gamma'), JSON.stringify(orderOnDisk()));
    const withDelta = ['CHINTRODUCTION', 'CHBETA', 'CHGAMMA', 'CHDELTA']; await consistency('after inserting a chapter', withDelta);
    // page size and margins through the Layout controls
    const wpx = async () => (await visibleFrame()).evaluate(() => document.querySelector('.pagedjs_page').offsetWidth);
    await openDoc(/Gamma/i); await page.locator('.editor-slot:not([hidden]) .ribbon-tabs').first().getByRole('tab', { name: 'Layout' }).click();
    const w0 = await wpx(); await page.locator('.editor-slot:not([hidden]) [aria-label="Page size"]').selectOption('a5'); await wait(1500); await settle(); const w1 = await wpx();
    check('changing the page size repaginates at the new size', w1 < w0 - 100, `${w0} -> ${w1}`); await consistency('after changing the page size to A5', withDelta);
    await page.locator('.editor-slot:not([hidden]) .ribbon-tabs').first().getByRole('tab', { name: 'Layout' }).click(); await page.locator('.editor-slot:not([hidden]) [aria-label="Page margin in inches"]').fill('1'); await page.locator('.editor-slot:not([hidden]) [aria-label="Page margin in inches"]').press('Tab'); await wait(1500); await settle();
    check('the margin is saved in book.json', /"margin"\s*:\s*1/.test(fs.readFileSync(path.join(BOOK(), 'book.json'), 'utf8')));
    await consistency('after changing the margins', withDelta);
    await page.locator('.editor-slot:not([hidden]) .ribbon-tabs').first().getByRole('tab', { name: 'Layout' }).click(); await page.locator('.editor-slot:not([hidden]) [aria-label="Page size"]').selectOption(''); await wait(1200);
    // back to the whole book and record where the Introduction pictures now are, for the restart check
    await scope.selectOption('book'); await openDoc(/ntroduction/i); await settleWhole();
    const rec = await placementNow(); rec.ch1sha = require('crypto').createHash('sha256').update(readCh1()).digest('hex'); fs.writeFileSync(path.join(ROOT, 'phase1-manipulation.json'), JSON.stringify(rec)); log('final placement ' + JSON.stringify(rec)); await shot('chapters');
  });

  if (PHASE === '2') {
    await section('placement after restart', async () => {
      const rec = JSON.parse(fs.readFileSync(path.join(ROOT, 'phase1-manipulation.json'), 'utf8'));
      await goDashboard(); await openBook(); await openIntro(); await settle(); const f = await visibleFrame();
      const where = (q) => f.evaluate((qq) => { const i = document.querySelector(qq); if (!i) return null; const pg = i.closest('.pagedjs_page'), r = i.getBoundingClientRect(), pr = pg.getBoundingClientRect(); return { page: [...document.querySelectorAll('.pagedjs_page')].indexOf(pg), right: (r.left + r.width / 2 - pr.left) > pr.width / 2, w: Math.round(r.width) }; }, q);
      const b = await where('img[data-path="artwork/blue.png"]'), c = await where('figure.imprint-fig img[data-path="artwork/dropped.png"]');
      check('a picture lands on the same page and column after reopening (placement comes from the Markdown alone)', b && b.page === rec.blue.page && b.right === rec.blue.right && Math.abs(b.w - rec.blue.w) <= 2, JSON.stringify({ rec: rec.blue, now: b }));
      check('the captioned picture is unchanged after reopening', c && c.page === rec.cap.page && c.right === rec.cap.right && Math.abs(c.w - rec.cap.w) <= 2, JSON.stringify({ rec: rec.cap, now: c }));
    });
    await section('state after restart', async () => {
      check('phase 2 was started without the validation seed, so the app did not rewrite the remembered library or shared folder', !process.env.IMPRINT_VALIDATION_SEED);
      const rec2 = JSON.parse(fs.readFileSync(path.join(ROOT, 'phase1-manipulation.json'), 'utf8'));
      check('the chapter file is byte-identical to the end of phase 1 (SHA-256)', require('crypto').createHash('sha256').update(readCh1()).digest('hex') === rec2.ch1sha);
      await goDashboard();
      check('the library is remembered after a real restart', await page.locator('.book-grid button', { hasText: 'Native Art' }).count() === 1);
      await openBook(); await openIntro();
      { const file = readCh1().split(/\r?\n/).map((l) => l.trim()).filter(Boolean), fl = new Set(file), seen = new Set(), bad = new Set(); const sc = page.locator('.editor-slot:not([hidden]) .cm-scroller').first(); await sc.evaluate((e) => { e.scrollTop = 0; }); await wait(300);
        for (let k = 0; k < 400; k++) { const lines = (await page.locator(EDITOR).innerText()).split(/\r?\n/).map((l) => l.trim()).filter(Boolean); for (const l of lines) { if (fl.has(l)) seen.add(l); else if (!/^\d+$/.test(l)) bad.add(l); } const st = await sc.evaluate((e) => { const b = e.scrollTop; e.scrollTop = b + e.clientHeight * 0.8; return e.scrollTop === b; }); if (st) break; await wait(120); }
        const missing = file.filter((l) => !seen.has(l));
        check('scrolling through the whole editor after restart shows exactly the saved file: every saved line appears and nothing else', file.length > 5 && missing.length === 0 && bad.size === 0, `file ${file.length} lines, unseen ${missing.slice(0, 3).join(' | ')}, extra ${[...bad].slice(0, 3).join(' | ')}`); }
      await settle(); const f = await visibleFrame();
      check('pictures still load from the Windows disk after restart', await f.evaluate(() => [...document.querySelectorAll('img[data-path]')].length > 0 && [...document.querySelectorAll('img[data-path]')].every((i) => i.complete && i.naturalWidth > 0)));
      await page.getByRole('button', { name: /^Artwork$/ }).click(); await page.waitForSelector('.artlib'); await wait(800);
      check('the list view and sort order were remembered', await page.locator('.artlib-list').count() === 1 && await page.getByLabel('Sort artwork').inputValue() === 'size');
      check('artwork inventory is unchanged', JSON.stringify(files(ART()).filter((f) => /\.png$/.test(f)).sort()) === JSON.stringify(['blue.png', 'dropped.png', 'logo.png', 'red.png']) && fs.existsSync(path.join(ART(), 'library.json')), JSON.stringify(files(ART())));
      await page.getByRole('button', { name: 'Gallery view' }).click(); await page.locator('.artlib .lib-item[data-path="artwork/red.png"]').click();
      check('the category survived the restart', (await page.getByLabel('Artwork category').inputValue()) === 'Maps');
      await page.getByRole('tab', { name: 'Shared library' }).click(); await wait(600);
      check('the shared folder setting survived the restart', await page.locator('.artlib .lib-item').count() === 1 && files(SHARED).includes('logo.png'));
    });
  }

  check('no unexpected page or console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await shot('final');
  log(ok ? `NATIVE ARTWORK CHECK PHASE ${PHASE} PASSED` : `NATIVE ARTWORK CHECK PHASE ${PHASE} FAILED`);
  fs.writeFileSync(REPORT, out.join('\n')); await browser.close().catch(() => {}); process.exit(ok ? 0 : 3);
})().catch((e) => { console.log('failure: ' + e); try { fs.writeFileSync(REPORT, out.concat(['failure: ' + e]).join('\n')); } catch {} process.exit(/listener/i.test(String(e)) ? 1 : /No Imprint application page/.test(String(e)) ? 2 : 3); });
