// Line-ending handling for saving. CodeMirror normalises every document to "\n"; a file that used CRLF on disk
// must be written back with CRLF so that saving never silently rewrites line endings.
export type Eol = "\n" | "\r\n";

export function detectEol(text: string): Eol {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/\n/g) ?? []).length - crlf;
  return crlf > lf ? "\r\n" : "\n";
}
/** The text as the editor holds it. */
export function toEditorText(text: string): string {
  return text.replace(/\r\n/g, "\n");
}
/** The text as it must be written to disk. */
export function toDiskText(text: string, eol: Eol): string {
  return eol === "\r\n" ? text.replace(/\r?\n/g, "\r\n") : text;
}
