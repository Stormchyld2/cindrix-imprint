// Editor formatting as pure functions: each takes the document text and the selection and returns ONE replacement, so the
// editor applies it as a single undoable change. Markers never pile up: applying the same format again undoes it.
export interface Edit { from: number; to: number; insert: string; anchor: number; head: number; }

const lineStart = (t: string, pos: number) => t.lastIndexOf('\n', pos - 1) + 1;
const lineEnd = (t: string, pos: number) => { const i = t.indexOf('\n', pos); return i === -1 ? t.length : i; };

/** Heading level (1-6) of the line at `pos`, or 0 for an ordinary line. */
export function headingLevel(text: string, pos: number): number {
  const m = /^(#{1,6})[ \t]+\S/.exec(text.slice(lineStart(text, pos), lineEnd(text, pos)));
  return m ? m[1].length : 0;
}
/** Sets the heading level of every line the selection touches (0 = ordinary paragraph). An existing level is replaced, never added to. */
export function setHeading(text: string, from: number, to: number, level: number): Edit | null {
  const a = lineStart(text, from), b = lineEnd(text, to > from && text[to - 1] === '\n' ? to - 1 : to);
  const lines = text.slice(a, b).split('\n');
  const next = lines.map((l) => {
    const body = l.replace(/^[ \t]{0,3}#{1,6}(?:[ \t]+|$)/, '');
    if (!body.trim()) return l;                              // leave blank lines alone
    return level > 0 ? `${'#'.repeat(level)} ${body}` : body;
  });
  const insert = next.join('\n');
  if (insert === text.slice(a, b)) return null;
  // keep the cursor where it was relative to the line text
  const delta = insert.length - (b - a);
  const keep = (p: number) => (lines.length === 1 ? Math.max(a, Math.min(a + insert.length, p + delta)) : a + insert.length);
  return { from: a, to: b, insert, anchor: lines.length === 1 ? keep(from) : a, head: lines.length === 1 ? keep(to) : a + insert.length };
}

const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}_]/u.test(c);
/**
 * Toggles bold (`**`) or italic (`*`). Looks at the run of asterisks right around the target (the selection, or the word at
 * the cursor): the run length tells which formats are on (2 or 3 = bold, 1 or 3 = italic), so bold and italic combine
 * (`***x***`) and each toggles independently. With nothing to format, an empty pair is inserted with the cursor inside.
 */
export function toggleEmphasis(text: string, from: number, to: number, kind: 'bold' | 'italic'): Edit {
  let a = from, b = to;
  if (a === b) { while (a > 0 && isWord(text[a - 1])) a--; while (b < text.length && isWord(text[b])) b++; }
  if (a === b) { const marks = kind === 'bold' ? '****' : '**'; const h = kind === 'bold' ? 2 : 1; return { from, to, insert: marks, anchor: from + h, head: from + h }; }
  // a selection that includes its own markers: work on the text inside them
  const inner = /^(\*{1,3})(?=[^*])([\s\S]*[^*])\1$/.exec(text.slice(a, b));
  if (inner && inner[2].length) { a += inner[1].length; b -= inner[1].length; }
  let left = 0, right = 0;
  while (left < 3 && text[a - 1 - left] === '*') left++;
  while (right < 3 && text[b + right] === '*') right++;
  const n = Math.min(left, right);
  const bold = n >= 2, italic = n % 2 === 1;
  const nb = kind === 'bold' ? !bold : bold, ni = kind === 'italic' ? !italic : italic;
  const next = (nb ? 2 : 0) + (ni ? 1 : 0), core = text.slice(a, b);
  const stars = '*'.repeat(next);
  return { from: a - n, to: b + n, insert: stars + core + stars, anchor: a - n + next, head: a - n + next + core.length };
}

/** Toggles a bulleted list on every line the selection touches: all bulleted -> plain, otherwise every line becomes `- item`. */
export function toggleBullets(text: string, from: number, to: number): Edit | null {
  const a = lineStart(text, from), b = lineEnd(text, to > from && text[to - 1] === '\n' ? to - 1 : to);
  const lines = text.slice(a, b).split('\n'), content = lines.filter((l) => l.trim());
  if (!content.length) return { from: a, to: b, insert: '- ', anchor: a + 2, head: a + 2 };
  const allBullets = content.every((l) => /^\s*[-*+]\s+/.test(l));
  const insert = lines.map((l) => (!l.trim() ? l : allBullets ? l.replace(/^(\s*)[-*+]\s+/, '$1') : `- ${l.replace(/^(\s*)(?:[-*+]|\d+[.)])\s+/, '$1')}`)).join('\n');
  return { from: a, to: b, insert, anchor: a, head: a + insert.length };
}
