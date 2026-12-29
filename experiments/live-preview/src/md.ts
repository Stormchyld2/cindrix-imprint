import { Marked } from 'marked';

const marked = new Marked({ gfm: true });
marked.use({
  renderer: {
    // Stable anchor ids: a paragraph that starts with "P123 " gets id="P123".
    paragraph({ tokens, text }) {
      const m = /^(P\d+) /.exec(text);
      return `<p${m ? ` id="${m[1]}"` : ''}>${this.parser.parseInline(tokens)}</p>\n`;
    },
  },
});

export const BOOK_CSS = `
@page{size:8.5in 11in;margin:0.75in;@bottom-center{content:counter(page)}}
html{font:11pt/1.35 serif}
h1{break-before:page;font-size:20pt}
h1:first-of-type{break-before:avoid}
img.art{float:left;width:200px;height:200px;shape-outside:url(circle.png);shape-image-threshold:.5;shape-margin:8px;margin:0 12px 6px 0}
p{margin:0 0 .6em;text-align:justify}
`;

export function renderBody(markdown: string): string {
  return marked.parse(markdown) as string;
}

const VOCAB = new Set('lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua EXTRA'.split(' '));
/** Words that must all survive pagination: vocabulary words and P-numbers. */
export function countWords(text: string): number {
  let n = 0;
  for (const w of text.split(/\s+/)) if (VOCAB.has(w) || /^P\d+$/.test(w)) n++;
  return n;
}

/** Text of block elements joined by spaces (textContent alone glues the last word of one block to the next). */
export function blockText(root: Element): string {
  return [...root.querySelectorAll('p,h1,h2,h3,h4,td,th')].map(e => e.textContent).join(' ');
}
