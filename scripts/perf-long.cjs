// Long-manuscript render timing (Chromium, mocked Tauri). PARAS=800 node scripts/perf-long.cjs  (60 words per paragraph, two columns).
// Reports the render time and the longest main-thread stall while Paged.js lays the pages out.
const { chromium } = require('playwright');
const process_env_nopatch = false; const N = Number(process.env.PARAS || 400);
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1700, height: 1000 } });
  let doc = '# Long manuscript\n\n'; let w = 0;
  for (let p = 0; p < N; p++) { let para = ''; for (let i = 0; i < 60; i++) para += 'W' + String(w++).padStart(6, '0') + ' '; doc += para.trim() + '\n\n'; if (p % 10 === 9) doc += '## Section ' + (p / 10) + '\n\n'; if (p % 50 === 25) doc += '| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n\n'; }
  if (process.env.NOPATCH) await page.addInitScript(() => localStorage.setItem('nopatch', '1')); await page.addInitScript(({ doc }) => { const book = { schemaVersion: 1, id: 't', title: 'T', css: 'book.css', layout: { columns: 2, columnGap: '0.3in', columnRule: false, chapterStart: 'page' }, sections: [{ path: 'a.md', type: 'chapter', title: 'One' }] };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, a) => { switch (cmd) { case 'open_book': return { book, drafts: [doc], stylesheet: '@page{size:letter;margin:0.75in}body{font:10.5pt/1.4 serif}h1,h2{break-after:avoid}', root: '/b', manifest: '{}' }; case 'artwork_list': case 'list_artwork': case 'external_changes': return []; default: return null; } } }; }, { doc });
  await page.addInitScript(() => { window.__lag = 0; let last = performance.now(); setInterval(() => { const n = performance.now(); window.__lag = Math.max(window.__lag, n - last - 50); last = n; }, 50); }); const t0 = Date.now(); await page.goto('http://127.0.0.1:4173/'); await page.getByRole('button', { name: /Open book/ }).first().click();
  await page.waitForFunction(() => /pages? ·/.test(document.querySelector('.page-info').textContent), null, { timeout: 600000 });
  console.log('words', w, 'first render wall ms', Date.now() - t0, await page.textContent('.page-info'));
  console.log('max main-thread stall during first render (ms):', Math.round(await page.evaluate(() => window.__lag)));
  await b.close();
})();
