// 20+ page acceptance run for the live page preview. Needs Chromium + Playwright (not part of CI):
//   npx vite build && npx vite preview --port 4173 &   then   node scripts/e2e-preview.cjs
// Tauri calls are mocked with an in-memory book, so this tests the front end only.
const zlib = require('zlib');
const { chromium } = require('playwright');
function png(w, h) { // solid steel-blue PNG
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 70; raw[o + 1] = 130; raw[o + 2] = 180; } }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const words = []; let doc = '# Twenty page test\n\n';
for (let p = 0; p < 200; p++) { let para = ''; for (let i = 0; i < 60; i++) { const t = 'W' + String(words.length).padStart(5, '0'); words.push(t); para += t + ' '; } doc += para.trim() + '\n\n'; if (p % 20 === 19) doc += '## Part ' + (p / 20 + 1) + '\n\n'; }
doc += '\\pagebreak\n\nLast page marker.\n';
if (process.env.PROBE) { const [para, attrs] = process.env.PROBE.split('|'); const L = doc.split('\n'); let n = 0, at = 0; for (let i = 0; i < L.length; i++) if (L[i].startsWith('W') && n++ === Number(para)) { at = i; break; } if (process.env.INLINE) L[at] = '![half](artwork/half.png){' + attrs + '} ' + L[at]; else L.splice(at, 0, '![half](artwork/half.png){' + attrs + '}', ''); doc = L.join('\n'); }
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1700, height: 1000 } });
  const errs = []; process.on('unhandledRejection', async (e) => { await page.screenshot({ path: '/tmp/fail.png' }).catch(() => {}); console.log('FAILED:', String(e).split('\n')[0], '\npage errors:', errs.slice(0,2)); process.exit(1); }); page.on('console', (m) => { if (process.env.DBG) console.log('console:', m.text()); }); page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  const bytes = [...png(600, 450)];
  await page.addInitScript(({ bytes, doc }) => {
    const files = { 'artwork/half.png': bytes };
    window.__calls = [];
    const book = { schemaVersion: 1, id: 't', title: 'T', css: 'book.css', sections: [{ path: 'manuscript/chapters/01.md', type: 'chapter', title: 'One' }] };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, a) => { window.__calls.push(cmd); switch (cmd) {
      case 'open_book': return { book, drafts: [doc], stylesheet: '@page{size:letter;margin:0.75in}body{font:11pt/1.35 serif}h1,h2{break-after:avoid}', root: '/b', manifest: '{}' };
      case 'list_artwork': return Object.keys(files); case 'artwork_list': return Object.keys(files).map((path) => ({ path, size: 1, modified: 0 })); case 'artwork_meta_read': return {}; case 'read_artwork': case 'read_image': return files[a.path];
      case 'import_image': files['artwork/' + a.name] = a.bytes; return 'artwork/' + a.name; case 'artwork_import': files['artwork/' + a.name] = a.bytes; return { path: 'artwork/' + a.name, duplicate: false }; case 'save_source': window.__saved = a.content; return { path: '/b/' + a.path, bytes: a.content.length }; case 'external_changes': return []; default: return null; } } };
  }, { bytes, doc });
  await page.goto('http://127.0.0.1:4173/');
  await page.getByRole('button', { name: /Open book/ }).first().click();
  const frame = () => page.frames().find((f) => f.url().includes('preview-frame') && f !== page.mainFrame());
  const settle = async () => { await page.waitForTimeout(1500); await page.waitForFunction(() => /pages? ·/.test(document.querySelector('.page-info').textContent), null, { timeout: 60000 }); await page.waitForTimeout(1800); };
  if (process.env.PROBE) { const t0 = Date.now(); await page.waitForFunction(() => /pages? ·/.test(document.querySelector('.page-info').textContent), null, { timeout: 60000 }).catch(() => console.log('PROBE timeout')); await page.waitForTimeout(1500); console.log('probe image on page', await frame().evaluate(() => { const i = document.querySelector('img[data-path]'); return i ? [...document.querySelectorAll('.pagedjs_page')].indexOf(i.closest('.pagedjs_page')) + 1 : 0; }), 'words', await frame().evaluate(() => (document.body.innerText.match(/W\d{5}/g) || []).length)); console.log('probe', process.env.PROBE, 'ready in', Date.now() - t0, 'ms', await page.textContent('.page-info').catch(() => '?')); process.exit(0); }
  await settle();
  const snapshot = () => frame().evaluate(() => {
    const pages = [...document.querySelectorAll('.pagedjs_page')];
    const toks = []; for (const p of pages) { const c = p.querySelector('.pagedjs_page_content'); const t = c.innerText; for (const m of t.matchAll(/W\d{5}/g)) toks.push(m[0]); }
    const img = document.querySelector('img[data-path]');
    let imgPage = 0, imgH = 0, overlap = 0, clipped = 0, contentH = 0;
    const pr = (el) => el.getBoundingClientRect();
    if (img) { imgPage = pages.indexOf(img.closest('.pagedjs_page')) + 1; imgH = pr(img).height; contentH = pr(img.closest('.pagedjs_page').querySelector('.pagedjs_page_content')).height; }
    for (const p of pages) {
      const c = pr(p.querySelector('.pagedjs_page_content'));
      const walker = document.createTreeWalker(p.querySelector('.pagedjs_page_content'), NodeFilter.SHOW_TEXT);
      for (let n; (n = walker.nextNode());) {
        if (!n.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(n);
        for (const q of r.getClientRects()) {
          if (q.bottom > c.bottom + 2 || q.right > c.right + 2 || q.left < c.left - 2) clipped++;
          if (img && p.contains(img)) { const i = pr(img); if (q.width > 1 && q.left < i.right - 1 && q.right > i.left + 1 && q.top < i.bottom - 1 && q.bottom > i.top + 1) overlap++; }
        }
      }
    }
    return { pages: pages.length, toks, imgPage, imgH, contentH, overlap, clipped };
  });
  const verify = (label, s, base) => {
    const dup = s.toks.length - new Set(s.toks).size;
    const lost = base.toks.filter((t) => !s.toks.includes(t)).length;
    const order = s.toks.every((t, i) => i === 0 || t > s.toks[i - 1]);
    const ok = !dup && !lost && order && !s.overlap && !s.clipped;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}: pages=${s.pages} words=${s.toks.length}/${base.toks.length} duplicated=${dup} lost=${lost} inOrder=${order} clippedLines=${s.clipped} textOverImage=${s.overlap}` + (s.imgPage ? ` image: page ${s.imgPage}, height ${Math.round(s.imgH)}px = ${Math.round(100 * s.imgH / s.contentH)}% of page content` : ''));
    return ok;
  };
  const ORIGINAL = doc; const base = await snapshot(); let all = true;
  console.log(`baseline: ${base.pages} pages, ${base.toks.length} words (expected ${words.length})`);
  all &&= base.pages >= 20 && base.toks.length === words.length;
  // 1. drop from the artwork list onto the middle of page 5
  const box = async (sel) => { const f = await page.locator('iframe').last().boundingBox(); const r = await frame().evaluate((s) => { const e = document.querySelectorAll(s); return e.length ? (({ left, top, width, height }) => ({ left, top, width, height }))(e[0].getBoundingClientRect()) : null; }, sel); return r && { x: f.x + r.left, y: f.y + r.top, w: r.width, h: r.height }; };
  await frame().evaluate(() => document.querySelectorAll('.pagedjs_page')[4].scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(400);
  const target = await frame().evaluate(() => { const pg = document.querySelectorAll('.pagedjs_page')[4]; const bl = [...pg.querySelectorAll('.pagedjs_page_content [data-src]')]; const m = bl[1].getBoundingClientRect(); return { x: m.left + 40, y: m.top + 4 }; });
  await frame().evaluate(({ x, y }) => { const dt = new DataTransfer(); dt.setData('text/x-imprint-artwork', 'artwork/half.png'); document.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true })); }, target);
  await settle();
  let s = await snapshot(); 
  all = verify('inserted on page 5', s, base) && s.imgPage === 5 && all;
  // make it a half-page, centred image through the tools panel (width 100% of a 6.5in column is ~half the page height)
  await page.locator('.image-tools').waitFor({ timeout: 5000 }).catch(() => {});
  if (!(await page.locator('.image-tools').count())) { const im = await box('img[data-path]'); await page.mouse.click(im.x + im.w / 2, im.y + im.h / 2); await page.locator('.image-tools').waitFor(); }
  await page.locator('.image-tools input[type=range]').fill('100'); await page.locator('.image-tools button[aria-label="Align center"]').click(); await settle();
  s = await snapshot(); all = verify('half-page image (100% width, centred)', s, base) && s.imgPage === 5 && s.imgH / s.contentH > 0.4 && all;
  console.log('half-page check: image height is', Math.round(100 * s.imgH / s.contentH) + '% of the page content area');
  const fb = () => page.locator('iframe').last().boundingBox();
  const imgCenter = async () => frame().evaluate(() => { const i = document.querySelector('img[data-path]'); i.scrollIntoView({ block: 'center' }); const r = i.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const mdText = async () => { await page.evaluate(() => { window.__saved = null; }); await page.keyboard.press('Control+s'); await page.waitForFunction(() => window.__saved !== null || document.querySelector('.app-status').textContent.includes('no unsaved'), null, { timeout: 5000 }).catch(() => {}); return (await page.evaluate(() => window.__saved)) ?? ORIGINAL; };
  const mdLine = async () => (await mdText()).split('\n').find((t) => /!\[/.test(t)) ?? null;
  // 2. resize with the corner handle (drag the south-east corner left)
  let c = await imgCenter(); let f = await fb();
  await page.mouse.click(f.x + c.x, f.y + c.y); await page.waitForTimeout(400);
  const hb = await frame().evaluate(() => { const r = document.querySelector('#handles .handle[data-corner=se]').getBoundingClientRect(); return { x: r.left + 6, y: r.top + 6 }; });
  await page.mouse.move(f.x + hb.x, f.y + hb.y); await page.mouse.down(); await page.mouse.move(f.x + hb.x - 150, f.y + hb.y - 40, { steps: 8 }); await page.mouse.up(); await settle();
  s = await snapshot(); const afterResize = await mdLine();
  console.log('markdown after resize:', afterResize);
  all = verify('resized with handle', s, base) && (/width=([0-9]+)/.exec(afterResize ?? '')?.[1] < 100) && all;
  const pageBefore = s.imgPage;
  // 3. reposition: drag the image onto a block further down (about page 9), right side
  c = await imgCenter(); f = await fb();
  await page.mouse.move(f.x + c.x, f.y + c.y); await page.mouse.down(); await page.mouse.move(f.x + c.x + 12, f.y + c.y + 12, { steps: 3 });
  const to = await frame().evaluate((n) => { const pg = document.querySelectorAll('.pagedjs_page')[n]; pg.scrollIntoView({ block: 'center' }); const bl = [...pg.querySelectorAll('.pagedjs_page_content [data-src]')]; const m = bl[Math.floor(bl.length / 2)].getBoundingClientRect(); const cr = pg.querySelector('.pagedjs_page_content').getBoundingClientRect(); return { x: cr.left + cr.width * 0.85, y: m.top + 4 }; }, pageBefore + 3);
  await page.mouse.move(f.x + to.x, f.y + to.y, { steps: 6 }); await page.mouse.up(); await settle();
  s = await snapshot(); const afterMove = await mdLine();
  console.log('markdown after move:', afterMove);
  all = verify('moved ~4 pages down, aligned right', s, base) && s.imgPage > pageBefore + 2 && /align=right/.test(afterMove ?? '') && all;
  // 4. remove with Delete
  c = await imgCenter(); f = await fb(); await page.mouse.click(f.x + c.x, f.y + c.y); await page.keyboard.press('Delete'); await settle();
  s = await snapshot(); all = verify('removed', s, base) && all;
    const finalMd = await mdText(); const noImg = !/!\[/.test(finalMd); console.log('after removal: pages equal baseline =', s.pages === base.pages, '| Markdown has no image =', noImg, '| Markdown identical to the original =', finalMd === doc); all &&= noImg && finalMd === doc;
  all &&= s.pages === base.pages;
  // 5. undo in the editor brings the image back
  await page.locator('.editor-slot:not([hidden]) .cm-content').click(); await page.keyboard.press('Control+z'); await settle();
  s = await snapshot(); all = verify('undo restores the image', s, base) && s.imgPage > 0 && all;
  // 6. edit a paragraph on the page itself: double-click, type; the Markdown changes and the pages follow
  await frame().evaluate(() => document.querySelectorAll('.pagedjs_page')[2].scrollIntoView({ block: 'center' }));
  const para = await frame().evaluate(() => { const e = [...document.querySelectorAll('.pagedjs_page')[2].querySelectorAll('.pagedjs_page_content p[data-src]')].find((p) => { const q = p.getBoundingClientRect(); return q.top > 20 && q.bottom < innerHeight - 20; }); const r = e.getBoundingClientRect(); return { x: r.left + 30, y: r.top + 8 }; });
  f = await fb(); await page.mouse.dblclick(f.x + para.x, f.y + para.y);
  await page.locator('.block-edit textarea').waitFor({ timeout: 5000 });
  await page.locator('.block-edit textarea').press('Control+End'); await page.keyboard.type(' ONPAGEEDIT');
  await settle();
  const inPages = await frame().evaluate(() => document.body.innerText.includes('ONPAGEEDIT'));
  const inMd = (await mdText()).includes(' ONPAGEEDIT');
  console.log(`${inPages && inMd ? 'PASS' : 'FAIL'} on-page text edit: text reached the Markdown=${inMd}, pages show it=${inPages}`); all = inPages && inMd && all;
  await page.screenshot({ path: '/tmp/e2e-preview.png' });
  console.log(all ? 'ALL PASSED' : 'SOME FAILED', errs.length ? errs : 'no page errors');
  await b.close(); process.exit(all ? 0 : 1);
})();
