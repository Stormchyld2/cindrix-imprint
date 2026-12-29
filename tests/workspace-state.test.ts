import { describe, it, expect } from 'vitest';
import { sanitizeBookState, sanitizeViewState, sanitizeWorkspace, renameDocState } from '../src/lib/workspace-state';

describe('remembered workspace state', () => {
  const paths = ['manuscript/a.md', 'manuscript/b.md'];
  it('keeps valid editor positions per document and drops unknown documents', () => {
    const s = sanitizeBookState({ doc: 'manuscript/b.md', openTabs: ['manuscript/a.md', 'gone.md'], docs: { 'manuscript/a.md': { anchor: 10, head: 14, top: 300 }, 'gone.md': { anchor: 1, head: 1, top: 1 } }, zoom: 'page' }, paths)!;
    expect(s.doc).toBe('manuscript/b.md');
    expect(s.openTabs).toEqual(['manuscript/a.md']);
    expect(Object.keys(s.docs)).toEqual(['manuscript/a.md']);
    expect(s.docs['manuscript/a.md']).toEqual({ anchor: 10, head: 14, top: 300 });
    expect(s.zoom).toBe('page');
  });
  it('falls back safely for damaged or removed values', () => {
    expect(sanitizeBookState(null, paths)).toBeNull();
    const s = sanitizeBookState({ doc: 'removed.md', zoom: 'x', libraryWidth: 99999, previewWidth: -5, preview: { doc: 99, line: -4 } }, paths)!;
    expect(s.doc).toBe('manuscript/a.md');
    expect(s.zoom).toBe('width');
    expect(s.libraryWidth).toBe(360);
    expect(s.previewWidth).toBe(260);
    expect(s.preview).toEqual({ doc: 1, line: 1 });
    expect(sanitizeViewState({ anchor: -3, head: 'x', top: 1e12 })).toEqual({ anchor: 0, head: 0, top: 5_000_000 });
    expect(sanitizeViewState({ anchor: 50, head: 90, top: 0 }, 20)).toEqual({ anchor: 20, head: 20, top: 0 });
    expect(sanitizeWorkspace('nonsense').books).toEqual({});
  });
  it('follows a renamed document', () => {
    const s = renameDocState(sanitizeBookState({ doc: 'manuscript/a.md', openTabs: ['manuscript/a.md'], docs: { 'manuscript/a.md': { anchor: 2, head: 2, top: 9 } } }, paths)!, 'manuscript/a.md', 'manuscript/new.md');
    expect(s.doc).toBe('manuscript/new.md');
    expect(s.docs['manuscript/new.md'].top).toBe(9);
    expect(s.docs['manuscript/a.md']).toBeUndefined();
  });
});
