import { Marked, type Token, type Tokens } from 'marked';
import { renderImages } from './image-attrs';

export interface DocSource { markdown: string; }
const marked = new Marked({ gfm: true });

/** Renders one document. Every top-level block carries data-src="<1-based source line>" so pages can be mapped back to the Markdown. */
export function renderDocument(markdown: string, resolve: (path: string) => string = (p) => p): string {
  const source = renderImages(markdown.replace(/\r\n/g, '\n'), resolve);
  const tokens = marked.lexer(source);
  let line = 1, html = '';
  for (const token of tokens as Token[]) {
    const raw = (token as Tokens.Generic).raw as string;
    if (token.type !== 'space') {
      const one = Object.assign([token], { links: tokens.links });
      let part = marked.parser(one as never);
      part = part.replace(/^<([a-zA-Z0-9]+)/, `<$1 data-src="${line}"`);
      html += part;
    }
    line += raw.split('\n').length - 1;
  }
  return html;
}
