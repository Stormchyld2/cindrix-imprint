// \pagebreak and \column without surrounding blank lines (Chromium, mocked Tauri). Not native proof.
const { chromium } = require('playwright'); let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? ' ' + x : '')); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1700, height: 1000 } }); const errs = []; page.on('pageerror', e => errs.push(String(e)));
  const w = (n, t) => Array.from({ length: n }, (_, i) => t + String(i).padStart(3, '0')).join(' ');
  const doc = `# Breaks\n\nBefore ${w(40, 'A')}\n\\column\nCOLMARK ${w(30, 'B')}\n- list one\n- list two\n\\pagebreak\nPBMARK ${w(30, 'C')}\n\\column\nCOL2MARK ${w(20, 'D')}\n`;
  await page.addInitScript(({ doc }) => { const book = { schemaVersion: 1, id: 't', title: 'T', css: 'book.css', layout: { columns: 2, columnGap: '0.3in', columnRule: false, chapterStart: 'page' }, sections: [{ path: 'a.md', type: 'chapter', title: 'One' }] };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd) => { switch (cmd) { case 'open_book': return { book, drafts: [doc], stylesheet: '', root: '/b', manifest: '{}' }; case 'artwork_list': case 'external_changes': return []; default: return null; } } }; }, { doc });
  await page.goto('http://127.0.0.1:4173/'); await page.getByRole('button', { name: /Open book/ }).first().click();
  await page.waitForFunction(() => /pages? · rendered/.test(document.querySelector('.page-info')?.textContent || ''), null, { timeout: 60000 }); await page.waitForTimeout(800);
  const fr = page.frames().find((f) => f.url().includes('preview-frame') && f !== page.mainFrame());
  const r = await fr.evaluate(() => { const pos = (t) => { const e = [...document.querySelectorAll('.pagedjs_page_content p, .pagedjs_page_content li')].find((x) => x.textContent.includes(t)); if (!e) return null; const pg = e.closest('.pagedjs_page'), c = e.closest('.pagedjs_page_content').getBoundingClientRect(), b = e.getBoundingClientRect(); return { page: [...document.querySelectorAll('.pagedjs_page')].indexOf(pg), right: b.left > c.left + c.width / 2 - 2, top: Math.round(b.top - c.top) }; }; return { before: pos('Before'), col: pos('COLMARK'), list: pos('list one'), pb: pos('PBMARK'), col2: pos('COL2MARK'), text: document.body.textContent }; });
  ok(r.col && r.col.right && r.col.page === r.before.page && Math.abs(r.col.top - r.before.top) < 6, 'column break with no blank lines starts the next column', JSON.stringify(r.col));
  ok(r.list && r.list.page === r.col.page, 'a list directly before a page break is still a list on the page', JSON.stringify(r.list));
  ok(r.pb && r.pb.page === r.col.page + 1 && !r.pb.right && r.pb.top < 40, 'page break with no blank lines starts a new page at the top of column one', JSON.stringify(r.pb));
  ok(r.col2 && r.col2.right && r.col2.page === r.pb.page, 'a following column break moves to the second column', JSON.stringify(r.col2));
  ok(!/imprint-break/.test(r.text) && (r.text.match(/A\d{3}/g) || []).length === 40 && (r.text.match(/B\d{3}/g) || []).length === 30 && (r.text.match(/C\d{3}/g) || []).length === 30, 'no content is lost or shows a stray marker');
  ok(errs.length === 0, 'no page errors', errs.join('|')); await b.close(); console.log(fails ? 'SOME FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
