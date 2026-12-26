import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/lib/markdown-render';

const blocks = (html: string) => [...html.matchAll(/<(p|div|h1|ul|pre|blockquote|table)\b[^>]*?(?:data-src="(\d+)")?[^>]*>/g)].map((m) => `${m[1]}@${m[2] ?? '?'}`);
describe('page and column breaks need no blank lines', () => {
  it('a break directly between two paragraph lines splits them', () => {
    const html = renderDocument('first\n\\pagebreak\nsecond');
    expect(html).toContain('class="page-break"');
    expect(html).toMatch(/<p data-src="1">first<\/p>/);
    expect(html).toMatch(/<p data-src="3">second<\/p>/);
    expect(html).not.toContain('imprint-break');
  });
  it('works for the column break and keeps the inline break style', () => {
    const html = renderDocument('a\n\\column\nb');
    expect(html).toContain('class="column-break" style="break-after: column"');
    expect(html).toMatch(/<p data-src="3">b<\/p>/);
  });
  it('still works with blank lines and keeps later line numbers', () => {
    const html = renderDocument('a\n\n\\pagebreak\n\nb\n\n\\column\nc');
    expect(html).toMatch(/<p data-src="5">b<\/p>/); expect(html).toMatch(/<p data-src="8">c<\/p>/);
  });
  it('ends a list or heading before the break and does not touch code', () => {
    const list = renderDocument('- one\n- two\n\\pagebreak\nafter');
    expect(list).toContain('class="page-break"'); expect(list).toMatch(/<p data-src="4">after<\/p>/); expect((list.match(/<li/g) || []).length).toBe(2);
    const code = renderDocument('```\n\\pagebreak\n```\n');
    expect(code).not.toContain('class="page-break"'); expect(code).toContain('\\pagebreak');
    expect(renderDocument('# Title\n\\column\ntext')).toContain('class="column-break"');
  });
  it('leaves ordinary text and a backslash inside a paragraph alone', () => {
    const html = renderDocument('about \\pagebreak in text\n\\pagebreakx\n');
    expect(html).not.toContain('class="page-break"');
    expect(blocks(html).length).toBe(1);
  });
});
