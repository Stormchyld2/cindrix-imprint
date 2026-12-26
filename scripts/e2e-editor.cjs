// Toolbar controls in the real editor: heading level, bold/italic toggles, lists, undo, and the pages following (Chromium, Tauri mocked).
const { chromium } = require('playwright');
const fail = []; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail.push(m); };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1700, height: 1000 } });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => {
    const book = { schemaVersion: 1, id: 'ed', title: 'Ed', css: 'book.css', sections: [{ path: 'a.md', type: 'chapter', title: 'A' }] };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd) => cmd === 'open_book' ? { book, drafts: ['Start\n'], stylesheet: '', root: '/b', manifest: '{}' } : (['list_artwork', 'external_changes'].includes(cmd) ? [] : null) };
  });
  await page.goto('http://127.0.0.1:4173/'); await page.getByRole('button', { name: /Open book/ }).first().click();
  const ed = page.locator('.editor-slot:not([hidden]) .cm-content');
  const text = () => ed.evaluate((e) => [...e.querySelectorAll('.cm-line')].map((l) => l.textContent).join('\n'));
  await ed.click(); await page.keyboard.press('Control+a'); await page.keyboard.type('hello world');
  await page.keyboard.press('Home'); await page.keyboard.press('Shift+End');
  const click = (n) => page.getByRole('button', { name: n, exact: true }).click();
  await click('Bold'); ok(await text() === '**hello world**', `bold wraps the selection (${await text()})`);
  await click('Bold'); ok(await text() === 'hello world', `bold again removes it (${await text()})`);
  await click('Italic'); await click('Bold'); ok(await text() === '***hello world***', `italic and bold combine (${await text()})`);
  await click('Italic'); ok(await text() === '**hello world**', `italic toggles off alone (${await text()})`);
  for (let i = 0; i < 5; i++) await page.keyboard.press('Control+z'); // five format edits so far, five undo steps
  ok(await text() === 'hello world', `undo walks back one format at a time (${await text()})`);
  await page.keyboard.press('Control+b'); ok(await text() === '**hello world**', 'Ctrl+B toggles bold');
  await page.keyboard.press('Control+b');
  const heading = page.getByLabel('Heading level');
  for (const lvl of ['1', '2', '3', '4', '5', '6']) { await heading.selectOption(lvl); const t = await text(); ok(t === '#'.repeat(Number(lvl)) + ' hello world', `heading ${lvl}: ${t}`); }
  await heading.selectOption('2'); ok(await text() === '## hello world', 'changing the level replaces the old markers'); 
  await heading.selectOption('0'); ok(await text() === 'hello world', 'Paragraph removes the heading marker');
  await heading.selectOption('1'); await page.keyboard.press('Control+z'); ok(await text() === 'hello world', 'a heading change is one undo step');
  await heading.selectOption('1'); await page.waitForTimeout(1800);
  const frame = page.frames().find((f) => f.url().includes('preview-frame') && f !== page.mainFrame());
  ok(frame && await frame.evaluate(() => !!document.querySelector('.pagedjs_page_content h1')), 'the preview shows the new heading');
  await click('Bulleted list'); ok((await text()).startsWith('- '), `list adds a bullet once (${await text()})`);
  await click('Bulleted list'); ok(!(await text()).startsWith('- '), 'list toggles off');
  ok(errs.length === 0, `no page errors (${errs.slice(0, 2)})`);
  await b.close(); if (fail.length) { console.log('\nFAILED:', fail.length); process.exit(1); } console.log('\nALL PASSED');
})().catch((e) => { console.log('ERROR', e); process.exit(1); });
