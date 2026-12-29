// node docx-compat-check.cjs <pdf made by LibreOffice from the .docx> <expected word count|0>: the other word processor opened the file,
// laid it out, and every word of the manuscript is in its output exactly once. LibreOffice is a compatible word processor, not Microsoft Word.
const fs = require('fs');
(async () => {
  const [pdf, expected] = process.argv.slice(2); const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdf)), useSystemFonts: true }).promise;
  let words = []; for (let i = 1; i <= doc.numPages; i++) words.push(...(((await (await doc.getPage(i)).getTextContent()).items.map((t) => t.str).join(' ')).match(/W\d{6}/g) || []));
  const exp = Number(expected) || words.length; const ok = doc.numPages > 0 && words.length === exp && new Set(words).size === words.length && words.every((w, i) => i === 0 || w >= words[i - 1]);
  console.log(JSON.stringify({ pages: doc.numPages, words: words.length, expected: exp, once: new Set(words).size === words.length })); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ERR ' + e); process.exit(1); });
