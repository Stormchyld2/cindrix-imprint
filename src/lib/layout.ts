// Publication layout: columns, chapter starts and the engine rules that make Paged.js honour them.
// Settings live in book.json (`layout`, and per section `columns` / `start`), so a publication moves with its folder.
export type PageSize = '' | 'letter' | 'a4' | 'a5' | 'legal' | '6x9';
/** Page sizes the Layout controls offer (inches); '' leaves the page rule to the stylesheet. */
export const PAGE_SIZES: Record<Exclude<PageSize, ''>, { label: string; w: number; h: number; css: string }> = {
  letter: { label: 'Letter (8.5 × 11 in)', w: 8.5, h: 11, css: '8.5in 11in' }, a4: { label: 'A4 (210 × 297 mm)', w: 8.268, h: 11.693, css: '210mm 297mm' },
  a5: { label: 'A5 (148 × 210 mm)', w: 5.827, h: 8.268, css: '148mm 210mm' }, legal: { label: 'Legal (8.5 × 14 in)', w: 8.5, h: 14, css: '8.5in 14in' }, '6x9': { label: 'Trade 6 × 9 in', w: 6, h: 9, css: '6in 9in' },
};
export interface Layout { columns: 1 | 2; columnGap: string; columnRule: boolean; chapterStart: 'page' | 'continuous'; pageSize: PageSize; margin: number | null; }
export const DEFAULT_LAYOUT: Layout = { columns: 1, columnGap: '0.3in', columnRule: false, chapterStart: 'page', pageSize: '', margin: null };
export interface SectionLayout { type: string; columns?: 1 | 2; start?: 'page' | 'continuous' | 'default'; }

const GAP_RE = /^\d+(\.\d+)?(in|pt|mm|cm|px|em)$/;
export function parseLayout(raw: unknown): Layout {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    columns: r.columns === 2 ? 2 : 1,
    columnGap: typeof r.columnGap === 'string' && GAP_RE.test(r.columnGap) ? r.columnGap : DEFAULT_LAYOUT.columnGap,
    columnRule: r.columnRule === true,
    chapterStart: r.chapterStart === 'continuous' ? 'continuous' : 'page',
    pageSize: typeof r.pageSize === 'string' && r.pageSize in PAGE_SIZES ? (r.pageSize as PageSize) : '',
    margin: typeof r.margin === 'number' && r.margin >= 0.25 && r.margin <= 2 ? r.margin : null,
  };
}
/** Columns a document is laid out in: its own setting, else the publication's. A title page is always full width. */
export function effectiveColumns(layout: Layout, s: SectionLayout): 1 | 2 { return s.type === 'title' ? 1 : (s.columns ?? layout.columns); }
export function effectiveStart(layout: Layout, s: SectionLayout): 'page' | 'continuous' {
  if (s.type === 'title') return 'continuous';
  if (s.start === 'page' || s.start === 'continuous') return s.start;
  return layout.chapterStart;
}
/** True when any document uses two columns; the page then becomes a two-column container and one-column documents span it. */
export function usesColumns(layout: Layout, sections: SectionLayout[]): boolean { return sections.some((s) => effectiveColumns(layout, s) === 2); }
export function sectionClass(layout: Layout, s: SectionLayout): string {
  return `doc type-${s.type.replace(/[^a-z0-9-]/gi, '')} cols-${effectiveColumns(layout, s)} start-${effectiveStart(layout, s)}`;
}

/** Rules the engine always applies. They sit in the stylesheet (not inline) because Paged.js reads page and column breaks from CSS only. */
export function engineCss(layout: Layout, sections: SectionLayout[]): string {
  const cols = usesColumns(layout, sections);
  return [
    '/* Imprint engine rules */',
    '.page-break { break-after: page; }',
    '.column-break { break-after: column; }',
    '.doc.cols-1 .column-break { break-after: page; }',   // one-column documents have no next column: advance to the next page
    '.imprint-fullpage { break-before: page; break-after: page; }',
    '.doc.start-page { break-before: page; }',
    '.doc.type-title { break-after: page; }',
    cols ? `.pagedjs_page_content > div { column-count: 2; column-gap: ${layout.columnGap}; column-fill: auto;${layout.columnRule ? ' column-rule: 0.5pt solid #8a8f98;' : ''} }` : '',
    cols ? '.doc.cols-1, .imprint-span, .block.full, .block.wide, .full-width { column-span: all; }' : '.imprint-span { column-span: none; }',
    'table { border-collapse: collapse; }',
    'thead { display: table-header-group; }',
    'tr, img { break-inside: avoid; }',
    '',
  ].filter(Boolean).join('\n');
}

/** `body { column-count: 2 }` is what people write, but in Paged.js `body` rules land on the page box and corrupt it.
 *  Column declarations of `body`/`html` rules are moved to the page flow, where they work. */
export function hoistBodyColumns(css: string): string {
  const moved: string[] = [];
  const out = css.replace(/(^|\})(\s*)((?:html\s*,\s*)?body)(\s*)\{([^}]*)\}/g, (_m, pre: string, ws: string, sel: string, sp: string, body: string) => {
    const keep: string[] = [];
    for (const decl of body.split(';')) {
      if (/^\s*(column-count|column-gap|column-rule[a-z-]*|column-width|columns|column-fill)\s*:/i.test(decl)) moved.push(decl.trim());
      else if (decl.trim()) keep.push(decl.trim());
    }
    return `${pre}${ws}${sel}${sp}{${keep.join('; ')}${keep.length ? ';' : ''}}`;
  });
  return moved.length ? `${out}\n.pagedjs_page_content > div { ${moved.join('; ')}; column-fill: auto; }\n` : out;
}
/** Page size and margin chosen in the Layout controls. It goes last so it wins over the stylesheet's own @page rule. */
export interface TrimGeometry { trimW: number | null; trimH: number | null; inside: number | null; outside: number | null; /** Bleed in inches added on every side for a print export; the pages are cropped by page boxes afterwards. */ bleed?: number }
export function geometryCss(layout: Layout, print?: TrimGeometry | null): string {
  const size = layout.pageSize ? PAGE_SIZES[layout.pageSize] : null;
  const trim = print?.trimW && print?.trimH ? { w: print.trimW, h: print.trimH, css: `${print.trimW}in ${print.trimH}in` } : size;
  const mirrored = print?.inside != null || print?.outside != null;
  const b = trim && print?.bleed && print.bleed > 0 ? print.bleed : 0;
  if (!trim && layout.margin === null && !mirrored) return '';
  const m = layout.margin;
  const contentH = trim ? `${(trim.h - (m ?? 0.75) * 2).toFixed(3)}in` : '';
  const pageSize = trim ? (b ? `${(trim.w + 2 * b).toFixed(4)}in ${(trim.h + 2 * b).toFixed(4)}in` : trim.css) : '';
  // Inside and outside margins come from the printer profile: odd (right-hand) pages have the inside margin on the left, even pages on the right.
  // With bleed, every margin grows by the bleed so the text block stays where it is relative to the trim edge.
  const mm = (v: number) => `${+(v + b).toFixed(4)}in`;
  const sides = mirrored ? `@page :right { margin-left: ${mm(print?.inside ?? m ?? 0.75)}; margin-right: ${mm(print?.outside ?? m ?? 0.75)}; }\n@page :left { margin-left: ${mm(print?.outside ?? m ?? 0.75)}; margin-right: ${mm(print?.inside ?? m ?? 0.75)}; }\n` : '';
  return `\n/* Imprint page geometry */\n@page { ${trim ? `size: ${pageSize}; ` : ''}${m !== null || b ? `margin: ${mm(m ?? 0.75)}; ` : ''}}\n${sides}${contentH ? `:root { --page-content-h: ${contentH}; }\n` : ''}`;
}
export function buildPreviewCss(layout: Layout, sections: SectionLayout[], stylesheet: string, defaults = '', print?: TrimGeometry | null): string {
  return `${engineCss(layout, sections)}\n${defaults}${hoistBodyColumns(stylesheet)}${geometryCss(layout, print)}`;
}

/** Documents that start on a new page begin a unit; a document that continues the previous one belongs to that unit. Units paginate independently of each other (a unit always starts on a fresh page), so a unit can be laid out alone and its page count added to the others. */
export function chapterUnits(layout: Layout, sections: SectionLayout[]): number[][] {
  const units: number[][] = [];
  sections.forEach((s, i) => { if (i === 0 || effectiveStart(layout, s) === 'page') units.push([i]); else units[units.length - 1].push(i); });
  return units;
}
/** Mirrored margins (`:left`/`:right`) are handled by swapping the sides when a unit starts on an even page. */
export function swapSides(css: string): string {
  return css.replace(/(@page\s*[\w-]*\s*):(left|right)\b/gi, (_m, head: string, side: string) => `${head}:${side.toLowerCase() === 'left' ? 'right' : 'left'}`);
}
/** Page rules whose result depends on the page's position in the whole book. A unit laid out alone would style them wrongly, so the whole book is rendered instead. */
export function scopeBlocker(css: string): string | null {
  const m = /@page\s*[\w-]*\s*:(first|blank|nth\([^)]*\))/i.exec(css);
  return m ? `the stylesheet uses @page :${m[1]}` : null;
}
/** Small, stable key for cache lookups (not a security hash). */
export function cacheKey(text: string): string {
  let h1 = 5381, h2 = 52711;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h1 = (h1 * 33) ^ c; h2 = (h2 * 31 + c) | 0; }
  return `${text.length}:${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}
