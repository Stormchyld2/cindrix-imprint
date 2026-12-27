import { describe, expect, it } from 'vitest';
import { decodePath, joinRelative, localRefs, normalizeDoc, resolveImageRef } from '../src/lib/image-resolve';

const index = new Set(['art/pic.png', 'My Novel/Part 1/pics/local.png', 'My Novel/Part 1/pics/with space.png', 'My Novel/Part 1/été.png', 'artwork/cover.png']);

describe('image-resolve', () => {
  it('joins and refuses to leave the folder', () => {
    expect(joinRelative('a/b', '../x/y.png')).toBe('a/x/y.png');
    expect(joinRelative('a', '../../x.png')).toBeNull();
  });
  it('resolves references from the document that uses them, at different depths', () => {
    expect(resolveImageRef('My Novel/Part 1/chapter 2.md', '../../art/pic.png', index)).toBe('art/pic.png');
    expect(resolveImageRef('My Novel/Part 1/chapter 2.md', 'pics/local.png', index)).toBe('My Novel/Part 1/pics/local.png');
    expect(resolveImageRef('My Novel/Part 2/intro.md', '../Part 1/pics/local.png?v=2#x', index)).toBe('My Novel/Part 1/pics/local.png');
    expect(resolveImageRef('My Novel/Part 1/c.md', '%C3%A9t%C3%A9.png', index)).toBe('My Novel/Part 1/été.png');
    expect(resolveImageRef('My Novel/Part 1/c.md', 'PICS/LOCAL.PNG', index)).toBe('My Novel/Part 1/pics/local.png');
  });
  it('keeps the native layout working (root-relative artwork/ from manuscript/)', () => {
    expect(resolveImageRef('manuscript/01-title.md', 'artwork/cover.png', index)).toBe('artwork/cover.png');
    expect(resolveImageRef('manuscript/01-title.md', './artwork/cover.png', index)).toBe('artwork/cover.png');
  });
  it('does not resolve remote, missing or outside references', () => {
    expect(resolveImageRef('a.md', 'https://x/y.png', index)).toBeNull();
    expect(resolveImageRef('a.md', 'gone.png', index)).toBeNull();
    expect(resolveImageRef('a.md', '../../outside.png', index)).toBeNull();
  });
  it('rewrites Markdown and HTML references, keeping attributes, and leaves unresolved ones alone', () => {
    const md = 'x ![a](../../art/pic.png){width=40 align=left}\n![b](<pics/with space.png>) ![c](gone.png) <img class="k" src="pics/local.png">';
    const out = normalizeDoc(md, 'My Novel/Part 1/chapter 2.md', index);
    expect(out).toContain('![a](art/pic.png){width=40 align=left}');
    expect(out).toContain('![b](My%20Novel/Part%201/pics/with%20space.png)');
    expect(out).toContain('![c](gone.png)');
    expect(out).toContain('src="My%20Novel/Part%201/pics/local.png"');
    expect(decodePath('a%20b%28c%29.png')).toBe('a b(c).png');
  });
  it('is the identity for native documents and empty indexes', () => {
    const md = '![a](artwork/cover.png)\n';
    expect(normalizeDoc(md, 'manuscript/01.md', index)).toBe(md);
    expect(normalizeDoc('![a](x.png)', 'a.md', new Set())).toBe('![a](x.png)');
  });
  it('lists local references only', () => {
    expect(localRefs('![a](x.png) ![b](https://h/i.png) ![c](<y z.png>) <img src="w.png"> ![d](data:image/png;base64,AA)')).toEqual(['x.png', 'y z.png', 'w.png']);
  });
});
