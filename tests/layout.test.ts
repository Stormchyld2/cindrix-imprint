import { describe, it, expect } from 'vitest';
import { parseLayout, DEFAULT_LAYOUT, effectiveColumns, effectiveStart, usesColumns, sectionClass, engineCss, hoistBodyColumns, buildPreviewCss } from '../src/lib/layout';
import { renderDocument } from '../src/lib/markdown-render';
import { parseAttrs, serializeAttrs, imageStyle } from '../src/lib/image-attrs';

describe('layout settings', () => {
  it('falls back to safe defaults for missing or invalid values', () => {
    expect(parseLayout(undefined)).toEqual(DEFAULT_LAYOUT);
    expect(parseLayout({ columns: 7, columnGap: 'url(x)', chapterStart: 'weird' })).toEqual(DEFAULT_LAYOUT);
    expect(parseLayout({ columns: 2, columnGap: '0.4in', columnRule: true, chapterStart: 'continuous' })).toEqual({ columns: 2, columnGap: '0.4in', columnRule: true, chapterStart: 'continuous', pageSize: '', margin: null });
    expect(parseLayout({ pageSize: 'a5', margin: 0.5 })).toMatchObject({ pageSize: 'a5', margin: 0.5 });
    expect(parseLayout({ pageSize: 'huge', margin: 9 })).toMatchObject({ pageSize: '', margin: null });
  });
  it('lets a document override the publication and keeps a title page full width', () => {
    const l = parseLayout({ columns: 2 });
    expect(effectiveColumns(l, { type: 'chapter' })).toBe(2);
    expect(effectiveColumns(l, { type: 'chapter', columns: 1 })).toBe(1);
    expect(effectiveColumns(l, { type: 'title' })).toBe(1);
    expect(effectiveStart(l, { type: 'chapter' })).toBe('page');
    expect(effectiveStart(parseLayout({ chapterStart: 'continuous' }), { type: 'chapter' })).toBe('continuous');
    expect(effectiveStart(parseLayout({ chapterStart: 'continuous' }), { type: 'chapter', start: 'page' })).toBe('page');
  });
  it('makes the page a column container only when a document uses two columns', () => {
    const one = parseLayout({ columns: 1 }), two = parseLayout({ columns: 2 });
    expect(usesColumns(one, [{ type: 'chapter' }])).toBe(false);
    expect(usesColumns(one, [{ type: 'chapter' }, { type: 'chapter', columns: 2 }])).toBe(true);
    expect(engineCss(one, [{ type: 'chapter' }])).not.toMatch(/column-count/);
    expect(engineCss(two, [{ type: 'chapter' }])).toMatch(/\.pagedjs_page_content > div \{ column-count: 2; column-gap: 0\.3in/);
    expect(engineCss(parseLayout({ columns: 2, columnRule: true }), [{ type: 'chapter' }])).toMatch(/column-rule/);
  });
  it('writes page and column breaks as rules in the stylesheet, which is where Paged.js reads them', () => {
    const css = engineCss(DEFAULT_LAYOUT, [{ type: 'chapter' }]);
    expect(css).toMatch(/\.page-break \{ break-after: page; \}/);
    expect(css).toMatch(/\.column-break \{ break-after: column; \}/);
    const html = renderDocument('One\n\n\\pagebreak\n\nTwo\n\n\\column\n\nThree');
    expect(html).toContain('class="page-break"></div>');
    expect(html).toContain('class="column-break" style="break-after: column"></div>'); // Paged.js drops column breaks from CSS, so this one stays inline
    expect(html).not.toMatch(/page-break" style=/); // page breaks must come from CSS; column breaks are the one inline exception
  });
  it('marks sections with their type, columns and start', () => {
    expect(sectionClass(parseLayout({ columns: 2 }), { type: 'chapter', columns: 1 })).toBe('doc type-chapter cols-1 start-page');
  });
  it('moves column rules from body to the page flow instead of corrupting the page box', () => {
    const out = hoistBodyColumns('body { font: 10pt serif; column-count: 2; column-gap: 0.3in; }\np { margin: 0 }');
    expect(out).toMatch(/body \{font: 10pt serif;\}/);
    expect(out).toMatch(/\.pagedjs_page_content > div \{ column-count: 2; column-gap: 0\.3in; column-fill: auto; \}/);
    expect(hoistBodyColumns('p { column-count: 2 }')).toBe('p { column-count: 2 }');
    expect(buildPreviewCss(DEFAULT_LAYOUT, [{ type: 'chapter' }], 'body{column-count:2}')).toMatch(/\.pagedjs_page_content > div \{ column-count:2; column-fill: auto; \}/);
  });
  it('supports a full-width image with span=all and keeps it in the Markdown attributes', () => {
    expect(parseAttrs('width=100 span=all')).toEqual({ width: 100, span: 'all' });
    expect(serializeAttrs({ width: 100, span: 'all' })).toBe('{width=100 span=all}');
    expect(imageStyle({ width: 100, span: 'all' })).toMatch(/column-span:all/);
  });
});

import { DEFAULT_STYLESHEET } from '../src/lib/default-stylesheet';
import { MARKDOWN_SNIPPETS } from '../src/lib/snippets';
describe('built-in stylesheet', () => {
  it('styles every block and span class that the Insert menu produces', () => {
    const names = new Set<string>();
    for (const sn of MARKDOWN_SNIPPETS) for (const m of sn.text.matchAll(/\{\{([a-z][\w-]*)/g)) names.add(m[1]);
    expect([...names].sort()).toEqual(expect.arrayContaining(['callout', 'sidebar', 'reference', 'quote', 'readaloud', 'gm-only', 'rules-example', 'statblock', 'full', 'box', 'highlight']));
    for (const n of names) expect(DEFAULT_STYLESHEET, `no rule for .${n}`).toMatch(new RegExp(`\\.${n}\\b`));
  });
  it('covers headings, tables, lists, page numbers and the title page', () => {
    for (const piece of ['h1,', 'h6 {', 'thead th', 'break-inside: avoid', '@bottom-center', '@page title', '.doc.type-title', 'ul, ol', 'blockquote', 'pre {']) expect(DEFAULT_STYLESHEET).toContain(piece);
    expect(DEFAULT_STYLESHEET).not.toMatch(/dungeon|d&d|armor class|challenge rating/i);
  });
});

import { geometryCss } from '../src/lib/layout';
describe('page geometry', () => {
  it('emits nothing by default and an overriding @page rule, placed after the stylesheet, when set', () => {
    expect(geometryCss(DEFAULT_LAYOUT)).toBe('');
    const css = buildPreviewCss({ ...DEFAULT_LAYOUT, pageSize: 'a5', margin: 0.5 }, [], '@page{size:letter;margin:1in}');
    expect(css.lastIndexOf('@page')).toBeGreaterThan(css.indexOf('size:letter'));
    expect(css).toContain('size: 148mm 210mm'); expect(css).toContain('margin: 0.5in'); expect(css).toMatch(/--page-content-h: 7\.268in/);
  });
});

describe('print bleed geometry', () => {
  const layout = { ...DEFAULT_LAYOUT, pageSize: null, margin: 0.5 } as any;
  it('grows the page and every margin by the bleed and leaves the text block where it was', () => {
    const css = geometryCss(layout, { trimW: 6, trimH: 9, inside: 0.75, outside: 0.5, bleed: 0.125 });
    expect(css).toContain('size: 6.2500in 9.2500in');
    expect(css).toContain('margin: 0.625in');
    expect(css).toContain('@page :right { margin-left: 0.875in; margin-right: 0.625in; }');
    expect(css).toContain('--page-content-h: 8.000in');
  });
  it('leaves the geometry untouched without bleed', () => {
    expect(geometryCss(layout, { trimW: 6, trimH: 9, inside: null, outside: null })).toContain('size: 6in 9in');
  });
});
