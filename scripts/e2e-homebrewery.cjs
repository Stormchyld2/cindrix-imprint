// GUI check for the Homebrewery-derived features (Insert menu, blocks, column break, page numbers, tables).
//   npx vite build && npx vite preview --port 4173 &   then   node scripts/e2e-homebrewery.cjs
const { chromium } = require('playwright');
const words = []; let doc = '# Snippet test\n\n';
for (let p = 0; p < 40; p++) { let para = ''; for (let i = 0; i < 60; i++) { const t = 'W' + String(words.length).padStart(5, '0'); words.push(t); para += t + ' '; } doc += para.trim() + '\n\n'; }
const css0 = '@page{size:letter;margin:0.75in}body{font:11pt/1.35 serif}';
(async () => {
  const b = await chromium.launch(); const errs = []; let all = true;
  const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); all = all && ok; };
  const open = async (text, css) => {
    const page = await b.newPage({ viewport: { width: 1700, height: 1000 } });
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.addInitScript(({ text, css }) => {
      window.__saved = {};
      const book = { schemaVersion: 1, id: 't', title: 'T', css: 'book.css', sections: [{ path: 'manuscript/chapters/01.md', type: 'chapter', title: 'One' }] };
      window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, a) => { switch (cmd) {
        case 'open_book': return { book, drafts: [text], stylesheet: css, root: '/b', manifest: '{}' };
        case 'save_source': window.__saved[a.path] = a.content; return { path: '/b/' + a.path, bytes: a.content.length };
        case 'artwork_list': case 'artwork_meta_read': case 'list_artwork': case 'external_changes': return []; default: return null; } } };
    }, { text, css });
    await page.goto('http://127.0.0.1:4173/'); await page.getByRole('button', { name: /Open book/ }).first().click();
    await page.waitForFunction(() => /pages? ·/.test(document.querySelector('.page-info')?.textContent ?? ''), null, { timeout: 60000 });
    await page.waitForTimeout(2500); return page;
  };
  const frame = (p) => p.frames().find((f) => f.url().includes('preview-frame') && f !== p.mainFrame());
  const snap = (p) => frame(p).evaluate(() => { const pages = [...document.querySelectorAll('.pagedjs_page')]; const toks = []; for (const pg of pages) for (const m of pg.querySelector('.pagedjs_page_content').innerText.matchAll(/W\d{5}/g)) toks.push(m[0]); return { pages: pages.length, toks, dup: toks.length - new Set(toks).size }; });
  let p = await open(doc, css0);
  // Regression: the active iframe must survive/recover both preview visibility transitions.
  await p.getByRole('tab', {name:'PDF viewer'}).click();
  await p.getByRole('tab', {name:'Pages'}).click();
  await p.waitForFunction(() => /pages? ·/.test(document.querySelector('.page-info')?.textContent ?? ''), null, {timeout:60000});
  await p.getByRole('button', {name:'Toggle preview'}).click();
  await p.getByRole('button', {name:'Toggle preview'}).click();
  await p.waitForFunction(() => /pages? ·/.test(document.querySelector('.page-info')?.textContent ?? ''), null, {timeout:60000});
  const bounds = await frame(p).evaluate(() => [...document.querySelectorAll('.pagedjs_page')].every(el=>{const r=el.getBoundingClientRect();return r.left>=-1 && r.right<=innerWidth+1;}));
  check('preview remount and fit width', bounds);
  const base = await snap(p); console.log('baseline pages', base.pages, 'words', base.toks.length);
  const insert = async (menu, label) => { if (menu === 'md') { await p.locator('.editor-slot:not([hidden]) .ribbon-tabs').getByRole('tab', { name: 'Insert' }).click(); await p.locator('.editor-slot:not([hidden]) .format-toolbar button[aria-label="Insert block"]').first().click(); } else await p.locator('.editor-slot:not([hidden]) .format-toolbar button[aria-label="Insert snippet"]').first().click(); await p.getByRole('menuitem', { name: new RegExp('^' + label) }).click(); await p.waitForTimeout(300); };
  // Markdown snippets through the real toolbar menu, placed in the middle of the text
  await p.locator('.editor-slot:not([hidden]) .cm-content').click(); await p.keyboard.press('Control+Home'); for (let i = 0; i < 8; i++) await p.keyboard.press('ArrowDown');
  await insert('md', 'Callout box'); await insert('md', 'Column break'); await insert('md', 'Sidebar');
  await p.locator('.editor-slot:not([hidden]) .cm-content').click(); await p.keyboard.type('\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\nTerm :: Meaning\n');
  await p.waitForTimeout(3500);
  const html = await frame(p).evaluate(() => ({ callout: !!document.querySelector('.block.callout'), sidebar: !!document.querySelector('.block.sidebar'), colbreak: !!document.querySelector('.column-break'), table: !!document.querySelector('table td'), dl: !!document.querySelector('dl dt'), border: document.querySelector('.block.callout') && getComputedStyle(document.querySelector('.block.callout')).borderTopStyle }));
  check('Insert menu: callout, sidebar, column break, table and definition list appear in the pages', html.callout && html.sidebar && html.colbreak && html.table && html.dl && html.border === 'solid', JSON.stringify(html));
  let s = await snap(p); check('no word lost or duplicated after inserting blocks', s.dup === 0 && base.toks.every((t) => s.toks.includes(t)), `pages ${base.pages} -> ${s.pages}`);
  // bidirectional: click the callout in the pages, the editor cursor lands on its line
  await frame(p).evaluate(() => document.querySelector('.block.callout').scrollIntoView({ block: 'center' }));
  const box = await frame(p).evaluate(() => { const r = document.querySelector('.block.callout strong').getBoundingClientRect(); return { x: r.left + 4, y: r.top + 4 }; });
  const fb = await p.locator('iframe').last().boundingBox(); await p.mouse.click(fb.x + box.x, fb.y + box.y); await p.waitForTimeout(500);
  check('clicking the callout in the pages puts the editor cursor on it', /\{\{callout|Title|Text of the callout/.test(await p.evaluate(() => document.querySelector('.editor-slot:not([hidden]) .cm-activeLine')?.textContent ?? '')));
  // CSS snippets: page numbers and two columns
  await p.getByRole('button', { name: /^\+ CSS$/ }).click(); await p.locator('.editor-slot:not([hidden]) .cm-content').click(); await p.keyboard.press('Control+End');
  await insert('css', 'Page numbers'); await insert('css', 'Block styles'); await insert('css', 'Two columns');
  await p.waitForTimeout(4000);
  const css = await frame(p).evaluate(() => { const m = document.querySelector('.pagedjs_margin-bottom-center .pagedjs_margin-content'); return { footers: [...document.querySelectorAll('.pagedjs_margin-bottom-center')].map((e) => getComputedStyle(e.querySelector('.pagedjs_margin-content') ?? e, '::after').content).slice(0, 3), cols: getComputedStyle(document.body).columnCount }; }).catch(() => ({}));
  console.log('footers', JSON.stringify(css));
  s = await snap(p); check('page numbers, block styles and two columns re-paginate without losing words', css.footers?.some((t) => /\d|counter/.test(t)) && s.dup === 0 && base.toks.every((t) => s.toks.includes(t)), `pages ${s.pages}`);
  // persistence: save, reopen from the saved files
  await p.keyboard.press('Control+Shift+s'); await p.waitForTimeout(500);
  const saved = await p.evaluate(() => window.__saved);
  check('Save All wrote the Markdown with the snippets and the stylesheet with the CSS snippets', /\{\{callout/.test(saved['manuscript/chapters/01.md'] ?? '') && /\\column/.test(saved['manuscript/chapters/01.md'] ?? '') && /counter\(page\)/.test(saved['book.css'] ?? ''));
  await p.close(); p = await open(saved['manuscript/chapters/01.md'], saved['book.css']);
  const again = await frame(p).evaluate(() => ({ callout: !!document.querySelector('.block.callout'), colbreak: !!document.querySelector('.column-break'), footer: [...document.querySelectorAll('.pagedjs_margin-bottom-center')].some((e) => /\d|counter/.test(getComputedStyle(e.querySelector('.pagedjs_margin-content') ?? e, '::after').content)) }));
  check('reopening the saved files shows the same blocks and page numbers', again.callout && again.colbreak && again.footer, JSON.stringify(again));
  await p.screenshot({ path: '/tmp/e2e-homebrewery.png' });
  console.log(all ? 'ALL PASSED' : 'SOME FAILED', errs.length ? errs : 'no page errors'); await b.close(); process.exit(all ? 0 : 1);
})();
