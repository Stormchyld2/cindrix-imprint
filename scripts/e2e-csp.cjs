// Reproduces the Windows failure in Chromium: the real CSP from tauri.conf.json must render pages; the same CSP with a
// nonce (what Tauri adds to style-src when pages carry inline styles) must produce the plain diagnostic, not "insertRule".
//   npx vite build && npx vite preview --port 4173 &   then   node scripts/e2e-csp.cjs
const fs = require('fs'); const { chromium } = require('playwright');
const conf = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8')).app.security.csp;
(async () => {
  const b = await chromium.launch(); let all = true;
  const run = async (label, csp, emptyCss) => {
    const p = await b.newPage({ viewport: { width: 1500, height: 900 } });
    await p.route('**/*.html', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': csp } }); });
    await p.goto('http://127.0.0.1:4173/'); await p.getByRole('button', { name: /Workspace/ }).first().click();
    if (emptyCss) { await p.getByRole('button', { name: /\+ CSS/ }).click(); await p.locator('.editor-slot:not([hidden]) .cm-content').click(); await p.keyboard.press('Control+a'); await p.keyboard.press('Delete'); }
    await p.waitForTimeout(4500);
    const info = await p.textContent('.page-info'); const err = (await p.locator('.banner.error').allTextContents()).join(' ');
    const f = p.frames().find((x) => x.url().includes('preview-frame') && x !== p.mainFrame());
    const pages = f ? await f.evaluate(() => document.querySelectorAll('.pagedjs_page').length).catch(() => 0) : 0;
    await p.close(); return { info, err, pages };
  };
  let r = await run('real CSP', conf); console.log('real CSP:', JSON.stringify(r)); all = all && r.pages > 0 && !r.err;
  r = await run('real CSP, empty stylesheet', conf, true); console.log('real CSP, empty stylesheet:', JSON.stringify(r)); all = all && r.pages > 0 && !r.err;
  r = await run('nonce CSP', conf.replace("style-src 'self'", "style-src 'self' 'nonce-abc123'")); console.log('nonce CSP:', JSON.stringify(r)); all = all && r.pages === 0 && /Content Security Policy/.test(r.err) && !/insertRule/.test(r.err);
  console.log(all ? 'ALL PASSED' : 'SOME FAILED'); await b.close(); process.exit(all ? 0 : 1);
})();
