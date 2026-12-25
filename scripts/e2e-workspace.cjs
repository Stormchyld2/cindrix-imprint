// Workspace state, navigation and preview lifecycle (Chromium, Tauri calls mocked; front end only).
//   npx vite build && npx vite preview --port 4173 &   then   node scripts/e2e-workspace.cjs
const { chromium } = require('playwright');
const long = (tag, n) => Array.from({ length: n }, (_, i) => `${tag} line ${i}: ` + 'word '.repeat(12)).join('\n\n');
const docs = [`# One\n\n${long('ONE', 80)}\n`, `# Two\n\n${long('TWO', 120)}\n`, `# Three\n\n${long('THREE', 60)}\n`];
const fail = []; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail.push(m); };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1700, height: 1000 } });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(({ docs }) => {
    const book = { schemaVersion: 1, id: 'ws', title: 'WS', css: 'book.css', sections: ['one', 'two', 'three'].map((n, i) => ({ path: `manuscript/chapters/0${i + 1}-${n}.md`, type: 'chapter', title: n })) };
    const loaded = () => ({ book, drafts: docs, stylesheet: '@page{size:letter;margin:0.75in}', root: '/b', manifest: '{}' });
    window.__saves = 0; window.__dialogs = [];
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, a) => { switch (cmd) {
      case 'open_book': case 'reload_book': return loaded();
      case 'load_workspace_state': return JSON.parse(localStorage.getItem('__ws') || 'null');
      case 'save_workspace_state': window.__saves++; localStorage.setItem('__ws', JSON.stringify(a.state)); return null;
      case 'export_draft': window.__draft = a; return '/tmp/' + a.name;
      case 'artwork_list': case 'artwork_meta_read': case 'list_artwork': return []; case 'external_changes': return []; case 'save_source': return { path: a.path, bytes: a.content.length }; default: return null; } } };
  }, { docs });
  await page.goto('http://127.0.0.1:4173/');
  await page.evaluate(() => localStorage.removeItem('__ws'));
  await page.getByRole('button', { name: /Open book/ }).first().click();
  await page.waitForFunction(() => /pages? ·/.test(document.querySelector('.page-info')?.textContent || ''), null, { timeout: 120000 });
  const frame = () => page.frames().find((f) => f.url().includes('preview-frame') && f !== page.mainFrame());
  const pagesReady = async () => { for (let i = 0; i < 240; i++) { const f = frame(); if (f && await f.evaluate(() => document.querySelectorAll('.pagedjs_page').length).catch(() => 0)) return; await page.waitForTimeout(500); } throw new Error('pages never rendered'); };
  const top = () => page.evaluate(() => document.querySelector('.editor-slot:not([hidden]) .cm-scroller').scrollTop);
  const head = () => page.evaluate(() => { const v = document.querySelector('.editor-slot:not([hidden]) .cm-content').cmView?.view; return v ? v.state.selection.main.head : -1; });
  const nav = (name) => page.locator('.library').getByRole('button', { name: new RegExp(name, 'i') }).first().click();
  // Move chapter two: scroll, put the cursor far down
  await nav('two'); await page.waitForTimeout(500);
  await page.locator('.editor-slot:not([hidden]) .cm-content').click({ position: { x: 60, y: 40 } });
  await page.evaluate(() => { const s = document.querySelector('.editor-slot:not([hidden]) .cm-scroller'); s.scrollTop = 3000; });
  await page.waitForTimeout(500);
  const t2 = await top(); ok(t2 > 2000, `chapter two scrolled (${t2})`);
  await nav('one'); await page.waitForTimeout(300); const t1 = await top(); ok(t1 < 50, `chapter one starts at the top (${t1})`);
  await nav('two'); await page.waitForTimeout(700); const t2b = await top();
  ok(Math.abs(t2b - t2) < 5, `switching documents keeps each editor's position (${t2} -> ${t2b})`);
  // Leave the workspace and come back
  await page.getByRole('button', { name: /Settings/ }).click(); await page.waitForTimeout(300);
  ok(await page.locator('iframe[title="Page preview"]').count() === 0, 'no page preview exists outside the workspace');
  await page.getByRole('button', { name: /Workspace/ }).click(); await page.waitForTimeout(800); const t2c = await top();
  ok(Math.abs(t2c - t2) < 5, `leaving and returning keeps the editor position (${t2} -> ${t2c})`);
  // Selecting a document shows its start in the pages
  await pagesReady(); await page.waitForTimeout(1200);
  await nav('three'); await page.waitForTimeout(1200);
  const doc3 = await frame().evaluate(() => { const el = [...document.querySelectorAll('.pagedjs_page_content [data-doc="2"]')][0]; if (!el) return null; const r = el.getBoundingClientRect(); return r.top > -50 && r.top < innerHeight; });
  ok(doc3 === true, 'selecting chapter three scrolls the pages to chapter three');
  // Close a tab and reopen it
  await nav('two'); await page.waitForTimeout(300);
  await page.locator('button[aria-label="Close document tab"]').nth(1).click().catch(() => {});
  await nav('two'); await page.waitForTimeout(800);
  const t2d = await top(); ok(Math.abs(t2d - t2) < 5, `closing and reopening a tab restores the position (${t2d})`);
  // Draft copy
  await page.getByRole('button', { name: 'Save a draft copy' }).click(); await page.waitForTimeout(300);
  const draft = await page.evaluate(() => window.__draft); ok(draft && /-draft\.md$/.test(draft.name) && draft.content.includes('TWO line 0'), `Draft saves a copy of the open document (${draft && draft.name})`);
  // Restart: wait for the debounced save, then reload the page
  await page.waitForTimeout(1500);
  const before = { top: await top(), active: await page.locator('.panel-header h1').textContent() };
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('__ws')));
  ok(saved && saved.lastBook === '/b' && saved.books.ws.doc.endsWith('02-two.md'), `state was saved to workspace.json (doc ${saved && saved.books.ws.doc})`);
  await page.reload(); await page.waitForTimeout(2500); await pagesReady(); await page.waitForTimeout(1500);
  ok((await page.locator('.panel-header h1').textContent()) === before.active, `after restart the last document is open (${before.active})`);
  const t2e = await top(); ok(Math.abs(t2e - before.top) < 5, `after restart the editor position is restored (${before.top} -> ${t2e})`);
  ok((await page.locator('.status').first().textContent()).includes('All saved'), 'restoring state does not mark anything unsaved');
  const pos = await frame().evaluate(() => { const e = [...document.querySelectorAll('.pagedjs_page_content [data-src]')].find((x) => x.getBoundingClientRect().bottom > 4); return e && e.closest('[data-doc]').getAttribute('data-doc'); });
  ok(pos === '1' || pos === '2', `the preview reopens near the last position (document ${pos})`);
  ok(errs.length === 0, `no page errors (${errs.slice(0, 2)})`);
  await b.close(); if (fail.length) { console.log('\nFAILED:', fail.length); process.exit(1); } console.log('\nALL PASSED');
})().catch((e) => { console.log('ERROR', e); process.exit(1); });
