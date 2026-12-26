import { describe, expect, it } from 'vitest';
import { cacheKey, chapterUnits, scopeBlocker, swapSides, DEFAULT_LAYOUT, type SectionLayout } from '../src/lib/layout';

const ch = (extra: Partial<SectionLayout> = {}): SectionLayout => ({ type: 'chapter', ...extra });
describe('chapter units', () => {
  it('starts a unit at every document that starts a new page', () => {
    expect(chapterUnits(DEFAULT_LAYOUT, [ch(), ch(), ch()])).toEqual([[0], [1], [2]]);
  });
  it('keeps a continuous document with the document before it', () => {
    expect(chapterUnits(DEFAULT_LAYOUT, [ch(), ch({ start: 'continuous' }), ch()])).toEqual([[0, 1], [2]]);
    expect(chapterUnits({ ...DEFAULT_LAYOUT, chapterStart: 'continuous' }, [ch(), ch(), ch({ start: 'page' })])).toEqual([[0, 1], [2]]);
  });
  it('treats a title page as part of the first unit and the first document as always starting a unit', () => {
    expect(chapterUnits(DEFAULT_LAYOUT, [{ type: 'title' }, ch(), ch()])).toEqual([[0], [1], [2]]);
    expect(chapterUnits(DEFAULT_LAYOUT, [ch({ start: 'continuous' }), ch()])).toEqual([[0], [1]]);
  });
});
describe('scope blockers', () => {
  it('flags page rules that depend on the position in the book', () => {
    expect(scopeBlocker('@page :first { margin: 0 }')).toContain(':first');
    expect(scopeBlocker('@page :blank { }')).toContain(':blank');
    expect(scopeBlocker('@page :nth(3) { }')).toContain(':nth');
  });
  it('supports mirrored margins by swapping the sides for chapters that start on an even page', () => {
    expect(scopeBlocker('@page :left{margin:1in} @page :right{margin:2in}')).toBeNull();
    expect(swapSides('@page :left{margin-left:1in} @page title:right{x:1} p:left{}')).toBe('@page :right{margin-left:1in} @page title:left{x:1} p:left{}');
  });
  it('accepts ordinary page rules', () => {
    expect(scopeBlocker('@page { size: letter; @bottom-center { content: counter(page) } } @page title { }')).toBeNull();
  });
});
describe('cache keys', () => {
  it('differ when any character differs and agree for equal text', () => {
    expect(cacheKey('abc')).toBe(cacheKey('abc'));
    expect(cacheKey('abc')).not.toBe(cacheKey('abd'));
    expect(cacheKey('abc')).not.toBe(cacheKey('abcd'));
  });
});
