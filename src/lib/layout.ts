// Publication layout: columns, chapter starts and the engine rules that make Paged.js honour them.
// Settings live in book.json (`layout`, and per section `columns` / `start`), so a publication moves with its folder.
export interface Layout { columns: 1 | 2; columnGap: string; columnRule: boolean; chapterStart: 'page' | 'continuous'; }
export const DEFAULT_LAYOUT: Layout = { columns: 1, columnGap: '0.3in', columnRule: false, chapterStart: 'page' };
export interface SectionLayout { type: string; columns?: 1 | 2; start?: 'page' | 'continuous' | 'default'; }

const GAP_RE = /^\d+(\.\d+)?(in|pt|mm|cm|px|em)$/;
export function parseLayout(raw: unknown): Layout {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    columns: r.columns === 2 ? 2 : 1,
    columnGap: typeof r.columnGap === 'string' && GAP_RE.test(r.columnGap) ? r.columnGap : DEFAULT_LAYOUT.columnGap,
    columnRule: r.columnRule === true,
    chapterStart: r.chapterStart === 'continuous' ? 'continuous' : 'page',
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
export function buildPreviewCss(layout: Layout, sections: SectionLayout[], stylesheet: string, defaults = ''): string {
  return `${engineCss(layout, sections)}\n${defaults}${hoistBodyColumns(stylesheet)}`;
}
