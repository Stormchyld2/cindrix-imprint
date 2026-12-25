# Homebrewery selective reuse: assessment (2026-12-25)

Source: naturalcrit/homebrewery at eafaba4, MIT. Its parser is the separate package marked-hbfm 1.0.3 (MIT declared, no licence file; depends only on MIT `marked-*` modules, lodash and marked; no database, no `expr-eval`). Homebrewery splits the text on `\page` and lays out pages by hand; Imprint paginates automatically with Paged.js, so Homebrewery's page model is not reusable. Its default themes (V3 5ePHB, DMG, Unearthed Arcana) and fonts are D&D-specific and not reused.

| # | Candidate | Homebrewery source | Imprint already has | Decision |
|---|---|---|---|---|
| 1 | Markdown extensions | marked-hbfm `src/index.js` | GFM via marked | **Adapted**: `{{...}}` spans and blocks, `:::`; **reused** npm: extended tables, definition lists, sub/superscript. Not taken: emoji/icon fonts (D&D/game icon sets), alignment paragraphs, variables, smartypants, Markdeep diagrams |
| 2 | Snippets | `client/homebrew/editor/snippetbar`, `themes/V3/*/snippets` | none | **Adapted**: Insert menu (Markdown and CSS) with neutral snippets; the React snippet bar is not reused |
| 3 | Tables | extended tables module | basic table dialog | **Reused** (col/row spans render); dialog unchanged |
| 4 | Page and column breaks | `\page`, `\column` | `\pagebreak` | **Adapted**: `\page`, `\pagebreak`, `\column` (break-after) |
| 5 | Custom CSS | single style pane | stylesheet tab | Already implemented; CSS snippets added |
| 6 | Themes/templates | `themes/V3/Blank` generic, others D&D | starter/blank templates | Blank theme is structural only; **not imported** (existing starter CSS covers it). Other themes unsuitable |
| 7 | Headers, footers, page numbers | CSS in themes | none in UI | **Adapted** as CSS snippets using `@page` margin boxes (Paged.js) |
| 8 | Page backgrounds, decorations | theme images/CSS | none | Background colour snippet; decorative art assets not reusable (rights, D&D style) |
| 9 | Typography | theme fonts | none | Font-family snippets only; font files not bundled |
| 10 | Image positioning | `{position:...}` injection | full image tools (round 2) | Already implemented |
| 11 | Statblocks, callouts, sidebars | D&D snippets in 5ePHB theme | none | Generic callout, sidebar, reference blocks added. Statblocks are TTRPG-specific: **routed to the TTRPG Publishing Toolkit** (IP-001), not built here |
| 12 | Print styles, PDF | server print CSS | none | Not reused; PDF is a separate (WebView2) task |
| 13 | Other utilities | `{.class}` attribute injection, variables, marked-emoji | none | **Not done**: injection of classes into the preceding element and `$[var]` variables need a deeper change to the per-block source-line mapping; proposed for owner decision |

Verification of the adapted features is in `scripts/e2e-homebrewery.cjs` (real GUI run, Chromium, Tauri calls mocked) and `tests/preview-render.test.ts`.

## Upstream comparison for the manual acceptance remediation (2026-12-25)

Read for this round (raw files at the repository HEAD on 2026-12-25, package version 3.24.3, licence field MIT; the repository's LICENSE file itself could not be fetched through the allowed network, so the licence rests on the package.json declaration and the earlier assessment at eafaba4): `client/homebrew/brewRenderer/brewRenderer.jsx` and `.less`, `client/homebrew/editor/snippetbar/snippetbar.jsx`, `themes/V3/Blank/snippets.js` and `style.less`, `themes/V3/5ePHB/snippets/monsterblock.gen.js`, `coverpage.gen.js`, `classfeature.gen.js`.

How upstream works: the source text is split on `\page` (regex `PAGEBREAK_REGEX_V3`) into fixed-size `.page` elements, so pagination is manual. Each page is a CSS multi-column box (`column-count: 2; column-fill: auto`). `\column` becomes an invisible `.columnSplit` with `break-after: always`. Full-width content uses `.wide { column-span: all }` and a `.columnWrapper` that inherits the column settings. Page numbers are absolutely positioned `{{pageNumber}}` boxes. The brew renderer appends an artificial column break at the end of each page to imitate `column-fill: auto`.

| Capability | Class | Imprint decision |
|---|---|---|
| Page break `\page`, `\pagebreak` | Existing | Kept; now a `.page-break` element with the rule in the stylesheet (Paged.js ignores inline break styles) |
| Column break `\column` | Existing, adapted | `.column-break { break-after: column }`; behaviour independent of upstream |
| Two columns, `column-fill: auto` | Adapted (idea) | Same CSS idea, but inside Paged.js pages with a column-aware overflow check (`src/preview/columns.ts`); no per-page containers |
| Full width (`.wide`) | Adapted | `.block.wide` accepted as an alias of `.block.full` (`column-span: all`) for compatibility; class name only, no upstream code copied |
| Tables, definition lists, sub/superscript | Existing (npm, MIT) | Unchanged |
| Styled blocks and spans (`{{...}}`) | Existing (adapted, MIT) | Unchanged grammar; the default stylesheet now gives them a visible look |
| Quote, read-aloud, GM-only, rules example, stat block, descriptive text boxes | Requires new implementation | Neutral versions written for Imprint (`.block.quote`, `.readaloud`, `.gm-only`, `.rules-example`, `.statblock`); upstream equivalents are D&D themed (monster block) and were not imported |
| Page numbers and footers | Incompatible as upstream does it | Done with `@page` margin boxes (Paged.js native), title page suppressed through a named page |
| Manual pagination (`.page` containers, artificial padding) | Incompatible | Not used; Imprint keeps automatic pagination |
| `.page`-scoped upstream CSS selectors | Incompatible | Upstream themes target `.page .block`; Imprint pages have no `.page` ancestor, so upstream theme CSS is not drop-in |
| Cover pages, table of contents, index, footnotes, licence/footer snippets | Requires new implementation | Not built (outside this authorization); recorded in the parking lot |
| Stylesheet editing | Existing | Book stylesheet editor kept; reusable stylesheet library added |
| `{.class}` injection and `$[variables]` | Not approved | Unchanged: not implemented |

No upstream source code was copied in this round. Provenance of code reused earlier is unchanged in `docs/CODE-REUSE-REGISTER.md`.
