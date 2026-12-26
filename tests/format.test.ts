import { describe, it, expect } from 'vitest';
import { setHeading, headingLevel, toggleEmphasis, toggleBullets, type Edit } from '../src/lib/format';
const apply = (t: string, e: Edit | null) => (e ? t.slice(0, e.from) + e.insert + t.slice(e.to) : t);

describe('heading level control', () => {
  it('applies any level 1-6 and changes an existing heading without piling up markers', () => {
    let t = 'Title line';
    for (const lvl of [1, 2, 3, 4, 5, 6]) { t = apply(t, setHeading(t, 2, 2, lvl)); expect(t).toBe(`${'#'.repeat(lvl)} Title line`); expect(headingLevel(t, 3)).toBe(lvl); }
    t = apply(t, setHeading(t, 0, 0, 2)); expect(t).toBe('## Title line');
    expect(setHeading(t, 0, 0, 2)).toBeNull();                      // same level again: nothing to do
    expect(apply(t, setHeading(t, 0, 0, 0))).toBe('Title line');     // back to a paragraph
  });
  it('works on every selected line and leaves blank lines and text alone', () => {
    const t = 'one\n\n### two\nthree';
    expect(apply(t, setHeading(t, 0, t.length, 2))).toBe('## one\n\n## two\n## three');
    expect(apply('#hashtag', setHeading('#hashtag', 0, 0, 1))).toBe('# #hashtag'); // not a heading in Markdown, so it is kept as text
  });
});

describe('bold and italic toggles', () => {
  const run = (t: string, a: number, b: number, k: 'bold' | 'italic') => { const e = toggleEmphasis(t, a, b, k); return { text: apply(t, e), sel: [e.anchor, e.head] }; };
  it('wraps a selection and removes the same format when toggled again', () => {
    const r = run('make this strong', 5, 9, 'bold'); expect(r.text).toBe('make **this** strong'); expect(r.text.slice(r.sel[0], r.sel[1])).toBe('this');
    const again = run(r.text, r.sel[0], r.sel[1], 'bold'); expect(again.text).toBe('make this strong');
    expect(run('a b', 0, 1, 'italic').text).toBe('*a* b');
  });
  it('handles the cursor inside a word, and an empty position', () => {
    expect(run('hello world', 2, 2, 'bold').text).toBe('**hello** world');
    expect(run('**hello** world', 4, 4, 'bold').text).toBe('hello world');
    const e = toggleEmphasis('x  y', 2, 2, 'italic'); expect(apply('x  y', e)).toBe('x ** y'); expect(e.anchor).toBe(3);
  });
  it('removes markers that are part of the selection itself', () => {
    expect(run('a **b** c', 2, 7, 'bold').text).toBe('a b c');
    expect(run('a *b* c', 2, 5, 'italic').text).toBe('a b c');
  });
  it('combines bold and italic and toggles each independently', () => {
    let t = 'word'; let s = [0, 4];
    let r = run(t, s[0], s[1], 'bold'); t = r.text; s = r.sel; expect(t).toBe('**word**');
    r = run(t, s[0], s[1], 'italic'); t = r.text; s = r.sel; expect(t).toBe('***word***');
    r = run(t, s[0], s[1], 'bold'); t = r.text; s = r.sel; expect(t).toBe('*word*');
    r = run(t, s[0], s[1], 'italic'); expect(r.text).toBe('word');
  });
  it('does not mistake a list bullet for emphasis', () => {
    expect(run('* item', 2, 6, 'bold').text).toBe('* **item**');
  });
});

describe('bulleted list toggle', () => {
  it('adds, replaces and removes bullets without stacking them', () => {
    const t = 'one\ntwo\n\n1. three';
    const on = apply(t, toggleBullets(t, 0, t.length)); expect(on).toBe('- one\n- two\n\n- three');
    expect(apply(on, toggleBullets(on, 0, on.length))).toBe('one\ntwo\n\nthree');
  });
});
