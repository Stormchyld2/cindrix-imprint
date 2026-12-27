// Layout acceptance run (Chromium, Tauri calls mocked): two columns, mixed layouts, breaks, tables, artwork, title page.
//   npx vite build && npx vite preview --port 4173 &   then   node scripts/e2e-layout.cjs
// Checks real geometry in the rendered pages (not CSS declarations). Mocked Tauri: front end only; native check is separate.
const zlib = require('zlib');
const { chromium } = require('playwright');
function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 70; raw[o + 1] = 130; raw[o + 2] = 180; } }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
let n = 0; const para = (k = 55) => Array.from({ length: k }, () => 'W' + String(n++).padStart(5, '0')).join(' ');
const table = (name, rows) => '| Name | Value | Notes |\n|---|---|---|\n' + Array.from({ length: rows }, (_, i) => `| ${name}${String(i).padStart(3, '0')} | ${i * 7} | ${'note '.repeat(1 + (i % 4))}|`).join('\n');
const docs = [];
docs.push('# Imprint Rulebook\n\nA genre-neutral test publication.\n');                                   // title page
docs.push(`# Chapter One\n\n${para()}\n\n${para()}\n\n{{callout\n**Callout**\n\n${para(20)}\n}}\n\n${para()}\n\n\\column\n\n${para()}\n\n${table('COLT', 8)}\n\n${para()}\n\n![art](artwork/a.png){width=45 align=left}\n\n{{sidebar\n**Beside the art**\n\n${para(25)}\n}}\n\n![right](artwork/a.png){width=30 align=right}\n\n${table('SIDET', 6)}\n\n${para()}\n\n${para()}\n\n${para()}\n\n${para()}\n\n${para()}\n`);
docs.push(`# Chapter Two\n\n${para()}\n\n{{full\n${table('FULLT', 70)}\n}}\n\n${para()}\n\n${table('LONGCOL', 45)}\n\n${para()}\n\n${para()}\n\n![wide](artwork/a.png){width=100 span=all}\n\n${para()}\n\n${para()}\n\n\\pagebreak\n\nAFTERBREAK ${para(30)}\n`);
docs.push(`# Chapter Three (one column)\n\n${para(120)}\n\n${para(120)}\n\n${para(120)}\n\n${para(120)}\n\n${para(120)}\n\n${para(120)}\n\n\\column\n\nONECOLBRK ${para(30)}\n`);
const fail = []; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail.push(m); };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1700, height: 1000 } });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const bytes = [...png(600, 300)];
  await page.addInitScript(({ bytes, docs }) => {
    const files = { 'artwork/a.png': bytes };
    const book = { schemaVersion: 1, id: 't', title: 'T', css: 'book.css', layout: { columns: 2, columnGap: '0.3in', columnRule: true, chapterStart: 'page' }, sections: [{ path: 'manuscript/front-matter/01-title.md', type: 'title', title: 'Title' }, { path: 'a.md', type: 'chapter', title: 'One' }, { path: 'b.md', type: 'chapter', title: 'Two' }, { path: 'c.md', type: 'chapter', title: 'Three', columns: 1 }] };
    window.__calls = [];
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, a) => { window.__calls.push(cmd); switch (cmd) {
      case 'open_book': return { book, drafts: docs, stylesheet: '@page{size:letter;margin:0.75in}body{font:10.5pt/1.4 serif}h1,h2{break-after:avoid}h1{column-span:all}table{width:100%;border-collapse:collapse}th,td{border:1px solid #888;padding:3pt}th{background:#dde}', root: '/b', manifest: '{}' };
      case 'list_artwork': return Object.keys(files); case 'artwork_list': return Object.keys(files).map((path) => ({ path, size: 1, modified: 0 })); case 'artwork_meta_read': return {}; case 'read_artwork': case 'read_image': return files[a.path]; case 'external_changes': return []; default: return null; } } };
  }, { bytes, docs });
  await page.goto('http://127.0.0.1:4173/');
  await page.getByRole('button', { name: /Open book/ }).first().click();
  await page.waitForFunction(() => /pages? ·/.test(document.querySelector('.page-info')?.textContent || ''), null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  const frame = page.frames().find((f) => f.url().includes('preview-frame') && f !== page.mainFrame());
  const r = await frame.evaluate(() => {
    const pages = [...document.querySelectorAll('.pagedjs_page')];
    const out = { pages: pages.length, perPage: [], tokens: [], visual: [], clipped: 0, overlaps: [], theads: [], tableRows: [], fullW: [] };
    pages.forEach((pg, pi) => {
      const c = pg.querySelector('.pagedjs_page_content'), cr = c.getBoundingClientRect();
      const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); let left = 0, right = 0;
      for (let t; (t = w.nextNode());) {
        const txt = t.textContent; if (!txt.trim()) continue;
        const re = /(W\d{5}|[A-Z]+\d{3}\b|AFTERBREAK|ONECOLBRK)/g; let m;
        while ((m = re.exec(txt))) { const rg = document.createRange(); rg.setStart(t, m.index); rg.setEnd(t, m.index + m[0].length); const q = rg.getClientRects()[0]; if (!q) continue;
          const col = (q.left - cr.left) > cr.width / 2 - 4 ? 1 : 0; out.visual.push({ tok: m[0], page: pi, col, x: q.left - cr.left, y: q.top - cr.top, w: q.width }); out.tokens.push(m[0]); if (col) right++; else left++;
          if (q.bottom > cr.bottom + 2 || q.right > cr.right + 2 || q.left < cr.left - 2) out.clipped++; }
      }
      for (const img of c.querySelectorAll('img')) { const q = img.getBoundingClientRect(); if (!q.width) continue;
        out.imgs = (out.imgs || []); out.imgs.push({ page: pi, w: Math.round(q.width), x: Math.round(q.left - cr.left) });
        for (const o of c.querySelectorAll('table, .block, h1, h2')) { const t = o.getBoundingClientRect(); if (t.width && q.left < t.right - 1 && q.right > t.left + 1 && q.top < t.bottom - 1 && q.bottom > t.top + 1 && !o.contains(img)) out.overlaps.push(o.tagName + ' ' + (o.textContent || '').slice(0, 14)); }
        const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); for (let t; (t = tw.nextNode());) { if (!t.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(t); for (const l of rg.getClientRects()) if (l.width > 2 && l.left < q.right - 1 && l.right > q.left + 1 && l.top < q.bottom - 1 && l.bottom > q.top + 1) out.overlaps.push('text ' + t.textContent.slice(0, 12)); } }
      out.perPage.push({ left, right, h1: [...c.querySelectorAll('h1')].map((h) => h.textContent.trim()) });
      out.theads.push([...c.querySelectorAll('thead')].length);
      for (const tb of c.querySelectorAll('table')) { const r = { width: Math.max(...[...tb.getClientRects()].map((q) => q.width)) }; out.fullW.push({ page: pi, w: Math.round(r.width), cw: Math.round(cr.width), rows: tb.querySelectorAll('tbody tr').length, first: (tb.querySelector('tbody tr td') || {}).textContent }); }
    });
    return out;
  });
  const toks = r.tokens, srcW = []; const all = docs.join('\n');
  for (const m of all.matchAll(/(W\d{5}|[A-Z]+\d{3}\b|AFTERBREAK|ONECOLBRK)/g)) srcW.push(m[0]);
  const seen = new Map(); toks.forEach((t) => seen.set(t, (seen.get(t) || 0) + 1));
  const lost = [...new Set(srcW)].filter((t) => !seen.has(t)), dup = [...seen.entries()].filter(([, v]) => v > 1).map(([k]) => k);
  ok(lost.length === 0, `no lost words or table rows (${lost.slice(0, 5)}) of ${new Set(srcW).size}`);
  ok(dup.length === 0, `no duplicated words (${dup.slice(0, 5)})`);
  ok(r.clipped === 0, `no clipped text (${r.clipped})`);
  // reading order: page, then column, then top; sections: tokens must follow source order within each text flow
  const idx = new Map(); srcW.forEach((t, i) => { if (!idx.has(t)) idx.set(t, i); });
  const flow = r.visual.filter((v) => /^W/.test(v.tok)).sort((a, b) => a.page - b.page || a.col - b.col || a.y - b.y || a.x - b.x);
  // spanning blocks (full width) break the column pairing; compare per-page-per-column order within columns
  let bad = 0; for (let i = 1; i < flow.length; i++) { const a = flow[i - 1], c = flow[i]; if (a.page === c.page && a.col === c.col && idx.get(c.tok) < idx.get(a.tok) - 0 && Math.abs(c.y - a.y) > 3) bad++; }
  ok(bad === 0, `reading order inside each column follows the manuscript (${bad} out of order)`);
  const first = (re) => r.visual.find((v) => re.test(v.tok));
  const titlePage = r.perPage[0];
  ok(titlePage.h1.some((h) => /Imprint Rulebook/.test(h)) && r.visual.filter((v) => v.page === 0 && /^W/.test(v.tok)).length === 0, 'title page holds only the title');
  const ch1 = first(/^W00000$/); ok(ch1.page === 1, `chapter one starts on its own page (page ${ch1.page + 1})`);
  const twoCol = r.perPage.filter((p) => p.left > 0 && p.right > 0).length; ok(twoCol >= 3, `at least 3 pages flow into two columns (${twoCol})`);
  const wc = r.visual.filter((v) => /^W/.test(v.tok) && v.page === 1); ok(wc.some((v) => v.col === 1), 'text continues from the left column into the right column on page 2');
  const colBreakNext = (() => { const m = all.indexOf('\\column'); const tokAfter = /W\d{5}/.exec(all.slice(m))[0]; return r.visual.find((v) => v.tok === tokAfter); })();
  ok(colBreakNext && colBreakNext.col === 1 && colBreakNext.y < 105, `\\column starts the next column at its top (col ${colBreakNext && colBreakNext.col}, y ${colBreakNext && Math.round(colBreakNext.y)})`);
  const oc = first(/^ONECOLBRK$/), ocPrev = (() => { const m = all.indexOf('ONECOLBRK'); const b = [...all.slice(0, m).matchAll(/W\d{5}/g)].pop()[0]; return r.visual.find((v) => v.tok === b); })();
  ok(oc && ocPrev && oc.page > ocPrev.page && oc.y < 60, `\\column in a one-column document advances to the next page (page ${oc && oc.page + 1}, previous text on page ${ocPrev && ocPrev.page + 1})`);
  const ab = first(/^AFTERBREAK$/); ok(ab && ab.col === 0 && ab.y < 60, `\\pagebreak starts a new page (AFTERBREAK page ${ab && ab.page + 1}, y ${ab && Math.round(ab.y)})`);
  const prevTok = (() => { const m = all.indexOf('AFTERBREAK'); const before = [...all.slice(0, m).matchAll(/W\d{5}/g)].pop()[0]; return r.visual.find((v) => v.tok === before); })();
  ok(prevTok && ab && prevTok.page < ab.page, 'content before \\pagebreak is on an earlier page');
  const full = r.fullW.filter((t) => /^FULLT/.test(t.first || '')); ok(full.length >= 2 && full.every((t) => t.w >= t.cw - 6), `full-width table spans the page width on ${full.length} pages (${full.map((t) => t.w + '/' + t.cw)})`);
  const fullPages = new Set(full.map((t) => t.page)); ok([...fullPages].every((p) => r.theads[p] >= 1), 'the full-width table repeats its header on continuation pages');
  const col = r.fullW.filter((t) => /^LONGCOL|^COLT/.test(t.first || '')); ok(col.length >= 2 && col.every((t) => t.w < t.cw * 0.6), `column tables stay inside one column (${col.map((t) => t.w + '/' + t.cw)})`);
  const lc = r.fullW.filter((t) => /^LONGCOL/.test(t.first || '')); ok(new Set(lc.map((t) => t.page + ':' + Math.round(t.w))).size >= 1 && lc.length >= 2, 'the long column table continues across columns or pages');
  const c3first = first(new RegExp('^W' + /W(\d{5})/.exec(docs[3])[1] + '$')); const cw = r.fullW[0].cw;
  const c3 = r.visual.filter((v) => /^W/.test(v.tok) && idx.get(v.tok) >= idx.get(c3first.tok));
  ok(c3.some((v) => v.x + v.w > cw * 0.85), `chapter three (one-column override) runs across the full line width (${Math.round(Math.max(...c3.map((v) => v.x + v.w)))}/${cw})`);
  const onePage = new Set(c3.map((v) => v.page)).size; ok(onePage >= 2 && onePage <= 3, `chapter three needs ${onePage} pages in one column`);
  ok(r.imgs && r.imgs.length >= 2, `artwork present on ${r.imgs && r.imgs.length} page(s)`);
  ok(r.overlaps.length === 0, `artwork overlaps no text, table, callout or heading (${r.overlaps.slice(0, 3)})`);
  const wide = (r.imgs || []).filter((i) => i.w > r.fullW[0].cw * 0.9); ok(wide.length >= 1, 'a full-width image spans both columns');
  const inCol = (r.imgs || []).filter((i) => i.w < r.fullW[0].cw * 0.6); ok(inCol.length >= 1, 'a left-aligned image stays inside one column with text wrapping around it');
  ok(errs.length === 0, `no page errors or console errors (${errs.slice(0, 2)})`);
  console.log('pages', r.pages, JSON.stringify(r.perPage.map((p) => [p.left, p.right])));
  const dir = process.env.SHOTS; // optional: SHOTS=/tmp/shots node scripts/e2e-layout.cjs writes one PNG per page for review
  if (dir) { require('fs').mkdirSync(dir, { recursive: true }); const box = await (await page.$('iframe[title="Page preview"]')).boundingBox();
    for (let i = 0; i < r.pages; i++) { await frame.evaluate((k) => document.querySelectorAll('.pagedjs_page')[k].scrollIntoView({ block: 'start' }), i); await page.waitForTimeout(150); await page.screenshot({ path: `${dir}/page-${String(i + 1).padStart(2, '0')}.png`, clip: box }); } }
  await b.close(); if (fail.length) { console.log('\nFAILED:', fail.length); process.exit(1); } console.log('\nALL PASSED');
})().catch((e) => { console.log('ERROR', e); process.exit(1); });
