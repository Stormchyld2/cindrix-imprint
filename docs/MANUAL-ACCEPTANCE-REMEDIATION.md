# Windows manual acceptance remediation (baseline f3f4ca0)

Status words: **Implemented**, **Self-verified** (this repository's automated tests, mocked-Tauri Chromium runs and the CI native WebView2 harness), **Independently verified** and **Owner accepted** (neither has happened for anything below), **Deferred**, **Blocked**. Mocked Chromium runs are not proof of native behaviour; only the native WebView2 harness (CI, Windows runner) and the owner's own Windows test count as native.

## Findings, root causes and fixes

| # | Owner-reported finding | Root cause | Fix (commit) | Evidence |
|---|---|---|---|---|
| 1 | Two-column text reordered or lost; paragraphs jump pages | Paged.js `firstOverflowingChild` tests one bounding box per block; a paragraph spanning two columns looks page-high, so the next block is pushed away | Column-aware overflow check, per-fragment rectangles (`src/preview/columns.ts`) (3e2ce40) | e2e-layout: 0 lost/duplicated/out-of-order words; native check |
| 2 | Page break / column break did nothing | Paged.js ignores inline `break-after` for pages and strips `break-*` from CSS; column breaks had never worked (the old test passed by coincidence) | Page breaks as `.page-break` class rule; column breaks inline (the one place Paged.js leaves alone) (3e2ce40, e9b8fe7) | native check: COLUMNMARK at the top of the right column; PAGEMARK on a new page |
| 3 | Column settings corrupt layout | Paged.js applies `body{column-count}` to the page box | Hoist body/html column rules into the page flow (3e2ce40) | tests/layout.test.ts |
| 4 | Tables clipped or rows missing at Fit/zoom | CSS `zoom` changes layout units, moving a row into a hidden column | `transform: scale()` (3e2ce40) | e2e-layout, native zoom check |
| 5 | Last row of a full-width table stranded off the page | Chromium moves a block within a few px of a fixed-height column bottom to another column although its box still fits | 4 px bottom slack in the overflow check (e9b8fe7) | found by the new native-harness fixture; passes after |
| 6 | Editor jumps to the top; state not remembered | Hidden CodeMirror editors reset scrollTop on every view/tab change; no persisted state | Scroll restore via ResizeObserver; `workspace.json` in the config folder, separate from manuscripts (eb1ef15) | e2e-workspace; native scroll-survives-Settings check |
| 7 | Selecting a document did not show it in the preview | No link from selection to preview | `selectDocument` reveals the document start without re-rendering (eb1ef15) | e2e-workspace |
| 8 | Clicking an image then resizing failed | (regression found by the final regression run) a page click called `selectDocument`, which scrolled the pages to the document start under the pointer | Page clicks no longer reveal (e9b8fe7) | e2e-preview 20-page test |
| 9 | Draft button did nothing | Blob `<a download>` does nothing in Tauri | Native save dialog + `export_draft` command (eb1ef15) | e2e-workspace (mocked dialog); not native |
| 10 | Default stylesheet incomplete; no stylesheet library; no discoverable Settings | Never built | Genre-neutral built-in stylesheet, library folder/dropdown/refresh/fallback, Settings view (a4affa2) | e2e-styles, native style check |
| 11 | Heading, bold/italic/list controls; generic styled blocks; snippets | Missing/unreliable | `src/lib/format.ts`, heading select, Mod-b/i, snippets (bc8e696) | tests/format.test.ts, e2e-editor |

## Layout model
Manifest `layout {columns, columnGap, columnRule, chapterStart}`, per-section `columns`/`start`, `stylesheet` ("default" or `{library:"name.css"}`). Layering: engine CSS, base stylesheet, the publication's `book.css`. A library stylesheet is stored by file name and resolved in the folder configured on each computer; a missing file falls back to the built-in stylesheet with a visible notice.

## Homebrewery
Upstream comparison, classification, provenance and parking-lot extras are in `docs/research/HOMEBREWERY-ASSESSMENT.md`, `docs/PARKING-LOT.md` and `docs/CODE-REUSE-REGISTER.md`. The Homebrewery LICENSE file could not be fetched through the allowed network; the licence (MIT) comes from its `package.json` and the earlier assessment.

## TODO tests
Seven `PENDING renderer` tests in `tests/rendering-regression.test.ts` are PDF-pipeline tests (no PDF export exists, by directive). They stay as recorded TODOs; preview-level equivalents (pagination, breaks, tables, artwork) are asserted in `scripts/e2e-layout.cjs` and the native harness.

## npm audit
One high finding: `pdfjs-dist` 5.7.284 (GHSA-hq66-cqwq-w95j, arbitrary script execution when opening a malicious PDF). It is a **production** dependency (the PDF viewer, which opens only PDFs the user chooses). Fix needs 6.x (major). No upgrade made (no unrelated upgrades); an attempted option-based mitigation does not exist in 5.7's API and was reverted. Owner decision: upgrade the viewer library, or accept the risk until PDF export work.

## Known limitations
- `\pagebreak` / `\column` no longer need blank lines around them (Remediation Package 02): the line becomes an HTML comment block that ends a paragraph or list item by itself. The Insert menu still adds blank lines, which is harmless.
- (Superseded by owner decision 2, Remediation Package 01) A `\column` in the last column of a page now moves to column one of the next page; native-checked.
- Panel-width and startup restore of `workspace.json` are verified only in mocked Chromium.
- Draft export and folder pickers are verified only with mocked dialogs.
- GM-only styling is presentation, not security. No TOC, cover pages, footnotes or `{.class}` injection (not in the approved first scope). PDF export was added later on `feature/pdf-export`; see `docs/PDF-EXPORT.md`.
- Nothing is owner-accepted; Windows acceptance needs the owner's run.
