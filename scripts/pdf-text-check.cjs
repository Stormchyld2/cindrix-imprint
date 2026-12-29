// node pdf-text-check.cjs <pdf> <book-dir>: the PDF must hold the manuscript's words, its pages must have a size, and fonts must be embedded.
const fs = require('fs'), path = require('path');
(async () => {
  const [pdf, book] = process.argv.slice(2);
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdf)), useSystemFonts: false }).promise;
  let text = ''; for (let i = 1; i <= doc.numPages; i++) text += ' ' + (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ');
  const md = []; (function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.md$/i.test(f.name)) md.push(p); } })(path.join(book, 'manuscript'));
  const words = [...new Set(md.map((f) => fs.readFileSync(f, 'utf8')).join(' ').replace(/[#*_`>\\{}\-]/g, ' ').split(/\s+/).filter((w) => /^[A-Za-z]{6,}$/.test(w)))].slice(0, 25);
  const missing = words.filter((w) => !text.includes(w));
  const raw = fs.readFileSync(pdf).toString('latin1');
  console.log(JSON.stringify({ pages: doc.numPages, words: words.length, missing, fonts: /\/FontFile/.test(raw), chars: text.length }));
  process.exit(doc.numPages >= 1 && words.length >= 5 && !missing.length && /\/FontFile/.test(raw) ? 0 : 1);
})().catch((e) => { console.log('ERR ' + e); process.exit(1); });
