// Editing of Markdown tables (including the Homebrewery/marked-extended-tables merges) as plain-text transformations.
// Merging uses the syntax the preview already renders (marked-extended-tables, MIT): an empty "||" cell continues the cell on
// its left (colspan) and a cell whose text ends with "^" just before the pipe continues the cell above it (rowspan); a column
// width is written in the delimiter row ("|--30%--|"). Nothing else is invented, so the text stays portable.
import type { Edit } from './format';

export type Align = 'left' | 'center' | 'right' | 'none';
export interface TableRef { start: number; end: number; rows: string[][]; }   // 0-based line numbers, inclusive; row 1 is the delimiter row
const MERGED = '\u0001';

function splitRow(line: string): string[] {
  let t = line.trim(); if (t.startsWith('|')) t = t.slice(1); if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
  const out: string[] = []; let cur = '';
  for (let i = 0; i < t.length; i++) { if (t[i] === '\\' && t[i + 1] === '|') { cur += '\\|'; i++; } else if (t[i] === '|') { out.push(cur); cur = ''; } else cur += t[i]; }
  out.push(cur);
  return out.map((c) => (c === '' ? MERGED : c.trim()));
}
const DELIM = /^:?-+\s*(?:\d+(?:\.\d+)?%)?\s*-*:?$/;
const isDelimiter = (cells: string[]) => cells.length > 0 && cells.every((c) => DELIM.test(c));
const up = (c: string) => c !== MERGED && /\^$/.test(c);   // continues the cell above
/** The table that contains 0-based line `at`, or null. A table is consecutive lines starting with "|" whose second line is the delimiter row. */
export function findTable(lines: string[], at: number): TableRef | null {
  if (!lines[at] || !lines[at].trim().startsWith('|')) return null;
  let s = at, e = at;
  while (s > 0 && lines[s - 1].trim().startsWith('|')) s--;
  while (e < lines.length - 1 && lines[e + 1].trim().startsWith('|')) e++;
  if (e - s < 1) return null;
  const rows = lines.slice(s, e + 1).map(splitRow);
  if (!isDelimiter(rows[1])) return null;
  return { start: s, end: e, rows };
}
/** Column (0-based) of a cursor at character offset `ch` within a table line. */
export function columnAt(line: string, ch: number): number {
  const before = line.slice(0, ch); const lead = line.trim().startsWith('|') ? 1 : 0;
  return Math.max(0, (before.match(/(?<!\\)\|/g) ?? []).length - lead);
}
const ncols = (t: TableRef) => Math.max(...t.rows.map((r) => r.length));
const cell = (c: string) => (c === MERGED ? '' : c.endsWith('^') ? ` ${c}` : ` ${c} `);
const rowText = (r: string[]) => `|${r.map(cell).join('|')}|`;
function emit(text: string, t: TableRef, rows: string[][]): Edit {
  const lines = text.split('\n'); const from = lines.slice(0, t.start).reduce((n, l) => n + l.length + 1, 0);
  const old = lines.slice(t.start, t.end + 1).join('\n'), insert = rows.map(rowText).join('\n');
  return { from, to: from + old.length, insert, anchor: from, head: from + insert.length };
}
const pad = (r: string[], n: number) => { const o = [...r]; while (o.length < n) o.push(' '); return o; };
export function addRow(text: string, t: TableRef, after: number): Edit {
  const rows = t.rows.map((r) => [...r]); const n = ncols(t);
  rows.splice(Math.max(2, after + 1), 0, Array.from({ length: n }, () => ' '));
  return emit(text, t, rows.map((r) => pad(r, n)));
}
export function deleteRow(text: string, t: TableRef, row: number): Edit | null {
  if (row < 2 || t.rows.length <= 3) return null;                       // header and delimiter stay; keep at least one body row
  return emit(text, t, t.rows.filter((_, i) => i !== row).map((r) => [...r]));
}
export function addColumn(text: string, t: TableRef, after: number): Edit {
  const at = Math.min(ncols(t), after + 1);
  const rows = t.rows.map((r, i) => { const o = pad(r, ncols(t)); o.splice(at, 0, i === 1 ? '---' : ' '); return o; });
  return emit(text, t, rows);
}
export function deleteColumn(text: string, t: TableRef, col: number): Edit | null {
  if (ncols(t) <= 1) return null;
  return emit(text, t, t.rows.map((r) => pad(r, ncols(t)).filter((_, i) => i !== col)));
}
export function widthOf(t: TableRef, col: number): number | null { const m = /(\d+(?:\.\d+)?)%/.exec(t.rows[1][col] ?? ''); return m ? Number(m[1]) : null; }
const delim = (a: Align, w: number | null) => { const core = w ? `-${w}%-` : '---'; return a === 'center' ? `:${core}:` : a === 'right' ? `${core}:` : a === 'left' ? `:${core}` : core; };
/** Sets a column's width in percent (null = automatic); the alignment is kept. */
export function setWidth(text: string, t: TableRef, col: number, w: number | null): Edit | null {
  if (w !== null && !(w >= 5 && w <= 95)) return null;
  const rows = t.rows.map((r) => pad(r, ncols(t))); rows[1][col] = delim(alignOf(t, col), w === null ? null : Math.round(w));
  return emit(text, t, rows);
}
export function alignOf(t: TableRef, col: number): Align {
  const d = t.rows[1][col] ?? '---'; const l = d.startsWith(':'), r = d.endsWith(':');
  return l && r ? 'center' : r ? 'right' : l ? 'left' : 'none';
}
export function setAlign(text: string, t: TableRef, col: number, a: Align): Edit {
  const rows = t.rows.map((r) => pad(r, ncols(t)));
  rows[1][col] = delim(a, widthOf(t, col));
  return emit(text, t, rows);
}
/** Merge the cell with its right neighbour (colspan). Text of the neighbour is appended so nothing is lost. */
export function mergeRight(text: string, t: TableRef, row: number, col: number): Edit | null {
  if (row === 1) return null;
  const rows = t.rows.map((r) => pad(r, ncols(t)));
  if (col + 1 >= rows[row].length || rows[row][col] === MERGED || rows[row][col + 1] === MERGED || up(rows[row][col]) || up(rows[row][col + 1])) return null;
  const next = rows[row][col + 1];
  if (next.trim()) rows[row][col] = [rows[row][col], next].filter((x) => x.trim()).join(' ');
  rows[row][col + 1] = MERGED;
  return emit(text, t, rows);
}
/** Merge the cell with the one below it (rowspan): the lower cell is marked "^" and continues the one above. */
export function mergeDown(text: string, t: TableRef, row: number, col: number): Edit | null {
  if (row < 2 || row + 1 >= t.rows.length) return null;
  const rows = t.rows.map((r) => pad(r, ncols(t)));
  const here = rows[row][col], below = rows[row + 1][col];
  if (here === MERGED || below === MERGED || up(here) || up(below) || rows[row][col + 1] === MERGED || rows[row + 1][col + 1] === MERGED) return null;
  rows[row + 1][col] = `${below.trim()} ^`.trim();
  return emit(text, t, rows);
}
/** True when the cell is part of a merge (it owns merged cells to its right or below, or is one of them). */
export function isMerged(t: TableRef, row: number, col: number): boolean {
  const r = t.rows[row]; if (!r) return false;
  return r[col + 1] === MERGED || up(t.rows[row + 1]?.[col] ?? '') || r[col] === MERGED || up(r[col]);
}
/** Splits a merged cell back into ordinary cells. Works from the owner cell or from any cell it covers. */
export function splitCell(text: string, t: TableRef, row: number, col: number): Edit | null {
  if (!isMerged(t, row, col)) return null;
  const rows = t.rows.map((r) => pad(r, ncols(t)));
  let r0 = row, c0 = col;
  while (up(rows[r0][c0]) && r0 > 2) r0--;
  while (rows[r0][c0] === MERGED && c0 > 0) c0--;
  let c = c0 + 1; while (c < rows[r0].length && rows[r0][c] === MERGED) rows[r0][c++] = ' ';
  let r = r0 + 1; while (r < rows.length && up(rows[r][c0])) { rows[r][c0] = rows[r][c0].replace(/\s*\^$/, '') || ' '; r++; }
  return emit(text, t, rows);
}
