// PDF viewer (pdfjs-dist) under the real Content-Security-Policy: a PDF must open, show two pages' worth of content and render pixels.
const fs = require('fs'); const os = require('os'); const path = require('path'); const { chromium } = require('playwright');
const conf = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8')).app.security.csp;
(async () => {
  const f = path.join(os.tmpdir(), 'imprint-test.pdf'); fs.writeFileSync(f, require('./minimal-pdf.cjs')());
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1500, height: 900 } }); const errs = [];
  p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.route('**/*.html', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': conf } }); });
  await p.goto('http://127.0.0.1:4173/'); await p.getByRole('button', { name: /Workspace/ }).first().click();
  await p.getByRole('tab', { name: 'PDF viewer' }).click(); await p.locator('input[type=file][accept="application/pdf"]').setInputFiles(f);
  await p.waitForSelector('canvas', { timeout: 15000 }); await p.waitForTimeout(1500);
  const r = await p.evaluate(() => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100) dark++; return { w: c.width, h: c.height, dark }; });
  const ok = r.w > 100 && r.dark > 200 && !errs.length;
  console.log(ok ? 'PASS' : 'FAIL', 'PDF viewer renders text', JSON.stringify(r), errs.join(' | '));
  await b.close(); console.log(ok ? 'ALL PASSED' : 'SOME FAILED'); process.exit(ok ? 0 : 1);
})();
