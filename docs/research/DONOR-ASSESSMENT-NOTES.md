# Donor and renderer assessment: working notes (unfinished)

Handover notes written 2026-12-25 (UTC), mid-assessment. These are **working notes, not the
final assessment**. The final document should be `docs/research/RENDERER-ASSESSMENT.md`, which
the register already links (decision D8) but which does not exist yet.

Labels: [Source] read in code, [Run] executed by me in this container (Ubuntu 24.04, headless
Chromium 14x via Playwright, Linux only), [Untested].

## 1. Donor repositories (both left unchanged; local read-only clones in /home/user/stormchyld2/)

### Stormchyld2/Blackbox-Publisher (public, 35 commits, no LICENSE file)
Branches: `main` 70e7a3e, `prototype/vivliostyle` 6f82248, `docs/publisher-foundation` 8448977,
`feature/publisher-workspace` **a931f3e (most complete)**, PRs 1 to 3.

- [Source] `main` and `prototype/vivliostyle`: `@vivliostyle/cli` 11.6.0, `vivliostyle.config.js`,
  `prototype/` (book.json, book.css, three Markdown files), one `node --test` manifest test, a
  Linux CI job that builds the PDF.
- [Source] `feature/publisher-workspace` (19 more commits, 2026-11-28/29) adds a real Svelte 5 +
  Tauri 2 app: `src-tauri/src/books.rs` (337 lines: open/create/save book packages, section
  management, library discovery, 12-book collection, render and bundled-engine commands, atomic saves
  with external-change detection, path confinement), `src/App.svelte` (dashboard, workspace,
  publishing center), `SourceEditor.svelte` (CodeMirror 6, Markdown/CSS, format toolbar),
  `PdfViewer.svelte` (pdfjs-dist), `scripts/render-book.mjs` (generates a JSON-only Vivliostyle
  config, supports draft snapshots, bundled browser path), `templates/`, a Windows CI workflow that
  builds a portable package (node.exe + CLI + cached Chrome + WebView2 app) and renders a PDF.
- [Run] `npm test` 1/1 pass. `svelte-check` 0 errors, 9 warnings. `vite build` ok.
  `cargo test` (books.rs) **6/6 pass**. `vivliostyle build` of the prototype with a Chromium
  executable: **5-page US Letter PDF** (Skia/PDF producer).
- [Run] Their `render-book.mjs` **fails on Linux** with a 404 for the entry files, because it passes
  absolute entry paths with cwd set to the book root. The same config with relative entry paths
  works (tested with the config outside and inside the book folder). It was written for Windows
  `\\?\` paths; its Windows CI ran in November and I could not see CI results (Actions API is blocked
  from this session).
- [Source] Storage matches Jason's vault request: `book.json` manifest, Markdown sections, `book.css`,
  `artwork/`, `exports/`. The spec is `docs/BOOK-PACKAGE-SPECIFICATION.md` on feature branch.
- [Source] Vivliostyle runs through puppeteer-core with a **separate bundled Chrome**, plus Node.
  That is not the same as WebView2 and is a packaging decision for the owner (size, offline, "hate Chromium").
- [Untested] Anything on Windows. No editing of images or artwork exists in this app. No
  pagination/reflow code of its own: all of that is Vivliostyle's.
- Reuse sketch: `books.rs` + tests (minor adaptation: rename, drop render glue), `SourceEditor.svelte`
  (minor), `PdfViewer.svelte` (minor, optional), manifest spec (direct), templates (adapt),
  `render-book.mjs` (reference only). **Licence: none stated; owner must confirm reuse** (register D10).

### Stormchyld2/Cindrix-Publisher (public, 7,611 commits, MIT OR Apache-2.0)
Fork of storytold/designcraft: pure-Rust layout engine (own paragraph composer, autoflow/Smart
Text Reflow, text wrap incl. alpha-contour wrap, PDF/X, EPUB, IDML, Markdown/DOCX import) with an
egui UI. Branches: `main` 5e10f6c15, `integration/stabilization` 37ab54282 (latest work),
a dependabot branch.
- [Source] `cindrix/GOVERNANCE.md`: "No mandatory Vivliostyle, Homebrewery, Tauri, Svelte or Node.js
  publishing runtime". `cindrix/REGISTERS.md` says Blackbox-Publisher was reviewed for design only and its
  branches were "not inspected". Its docs record owner Windows GUI testing on 2026-12-15 (owner's report only).
- [Source] Cargo.lock 864 packages, git forks of `storytold/*` pinned by revision. No wry/tao/webview.
- [Run, earlier session record, not mine] Its own ASSESSMENT.md reports: 115k-word import into 447 pages
  with no overset; **editing text in an autoflow story did not repaginate (R6), but in a Primary Text Frame it
  did (R7)**; PDF export drops overset text with only a warning; Linux debug build took 12 min.
- [Run] I started `cargo build -p designcraft-cli` (target /tmp/donor/cpt) to test pagination myself; it was
  still compiling (about 6 min in) when I stopped. **Not verified by me.**
- Fit with Imprint: it is a different architecture (native canvas, not HTML/CSS/webview). Incompatible as a
  renderer for a Svelte/Tauri webview app; useful as a **test and design reference** (wrap contours, TOC
  overset behaviour, preflight rules), and its Markdown import crate could be a Rust backend option only
  with substantial adaptation. Pinned forks make it heavy.

## 2. Renderer experiments (all in /tmp, throwaway; recreate from the descriptions)

Test document: 400 paragraphs (about 9 lines each), 5 chapters with `break-before: page`, 50 h2 headings,
a 90-row table with a header row, 8 floated 200 px circle PNGs with `shape-outside:url()`, US Letter, 0.75in
margins, page counter. Variant b inserts a large paragraph near the start.

| Engine | Where | Pages (a / b) | Lost paragraphs | Table header repeated | Wrap | Time | External requests |
|---|---|---|---|---|---|---|---|
| Vivliostyle core 2.47.2, in-page via esbuild (`CoreViewer`, renderAllPages) | [Run] Chromium | 63 / 64 | 0 / 0 | 4 pages | circle outline followed | 1.8 s | 0 |
| Vivliostyle CLI 11.6.0 to PDF | [Run] Chromium | 63 / 64 | 0 (PDF text) | yes (4) | followed | 6-7 s | n/a |
| Paged.js 0.5.0 (MIT), in-page | [Run] Chromium | 62 / 63 | 0 / 0 | 4 pages | followed, across fragments | 1.1 s | 0 |
| Homebrewery V3 parser + Blank CSS + my overflow measurer | [Run] (M0) | 45 pages from 400 paragraphs, no overflow | 0 | n/a | followed | 0.5 s | 0 |

Edit 'b' repaginated by simply re-rendering (63 to 64 pages). That is continuous cross-page reflow, but by full
re-layout, not incremental. Vivliostyle core's browser entry is not loadable as a plain script; it needs a
bundler (`import { CoreViewer } from '@vivliostyle/core'`).

**Not verified (important):** any of this in WebKitGTK or WebView2 inside Tauri; WebView2 print-to-PDF;
fonts; images from the project folder via Tauri's asset protocol (`shape-outside` needs CORS-clean images);
large manuscripts beyond 400 paragraphs; interaction with drag/resize of artwork.
The runtime thread reported similar Vivliostyle core results; I reproduced them myself.

## 3. Licensing facts to carry into the assessment
- Vivliostyle core, viewer and CLI are **AGPL-3.0** (npm metadata). Using core inside the app makes the
  combined app a derivative; distributing it would require AGPL-compatible source offer, or a
  separate commercial licence from Vivliostyle. `@vivliostyle/vfm` is Apache-2.0. **Owner decision (D9).**
- Paged.js is MIT. marked-hbfm MIT (no licence file shipped). Homebrewery MIT.
- Blackbox-Publisher: no licence file. Cindrix-Publisher: MIT OR Apache-2.0; ArtCraft marks excluded.
- Vivliostyle CLI puppeteer route bundles a separate Chrome (BSD + many third-party notices).

## 4. Direction I was converging on (not yet written up or approved)
1. Keep M0 scaffold. Vault: folder with `book.json` (+ YAML ok), Markdown sections, CSS theme, artwork/.
2. Port Blackbox-Publisher's `books.rs` (6 passing tests), manifest spec, `SourceEditor.svelte`.
3. Preview/pagination in the Tauri webview with **Paged.js (MIT)** as default; Vivliostyle core as the
   stronger-but-AGPL alternative behind the same interface. Markdown to HTML by marked-hbfm
   (Homebrewery syntax; expr-eval must go) or VFM (Apache) if Vivliostyle is chosen.
4. PDF: first try WebView2 print-to-PDF on Windows (Rust, `webview2-com` already in the tree);
   fallback is Vivliostyle CLI plus a bundled browser (which Jason dislikes).
5. Pagination overflow detection comes free from either engine; Homebrewery's lack of it was the main gap.
6. Estimate (my rough view, to be checked): original 22-38 h; donor reuse should cut M2-style storage/editor
   work by roughly a third, but PDF on Windows and WebView2 behaviour are the open risk. A fair revised range
   is about 18-32 h for the first functional version if Paged.js works in WebView2, and +8-12 h if PDF needs
   the bundled-browser fallback. **Treat as unvalidated.**

## 5. What is left
1. Finish or abandon the Cindrix-Publisher CLI build test (`cargo build -p designcraft-cli` then run
   `designcraft-cli` on `ms.md`-style input) and record pages, overset, wrap and edit repagination.
2. Run the same fixtures in a real Tauri window if possible (WebKitGTK here). Windows cannot be tested from here.
3. Try WebView2/`wry` print-to-PDF design; decide fallback.
4. Write `docs/research/RENDERER-ASSESSMENT.md` (donor classification table using the five categories
   Jason listed, Homebrewery vs Vivliostyle vs Paged.js comparison, AGPL implications, recommendation, estimate),
   fold a short pointer into HOMEBREWERY-ASSESSMENT.md, update DEVELOPMENT-LOG.md, README status.
5. Open a PR for review. Do not start M1.

## 6. Housekeeping
- Local clones: /home/user/stormchyld2/{blackbox-publisher,cindrix-publisher} (push URL set to DISABLED).
  Scratch: /tmp/donor, /tmp/hb. Both are lost with the container; fixtures are described above.
- Docs updated on this branch for Jason's 2026-12-25 "Final Architecture Clarification": AGENTS.md,
  DESIGN-BASELINE.md (superseding note), DEVELOPMENT-REGISTER.md (A4/A5/A8/A9, D1/D2 closed,
  D8-D10), README storage sentence. Check wording once more before the PR.
