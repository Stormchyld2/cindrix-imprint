import { describe, it, expect } from 'vitest';
import { toggleNumbers, indentLines, toggleStrike, toggleUnderline, type Edit } from '../src/lib/format';
import { findTable, columnAt, setWidth, widthOf, addRow, deleteRow, addColumn, deleteColumn, setAlign, alignOf, mergeRight, mergeDown, splitCell, isMerged } from '../src/lib/table-edit';
import { findBlock, setBlockType, toggleBlockFlag, setBlockStyle, wrapLines, unwrapBlock, headerOf } from '../src/lib/block-edit';
import { renderDocument } from '../src/lib/markdown-render';

const apply = (t: string, e: Edit | null) => (e ? t.slice(0, e.from) + e.insert + t.slice(e.to) : t);
const T = '| A | B | C |\n|---|---|---|\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |';
const tab = (t: string, line = 0) => findTable(t.split('\n'), line)!;

describe('list, indent, strike and underline', () => {
  it('numbers replace bullets and toggle off again', () => {
    const a = apply('- a\n- b', toggleNumbers('- a\n- b', 0, 7)); expect(a).toBe('1. a\n2. b');
    expect(apply(a, toggleNumbers(a, 0, a.length))).toBe('a\nb');
  });
  it('indent and outdent', () => { const t = '- a'; const i = apply(t, indentLines(t, 0, 3)); expect(i).toBe('  - a'); expect(apply(i, indentLines(i, 0, i.length, true))).toBe('- a'); });
  it('strikethrough and underline never pile up', () => {
    let t = 'word'; t = apply(t, toggleStrike(t, 0, 4)); expect(t).toBe('~~word~~'); t = apply(t, toggleStrike(t, 0, t.length)); expect(t).toBe('word');
    t = apply(t, toggleUnderline(t, 0, 4)); expect(t).toBe('{{underline word}}'); t = apply(t, toggleUnderline(t, 0, t.length)); expect(t).toBe('word');
    expect(renderDocument('{{underline word}}')).toMatch(/class="[^"]*underline/);
  });
});
describe('table editing', () => {
  it('adds and deletes rows and columns and keeps a valid table', () => {
    let t = apply(T, addRow(T, tab(T), 2)); expect(t.split('\n')).toHaveLength(5); expect(t.split('\n')[3]).toMatch(/^\|\s+\|\s+\|\s+\|$/);
    t = apply(t, deleteRow(t, tab(t), 3)); expect(t.split('\n')).toHaveLength(4);
    t = apply(t, addColumn(t, tab(t), 1)); expect(t.split('\n')[0]).toBe('| A | B |   | C |'); expect(t.split('\n')[1]).toBe('| --- | --- | --- | --- |');
  });
  it('keeps header and delimiter rows when deleting rows; refuses the last body row and the last column', () => {
    expect(deleteRow(T, tab(T), 0)).toBeNull(); expect(deleteRow(T, tab(T), 1)).toBeNull();
    const one = '| A |\n|---|\n| 1 |'; expect(deleteRow(one, tab(one), 2)).toBeNull(); expect(deleteColumn(one, tab(one), 0)).toBeNull();
    expect(apply(T, deleteColumn(T, tab(T), 1)).split('\n')[0]).toBe('| A | C |');
  });
  it('sets column alignment through the delimiter row', () => {
    const t = apply(T, setAlign(T, tab(T), 1, 'center')); expect(alignOf(tab(t), 1)).toBe('center'); expect(renderDocument(t)).toMatch(/align="?center/);
    expect(alignOf(tab(apply(t, setAlign(t, tab(t), 1, 'right'))), 1)).toBe('right');
  });
  it('merge and split cells round-trip and render as colspan / rowspan', () => {
    const m = apply(T, mergeRight(T, tab(T), 2, 0)); expect(m.split('\n')[2]).toBe('| 1 2 || 3 |'); expect(renderDocument(m)).toMatch(/colspan="?2/);
    expect(isMerged(tab(m), 2, 0)).toBe(true);
    const s = apply(m, splitCell(m, tab(m), 2, 0)); expect(isMerged(tab(s), 2, 0)).toBe(false); expect(renderDocument(s)).not.toContain('colspan');
    const d = apply(T, mergeDown(T, tab(T), 2, 2)); expect(d.split('\n')[3]).toMatch(/\^\|$/); expect(renderDocument(d)).toMatch(/rowspan="?2/);
    const sd = apply(d, splitCell(d, tab(d), 3, 2)); expect(sd.split('\n')[3]).not.toContain('^'); expect(renderDocument(sd)).not.toContain('rowspan');
    expect(mergeRight(T, tab(T), 1, 0)).toBeNull();
    const w = apply(T, setWidth(T, tab(T), 0, 30)!); expect(w.split('\n')[1]).toContain('-30%-'); expect(widthOf(tab(w), 0)).toBe(30); expect(alignOf(tab(apply(w, setAlign(w, tab(w), 0, 'right'))), 0)).toBe('right'); expect(widthOf(tab(apply(w, setAlign(w, tab(w), 0, 'right'))), 0)).toBe(30); expect(setWidth(T, tab(T), 0, 2)).toBeNull();
  });
  it('finds the column under the cursor and ignores non-tables', () => { expect(columnAt('| a | b | c |', 7)).toBe(1); expect(findTable(['text', 'more'], 0)).toBeNull(); });
});
describe('block formatting', () => {
  const doc = 'Intro\n\n{{callout\n**T**\n\ntext\n}}\n\nAfter';
  const lines = doc.split('\n');
  it('finds the block around a line and none outside', () => { const b = findBlock(lines, 4)!; expect([b.start, b.end, b.classes]).toEqual([2, 6, ['callout']]); expect(findBlock(lines, 0)).toBeNull(); expect(findBlock(lines, 8)).toBeNull(); });
  it('changes type, flags and styles in the header only', () => {
    let t = apply(doc, setBlockType(doc, findBlock(lines, 4)!, 'sidebar')); expect(t).toContain('{{sidebar\n**T**');
    t = apply(t, toggleBlockFlag(t, findBlock(t.split('\n'), 4)!, 'full')); expect(t).toContain('{{sidebar,full\n');
    t = apply(t, setBlockStyle(t, findBlock(t.split('\n'), 4)!, 'background', '#eef2f6')!); expect(t).toContain('{{sidebar,full,background:#eef2f6\n');
    t = apply(t, setBlockStyle(t, findBlock(t.split('\n'), 4)!, 'border', '1px solid #333')!); expect(t).toContain('border:"1px solid #333"');
    const html = renderDocument(t); expect(html).toContain('background:#eef2f6'); expect(html).toContain('border:1px solid #333');
    t = apply(t, toggleBlockFlag(t, findBlock(t.split('\n'), 4)!, 'keep')); expect(t).toContain('break-inside:avoid');
    t = apply(t, setBlockStyle(t, findBlock(t.split('\n'), 4)!, 'background', '')!); expect(t).not.toContain('background');
  });
  it('rejects unsafe or unknown styles and nested blocks resolve to the inner one', () => {
    const b = findBlock(lines, 4)!; expect(setBlockStyle(doc, b, 'background', 'url(x)')).toBeNull(); expect(setBlockStyle(doc, b, 'position', 'fixed')).toBeNull();
    const n = '{{box\nouter\n\n{{callout\ninner\n}}\n\nmore\n}}'.split('\n'); expect(findBlock(n, 4)!.classes).toEqual(['callout']); expect(findBlock(n, 6)!.classes).toEqual(['box']);
  });
  it('wraps and unwraps', () => { const w = apply('a\nb', wrapLines('a\nb', 0, 1, 'full')); expect(w).toBe('{{full\na\nb\n}}'); const b = findBlock(w.split('\n'), 1)!; expect(apply(w, unwrapBlock(w, b))).toBe('a\nb'); expect(headerOf(b)).toBe('full'); });
});
