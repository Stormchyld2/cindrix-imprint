// Print-aware assembly in the real UI (Chromium, mocked Tauri): profile choice with a confirmation of consequences, continuous checks that react to
// settings changes, and blocked print export while ordinary export stays available. Not native proof.
const { chromium } = require('playwright'); const { manuscript, CSS, png } = require('./lib-pdf-fixture.cjs');
let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? ' ' + x : '')); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(); const errs = []; const m = manuscript(); const art = [...png(300, 200, [200, 40, 40])];
  const page = await b.newPage({ viewport: { width: 1700, height: 1000 } }); page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(({ m, CSS, art }) => {
    let book = { schemaVersion: 1, id: 't', title: 'Print Test', css: 'book.css', layout: { columns: 1, columnGap: '0.3in', columnRule: false, chapterStart: 'page', pageSize: 'a5' }, sections: m.sections };
    window.__calls = []; window.__patches = []; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, args) => { window.__calls.push(cmd);
      switch (cmd) { case 'open_book': return { book, drafts: m.drafts, stylesheet: CSS, root: '/b', manifest: '{}' };
        case 'artwork_list': case 'list_artwork': case 'external_changes': return [{ path: 'artwork/fig.png', size: 1000, modified: 1 }];
        case 'read_artwork': case 'read_image': return args.path === 'artwork/fig.png' ? art : (() => { throw 'missing'; })();
        case 'update_manifest': window.__patches.push(args.patch); book = { ...book, ...(args.patch.print ? { print: args.patch.print } : {}) }; return { book, manifest: JSON.stringify(book) };
        case 'pdf_export_choose': return { path: 'C:/out/book.pdf', existed: false };
        case 'pdf_export_run': window.__run = args.request; return { cancelled: false, path: 'C:/out/book.pdf', pages: 3, bytes: 5000, widthIn: 6.25, heightIn: 9.25, layoutMs: 1, writeMs: 1, print: { boxes: true } };
        default: return null; } } };
  }, { m, CSS, art });
  await page.goto('http://127.0.0.1:4173/'); await page.getByRole('button', { name: /Open book/ }).first().click();
  await page.locator('select[aria-label="Preview scope"]').selectOption('book');
  await page.waitForFunction(() => /\d+ pages? · rendered/.test(document.querySelector('.page-info')?.textContent || ''), null, { timeout: 120000 });
  await page.getByRole('button', { name: /Publishing/ }).first().click();
  const sel = page.locator('select[aria-label="Printer profile"]');
  ok((await sel.locator('option').count()) >= 11, 'the profile list offers the generic and the sourced printer profiles');
  await sel.selectOption('kdp-paperback'); await page.waitForTimeout(300);
  const banner = await page.locator('[role=alert]').first().innerText();
  ok(/Change to Amazon KDP paperback/.test(banner) && /not supported by Amazon KDP paperback/.test(banner) && /manuscript text is not changed/.test(banner), 'changing profile first explains what it would change (trim size) and nothing is applied yet', banner.replace(/\n/g, ' | ').slice(0, 200));
  ok((await page.evaluate(() => window.__patches.length)) === 0, 'nothing was saved before confirmation');
  await page.getByRole('button', { name: 'Apply profile' }).click(); await page.waitForTimeout(600);
  const list = async () => (await page.locator('ul[aria-label="Print readiness checks"] li').allInnerTexts()).join('\n');
  let t = await list(); ok(/Blocking\s+Trim size 5\.827/.test(t) || /Blocking[^\n]*Trim size/.test(t), 'an unsupported trim size is a blocking error', t.split('\n').find((x) => /Trim/.test(x)));
  ok(/Awaiting PDF[^\n]*Font embedding/.test(t) && /Cannot verify|Awaiting PDF/.test(t), 'conditions only the final PDF can show are marked as awaiting, not passed');
  ok(await page.locator('button:has-text("Export print PDF")').isDisabled() && (await page.getByRole('button', { name: 'Export PDF' }).first().isEnabled()), 'print export is blocked while ordinary digital PDF export stays available');
  await page.getByLabel('Trim width (in)').fill('6'); await page.getByLabel('Trim width (in)').blur(); await page.waitForTimeout(400); await page.getByLabel('Trim height (in)').fill('9'); await page.getByLabel('Trim height (in)').blur(); await page.waitForTimeout(600);
  t = await list(); ok(/Passed[^\n]*Trim size 6 × 9 in is supported/.test(t), 'choosing a supported trim size clears the trim error');
  await page.getByLabel('Inside margin (in)').fill('0.2'); await page.getByLabel('Inside margin (in)').blur(); await page.waitForTimeout(600);
  t = await list(); ok(/Blocking[^\n]*Inside margin 0\.2 in is below/.test(t), 'an inside margin below the minimum is blocking, with the correction', t.split('\n').find((x) => /Inside margin/.test(x)));
  await page.getByLabel('Inside margin (in)').fill('0.5'); await page.getByLabel('Inside margin (in)').blur(); await page.waitForTimeout(800);
  t = await list(); ok(/Passed[^\n]*Inside margin 0\.5 in meets/.test(t), 'correcting the margin updates readiness');
  const patch = await page.evaluate(() => window.__patches.at(-1)); ok(patch.print.profileId === 'kdp-paperback' && patch.print.trimW === 6 && patch.print.inside === 0.5, 'the choices are saved in book.json (print), not in the manuscript');
  ok(/Print readiness:/.test(await page.locator('.print-summary').innerText()), 'a readiness summary is shown');
  // General print PDF: the request carries the standard, the bleed and per-edge values, and the page grows by the bleed.
  await sel.selectOption('general-print'); await page.waitForTimeout(200);
  await page.getByRole('button', { name: /Apply profile/ }).click().catch(() => {}); await page.waitForTimeout(300);
  for (const [label, v] of [[/Bleed \(in/, '0.125'], [/Trim width/, '6'], [/Trim height/, '9']]) { const f = page.getByLabel(label); await f.fill(v); await f.dispatchEvent('change'); await page.waitForTimeout(250); }
  const pb = page.getByRole('button', { name: /Export print PDF/ });
  if (await pb.isEnabled()) {
    await pb.click(); await page.waitForFunction(() => window.__run, null, { timeout: 30000 }).catch(() => {});
    const run = await page.evaluate(() => window.__run);
    ok(!!run && run.print && run.print.renderedBleedIn === 0.125 && run.print.insideIn === 0 && run.print.outsideIn === 0.125, 'print export asks for page boxes with the bleed on the three outer edges only', JSON.stringify(run && run.print));
    ok(!!run && /size: 6\.2500in 9\.2500in/.test(run.css), 'the pages are laid out at trim size plus bleed');
    ok(/not PDF\/X/.test(await page.locator('.app-status .msg').innerText()), 'the status says the print PDF is not PDF/X');
  } else ok(false, 'general print export button is enabled', await page.locator('.print-summary').innerText());
  // A PDF/X profile still exports a print PDF with boxes, and says plainly that PDF/X conversion is external.
  await page.getByRole('button', { name: /Publishing/ }).first().click(); await sel.selectOption('commercial-x4'); await page.waitForTimeout(200);
  await page.getByRole('button', { name: /Apply profile/ }).click().catch(() => {}); await page.waitForTimeout(400);
  ok(/External conversion or verification needed/.test(await page.locator('.banner[role=note]').innerText().catch(() => '')), 'a PDF/X profile shows that conversion and verification are external');
  ok(await page.locator('.finding.unverifiable', { hasText: /PDF\/X-4 is required/ }).count() > 0, 'PDF/X-4 is listed as cannot-verify, never as passed');
  await page.evaluate(() => { window.__run = null; }); await page.getByRole('button', { name: /Export print PDF/ }).click(); await page.waitForFunction(() => window.__run, null, { timeout: 30000 }).catch(() => {});
  ok(/NOT PDF\/X-4/.test(await page.locator('.app-status .msg').innerText()), 'the status says the file is NOT PDF/X-4 and needs an external tool');
  // Print guides: drawn inside the preview only, never in the export request.
  await page.getByLabel('Show print guides in the preview').check(); await page.getByRole('button', { name: /Workspace/ }).first().click(); await page.waitForTimeout(1200);
  const guides = await page.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => !!f.contentDocument?.getElementById('imprint-guides')));
  ok(guides.some(Boolean), 'print guides appear in the preview pages');
  await page.getByRole('button', { name: /Publishing/ }).first().click();
  if (await pb.isEnabled()) { await page.evaluate(() => { window.__run = null; }); await pb.click(); await page.waitForFunction(() => window.__run, null, { timeout: 30000 }).catch(() => {}); const css2 = await page.evaluate(() => window.__run && window.__run.css); ok(!!css2 && !/imprint-guides|rgba\(70,130,180/.test(css2), 'guides are not part of the exported page CSS'); }
  await page.getByRole('button', { name: /Publishing/ }).first().click(); await page.getByLabel('Show print guides in the preview').uncheck(); await page.getByRole('button', { name: /Workspace/ }).first().click(); await page.waitForTimeout(1200);
  ok(!(await page.evaluate(() => [...document.querySelectorAll('iframe')].some((f) => !!f.contentDocument?.getElementById('imprint-guides')))), 'guides disappear when switched off');
  ok(!errs.length, 'no page errors', errs.join('|'));
  await b.close(); console.log(fails ? 'SOME FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
