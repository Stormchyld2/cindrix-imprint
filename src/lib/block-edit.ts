// Contextual formatting of {{...}} blocks (callouts, sidebars, stat blocks, wrapped tables and so on), as text edits on the
// block's opening line. The header is  {{class,class,#id,key:value,key:"value with spaces"  and everything stays in the manuscript.
import { processStyleTags } from './hbfm-extensions';
import type { Edit } from './format';

export interface BlockInfo { start: number; end: number; classes: string[]; id: string | null; styles: Record<string, string>; }
const OPEN = /^( *)\{\{([^\n{}]*)$/, CLOSE = /^ *\}\}\s*$/;
export const BLOCK_TYPES = ['callout', 'sidebar', 'reference', 'statblock', 'quote', 'readaloud', 'gm-only', 'rules-example', 'box', 'shaded'] as const;
/** Layout-related class names that are not the block's type. */
export const BLOCK_FLAGS = ['full', 'wide', 'keep'] as const;

/** The innermost {{ ... }} block that contains 0-based line `at` (its own opening and closing lines included). */
export function findBlock(lines: string[], at: number): BlockInfo | null {
  let depth = 0;
  for (let i = at; i >= 0; i--) {
    if (i !== at && CLOSE.test(lines[i])) depth++;
    const m = OPEN.exec(lines[i]);
    if (m && !/\}\}/.test(lines[i])) {
      if (depth > 0 && i !== at) { depth--; continue; }
      let d = 0;
      for (let j = i; j < lines.length; j++) {
        if (OPEN.test(lines[j]) && !/\}\}/.test(lines[j])) d++;
        else if (CLOSE.test(lines[j])) d--;
        if (d === 0) { if (j < at) break; const t = processStyleTags(m[2]); return { start: i, end: j, classes: (t.classes ?? '').split(' ').filter(Boolean), id: t.id, styles: t.styles ?? {} }; }
      }
      return null;
    }
  }
  return null;
}
const quote = (v: string) => (/^[\w\-()#%.]+$/.test(v) ? v : `"${v.replace(/"/g, '')}"`);
export function headerOf(b: Pick<BlockInfo, 'classes' | 'id' | 'styles'>): string {
  return [...b.classes, ...(b.id ? [`#${b.id}`] : []), ...Object.entries(b.styles).map(([k, v]) => `${k}:${quote(v)}`)].join(',');
}
function rewrite(text: string, b: BlockInfo, next: Pick<BlockInfo, 'classes' | 'id' | 'styles'>): Edit {
  const lines = text.split('\n'); const from = lines.slice(0, b.start).reduce((n, l) => n + l.length + 1, 0);
  const indent = /^ */.exec(lines[b.start])![0];
  const line = `${indent}{{${headerOf(next)}`;
  return { from, to: from + lines[b.start].length, insert: line, anchor: from + line.length, head: from + line.length };
}
/** Replaces the block's type (callout, sidebar, ...) and keeps its other classes and styles. */
export function setBlockType(text: string, b: BlockInfo, type: string): Edit {
  const known = new Set<string>(BLOCK_TYPES);
  const classes = [...new Set([type, ...b.classes.filter((c) => !known.has(c))])];
  return rewrite(text, b, { classes, id: b.id, styles: b.styles });
}
export function toggleBlockFlag(text: string, b: BlockInfo, flag: string, on?: boolean): Edit {
  const has = b.classes.includes(flag), want = on ?? !has;
  const classes = want ? (has ? b.classes : [...b.classes, flag]) : b.classes.filter((c) => c !== flag);
  const styles = { ...b.styles };
  if (flag === 'keep') { if (want) styles['break-inside'] = 'avoid'; else delete styles['break-inside']; }
  return rewrite(text, b, { classes: classes.filter((c) => c !== 'keep' || want), id: b.id, styles });
}
/** Sets (or, with an empty value, removes) one CSS property in the block header. Only a safe, small set is accepted. */
export const BLOCK_STYLE_PROPS = ['background', 'border', 'padding', 'margin', 'color', 'text-align', 'break-inside', 'border-radius', '--cell-pad'] as const;
export function setBlockStyle(text: string, b: BlockInfo, prop: string, value: string): Edit | null {
  if (!(BLOCK_STYLE_PROPS as readonly string[]).includes(prop)) return null;
  const v = value.trim();
  if (v && (!/^[\w\-+*/()#%.,\s]*$/.test(v) || /url\s*\(/i.test(v))) return null;
  const styles = { ...b.styles };
  if (v) styles[prop] = v; else delete styles[prop];
  return rewrite(text, b, { classes: b.classes, id: b.id, styles });
}
/** Wraps lines [start, end] (0-based, inclusive) in a new block of the given class. */
export function wrapLines(text: string, start: number, end: number, cls: string): Edit {
  const lines = text.split('\n'); const from = lines.slice(0, start).reduce((n, l) => n + l.length + 1, 0);
  const to = from + lines.slice(start, end + 1).join('\n').length;
  const body = lines.slice(start, end + 1).join('\n'), insert = `{{${cls}\n${body}\n}}`;
  return { from, to, insert, anchor: from, head: from + insert.length };
}
/** Removes the wrapper (opening and closing line) but keeps the content. */
export function unwrapBlock(text: string, b: BlockInfo): Edit {
  const lines = text.split('\n'); const from = lines.slice(0, b.start).reduce((n, l) => n + l.length + 1, 0);
  const inner = lines.slice(b.start + 1, b.end).join('\n');
  const to = from + lines.slice(b.start, b.end + 1).join('\n').length;
  return { from, to, insert: inner, anchor: from, head: from + inner.length };
}
