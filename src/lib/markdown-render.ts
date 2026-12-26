import { Marked, type Token, type Tokens } from 'marked';
import extendedTables from 'marked-extended-tables';
import definitionLists from 'marked-definition-lists';
import subSuperText from 'marked-subsuper-text';
import { renderImages } from './image-attrs';
import { hbfmExtensions } from './hbfm-extensions';

export interface DocSource { markdown: string; }
const marked = new Marked({ gfm: true });
// Homebrewery-compatible extras (MIT): extended tables (col/row spans), definition lists, ^super^ and ~sub~ text, {{styled}} blocks and spans.
marked.use(extendedTables(), definitionLists(), subSuperText(), { extensions: hbfmExtensions });

/** Renders one document. Every top-level block carries data-src="<1-based source line>" so pages can be mapped back to the Markdown. */
/** Applies `fn` to the text outside fenced code blocks and inline code spans, which stay exactly as written. Line structure is kept. */
export function outsideCode(source: string, fn: (text: string) => string): string {
  const pieces: { code: boolean; text: string }[] = [];
  let cur: string[] = [], fence: string | null = null;
  for (const line of source.split('\n')) {
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence === null && open) { if (cur.length) pieces.push({ code: false, text: cur.join('\n') }); cur = [line]; fence = open[1]; }
    else if (fence !== null) {
      cur.push(line);
      if (new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`).test(line)) { pieces.push({ code: true, text: cur.join('\n') }); cur = []; fence = null; }
    } else cur.push(line);
  }
  if (cur.length) pieces.push({ code: fence !== null, text: cur.join('\n') }); // an unclosed fence runs to the end of the document
  return pieces.map((p) => (p.code ? p.text : maskInline(p.text, fn))).join('\n');
}
function maskInline(text: string, fn: (t: string) => string): string {
  const spans: string[] = [];
  const masked = text.replace(/(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g, (m) => { spans.push(m); return `\u0000${spans.length - 1}\u0000`; });
  return fn(masked).replace(/\u0000(\d+)\u0000/g, (_m, i) => spans[Number(i)]);
}

/** The same Markdown dialect as the preview, as tokens (used by the Word export so both read the manuscript identically). */
export function lexMarkdown(source: string) { return marked.lexer(source); }

export function renderDocument(markdown: string, resolve: (path: string) => string = (p) => p): string {
  // A line holding only \pagebreak (or \column) is a manual break, kept in the source and ignored by other Markdown tools. The line
  // becomes an HTML comment block: a type-2 HTML block ends on its own line and interrupts a paragraph or list item, so no blank
  // line is needed before or after the break. The comment is turned into the break element below.
  const source = outsideCode(markdown.replace(/\r\n/g, '\n'), (text) => renderImages(text, resolve).replace(/^\\(?:pagebreak|page)[ \t]*$/gm, '<!--imprint-break:page-->').replace(/^\\column(?:break)?[ \t]*$/gm, '<!--imprint-break:column-->'));
  const tokens = marked.lexer(source);
  let line = 1, html = '', pending = '';
  // Paged.js can fail to finish laying out a float that sits between blocks at a page boundary, so a floated image is
  // placed at the start of the paragraph that follows it (it keeps its own source line for mapping).
  const floated = /^<img [^>]*style="[^"]*float:(left|right)[^"]*"[^>]*>\s*$/;
  for (const token of tokens as Token[]) {
    const raw = (token as Tokens.Generic).raw as string;
    if (token.type !== 'space') {
      const one = Object.assign([token], { links: tokens.links });
      let part = marked.parser(one as never);
      if (token.type === 'html') part = part.replace(/^<!--imprint-break:page-->/, '<div class="page-break"></div>').replace(/^<!--imprint-break:column-->/, '<div class="column-break" style="break-after: column"></div>');
      if (token.type === 'html' && floated.test(part)) { pending += part.trim().replace(/^<img/, `<img data-src="${line}"`); line += raw.split('\n').length - 1; continue; }
      part = part.replace(/^<([a-zA-Z0-9]+)/, `<$1 data-src="${line}"`);
      if (pending && /^<p[ >]/.test(part)) { part = part.replace(/^(<p[^>]*>)/, `$1${pending}`); pending = ''; }
      else if (pending) { html += pending; pending = ''; }
      html += part;
    }
    line += raw.split('\n').length - 1;
  }
  html += pending;
  return html;
}
