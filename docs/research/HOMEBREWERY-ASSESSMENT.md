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
