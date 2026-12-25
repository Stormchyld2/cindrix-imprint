// The built-in publication stylesheet: a restrained, genre-neutral base for a rulebook or sourcebook. Every selector matches
// markup the renderer really produces (see src/lib/markdown-render.ts and hbfm-extensions.ts). A publication's own
// book.css is applied after this, so it only needs to hold what differs. Colours and spacing are variables on :root so
// they can be changed in one line.
export const DEFAULT_STYLESHEET = `/* Cindrix Imprint built-in stylesheet. Override anything in your own stylesheet. */
:root {
  --ink: #1f2328; --muted: #5b6570; --accent: #3d5f80; --accent-soft: #e8eef4; --rule: #9aa3ad; --paper-tint: #f6f4ee;
  --table-header-bg: var(--accent); --table-header-ink: #fff; --table-stripe: #eef2f6; --table-border: #9aa3ad;
  --body-font: Georgia, "Times New Roman", serif; --heading-font: "Helvetica Neue", Arial, sans-serif;
}

/* Page geometry */
@page { size: letter; margin: 0.75in 0.75in 0.85in; @bottom-center { content: counter(page); font: 9pt var(--heading-font); color: var(--muted); } }
@page title { @bottom-center { content: none; } }

/* Body type */
body { font: 10.5pt/1.45 var(--body-font); color: var(--ink); hyphens: auto; overflow-wrap: break-word; }
p { margin: 0 0 6pt; orphans: 3; widows: 3; }
p + p { text-indent: 0; }
a { color: var(--accent); text-decoration: underline; }
strong { font-weight: 700; }
hr { border: 0; border-top: 0.75pt solid var(--rule); margin: 10pt 0; }

/* Headings H1-H6 */
h1, h2, h3, h4, h5, h6 { font-family: var(--heading-font); color: var(--accent); line-height: 1.2; break-after: avoid; break-inside: avoid; margin: 12pt 0 4pt; }
h1 { font-size: 24pt; font-weight: 700; margin: 0 0 10pt; padding-bottom: 4pt; border-bottom: 1.5pt solid var(--accent); column-span: all; }
h2 { font-size: 16pt; font-weight: 700; margin-top: 14pt; padding-bottom: 2pt; border-bottom: 0.75pt solid var(--rule); }
h3 { font-size: 13pt; font-weight: 700; }
h4 { font-size: 11.5pt; font-weight: 700; }
h5 { font-size: 10.5pt; font-weight: 700; font-style: italic; }
h6 { font-size: 9.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }

/* Title page, chapter openings, front and back matter */
.doc.type-title { page: title; text-align: center; padding-top: 2.4in; }
.doc.type-title h1 { font-size: 36pt; border: 0; margin-bottom: 14pt; }
.doc.type-title p { font: 14pt var(--heading-font); color: var(--muted); }
.doc.start-page > h1:first-child { margin-top: 0.5in; font-size: 28pt; }

/* Lists */
ul, ol { margin: 0 0 6pt; padding-left: 1.3em; }
li { margin: 0 0 2pt; }
li > p { margin: 0 0 2pt; }
dl { margin: 0 0 6pt; } dt { font-weight: 700; } dd { margin: 0 0 3pt 1.2em; }

/* Tables: header row repeats on every page; widths stay the same on each fragment */
table { width: 100%; border-collapse: collapse; margin: 8pt 0; font-size: 9.5pt; font-family: var(--heading-font); }
caption { caption-side: top; font-weight: 700; text-align: left; padding: 0 0 3pt; }
th, td { border: 0.75pt solid var(--table-border); padding: 3pt 5pt; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
thead th { background: var(--table-header-bg); color: var(--table-header-ink); font-weight: 700; }
tbody tr:nth-child(even) td { background: var(--table-stripe); }
tr { break-inside: avoid; }

/* Artwork and captions */
img { max-width: 100%; height: auto; }
.block.caption, .inline-block.caption, img + em { display: block; font: italic 8.5pt var(--heading-font); color: var(--muted); text-align: center; margin: 2pt 0 8pt; }

/* Quotes, code, separators */
blockquote { margin: 8pt 0 8pt 0.4in; padding-left: 8pt; border-left: 2pt solid var(--accent); color: var(--muted); font-style: italic; }
code { font: 9pt ui-monospace, Consolas, monospace; background: var(--accent-soft); padding: 0 2pt; }
pre { font: 8.5pt/1.35 ui-monospace, Consolas, monospace; background: var(--accent-soft); padding: 6pt; margin: 8pt 0; white-space: pre-wrap; break-inside: avoid; }
pre code { background: none; padding: 0; }
.blank { height: 1em; }

/* Blocks from the Insert menu ({{name ...}} blocks and {{name text}} spans) */
.block { margin: 8pt 0; }
.block.callout, .block.box { border: 1pt solid var(--accent); border-radius: 3pt; padding: 7pt 9pt; break-inside: avoid; }
.block.sidebar, .block.shaded { background: var(--accent-soft); padding: 7pt 9pt; break-inside: avoid; }
.block.reference { border-left: 3pt solid var(--accent); background: var(--paper-tint); padding: 5pt 9pt; break-inside: avoid; }
.block.quote { margin: 10pt 0.3in; text-align: center; font-style: italic; font-size: 11.5pt; }
.block.quote p:last-child { font-style: normal; font: 9pt var(--heading-font); color: var(--muted); margin-top: 3pt; }
.block.readaloud { border-left: 3pt solid var(--accent); background: var(--paper-tint); padding: 6pt 10pt; font-style: italic; break-inside: avoid; }
.block.readaloud::before { content: "Read aloud"; display: block; font: 700 7.5pt var(--heading-font); letter-spacing: 0.1em; text-transform: uppercase; color: var(--accent); font-style: normal; }
.block.gm-only { border: 1pt dashed #7a5c1e; background: #fbf5e6; padding: 6pt 10pt; break-inside: avoid; }
.block.gm-only::before { content: "GM only"; display: block; font: 700 7.5pt var(--heading-font); letter-spacing: 0.1em; text-transform: uppercase; color: #7a5c1e; }
.block.rules-example { border: 1pt solid var(--rule); background: #fff; padding: 6pt 10pt; break-inside: avoid; }
.block.rules-example::before { content: "Example"; display: block; font: 700 7.5pt var(--heading-font); letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); }
.block.statblock { border-top: 2.5pt solid var(--accent); border-bottom: 2.5pt solid var(--accent); background: var(--paper-tint); padding: 6pt 9pt; font-family: var(--heading-font); font-size: 9.5pt; break-inside: avoid; }
.block.statblock h1, .block.statblock h2, .block.statblock h3, .block.statblock h4 { border: 0; margin: 0 0 2pt; font-size: 13pt; }
.block.statblock table { margin: 4pt 0; font-size: 9pt; } .block.statblock th, .block.statblock td { border-width: 0 0 0.5pt; border-color: var(--rule); background: none; color: var(--ink); }
.underline { text-decoration: underline; }
.align-left { text-align: left; } .align-center { text-align: center; } .align-right { text-align: right; } .align-justify { text-align: justify; }
.imprint-fig { margin-top: 0; margin-bottom: 0; } .imprint-fig img { max-width: 100%; }
.imprint-fig figcaption { font: italic 8.5pt var(--heading-font); color: var(--muted); text-align: center; margin: 2pt 0 0; }
/* Table Format controls wrap a table in {{table-wrap,flags ... }}; each flag below changes only that table. */
.table-norepeat thead { display: table-row-group; }
.table-noborder th, .table-noborder td { border-color: transparent; }
.table-nostripe tbody tr:nth-child(even) td { background: none; }
.table-head-plain thead th { background: none; color: var(--ink); border-bottom: 1.5pt solid var(--accent); }
.table-valign-middle th, .table-valign-middle td { vertical-align: middle; } .table-valign-bottom th, .table-valign-bottom td { vertical-align: bottom; }
.table-pad-tight th, .table-pad-tight td { padding: 1pt 3pt; } .table-pad-roomy th, .table-pad-roomy td { padding: 7pt 9pt; }
td > .cellbg { display: block; margin: -3pt -5pt; padding: 3pt 5pt; }
.block.statblock thead th { font-weight: 700; color: var(--accent); }

/* Generic styled blocks and spans: {{highlight text}}, {{box ...}}, {{accent text}} */
span.inline-block { display: inline; }
.highlight { background: #fff3b0; padding: 0 2pt; }
.accent { color: var(--accent); font-weight: 700; }
.muted { color: var(--muted); }
.small { font-size: 8.5pt; } .large { font-size: 13pt; }
.center { text-align: center; } .right { text-align: right; }
.outline { outline: 0.75pt solid var(--accent); }
.no-break { break-inside: avoid; }
.block.full, .block.wide { column-span: all; }
`;
