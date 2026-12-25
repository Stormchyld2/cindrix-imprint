# Renderer and donor assessment

Date: 2026-12-25 (UTC). Status: **for owner approval; no M1 work has started.**
Stack and storage are settled (see AGENTS.md). Imprint's own data is plain files only. The system
WebView's internals (SQLite, WebView2/Chromium) are outside that rule and were not investigated.

Evidence labels used throughout:
**[Verified]** I ran it in this container (Ubuntu 24.04, Linux only). **[Source]** read in code, not run.
**[Inferred]** reasoned from the above. **[Untested]** not run anywhere. Nothing here is verified on
Windows or WebView2; no Windows machine was available.

## 1. Summary

1. Best donor: Blackbox-Publisher `feature/publisher-workspace` (a931f3e). Its Rust book package code and
   Svelte editor match Imprint's stack and vault layout, and its 6 Rust tests pass.
2. Best preview and pagination engine: **Paged.js (MIT)**, in the Tauri webview. It paginated a
   400-paragraph book correctly in WebKitGTK, the same engine family Tauri uses on Linux.
3. Vivliostyle core also worked in WebKitGTK but is **AGPL-3.0**. Keep it as an option behind the same
   interface only if the owner accepts AGPL (decision D9).
4. Markdown: Homebrewery's parser (marked-hbfm, MIT) with `expr-eval` replaced, as already approved in D1.
5. PDF is the largest unproven risk. Neither Paged.js nor Vivliostyle core makes a PDF by itself. Options in section 7.
6. Revised M1 estimate: **20 to 34 hours** if WebView2 print-to-PDF works, **+8 to 12 hours** if PDF needs a
   separate bundled browser. This is unvalidated.

## 2. What I tested

Fixture: 400 paragraphs (about 90 words each), 5 chapters with `break-before: page`, 40 `h2` headings, a
90-row table with a repeating header, 3 floated 200 px circular PNGs using `shape-outside:url()`, US Letter,
0.75 in margins, a page counter. Variant "b" inserts a 400-word paragraph near the start.
Fixtures were served from a local HTTP server (`shape-outside` needs CORS-clean images). Throwaway, not committed.

| Engine | Where run | Pages a / b | Paragraphs found | Table header repeats | Time a / b | Label |
|---|---|---|---|---|---|---|
| Paged.js 0.5.0 | WebKitGTK 2.52 (Python GTK host, Xvfb) | 141 / 145 | 400 / 400, inserted text intact | 6 pages | 3.6 s / 3.4 s | [Verified] |
| Vivliostyle core 2.47.2 (esbuild bundle) | WebKitGTK 2.52 | 71 / 73 container elements (see note) | 400 / 400, inserted text intact | 3 | 3.8 s / 4.5 s | [Verified] |
| Paged.js, Vivliostyle core, Vivliostyle CLI 11.6.0 | headless Chromium on Linux (earlier session, 63/64 and 62/63 pages for a smaller fixture) | | 0 lost | yes | 1 to 7 s | [Verified] earlier run, recreated from notes |
| Homebrewery V3 parser plus Blank CSS | headless Chromium (M0) | 45 pages | 0 lost | n/a | 0.5 s | [Verified] (M0) |

Notes:
- Variant b grew by 4 pages in Paged.js and 2 container elements in Vivliostyle: edits repaginate by
  re-running layout, which is full reflow, not incremental. **Continuous cross-page reflow: [Verified] as full re-layout.**
- The Vivliostyle container count is about half of Paged.js's. It probably counts two-page spreads;
  I did not reconcile it, so do not compare page counts between the two engines.
- Automatic pagination and the repeating table header: [Verified] in both engines. Page-counter margin box worked in Paged.js.
- **Artwork wrapping:** text followed the circle outline in Chromium [Verified]. In WebKitGTK I did not
  inspect the rendered pages visually, so wrap in WebKit is [Untested], though `shape-outside` is supported by WebKit [Inferred].
- Not run: WebView2, a real Tauri window (only WebKitGTK through a small host), fonts beyond system ones,
  manuscripts larger than 400 paragraphs, loading images through Tauri's asset protocol, PDF output from WebKitGTK or WebView2.
- Both engines made no network requests in the Chromium runs [Verified]; offline behaviour in WebKitGTK is
  [Inferred] (loaded from 127.0.0.1 only).

## 3. Homebrewery, Vivliostyle and Paged.js

| Need | Homebrewery (MIT) | Vivliostyle (AGPL-3.0) | Paged.js (MIT) |
|---|---|---|---|
| What it is | Markdown dialect plus CSS themes; a page is a fixed div | Full CSS paged-media engine, core plus CLI | Paged-media polyfill running in the browser |
| Automatic pagination | **No.** Pages are made by `\page`; overflow only found by measuring [Source, Verified in M0] | Yes [Verified] | Yes [Verified] |
| Cross-page reflow after edit | Manual | Yes, by re-layout [Verified] | Yes, by re-layout [Verified] |
| Artwork wrap | CSS float, per page | Followed contour [Verified, Chromium] | Followed contour [Verified, Chromium] |
| Running headers, page counter | Theme-specific | Full `@page` margin boxes | Most margin boxes |
| PDF | None (browser print) | CLI, needs a Chrome binary [Verified] | None (browser print) |
| Offline | Yes | Yes (core), CLI needs bundled Chrome | Yes |
| License impact | MIT | **AGPL-3.0**, section 5 | MIT |

Homebrewery stays useful as the Markdown dialect (marked-hbfm) and theme source, not as the paginator.
`@vivliostyle/vfm` (Apache-2.0) is the Markdown alternative if Vivliostyle is chosen.

## 4. Donor classification

Categories: **A** reuse directly, **B** adapt, **C** reference only, **D** do not use.
All donor repositories stay unchanged; clones were read-only and push was never used.

### 4.1 Stormchyld2/Blackbox-Publisher (public, no LICENSE file, so owner confirmation is needed: D10)

Branches: `main` 70e7a3e, `prototype/vivliostyle` 6f82248, `feature/publisher-workspace` **a931f3e**, `docs/publisher-foundation` 8448977.

| Path (on a931f3e) | Class | Notes |
|---|---|---|
| `src-tauri/src/books.rs` | B | 337 lines. Open, create and save book packages, sections, library scan, atomic save with external-change detection, path confinement. 6 tests pass [Verified]. Remove render glue (`render_book`, `bundled_engine`, `sample_pdf`). Uses `rfd`, `tempfile`, `serde_json`; no database [Source]. |
| `docs/BOOK-PACKAGE-SPECIFICATION.md`, `templates/*.json`, `templates/*.css` | B | Matches the vault layout: `book.json`, Markdown sections, `book.css`, `artwork/`, `exports/`. |
| `src/components/SourceEditor.svelte` | B | CodeMirror 6 Markdown/CSS editor with toolbar. `svelte-check` 0 errors [Verified]. |
| `src/components/PdfViewer.svelte` | B (optional) | pdfjs-dist viewer. |
| `src/App.svelte` | C | Dashboard, workspace and publishing views; layout reference. |
| `scripts/render-book.mjs`, `vivliostyle.config.js` | C | Vivliostyle CLI through a bundled Chrome. Failed on Linux with absolute entry paths (404); relative paths worked [Verified]. Windows CI exists but I could not see its results. |
| `prototype/` on `prototype/vivliostyle` | C | Built a 5-page US Letter PDF [Verified, with a Chromium executable]. |
| `.github/workflows/windows-desktop.yml` | C | Useful idea for the hosted Windows build (D6) [Untested]. |
| Vivliostyle CLI dependency (`@vivliostyle/cli` 11.6.0) | D for now | AGPL and a separate browser. |

### 4.2 Stormchyld2/Cindrix-Publisher (MIT OR Apache-2.0)

Branches: `main` 5e10f6c, `integration/stabilization` 37ab542. Pure-Rust layout engine with an egui UI, forked from storytold/designcraft.

| Area | Class | Notes |
|---|---|---|
| Whole layout engine and UI (`crates/`, `apps/`) | D | Different architecture (native canvas, not HTML/CSS in a webview); about 864 locked packages. `cindrix/GOVERNANCE.md` itself excludes Tauri/Svelte/Node runtimes. |
| `cindrix/ASSESSMENT.md` fixtures and rules (wrap contours, overset and TOC behaviour, preflight) | C | Design and test ideas. Its own report says text edits in an autoflow story did not repaginate, but did in a primary text frame [Source, not rerun]. |
| Markdown import crate | C | Possible Rust backend later, with large adaptation. |

I started a build of its CLI but did not finish it, so **nothing about Cindrix-Publisher's pagination is verified by me** [Untested].

## 5. Licensing implications

- **Vivliostyle (core, viewer, CLI): AGPL-3.0** [Source, npm metadata]. Bundling core in the app makes the
  distributed app a combined work that must be offered under AGPL, with source. Running the CLI as a separate
  process does not clearly avoid this, and Blackbox's own register warns against assuming it does. Using AGPL
  code would require releasing Imprint under an AGPL-compatible licence or buying a commercial licence from
  Vivliostyle. This is not legal advice. It is the owner's decision (D9) and also affects D4.
- **Paged.js 0.5.0: MIT** [Source]. Homebrewery: MIT. marked-hbfm: MIT, but no licence file is shipped [Source]; confirm before release.
- **Blackbox-Publisher has no licence file.** The owner controls that repository, but a reuse confirmation (D10) should be recorded.
- Cindrix-Publisher: MIT OR Apache-2.0, ArtCraft marks excluded. Reuse needs attribution.
- A bundled Chrome (for a Vivliostyle CLI PDF route) carries its own BSD and third-party notices.

## 6. Risks that remain open

1. **Windows and WebView2 are untested.** Paged.js should behave the same in WebView2 (Chromium) as in my Chromium runs [Inferred].
2. Real Tauri window, asset protocol images, and `shape-outside` CORS: [Untested].
3. Performance at book scale (2,000 paragraphs or more) is [Untested]. Full re-layout cost grows with length.
4. WebKitGTK versus WebKit on macOS differ; macOS is out of scope for now.
5. Fonts: embedding rights and offline font files need a per-book policy.

## 7. PDF options

| Option | Offline | Chromium dependency | Status |
|---|---|---|---|
| A. WebView2 print-to-PDF through the Windows webview (Rust `webview2-com`) | Yes | Uses the system component the owner already allowed | [Untested]. Needs a Windows run. |
| B. Vivliostyle CLI plus a bundled Chrome | Yes | Separate Chromium, which the owner dislikes; adds size | CLI [Verified] on Linux; AGPL |
| C. Pagination in the app, PDF from printing the paginated pages through the system print dialog | Yes | None extra | Works as a fallback, but quality depends on the OS |

Linux has no equivalent of A in Tauri; WebKitGTK print-to-PDF would need a separate test.

## 8. Recommended M1 approach (for approval)

1. Keep the M0 scaffold and the vault structure (`book.json`, Markdown sections, CSS theme, `artwork/`, `exports/`).
2. Port `books.rs` with its tests and the `SourceEditor.svelte` from Blackbox-Publisher after the owner confirms reuse (D10).
3. Markdown to HTML with marked-hbfm plus a thin Imprint layer; replace `expr-eval` first (D3).
4. Live preview: Paged.js behind a small `Paginator` interface in the Tauri webview. Vivliostyle core can sit behind the same interface later, only if AGPL is accepted.
5. PDF: build option A first on a Windows run as the first M1 deliverable, because it decides the estimate. Fall back to B or C only if A fails.
6. Add the fixture used here as a regression test (400 paragraphs, table, circle wrap).
7. No SQL or database anywhere in Imprint's data layer. Not started: images editing, advanced themes, EPUB.

### Revised estimate (unvalidated)

| Work | Hours |
|---|---|
| Vault and Rust package code (port, rename, tests) | 3 to 5 |
| Editor and file tree (port, adapt) | 3 to 5 |
| Markdown parser plus `expr-eval` replacement | 3 to 5 |
| Paginated preview, artwork wrap, fixtures | 6 to 10 |
| PDF export via A, with Windows verification | 5 to 9 |
| **Total (A works)** | **20 to 34** |
| Extra if PDF needs a bundled browser (B) | +8 to 12 |

The earlier estimate was 18 to 32 hours. It rose because pagination in the real webview and PDF are now seen as
the main work, not storage or editor code.

## 9. Decisions only the owner can make

- D9: Paged.js (MIT, recommended) or Vivliostyle (AGPL).
- D10: Confirm Blackbox-Publisher code may be reused.
- D6: A Windows machine or hosted build for the PDF test, needed in the first week of M1.
- D4: Repository licence; D5: WebView2 install method; D7: first page sizes.
