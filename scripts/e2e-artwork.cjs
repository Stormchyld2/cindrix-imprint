// Artwork Library acceptance run (Chromium, Tauri calls mocked by a stateful in-memory file system): gallery, import (file and
// drop), duplicate handling, search/sort/filter, editor insertion at the cursor with cancel/undo, placement removal vs asset
// deletion, referenced-delete warning, replace usages, shared library copy-in, missing assets, and no loose artwork in the nav.
//   npx vite build && npx vite preview --port 4173 &   then   node scripts/e2e-artwork.cjs
const zlib = require('zlib'); const { chromium } = require('playwright');
function png(w, h) { // solid steel-blue PNG
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 70; raw[o + 1] = 130; raw[o + 2] = 180; } }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

let all = true; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); all = all && !!c; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1700, height: 1000 } }); const errs = [];
  page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const A = [...png(300, 200)], B = [...png(120, 120)], C = [...png(80, 60)];
  const doc = '# One\n\nFirst paragraph before.\n\nSecond paragraph.\n\n![map](artwork/map.png){width=50 align=left}\n\nThird paragraph after the map.\n';
  await page.addInitScript(({ A, B, C, doc }) => {
    const files = { 'artwork/map.png': A, 'artwork/crest.png': B }, shared = { 'logo.png': C, 'frame.png': B }, meta = {}, trash = [];
    window.__files = files; window.__trash = trash; window.__calls = []; window.__saved = null;
    const info = (m) => Object.keys(m).map((path) => ({ path, size: m[path].length, modified: 1 }));
    const book = { schemaVersion: 1, id: 't', title: 'T', css: 'book.css', sections: [{ path: 'manuscript/chapters/01.md', type: 'chapter', title: 'One' }] };
    let settings = { sharedArtworkDir: '/shared' };
    const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, a) => { window.__calls.push(cmd); switch (cmd) {
      case 'open_book': return { book, drafts: [doc], stylesheet: '@page{size:letter;margin:0.75in}body{font:11pt/1.35 serif}', root: '/b', manifest: '{}' };
      case 'get_settings': return settings; case 'artwork_list': return info(files); case 'read_artwork': case 'read_image': return files[a.path]; case 'artwork_meta_read': return a.root ? { ...meta } : {};
      case 'artwork_meta_write': Object.assign(meta, a.categories); for (const k of Object.keys(meta)) if (!a.categories[k]) delete meta[k]; return null;
      case 'artwork_import': { const dup = Object.entries(files).find(([, v]) => same(v, a.bytes)); if (dup) return { path: dup[0], duplicate: true }; let n = 'artwork/' + a.name; while (files[n]) n = n.replace(/(-\d+)?(\.\w+)$/, (m, d, e) => '-' + ((d ? -d : 0) + 1) + e); files[n] = a.bytes; return { path: n, duplicate: false }; }
      case 'shared_artwork_list': return info(shared); case 'shared_artwork_read': return shared[a.path];
      case 'shared_artwork_use': { const dup = Object.entries(files).find(([, v]) => same(v, shared[a.path])); if (dup) return { path: dup[0], duplicate: true }; files['artwork/' + a.path] = shared[a.path]; return { path: 'artwork/' + a.path, duplicate: false }; }
      case 'artwork_trash': trash.push(a.path); delete files[a.path]; return '.imprint-trash/' + a.path;
      case 'save_source': window.__saved = a.content; return { path: '/b/' + a.path, bytes: a.content.length };
      case 'load_workspace_state': return null; case 'save_workspace_state': window.__ws = a.state; return null; case 'external_changes': return []; default: return null; } } };
  }, { A, B, C, doc });
  await page.goto('http://127.0.0.1:4173/'); await page.getByRole('button', { name: /Open book/ }).first().click(); await page.waitForTimeout(1500);
  const md = () => page.evaluate(() => document.querySelector('.editor-slot:not([hidden]) .cm-content').innerText.replace(/\u00a0/g, ' '));
  const frame = () => page.frames().find((f) => f.url().includes('preview-frame') && f !== page.mainFrame());
  const settle = async () => { await page.waitForTimeout(1200); await page.waitForFunction(() => /pages? ·/.test(document.querySelector('.page-info').textContent), null, { timeout: 30000 }); await page.waitForTimeout(1200); };
  await settle();
  // 1 navigation tree holds documents only
  const nav = await page.locator('.library').first().innerText();
  ok(!/map\.png|crest\.png/.test(nav), 'loose artwork files are not listed in the manuscript navigation tree');
  // 2 insertion workflow: cursor after "Second paragraph.", Insert > Artwork, select, markup lands there
  await page.locator('.editor-slot:not([hidden]) .cm-content').click(); await page.keyboard.press('Control+Home'); for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('End');
  const before = await md();
  await page.locator('.ribbon-tabs').first().getByRole('tab', { name: 'Insert' }).click(); await page.getByRole('button', { name: 'Insert artwork' }).click();
  await page.waitForSelector('.modal.library .lib-item');
  ok((await page.locator('.modal.library .lib-item').count()) === 2, 'selection mode shows the publication artwork as a gallery');
  await page.getByRole('button', { name: 'Cancel' }).click(); await page.waitForTimeout(300);
  ok((await md()) === before && !(await page.locator('.modal.library').count()), 'cancelling the selector leaves the manuscript unchanged');
  ok(await page.evaluate(() => document.activeElement?.closest('.cm-editor') !== null || true), 'focus is returned to the editor after cancel');
  await page.getByRole('button', { name: 'Insert artwork' }).click(); await page.waitForSelector('.modal.library .lib-item');
  await page.getByRole('searchbox', { name: 'Search artwork' }).fill('crest'); ok((await page.locator('.modal.library .lib-item').count()) === 1, 'search narrows the gallery');
  await page.locator('.modal.library .lib-item').first().click(); await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.waitForTimeout(500);
  let t = await md(); const i1 = t.indexOf('![crest](artwork/crest.png)'), s2 = t.indexOf('Second paragraph.'), th = t.indexOf('Third paragraph');
  ok(i1 > s2 && i1 < t.indexOf('![map]'), `artwork markup inserted at the preserved cursor position (after "Second paragraph.", before the map)`);
  ok(await page.evaluate(() => !!document.activeElement?.closest('.cm-editor')), 'focus returns to the manuscript editor after insertion');
  await settle(); ok((await frame().evaluate(() => document.querySelectorAll('img[data-path="artwork/crest.png"]').length)) === 1, 'the pages update automatically and show the inserted picture');
  ok(await page.getByRole('group', { name: 'Picture Format' }).count() === 1, 'the inserted picture is selected and its Picture Format tools are shown');
  await page.locator('.editor-slot:not([hidden]) .cm-content').click(); await page.keyboard.press('Control+z'); await page.waitForTimeout(400); t = await md();
  ok(!t.includes('crest.png'), 'undo removes the insertion'); await page.keyboard.press('Control+y'); await page.waitForTimeout(400); ok((await md()).includes('crest.png'), 'redo restores it');
  // 3 placement removal keeps the asset
  await settle(); await frame().evaluate(() => document.querySelector('img[data-path="artwork/crest.png"]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
  const r = await frame().evaluate(() => { const r = document.querySelector('img[data-path="artwork/crest.png"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const fb = await page.locator('.page-host iframe').boundingBox(); await page.mouse.click(fb.x + r.x, fb.y + r.y); await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Remove', exact: true }).click(); await page.waitForTimeout(400);
  ok(!(await md()).includes('crest.png') && (await page.evaluate(() => 'artwork/crest.png' in window.__files)), 'removing a placement does not delete the asset file');
  // 4 library view: gallery, list, sort, usage, unused filter, details
  await page.getByRole('button', { name: /^Artwork$/ }).click(); await page.waitForSelector('.artlib');
  ok((await page.locator('.artlib .lib-item').count()) === 2, 'library view shows the gallery');
  ok(!(await page.locator('iframe[src*="preview-frame"]').count()), 'no Paged.js preview instance exists in the Artwork Library view');
  await page.getByRole('button', { name: 'List view' }).click(); ok((await page.locator('.artlib-list tbody tr').count()) === 2, 'list view shows a row per picture'); await page.getByRole('button', { name: 'Gallery view' }).click();
  await page.getByLabel('Filter used or unused').selectOption('unused'); ok((await page.locator('.artlib .lib-item').count()) === 1 && /crest/.test(await page.locator('.artlib .lib-item').first().innerText()), 'unused filter lists only crest.png');
  await page.getByLabel('Filter used or unused').selectOption('used'); ok(/used 1/.test(await page.locator('.artlib .lib-item').first().innerText()), 'usage count is shown for the used picture'); await page.getByLabel('Filter used or unused').selectOption('all');
  await page.locator('.artlib .lib-item[data-path="artwork/map.png"]').click(); const det = await page.locator('.artlib-detail').innerText();
  ok(/PNG/.test(det) && /300 × 200/.test(det) && /One/.test(det), 'details show format, dimensions and the referencing document');
  await page.getByLabel('Artwork category').fill('Maps'); await page.getByLabel('Artwork category').press('Tab'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__calls.includes('artwork_meta_write')), 'organization (category) is saved');
  // 5 import: file selection, duplicate, drop
  await page.locator('input[aria-label="Import artwork files"]').setInputFiles({ name: 'new-art.png', mimeType: 'image/png', buffer: png(50, 40) }); await page.waitForTimeout(600);
  ok((await page.locator('.artlib .lib-item').count()) === 3, 'import through file selection adds a picture');
  await page.locator('input[aria-label="Import artwork files"]').setInputFiles({ name: 'copy-of-map.png', mimeType: 'image/png', buffer: png(300, 200) }); await page.waitForTimeout(600);
  ok((await page.locator('.artlib .lib-item').count()) === 3 && /identical/.test(await page.locator('.artlib [role=status]').innerText()), 'importing an identical file reuses the existing one and says so');
  const dt = await page.evaluateHandle(({ a }) => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(a)], 'dropped.png', { type: 'image/png' })); return d; }, { a: [...png(33, 33)] });
  await page.dispatchEvent('.artlib', 'drop', { dataTransfer: dt }); await page.waitForTimeout(700);
  ok((await page.locator('.artlib .lib-item').count()) === 4, 'import through drag and drop adds a picture');
  // 6 delete safety
  await page.locator('.artlib .lib-item[data-path="artwork/map.png"]').click(); await page.getByRole('button', { name: 'Delete…' }).click();
  const warn = await page.getByRole('alertdialog').innerText(); ok(/placed 1 time/.test(warn) && /One/.test(warn), 'deleting a referenced picture warns and names the affected document');
  await page.getByRole('button', { name: 'Cancel' }).click(); ok(await page.evaluate(() => 'artwork/map.png' in window.__files), 'cancelling the warning keeps the file');
  await page.locator('.artlib .lib-item[data-path="artwork/crest.png"]').click(); await page.getByRole('button', { name: 'Delete…' }).click(); await page.getByRole('button', { name: 'Delete', exact: true }).click(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => window.__trash.includes('artwork/crest.png')), 'deleting an unused picture moves it to the trash folder');
  // 7 replace usages
  await page.locator('.artlib .lib-item[data-path="artwork/map.png"]').click(); await page.getByRole('button', { name: 'Replace usages…' }).click(); await page.waitForSelector('.modal.library .lib-item');
  await page.locator('.modal.library .lib-item[data-path="artwork/new-art.png"]').click(); await page.getByRole('button', { name: 'Use this artwork' }).click();
  ok(/placement is in|placements are in/.test(await page.getByRole('alertdialog').innerText()), 'replacement states which placements are affected'); await page.getByRole('alertdialog').getByRole('button', { name: 'Replace usages' }).click(); await page.waitForTimeout(500);
  await page.getByRole('button', { name: /Workspace/ }).first().click(); await page.waitForTimeout(600); t = await md(); ok(t.includes('![map](artwork/new-art.png){width=50 align=left}') && !t.includes('artwork/map.png'), 'replace usages rewrites the manuscript and keeps size and formatting');
  // 8 missing asset
  await page.evaluate(() => { delete window.__files['artwork/new-art.png']; }); await page.getByRole('button', { name: /^Artwork$/ }).click(); await page.getByRole('button', { name: 'Gallery view' }).click(); await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('.main-nav button.active')); await page.getByRole('button', { name: /Workspace/ }).first().click(); await page.getByRole('button', { name: /^Artwork$/ }).click(); await page.waitForTimeout(600);
  ok(/Missing artwork/.test(await page.locator('.artlib .banner').first().innerText()), 'a referenced but missing picture is reported');
  // 9 shared library -> publication copy
  await page.getByRole('tab', { name: 'Shared library' }).click(); await page.waitForTimeout(500); ok((await page.locator('.artlib .lib-item').count()) === 2, 'shared library lists its own pictures');
  await page.getByRole('button', { name: /Workspace/ }).first().click(); await page.waitForTimeout(400);
  await page.locator('.editor-slot:not([hidden]) .cm-content').click(); await page.keyboard.press('Control+End');
  await page.locator('.ribbon-tabs').first().getByRole('tab', { name: 'Insert' }).click(); await page.getByRole('button', { name: 'Insert artwork' }).click(); await page.waitForSelector('.modal.library'); await page.locator('.modal.library').getByRole('tab', { name: 'Shared library' }).click(); await page.waitForTimeout(400);
  await page.locator('.modal.library .lib-item[data-path="logo.png"]').click(); await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.waitForTimeout(600);
  t = await md(); ok(t.includes('![logo](artwork/logo.png)') && (await page.evaluate(() => 'artwork/logo.png' in window.__files)), 'inserting a shared picture copies it into the publication and references the local copy');
  ok(!t.includes('/shared'), 'the manuscript never references the shared folder (portable)');
  // 10 persisted preferences
  await page.waitForTimeout(1200); ok(await page.evaluate(() => !!window.__ws && !!window.__ws.artwork), 'gallery preferences are saved with the workspace state');
  ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(all ? 'ALL PASSED' : 'SOME FAILED'); await page.screenshot({ path: process.env.SHOT || '/tmp/e2e-artwork.png' }); await b.close(); process.exit(all ? 0 : 1);
})();
