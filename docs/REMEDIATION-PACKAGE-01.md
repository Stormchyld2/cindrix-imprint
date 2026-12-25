# Remediation Package 01

One requirement and acceptance matrix for three directives: the Windows Manual Acceptance Remediation, the
Artwork Library directive, and the Final Remediation Supplement (contextual formatting, flow-aware artwork,
scope freeze). Status words: Implemented / Self-verified / Independently verified / Owner accepted /
Deferred / Blocked. Nothing here is independently verified or owner accepted. "Self-verified (mocked)" means
Chromium with a mocked Tauri backend, which is not proof of native behaviour. "Self-verified (native
harness)" means the CDP harness run against the real WebView2 build in CI; the results for the exact final
commit are in the final report and the workflow artifact `native-preview-diagnostics`.

## Work packages (commits on PR 1)
RP01-A ribbon, table, block and picture format; RP01-B pdfjs-dist 6.2.108; RP01-C `\column` behaviour;
RP01-D artwork storage (Rust) and Artwork Library view; RP01-E library e2e and the render-time state fix;
RP01-F performance script and this matrix.

## Matrix
| Requirement | Status | Evidence |
|---|---|---|
| Home: H1-H6, bold, italic, underline, strike, align, lists, indent, undo/redo, no accumulating delimiters | Implemented, Self-verified (mocked) | `tests/format-ribbon.test.ts` (12 tests), e2e-editor |
| Insert: artwork, tables, links, separators, callouts, sidebars, reference boxes, stat blocks, quotes, read-aloud, GM-only, rules examples, styled blocks | Implemented, Self-verified (mocked) | e2e-homebrewery |
| Layout: page/column breaks, 1/2 columns, mixed sections, page size, margins, column gap | Implemented, Self-verified (mocked) | `tests/layout.test.ts`, e2e-layout |
| Picture Format: placement, wrap, width, scale, reset, crop, rotate, flip, border, rounded, caption, alt, replace, locate, remove | Implemented, Self-verified (mocked) | `tests/format-ribbon.test.ts`, e2e-preview, e2e-artwork |
| Picture height independent of width (unlocked aspect) | Deferred | Needs natural size at edit time and would distort artwork; aspect stays locked |
| Direct manipulation: select, handles, drag within/between columns and pages, resize, undo/redo | Implemented, Self-verified (mocked) | e2e-preview. The drag moves the Markdown block, so the anchor is content-relative and the manuscript stays authoritative. Native drag checks are NOT yet written |
| Table Format: rows, columns, widths, header, alignment, padding, borders, shading, cell background, merge/split | Implemented, Self-verified (mocked) | `table-edit.ts` unit tests. Merge syntax: marked-extended-tables (MIT): empty `||` cell = colspan, trailing `^` = rowspan. Paginated merged cells are checked only in unit/mocked tests |
| Block Format: type, background, border, padding, spacing, keep-together | Implemented, Self-verified (mocked) | `block-edit.ts` unit tests |
| Artwork removed from the manuscript tree; Artwork Library view (gallery/list, import, drop, search, sort, categories, usage, used/unused, replace, delete, duplicate prevention) | Implemented, Self-verified (mocked, 37 checks) | `scripts/e2e-artwork.cjs` with a stateful filesystem mock |
| Shared and Publication scopes; shared insertion copies into the publication with a relative `artwork/<file>` reference | Implemented, Self-verified (mocked) | e2e-artwork checks "copies it into the publication" and "never references the shared folder"; 4 Rust tests |
| Insert workflow: cursor preserved, selection mode, cancel = no change, focus returns, live render, undo/redo | Implemented, Self-verified (mocked) | e2e-artwork |
| Lifecycle: remove placement is not delete asset; delete warns with affected documents and moves to `.imprint-trash/` (never purged); replace rewrites usages after confirmation; missing assets are flagged | Implemented, Self-verified (mocked) | e2e-artwork |
| Settings: shared library folder, gallery prefs saved with workspace state | Implemented, Self-verified (mocked) | e2e-artwork |
| Artwork Library against the real Windows filesystem on WebView2 | Deferred | No native seed command or harness steps yet (needs a validation-only Rust command). Only mocked evidence exists |
| Decision 1: pdfjs-dist upgraded 5.7.284 to 6.2.108 (advisory GHSA-hq66-cqwq-w95j) | Implemented, Self-verified | `npm audit` 0 vulnerabilities, type check, e2e-pdf under the real CSP, native harness "PDF viewer opens and draws a PDF" |
| Decision 2: `\column` advances to the next column; from column two to column one of the next page; one-column page to the next page; no blank pages | Implemented, Self-verified | native-harness checks (column break, last-column `\column`), e2e-layout one-column check |

## Artwork identity, references and portability
Identity is identical bytes. Importing an identical file reuses the existing one. Publication references are
always relative (`artwork/<file>`), so a publication folder moved to another machine still resolves. A shared
library lives in a user-chosen folder (`sharedArtworkDir` in app settings); inserting from it copies the file
into the publication (reusing an identical copy), so deleting or losing the shared folder never breaks a
publication. Categories live in `artwork/library.json` (publication) or `<shared>/library.json`. Deletion
moves the file to `.imprint-trash/`; nothing is purged automatically.

## Performance on long manuscripts (Chromium, mocked, `scripts/perf-long.cjs`)
Two columns, 60-word paragraphs: 15 pages in 1.2 s, 57 pages in 13.5 s, 113 pages in 57 s. Cost grows faster
than linearly. Trying `contain` on pages and removing the column patch changed nothing, so the cost is
Paged.js layout itself. The longest main-thread stall while rendering 57 pages was about 0.7 s, so the
interface stays responsive (rendering is chunked). Drag feedback uses a lightweight ghost with one re-render
on drop. Hundreds of pages are NOT acceptable today: a re-render of a 113-page manuscript takes close to a
minute. This is an open limitation; options (render only the visible chapter, incremental repagination) are
architectural and are listed in the parking lot for owner decision. Not measured on WebView2.

## Limitations
- `\pagebreak` and `\column` need blank lines around them.
- No native (WebView2) evidence for Table/Block/Picture formatting, drag between pages, or the Artwork Library
  beyond what the CI harness covers.
- Real Windows manual acceptance and independent verification are still required.
