// Shared by e2e-pdf-export.cjs (Chromium, mocked Tauri) and native-pdf-check.cjs (real app): the fixture publication and the PDF inspection.
const zlib = require('zlib');
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, rgb) { const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(4); o.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([o, b, c]); }; const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1); raw[i] = 0; raw[i + 1 + x * 3] = rgb[0]; raw[i + 2 + x * 3] = rgb[1]; raw[i + 3 + x * 3] = rgb[2]; } const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); }
const SIZES = { letter: [612, 792], a4: [595.28, 841.89], a5: [419.53, 595.28] };
const words = (from, n) => Array.from({ length: n }, (_, i) => 'W' + String(from + i).padStart(6, '0')).join(' ');
function manuscript() {
  let w = 0; const take = (n) => { const s = words(w, n); w += n; return s; };
  const title = `# Export Test Book\n\nTITLEPAGE ${take(30)}\n`;
  const ch1 = `# Chapter One\n\n${take(400)}\n\n${take(400)}\n\n![fig](artwork/fig.png){width=50 align=center caption="Figure caption CAPONE"}\n\n${take(300)}\n\n| Row | Value |\n|---|---|\n${Array.from({ length: 90 }, (_, i) => `| ROW${String(i).padStart(3, '0')} | v${i} |`).join('\n')}\n\n${take(300)}\n`;
  const ch2 = `# Chapter Two\n\nCOLA ${take(10)}\n\\column\nCOLB ${take(10)}\n\n${take(200)}\n\nPGBEFORE ${take(40)}\n\\pagebreak\nPGAFTER ${take(40)}\n\n${take(900)}\n\nENDMARK\n`;
  return { drafts: [title, ch1, ch2], sections: [{ path: 't.md', type: 'title', title: 'Title' }, { path: 'c1.md', type: 'chapter', title: 'Chapter One' }, { path: 'c2.md', type: 'chapter', title: 'Chapter Two' }], total: w };
}
const CSS = `@page { margin: 0.75in; @bottom-center { content: counter(page); } @top-center { content: string(chap); } }\n@page :left { margin-left: 1in; margin-right: 0.5in; }\n@page :right { margin-left: 0.5in; margin-right: 1in; }\nh1 { string-set: chap content(text); }\nbody { font-family: Georgia, serif; font-size: 11pt; }\ntable { width: 100%; border-collapse: collapse; } td, th { border: 1px solid #888; padding: 2px 4px; }\n`;

/** Opens a PDF and checks it against the fixture. `ok(condition, message, detail)` records each result. */
async function verifyPdf(file, { size, label = size, previewPages, total, rows = 90, tableRowPrefix = 'ROW' }, ok) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); const fs = require('fs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: true }).promise;
  if (previewPages !== undefined) ok(doc.numPages === previewPages, `[${label}] PDF page count equals the preview`, `${doc.numPages} vs ${previewPages}`);
  const [ew, eh] = SIZES[size]; let sizeOk = true, texts = [], items = [], imgs = 0;
  for (let i = 1; i <= doc.numPages; i++) { const p = await doc.getPage(i); const [, , x1, y1] = p.view; if (Math.abs(x1 - ew) > 1.5 || Math.abs(y1 - eh) > 1.5) sizeOk = false;
    const tc = await p.getTextContent(); items.push(tc.items.filter((t) => t.str.trim())); texts.push(tc.items.map((t) => t.str).join(' '));
    const ops = await p.getOperatorList(); imgs += ops.fnArray.filter((f) => f === pdfjs.OPS.paintImageXObject || f === pdfjs.OPS.paintInlineImageXObject).length; }
  ok(sizeOk, `[${label}] every PDF page is ${ew} x ${eh} pt`);
  const all = texts.join(' ').match(/W\d{6}/g) || [];
  ok(all.length === total && new Set(all).size === total, `[${label}] every word is in the PDF exactly once`, `${all.length}/${total}`);
  let pageOrder = true, prevMax = -1; for (const t of texts) { const ws = (t.match(/W\d{6}/g) || []).map((x) => Number(x.slice(1))); if (!ws.length) continue; if (Math.min(...ws) < prevMax) pageOrder = false; prevMax = Math.max(...ws); } ok(pageOrder, `[${label}] pages hold the text in reading order`);
  ok(/CAPONE/.test(texts.join(' ')), `[${label}] image caption is in the PDF`); ok(imgs >= 1, `[${label}] the artwork is embedded as an image`, String(imgs));
  const rowSet = new Set(texts.join(' ').match(/ROW\d{3}/g) || []); ok(rowSet.size === rows, `[${label}] all ${rows} table rows are present`, String(rowSet.size));
  const footer = items.map((its, i) => i === 0 || its.some((t) => t.str.trim() === String(i + 1) && t.transform[5] < 70)); ok(footer.every(Boolean), `[${label}] every page shows its own book-wide page number`, footer.map((f, i) => f ? '' : i + 1).filter(Boolean).join(','));
  const header = items.slice(1).filter((its) => its.some((t) => /Chapter (One|Two)/.test(t.str) && t.transform[5] > eh - 90)).length; ok(header >= doc.numPages - 3, `[${label}] running headers repeat on the pages`, `${header}/${doc.numPages - 1}`);
  const minX = (its) => Math.min(...its.filter((t) => t.transform[5] > 80 && t.transform[5] < eh - 80).map((t) => t.transform[4]));
  const k = ew / 612, a = [3, 5, 7].filter((n) => n <= doc.numPages).map((n) => minX(items[n - 1])), c = [2, 4, 6].filter((n) => n <= doc.numPages).map((n) => minX(items[n - 1]));
  ok(a.length && c.length && Math.min(...c) - Math.max(...a) > 20 * k, `[${label}] mirrored margins: verso inner margin is wider than recto`, `recto x ${a.map((x) => x.toFixed(0))} verso x ${c.map((x) => x.toFixed(0))}`);
  const find = (re) => { for (let i = 0; i < items.length; i++) { const t = items[i].find((t) => re.test(t.str)); if (t) return { page: i + 1, x: t.transform[4], y: t.transform[5] }; } return null; };
  const ca = find(/COLA/), cb = find(/COLB/);
  if (!(ca && cb && ca.page === cb.page && cb.x - ca.x > 80 * k)) console.log(`[${label}] column-break diagnostics, page ${ca && ca.page} and ${cb && cb.page}:`, JSON.stringify([ca && items[ca.page - 1], cb && items[cb.page - 1]].map((its) => its && its.slice(0, 14).map((t) => [t.str.slice(0, 10), Math.round(t.transform[4]), Math.round(t.transform[5])]))));
  ok(ca && cb && ca.page === cb.page && cb.x - ca.x > 80 * k, `[${label}] explicit column break moves text to the second column`, JSON.stringify([ca, cb]));
  const pb = find(/PGBEFORE/), pa = find(/PGAFTER/); ok(pb && pa && pa.page > pb.page && pa.y > eh - 120, `[${label}] explicit page break starts a new page at the top`, JSON.stringify([pb, pa]));
  ok(/ENDMARK/.test(texts[texts.length - 1]), `[${label}] the last page ends with the last text`);
  const fonts = fs.readFileSync(file).toString('latin1'); ok(/\/FontFile[23]?\b/.test(fonts) || /\/FontFile/.test(fonts), `[${label}] fonts are embedded in the PDF`);
  return { pages: doc.numPages, texts };
}
module.exports = { png, SIZES, manuscript, CSS, verifyPdf, words };
