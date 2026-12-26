import { IMAGE_RE, type ImageAttrs, parseAttrs, serializeAttrs } from './image-attrs';

const MAX_PAGE_BREAK = '\\pagebreak';
export { MAX_PAGE_BREAK };

/** Line index (0-based) where a block that starts at 1-based `line` ends (exclusive): the first blank line after it. */
export function blockEnd(lines: string[], line: number): number {
  let i = line - 1;
  while (i < lines.length && (i === line - 1 || lines[i].trim() !== '')) i++;
  return i;
}
export function imageMarkdown(path: string, attrs: ImageAttrs = {}): string {
  const name = (path.split('/').at(-1) ?? 'image').replace(/\.[^.]+$/, '');
  return `![${name}](${path})${serializeAttrs(attrs)}`;
}
/** Inserts an image as its own paragraph before (or after) the block that starts at 1-based `line`. */
export function insertImage(text: string, line: number, after: boolean, markup: string): string {
  const lines = text.split('\n');
  const at = Math.max(0, Math.min(lines.length, after ? blockEnd(lines, line) : line - 1));
  lines.splice(at, 0, markup, '');
  if (at > 0 && lines[at - 1].trim() !== '') lines.splice(at, 0, '');
  return lines.join('\n');
}
/** Cuts the Nth image of the block at `line` out of the text; returns the new text and the removed markup. */
export function cutImage(text: string, line: number, index: number): { text: string; markup: string } | null {
  const lines = text.split('\n');
  const end = blockEnd(lines, line);
  let seen = 0;
  for (let i = line - 1; i < end; i++) {
    const matches = [...lines[i].matchAll(IMAGE_RE)];
    if (index < seen + matches.length) {
      const m = matches[index - seen];
      const markup = m[0];
      const rest = lines[i].slice(0, m.index) + lines[i].slice(m.index! + markup.length);
      if (rest.trim() === '') {
        lines.splice(i, 1);
        // collapse the blank line left behind
        if (i < lines.length && lines[i].trim() === '' && (i === 0 || lines[i - 1].trim() === '')) lines.splice(i, 1);
        else if (i > 0 && i >= lines.length && lines[i - 1].trim() === '') lines.splice(i - 1, 1);
      } else lines[i] = rest;
      return { text: lines.join('\n'), markup };
    }
    seen += matches.length;
  }
  return null;
}
export function removeImage(text: string, line: number, index: number): string | null { return cutImage(text, line, index)?.text ?? null; }
/** Moves an image to before/after the block at `toLine` (1-based, in the text before the cut), optionally changing its attributes. */
export function moveImage(text: string, fromLine: number, index: number, toLine: number, after: boolean, change?: (a: ImageAttrs) => ImageAttrs): string | null {
  const cut = cutImage(text, fromLine, index);
  if (!cut) return null;
  const before = text.split('\n').length - cut.text.split('\n').length; // lines removed
  const target = toLine > fromLine ? Math.max(1, toLine - before) : toLine;
  let markup = cut.markup;
  if (change) {
    const m = /^!\[([^\]]*)\]\(([^)\s]+)\)(?:\{([^}]*)\})?$/.exec(markup);
    if (m) markup = `![${m[1]}](${m[2]})${serializeAttrs(change(parseAttrs(m[3])))}`;
  }
  return insertImage(cut.text, target, after, markup);
}
/** Rewrites the whole text with one change, so the editor keeps its cursor, scroll and undo history. */
export function diffRange(a: string, b: string): { from: number; to: number; insert: string } {
  let s = 0; const max = Math.min(a.length, b.length);
  while (s < max && a[s] === b[s]) s++;
  let e = 0;
  while (e < max - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  return { from: s, to: a.length - e, insert: b.slice(s, b.length - e) };
}
