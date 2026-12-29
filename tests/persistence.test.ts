import { expect, test } from "vitest";
import { detectEol, toDiskText, toEditorText } from "../src/lib/persistence";
import { buildMarkdownTable, tableInsertion, clampTable, TABLE_LIMITS } from "../src/lib/markdown-table";

test("line endings round trip exactly", () => {
  for (const raw of ["a\nb\n", "a\r\nb\r\n", "# Titel ünï ✓\r\n\r\ntext", ""]) {
    expect(toDiskText(toEditorText(raw), detectEol(raw))).toBe(raw);
  }
  expect(toEditorText("a\r\nb")).toBe("a\nb");
});

test("table with header is valid Markdown", () => {
  const t = buildMarkdownTable({ columns: 3, rows: 2, header: true });
  const lines = t.trim().split("\n");
  expect(lines).toHaveLength(4);
  expect(lines[1]).toMatch(/^\|(\s*:?-{3,}:?\s*\|){3}$/);
  for (const l of lines) expect(l.split("|").length).toBe(5);
});

test("table without header uses empty header cells", () => {
  const t = buildMarkdownTable({ columns: 2, rows: 1, header: false });
  const [head, delim] = t.trim().split("\n");
  expect(head.replace(/[|\s]/g, "")).toBe("");
  expect(delim).toMatch(/-{3}/);
});

test("insertion pads with blank lines and limits are clamped", () => {
  const ins = tableInsertion("| a |\n| --- |\n", "text", "more");
  expect(ins.startsWith("\n\n")).toBe(true);
  expect(ins.endsWith("\n\n")).toBe(true);
  const c = clampTable({ columns: 999, rows: -4, header: true });
  expect(c.columns).toBe(TABLE_LIMITS.maxColumns);
  expect(c.rows).toBeGreaterThanOrEqual(0);
});
