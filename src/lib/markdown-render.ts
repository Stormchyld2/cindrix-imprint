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
export function renderDocument(markdown: string, resolve: (path: string) => string = (p) => p): string {
  // A line holding only \pagebreak is a manual page break (kept in the source, ignored by other Markdown tools).
  const source = renderImages(markdown.replace(/\r\n/g, '\n'), resolve).replace(/^\\(?:pagebreak|page)[ \t]*$/gm, '<div class="page-break" style="break-after:page"></div>').replace(/^\\column(?:break)?[ \t]*$/gm, '<div class="column-break" style="break-after:column"></div>');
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
