// Genre-neutral snippets. The {{...}} block syntax and \column come from Homebrewery (MIT); the class names and styles are Imprint's.
export interface Snippet { label: string; hint: string; text: string; inline?: boolean; }
export const MARKDOWN_SNIPPETS: Snippet[] = [
  { label: 'Callout box', hint: 'Boxed note: {{callout ...}}', text: '{{callout\n**Title**\n\nText of the callout.\n}}' },
  { label: 'Sidebar', hint: 'Shaded side note: {{sidebar ...}}', text: '{{sidebar\n**Sidebar title**\n\nSidebar text.\n}}' },
  { label: 'Reference box', hint: 'Bordered reference panel: {{reference ...}}', text: '{{reference\n**Reference**\n\nTerm :: Definition\n}}' },
  { label: 'Quote', hint: 'Centered quotation with attribution', text: '{{quote\n"Quotation text."\n\n— Attribution\n}}' },
  { label: 'Read-aloud text', hint: 'Text to read to the table', text: '{{readaloud\nText to read aloud.\n}}' },
  { label: 'GM-only text', hint: 'Labelled GM material (presentation only, not secure)', text: '{{gm-only\nText for the GM.\n}}' },
  { label: 'Rules example', hint: 'Worked example of a rule', text: '{{rules-example\nA worked example of the rule above.\n}}' },
  { label: 'Stat block', hint: 'Flexible stat block: name, summary, labelled values, notes', text: '{{statblock\n### Name\n\n*Role or type, short descriptor*\n\n| Stat | Value |\n|---|---|\n| Defense | 12 |\n| Health | 20 |\n| Speed | 6 |\n\n**Traits.** Description of a trait.\n\n**Actions.** Description of an action.\n}}' },
  { label: 'Full-width block', hint: 'Spans both columns in a two-column publication', text: '{{full\nContent that runs across the whole page width.\n}}' },
  { label: 'Styled block', hint: 'Block with a ready-made look: box, shaded, highlight, muted ({{box ...}})', text: '{{box\nContent\n}}' },
  { label: 'Styled span', hint: 'Inline style: {{highlight text}}, {{accent text}}, {{color:#3d5f80 text}}', text: '{{highlight text}}', inline: true },
  { label: 'Column break', hint: 'Continue in the next column', text: '\\column' },
  { label: 'Page break', hint: 'Start a new page', text: '\\pagebreak' },
  { label: 'Blank lines', hint: 'Each colon adds one blank line', text: ':::' },
  { label: 'Definition list', hint: 'Term :: Definition', text: 'Term :: Definition' },
  { label: 'Superscript / subscript', hint: 'x^2^ and H^^2^^O', text: 'x^2^ and H^^2^^O', inline: true },
];
export const BLOCK_CSS = `/* Block styles used by the Insert menu (callout, sidebar, reference). Edit freely. */
.block.callout { border: 1pt solid #4682B4; border-radius: 3pt; padding: 8pt; margin: 10pt 0; break-inside: avoid; }
.block.sidebar { background: #eef2f6; padding: 8pt; margin: 10pt 0; break-inside: avoid; }
.block.reference { border-left: 3pt solid #4682B4; padding: 4pt 8pt; margin: 10pt 0; break-inside: avoid; }
.inline-block { display: inline-block; }
.blank { height: 1em; }
dl dt { font-weight: bold; } dl dd { margin: 0 0 4pt 1.2em; }
`;
export const CSS_SNIPPETS: Snippet[] = [
  { label: 'Block styles', hint: 'Styles for callout, sidebar and reference blocks', text: BLOCK_CSS },
  { label: 'Page numbers (footer)', hint: 'Centred page number on every page', text: '@page { @bottom-center { content: counter(page); font: 9pt sans-serif; } }' },
  { label: 'Running header', hint: 'Header text on every page (edit the text)', text: '@page { @top-center { content: "Book title"; font: 9pt sans-serif; color: #666; } }' },
  { label: 'Two columns', hint: 'Body text in two columns', text: 'body { column-count: 2; column-gap: 0.3in; }\nh1, h2 { column-span: all; }' },
  { label: 'Page background colour', hint: 'Solid colour behind every page', text: '@page { background: #fbf8f1; }' },
  { label: 'Body font', hint: 'Font family and size', text: 'body { font-family: Georgia, serif; font-size: 11pt; line-height: 1.4; }' },
  { label: 'Headings font', hint: 'Heading font family', text: 'h1, h2, h3, h4 { font-family: "Helvetica Neue", Arial, sans-serif; }' },
];
/** Block-level snippets need blank lines around them; inline ones go in place. */
export function snippetInsertion(snippet: string, before: string, after: string, inline = false): string {
  if (inline) return snippet;
  const lead = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const trail = after === '' || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  return lead + snippet + trail;
}
