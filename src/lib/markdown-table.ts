export interface TableOptions {
  columns: number;
  rows: number; // body rows
  header: boolean; // false: the header row is present but its cells are empty (Markdown requires one)
}

export const TABLE_LIMITS = { maxColumns: 12, maxRows: 100 } as const;

export function clampTable(o: TableOptions): TableOptions {
  const c = Math.round(Number(o.columns));
  const r = Math.round(Number(o.rows));
  return {
    columns: Math.min(TABLE_LIMITS.maxColumns, Math.max(1, Number.isFinite(c) ? c : 1)),
    rows: Math.min(TABLE_LIMITS.maxRows, Math.max(0, Number.isFinite(r) ? r : 0)),
    header: o.header,
  };
}

/** A valid GitHub-flavoured Markdown table: header row, delimiter row, then body rows. */
export function buildMarkdownTable(options: TableOptions): string {
  const { columns, rows, header } = clampTable(options);
  const line = (cell: (i: number) => string) => "| " + Array.from({ length: columns }, (_, i) => cell(i)).join(" | ") + " |";
  const out = [line((i) => (header ? `Heading ${i + 1}` : "")), line(() => "---")];
  for (let r = 0; r < rows; r++) out.push(line(() => ""));
  return out.join("\n");
}

/** Text to insert so the table sits in its own paragraph, given the text before and after the insertion point. */
export function tableInsertion(table: string, before: string, after: string): string {
  const lead = before.length === 0 || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const trail = after.length === 0 || after.startsWith("\n\n") ? "\n" : after.startsWith("\n") ? "\n\n" : "\n\n";
  return lead + table + trail;
}
