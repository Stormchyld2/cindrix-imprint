// Pure helpers for PDF export. The pages themselves are laid out by the same Paged.js renderer as the live preview
// (see src/preview/export.ts); the app only gathers the publication text and its pictures and hands them over.

/** Every `artwork/...` picture the Markdown refers to (image syntax and HTML `src`), without duplicates. */
export function artworkRefs(markdown: string, accept: (path: string) => boolean = (p) => /^artwork\//.test(p)): string[] {
  const found = new Set<string>();
  for (const m of markdown.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/g)) found.add(m[1]);
  for (const m of markdown.matchAll(/\bsrc\s*=\s*["']([^"']+)["']/g)) found.add(m[1]);
  return [...found].map((p) => p.replace(/^(\.\.?\/)+/, '')).filter(accept);
}

export function mimeFor(path: string): string {
  const ext = path.split('.').at(-1)!.toLowerCase();
  return ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`;
}

/** A self-contained `data:` URL, so the export window needs no access to the book folder. */
export function toDataUrl(bytes: ArrayLike<number>, mime: string): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode(...Array.from({ length: Math.min(step, bytes.length - i) }, (_, k) => bytes[i + k]));
  return `data:${mime};base64,${btoa(bin)}`;
}

/** A file name Windows accepts, from a book title. */
export function pdfFileName(title: string): string {
  const base = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  const safe = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? base + '_' : base;
  return (safe || 'Publication').slice(0, 120) + '.pdf';
}

export interface ExportOutcome { cancelled: boolean; path: string; pages: number; bytes: number; widthIn: number; heightIn: number; layoutMs: number; writeMs: number; print?: PrintSummary; }
export interface PrintSummary { boxes: boolean; }

/** What a print export did, in plain words. Imprint writes RGB PDFs with page boxes; CMYK, ICC, ink limits and PDF/X are external. */
export function describePrint(p: PrintSummary | undefined, standard = 'print'): string {
  if (!p) return '';
  const x = standard === 'x1a' ? 'PDF/X-1a:2001' : standard === 'x4' ? 'PDF/X-4' : '';
  return ' Print PDF: trim and bleed boxes written; colours are unchanged (RGB).' + (x ? ` This is NOT ${x}: conversion to ${x} and its verification need an external tool.` : ' It is not PDF/X.') + ' CMYK, ink limits and pure-black text are not converted or verified by Imprint.';
}

export function describeOutcome(o: ExportOutcome, missing: string[]): string {
  const mm = (v: number) => Math.round(v * 25.4);
  const size = `${o.widthIn.toFixed(2)} × ${o.heightIn.toFixed(2)} in (${mm(o.widthIn)} × ${mm(o.heightIn)} mm)`;
  const kb = o.bytes > 1048576 ? (o.bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(o.bytes / 1024)) + ' KB';
  return `Exported ${o.pages} page${o.pages === 1 ? '' : 's'}, ${size}, ${kb}, to ${o.path}.` + (missing.length ? ` ${missing.length} picture${missing.length === 1 ? ' was' : 's were'} not found and appear blank: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}.` : '');
}
