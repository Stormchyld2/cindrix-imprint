// Default stylesheet, stylesheet library, settings and layout controls (Chromium, Tauri calls mocked; front end only).
//   npx vite build && npx vite preview --port 4173 &   then   node scripts/e2e-styles.cjs
const { chromium } = require('playwright');
const para = (t) => `${t} ` + 'lorem ipsum dolor sit amet '.repeat(30);
const docs = ['# Styled Rulebook\n\nA title page.\n',
  `# Chapter One\n\n${para('A')}\n\n## Second level\n\n### Third\n\n{{callout\n**Callout** text.\n}}\n\n{{quote\n"A quotation."\n\n— Someone\n}}\n\n{{readaloud\nRead this.\n}}\n\n{{gm-only\nSecret.\n}}\n\n{{rules-example\nAn example.\n}}\n\n{{statblock\n### Creature\n\n| Stat | Value |\n|---|---|\n| Defense | 12 |\n}}\n\nPlain and {{highlight highlighted}} and {{color:#c00000 red}} text.\n\n{{box\nBoxed content.\n}}\n\n| H1 | H2 |\n|---|---|\n| a | b |\n| c | d |\n\n${para('B')}\n`];
const fail = []; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail.push(m); };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1700, height: 1000 } });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.addInitScript(({ docs }) => {
    const base = { schemaVersion: 1, id: 'st', title: 'Styles', css: 'book.css', sections: [{ path: 'a/title.md', type: 'title', title: 'Title' }, { path: 'a/one.md', type: 'chapter', title: 'One' }] };
    const get = () => JSON.parse(localStorage.getItem('__book') || 'null') || base;
    const set = (b) => localStorage.setItem('__book', JSON.stringify(b));
    window.__files = { 'rules.css': 'h1{color:rgb(200,0,0)!important}', 'other.css': 'p{color:#222}' };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, a) => { switch (cmd) {
      case 'open_book': case 'reload_book': return { book: get(), drafts: docs, stylesheet: '', root: '/b', manifest: JSON.stringify(get()) };
      case 'update_manifest': { const bk = get(); if (a.patch.layout) bk.layout = a.patch.layout; if (a.patch.stylesheet !== undefined) bk.stylesheet = a.patch.stylesheet; set(bk); window.__patch = a.patch; return { book: bk, drafts: docs, stylesheet: '', root: '/b', manifest: JSON.stringify(bk) }; }
      case 'get_settings': return JSON.parse(localStorage.getItem('__settings') || '{}');
      case 'save_app_settings': { const s = { ...JSON.parse(localStorage.getItem('__settings') || '{}'), ...a.patch }; localStorage.setItem('__settings', JSON.stringify(s)); return s; }
      case 'choose_folder': return '/css';
      case 'list_stylesheets': return Object.keys(window.__files).map((name) => ({ name, bytes: window.__files[name].length }));
      case 'read_stylesheet': if (!(a.name in window.__files)) throw new Error(a.name + ' was not found in ' + a.dir); return window.__files[a.name];
      case 'artwork_list': case 'artwork_meta_read': case 'list_artwork': case 'external_changes': return []; case 'load_workspace_state': return null; default: return null; } } };
  }, { docs });
  await page.goto('http://127.0.0.1:4173/'); await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: /Open book/ }).first().click();
  const frame = () => page.frames().find((f) => f.url().includes('preview-frame') && f !== page.mainFrame());
  const ready = async () => { for (let i = 0; i < 240; i++) { const f = frame(); if (f && await f.evaluate(() => document.querySelectorAll('.pagedjs_page').length).catch(() => 0)) return; await page.waitForTimeout(500); } throw new Error('no pages'); };
  const css = (sel, prop) => frame().evaluate(([s, p]) => { const all = document.querySelectorAll(s); const e = all[all.length - 1]; return e ? getComputedStyle(e)[p] : null; }, [sel, prop]);
  await ready(); await page.waitForTimeout(1500);
  ok(/rgb\(61, 95, 128\)/.test(await css('.pagedjs_page_content h2', 'color')), `built-in stylesheet styles headings (${await css('.pagedjs_page_content h2', 'color')})`);
  ok(/rgb\(61, 95, 128\)/.test(await css('.pagedjs_page_content thead th', 'backgroundColor')), 'tables get a styled header row');
  ok(await css('.pagedjs_page_content table td', 'borderTopWidth') !== '0px', 'tables have borders');
  for (const [cls, label] of [['callout', 'callout'], ['quote', 'quote'], ['readaloud', 'read-aloud'], ['gm-only', 'GM-only'], ['rules-example', 'rules example'], ['statblock', 'stat block'], ['box', 'styled block']]) {
    const r = await frame().evaluate((c) => { const e = document.querySelector(`.pagedjs_page_content .block.${c}`); if (!e) return null; const cs = getComputedStyle(e); return { border: cs.borderTopWidth + cs.borderLeftWidth + cs.borderBottomWidth, bg: cs.backgroundColor, pad: cs.paddingTop, italic: cs.fontStyle, align: cs.textAlign }; }, cls);
    ok(r && (r.border.replace(/0px/g, '') !== '' || r.bg !== 'rgba(0, 0, 0, 0)' || r.align === 'center' || r.italic === 'italic'), `${label} block is visibly styled (${JSON.stringify(r)})`);
  }
  ok(await css('.pagedjs_page_content span.highlight', 'backgroundColor') !== 'rgba(0, 0, 0, 0)', 'a styled span ({{highlight}}) looks different from plain text');
  ok(/rgb\(192, 0, 0\)/.test(await css('.pagedjs_page_content span[style*="color"]', 'color')), 'an inline style span ({{color:#c00000 text}}) applies its colour');
  const footers = await frame().evaluate(() => [...document.querySelectorAll('.pagedjs_page')].slice(0, 3).map((p) => getComputedStyle(p.querySelector('.pagedjs_margin-bottom-center .pagedjs_margin-content'), '::after').content));
  ok(footers[0] === 'none' && footers.slice(1).every((f) => /counter\(page\)|\d/.test(f)), `title page has no page number, later pages do (${footers})`);
  if (process.env.SHOTS) { require('fs').mkdirSync(process.env.SHOTS, { recursive: true }); const box = await (await page.$('iframe[title="Page preview"]')).boundingBox();
    for (let i = 0; i < 3; i++) { await frame().evaluate((k) => document.querySelectorAll('.pagedjs_page')[k]?.scrollIntoView({ block: 'start' }), i); await page.waitForTimeout(200); await page.screenshot({ path: `${process.env.SHOTS}/style-${i + 1}.png`, clip: box }); } }
  // Settings: layout
  await page.getByRole('button', { name: /Settings/ }).click();
  ok(await page.locator('iframe[title="Page preview"]').count() === 0, 'Settings view renders no manuscript preview');
  await page.getByLabel('Columns').first().selectOption('2'); await page.waitForTimeout(500);
  ok((await page.evaluate(() => window.__patch)).layout.columns === 2, 'layout choice is saved through book.json');
  // Settings: stylesheet library
  await page.getByRole('button', { name: /Choose folder/ }).click(); await page.waitForTimeout(500);
  ok(await page.locator('select').filter({ hasText: 'rules.css' }).count() >= 1, 'stylesheets in the chosen folder populate the dropdown');
  await page.getByLabel('Base stylesheet').selectOption('rules.css'); await page.waitForTimeout(500);
  ok((await page.evaluate(() => window.__patch)).stylesheet.library === 'rules.css', 'the stylesheet choice is saved per publication (name only)');
  await page.getByRole('button', { name: /Workspace/ }).click(); await ready(); await page.waitForTimeout(1500);
  ok(/rgb\(200, 0, 0\)/.test(await css('.pagedjs_page_content h1', 'color')), 'the preview uses the selected library stylesheet');
  const cols = await frame().evaluate(() => { const d = document.querySelector('.pagedjs_page_content > div'); return getComputedStyle(d).columnCount; });
  ok(cols === '2', `two-column layout from Settings reaches the pages (column-count ${cols})`);
  // New file discovered on refresh; missing file handled
  await page.evaluate(() => { window.__files['new.css'] = 'p{color:#111}'; delete window.__files['rules.css']; });
  await page.getByRole('button', { name: /Settings/ }).click(); await page.getByRole('button', { name: /Refresh/ }).click(); await page.waitForTimeout(800);
  ok(await page.locator('select').filter({ hasText: 'new.css' }).count() >= 1, 'a newly added stylesheet is found on refresh');
  ok(await page.getByText(/could not be used/).count() >= 1 && await page.getByText(/not found/).count() >= 1, 'a missing stylesheet is reported and the built-in one is used');
  await page.getByRole('button', { name: /Workspace/ }).click(); await ready(); await page.waitForTimeout(1200);
  ok(/rgb\(61, 95, 128\)/.test(await css('.pagedjs_page_content h2', 'color')), 'with the file missing, the preview falls back to the built-in stylesheet');
  ok(errs.length === 0, `no page errors (${errs.slice(0, 2)})`);
  await b.close(); if (fail.length) { console.log('\nFAILED:', fail.length); process.exit(1); } console.log('\nALL PASSED');
})().catch((e) => { console.log('ERROR', e); process.exit(1); });
