# Development Log

Entries are in chronological order. Each records what was completed, the commits, and known
limitations.

## 2026-12-25 (UTC) — M0, Repository Foundation

The repository was empty when work began: no commits and no branches.

| Commit | Work |
| --- | --- |
| `a0e27f3` | README, guardrails, design baseline, roadmap and parking lot |
| `ab4d76b` | Svelte 5 and Tauri 2 application, placeholder icon and smoke tests |
| `1223da2` | Homebrewery source assessment |
| The commit adding this entry | Development register and this log |

**Verification:** see [DEVELOPMENT-REGISTER.md](DEVELOPMENT-REGISTER.md#verification-evidence).

**Known limitations**

- The application only opens a window. No publishing feature exists.
- Nothing has been built or tested on Windows or macOS.
- The Linux system webview creates its own SQLite file (decision D2).
- The icon is a placeholder, and the repository has no license.
- Pagination and overflow results come from a throwaway probe in Chromium on Linux, not from
  Imprint or Windows.

**Next:** stopped for owner review. M1 is not authorized.

## 2026-12-25 (UTC): Donor and renderer assessment

Added `docs/research/RENDERER-ASSESSMENT.md`: donor classification, Paged.js vs Vivliostyle vs Homebrewery comparison (tested in WebKitGTK on Linux; nothing on Windows), AGPL notes, recommended M1 approach and revised estimate. M1 not started; waiting for owner approval of D8 to D10.

## 2026-12-25 (UTC): Blackbox-Publisher application migrated

Imported the application from Stormchyld2/Blackbox-Publisher `feature/publisher-workspace` (a931f3e) as the
foundation (see `docs/inherited/PROVENANCE.md`), rebranded it, and merged dependencies. Checked on Linux only:
`npm run check` (0 errors, 8 warnings), `vitest` 3 passed, `node --test` 1 passed, `cargo test` 6 passed, the
debug app builds and launches under Xvfb and shows the Imprint dashboard and editor workspace.
Not working or not verified: PDF preview and export (the inherited engine expects a Windows portable package with
node.exe and a bundled browser, so the app shows "Engine Offline"), anything on Windows, native file dialogs.
The preview is still the inherited PDF preview; the paginated HTML preview is the next assignment.

## 2026-12-25 (UTC): Migration closure

- Merged `main` into the migration branch (README conflict; main's direction text kept).
- `docs/inherited/MIGRATION-REGISTER.md` accounts for all 45 Blackbox files (10 identical, 6 modified, 8 relocated,
  13 replaced by Imprint equivalents, 8 omitted); originals are archived inactive under
  `docs/inherited/blackbox-publisher-a931f3e/`; `npm run verify:migration` checks the register.
- Merged missing safeguards from the Blackbox `AGENTS.md` and `CODING-GUARDRAILS.md` into `AGENTS.md`.
- Added `docs/CODE-REUSE-REGISTER.md`, `docs/PLUGIN-REGISTER.md`, `docs/CONTRADICTION-REVIEW.md`,
  `docs/RENDERING-REGRESSION.md`, `docs/WINDOWS-PACKAGING.md`.
- Windows workflow: Portable ZIP (default), Installer or Both; runs on pull requests as the single CI. Renderer-dependent
  regression tests recorded as pending; the Windows path normaliser is extracted and unit-tested.
- Inherited window settings restored (maximized, 900x600 minimum).

Windows evidence (GitHub Actions, windows-latest): run 51708023570 (portable, commit b5411d5) passed type-check, vitest, `cargo test`
(6 of 6) and the build; the ZIP was extracted to a new folder and `cindrix-imprint.exe` was still running after 15 s with
window title "Cindrix Imprint". Artifact `cindrix-imprint-windows-portable` (3.4 MB: exe, README, BUILD-INFO, licence lists).
Not verified: using the app, offline operation on a clean machine, behaviour without WebView2. This is a development build with no PDF engine.

## Remediation checkpoint (PR 1, from 2151f5b)
Done and tested (vitest 11, cargo 14, migration register): verified save (temp file, exact read-back, real path shown), Save / Save All / Ctrl+S / Ctrl+Shift+S, per-document dirty dots, close guard (Rust `CloseRequested` plus dialog), external-change check on focus with conflict banner and reload, `reload_book`, chapter panel (add, rename, up, down, remove keeps file, drag-and-drop via `manage_section` `move`), icon toolbar, table dialog, library open/change/refresh with remembered location in `settings.json`, steel blue CSS variables, hidden scrollbars, honest "no live preview / PDF export" wording, explicit window maximize in setup, workflow uploads the folder (no nested ZIP).
Save-failure root cause: not reproduced on Linux; found no Ctrl+S binding, saves only for the selected tab, CRLF rewritten to LF, saved path never shown. Unverified on Windows.
Outstanding: Windows retest by owner; live manuscript preview (Paged.js) and PDF export (WebView2) are the next rendering assignment, not part of this one.

## Live page preview checkpoint (PR 1)
Authorized by the owner after the remediation round. Done, with evidence from a real run (Chromium via Playwright against the built front end, Tauri calls mocked; not run in the Windows app yet):
- Right pane "Pages": Paged.js 0.5.0 (MIT) renders the Markdown of every section plus the book CSS into paginated pages in an iframe, from the unsaved editor text, debounced (350 ms), latest-wins (the render in flight is destroyed), double-buffered, restoring the reading position. Typing text appeared in the pages without saving. The old PDF pane is now the separate "PDF viewer" tab. No PDF is generated for the preview.
- Bidirectional: every block carries its source line (`data-src`). Clicking page text moves the editor cursor to that line; moving the cursor scrolls and highlights the block in the pages. Pages are derived only; all edits go through the Markdown text and the normal safe-save path.
- Images: drop from Explorer (copied into `artwork/` by `import_image`, never overwrites, original untouched), drag from the sidebar Artwork list, `![alt](artwork/x.png){width=40 align=left wrap=off rotate=90 crop=t,r,b,l}` in the Markdown (relative paths). Clicking an image in the pages opens width, align, wrap, rotate and crop controls that rewrite only that attribute block. Rotate and crop are CSS-only. Text wraps around left/right images (float).
- `dragDropEnabled` is now false in `tauri.conf.json`: on Windows the native file-drop handler otherwise blocks HTML5 drag and drop (it would have broken the chapter drag reordering as well).
Editable page workspace (second checkpoint): on-page selection with corner resize handles, drag to move (drops before/after the block under the pointer; left/right third sets alignment), Delete to remove, drop from Explorer or the Artwork list onto the pages, double-click a paragraph to edit its Markdown in place, tools panel for width, align, wrap, spacing, rotate, crop and anchor (with text, or fixed to page N with x/y that overlays the page without reflowing). `\pagebreak` on its own line is a manual page break; page size, margins and CSS are untouched. Every change is a single editor transaction (Undo works; cursor, scroll and unsaved text are kept). A float between blocks made Paged.js hang at some page boundaries, so floated images are emitted at the start of the next paragraph.
20-page acceptance run (`scripts/e2e-preview.cjs`, Chromium, Tauri calls mocked; 26 pages, 12,000 numbered words): insert on page 5, half-page (55% of the content height), resize by handle, move to page 8 aligned right, remove, undo, on-page text edit: all passed with no lost, duplicated, out-of-order, clipped or covered words; removal restored the original Markdown byte for byte.
Outstanding / not verified: nothing was run in the Windows app (WebView2); crop is numeric only; moving an image to another chapter by dragging is not supported (use the Artwork list); fixed-page images overlay text by design; fenced code containing image syntax would render as an image; native WebView2 PDF export not started.

## Homebrewery round checkpoint (separate from the live preview commits)
Assessment: `docs/research/HOMEBREWERY-ASSESSMENT.md`. Added `{{...}}` blocks and spans, `:::`, `\page`, `\column`, extended tables, definition lists, sub/superscript, and an Insert menu with neutral Markdown and CSS snippets (callout, sidebar, reference box, breaks, page numbers, running header, columns, background, fonts). GUI run (`scripts/e2e-homebrewery.cjs`): all steps passed, incl. no lost words, click-to-source on a callout, Save All, reopen from the saved files. Attribution: `docs/CODE-REUSE-REGISTER.md`, `docs/third-party/`. Not done / for owner: `{.class}` injection and variables (design change), emoji/icon fonts (D&D assets), Windows run.

## Native Windows acceptance remediation (from de61538)
Defects, causes, fixes and evidence: `docs/DEVELOPMENT-REGISTER.md`, section "Windows acceptance defects". Verification: Chromium with mocked Tauri (`scripts/e2e-preview.cjs`, `e2e-homebrewery.cjs`, `e2e-csp.cjs`) is **not** proof of native behaviour; the first Windows test failed although these passed. The Windows workflow now starts the real app, attaches to its WebView2 through the remote-debugging port and runs `scripts/native-preview-check.cjs` (pages appear, typing updates, manual Render, source mapping); the result is `NATIVE-CHECK.txt` in the artifact and a failed check fails the run. Interactive acceptance on Windows is still the owner's. Not done by design: PDF export, class/variable injection, statblocks.


## 2026-12-25 — Owner-authorized preview lifecycle and viewport repair
Windows owner evidence at d3ade64: styled pages render but are horizontally clipped; hiding/reopening Pages or switching PDF tabs leaves a blank pane. Source review found scheduler retaining a detached host. Rebind scheduler to host lifetime; cancel disposed jobs and bound message waits; use Homebrewery-inspired CSS zoom on derived pages, fit width/page and explicit zoom; isolate viewport from body column geometry; hide vertical scrollbar in iframe; remove unavailable sample PDF test button (Open PDF retained). Homebrewery reference: naturalcrit/homebrewery eafaba4 client/homebrew/brewRenderer/brewRenderer.jsx and .less; Obsidian public API lifecycle only, no proprietary code reused. Native verification remains outstanding; no claim of Windows acceptance. Existing native CDP attachment failure not repaired in this checkpoint.


## 2026-12-25 — Native validation gate
Owner requires successful native validation before another test build. Fixed-port CDP attachment repeatedly failed; root cause not established. Try isolated WebView2 profile and dynamic port discovery, add native fit/zoom/remount checks and failure diagnostics. Portable artifact only on successful validation. Explicit round name independent of PR title. No Vivliostyle cleanup. Execution pending.


## 2026-12-25 — Separate validation from packaging
Run 51802914743 launched and maximized Imprint, but WebView2 process command line lacked the requested remote debugging flags; DevToolsActivePort was absent. Owner approved validation-only PR workflow, explicit manual packaging after native success. This checkpoint changes workflow sequencing only; CDP attachment remains unresolved. Renderer consolidation approved and queued, not implemented.


## 2026-12-25 — Renderer retirement checkpoint 1
Remove obsolete frontend PDF refresh, readiness and render commands; remove backend renderer discovery, subprocess and sample PDF commands. Preserve book and artwork operations, PDF.js viewer and existing Paged.js scheduler. Scheduler reports actual lifecycle status to shared header and publishing center. PDF export explicitly disabled. Dependency/script retirement and native validation pending; no claim of completion.


## 2026-12-25 — Renderer retirement checkpoint 2
Removed root Vivliostyle CLI dependency and pruned lockfile graph from 903 to 205 reachable package entries (including root), preserving retained locked versions and metadata. All required dependency edges resolved in static traversal; npm ci validation pending. Archived original and modified CLI scripts and unchanged configuration; updated migration register. No PDF export replacement or portable package.


## 2026-12-25 — Native CDP validation checkpoint
Tauri 2.13.1 / Wry 0.58.2: validation-only Cargo feature and window config, programmatic arguments preserving observed Wry defaults, isolated target directory, nonzero loopback port, endpoint-first attachment, three exit categories and process diagnostics. Production builds use the normal config and target directory. Runner token groups captured; alternate elevation not tested. Native compilation and execution pending. Port allocation has a release-to-launch race; bounded bind-conflict retry remains pending.


## 2026-12-25 — Native preview validation passed; stabilization batch
Run 51807816238 at acfa318: npm ci, Svelte/TypeScript, six frontend test files, migration verification, 19 Rust tests and native validation passed. Real WebView2 CDP attached; four pages / 5487 characters rendered in 126 ms; live unsaved edit, manual refresh (84 ms), 54 source mappings, Fit Width, Fit Page, 100% zoom, PDF tab return and preview remount passed. Zero native page/console errors. Production packaging skipped. Frontend CodeMirror TextTile.coordsIn / LayerView.measure emitted missing Range.getClientRects exceptions in JSDOM; test-only missing geometry shims added, not a renderer change. Manual refresh now requires a different completed visible frame. Active reuse and packaging documentation reconciled; retired dependency tripwire and production binary marker check added. Marker check is a targeted safeguard, not a comprehensive binary audit. New batch validation pending; owner acceptance, full native artwork tests, PDF export, clean-machine behavior, alternate elevation and port bind retry remain outstanding.

## 2026-12-25 — Manual acceptance remediation (WP1–WP6)
Baseline f3f4ca0. Commits: 3e2ce40 layout/pagination, eb1ef15 workspace state/navigation/Draft, a4affa2 stylesheets/Settings, bc8e696 editing controls/snippets/Homebrewery comparison, e9b8fe7 native harness fixtures plus three defects they exposed (column breaks, stranded table row, click-reveal), 54ff70f audit note. Details and evidence: docs/MANUAL-ACCEPTANCE-REMEDIATION.md.

## 2026-12-26 — Remediation Package 02: native artwork, editing, chapters, breaks
Baseline 0afbba3. Commits: 7da3596 (native seed hook, native artwork/chapter script, break comment blocks), 454c748 (e2e-breaks), 7ca1e7c, 4d9d232, 37614e8, f63cdb2, 8d77151, 946857b, 5bc5c60 (native script and CI fixes; preview-pane CSS fix N-01).
Method: validation-only build seeds a real library and shared folder on the runner disk; `scripts/native-artwork-check.cjs` drives the real WebView2 over CDP and reads the disk with node; two launches with one profile (workflows, then a real restart).
Result at 5bc5c60 (run 51888979839): 140 checks passed, 0 failed, in both launches. Earlier runs failed on harness mistakes (hidden-editor selectors, CSP blocking waitForFunction, virtualised editor, unsaved replace, scroll not sticking for the cross-page drag, `library.json` counted as artwork) and on real defect N-01, all corrected and rerun.
Local: vitest 74 passed + 7 todo, cargo test 27 passed, svelte-check/tsc 0 errors, all Chromium e2e suites passed.
Break syntax: `\pagebreak`/`\column` lines become HTML comment blocks before parsing, so no blank line is needed; code fences stay literal.
Limitations: see `docs/REMEDIATION-PACKAGE-02.md`. Mocked Chromium tests are not native proof; native evidence is from a CI runner, not Jay's machine. No independent verification or owner acceptance claimed.

## 2026-12-26 — PR 1 conflict with main resolved (owner approved)
`main` gained b54e96e adding `.github/workflows/windows-build.yml` (add/add conflict). Comparison: main's file is a strict subset of the branch's (the branch adds 44 lines, main adds none that the branch lacks; same triggers incl. `pull_request` to main, same inputs, same packaging). Resolution: merged main into the PR branch (merge commit eb3189b, no force-push, `main` not modified) keeping the branch's workflow, which preserves native validation, the artwork/chapter native check, portable packaging, production safeguards, diagnostics and validation-only feature isolation. Automatic pull_request check run 51893257113 on eb3189b: success, 140 native checks passed, 0 failed. PR not merged; no acceptance claimed.

## 2026-12-26 — RP02-IV-01 (Atlas): restart phase re-seeded settings
Seeding in the validation build ran on both launches, so the two restart persistence checks proved nothing. Fix in d80c30e and f1f9a9b: `IMPRINT_VALIDATION_SEED` set for phase 1 only; phase 2 asserts it is unset; chapter file SHA-256 compared across the restart; whole-editor scroll compared with every saved line. Run 51895199756 (persistence passed unseeded; my first editor assertion failed) then run 51896512146: 142 passed, 0 failed. Production code unchanged, so the portable build (51890723365, d180cda) stands. PR not merged; no owner acceptance claimed.

## 2026-12-26 — PDF export and consolidated acceptance build (branch feature/pdf-export, PR 2)
Baseline 2c18f23 (PR 1 head). Design and limits: `docs/PDF-EXPORT.md`; owner checklist: `docs/OWNER-ACCEPTANCE-CHECKLIST.md`.
Implementation: same body and stylesheet as the preview go to a hidden second window running Paged.js; Rust calls WebView2 `PrintToPdf` to a temporary file beside the destination, validates it, then moves it (replace only after the owner confirmed). Cancel, progress, actionable errors, no silent overwrite.
Defects found by real PDF checks and fixed: E-01 (a paragraph filling column one was deferred behind later text), E-02 (last table row lost in print: thead repeated per column), E-03 (found by the native 180-page book; the live preview had the same fault: the bottom margin of a block ending column one flagged it and Paged.js deferred a later block; fixed in `src/preview/columns.ts`, verified by a local font-size sweep).
Native Windows evidence (CI runner, not Jay's machine, no independent verification): run 51901254311 (first export run, reporting bug in the script), run 51905223190 at e0ad4f7 (Letter 12, A4 12, A5 26 pages equal to the preview; sizes, words once, order, caption, image, 90 table rows, page numbers, headers, mirrored margins, column and page breaks, embedded fonts; conflict, replace, missing folder, read-only, locked file, dialog cancel, cancel mid-export, no temp files; 180-page book exported in 2.5 s, all 50400 words once; opens in the built-in viewer; no external request), run 51906986496 (only failure: reading order, traced to E-03). Run 51910108196 (4a94955) caught a regression of the first fix (a table row clipped in the two-column preview check), so the relaxation was limited to paragraphs. Run 51911160789 at dbab501: native preview, artwork phases 1 and 2 and the PDF script all PASSED (Letter 12, A4 12, A5 25 pages; 180-page book 180 pages, 50400 words once, reading order, opens in viewer, no external request). Self-verified only.
Local: vitest, cargo test, svelte-check, all Chromium e2e suites passed after the fix; mocked Chromium is not native proof.
Limitations: Windows only; one page size per PDF; fonts as installed; section export numbers pages from 1; no bleed or PDF/X; not automated: export from the assembled portable package, extended-length paths, mixed page sizes (3 pending todos).

## 2026-12-26 — Consolidated portable build (PDF export)
Build commit dbab501 (branch feature/pdf-export); later commits are documentation only. Workflow run 51912653618 (success): https://github.com/Stormchyld2/cindrix-imprint/actions/runs/51912653618. Artifact `cindrix-imprint-windows-portable` (extracted folder, no nested ZIP), GitHub artifact SHA-256 (digest of the downloaded ZIP) 310199e656d5f80a50aa01f3d1888e304f29ae6a55eb37246a0753609da19ed8, 3,900,709 bytes. Artifact `native-preview-diagnostics` (exported test PDFs, SHA256SUMS.txt) SHA-256 823daa1c5859224371e14e6fc54b46fbeb770d769eb1262387578cd824aa831b. Digests come from GitHub's artifact API; this environment cannot download artifacts, so no independent hash of the extracted files was computed. Self-verified only; not independently verified, not owner accepted. Export from the assembled production package is not automated (validation runs use the validation build).

## 2026-12-26 — Final functional completion, print-aware assembly, Word export (branch feature/pdf-export)
Done and self-verified locally (Chromium with mocked Tauri, vitest 95, cargo test 33): extended-length path tests (native run 51958692981 passed the \\?\ destination of 317 characters), a dead disabled "Export PDF" button and two stale "export unavailable" messages removed, production-executable export check written (UI Automation drives the real Save dialog; first run found WebView2 exposes no accessibility tree, harness now asks for it), printer profiles with sourced presets (KDP paperback and hardcover, DriveThruRPG/Lightning Source, IngramSpark, Lulu, Mixam) and continuous print-readiness checks in the Publishing center with confirmation before a profile changes trim, bleed or margins, saved in book.json `print`; editable Word export (`docx` library) with native save and write, selection of chapters, optional table of contents, compatibility warnings; native Word checks and a LibreOffice compatibility step added to CI (not yet run natively when this entry was written).
Not done yet: PDF/X-1a and PDF/X-4 (waiting on the owner's decision about bundling AGPL Ghostscript; no open-source independent PDF/X validator was found), bleed and trim boxes in the PDF, ICC and ink-coverage preflight, preview guides, 300–350 page PDF test, Word verification in Microsoft Word itself.
Mixed named page sizes: the layout engine uses one page size for the whole book in both preview and export (proved by e2e-pdf-export); per-section page sizes are not an approved feature and are not implemented.

## 2026-12-26 — Print production, Word export, final reconciliation (branch feature/pdf-export)
Owner decisions applied: no native PDF/X engine, no Ghostscript, no separate editions (16:06 UTC); external PDF/X conversion by the owner; every printer requirement stays on the profile. The PDF/X prototype (colour stage, output intent, lcms2) was built, tested and then removed; `page_boxes.rs` (trim/bleed/crop/media boxes, `lopdf` MIT) remains. Requirements Imprint cannot meet or check (PDF/X, CMYK, ICC/output intent, ink, pure-black text, flattened transparency) are listed as "cannot verify: needs external conversion or verification" and are never reported as passed.
Delivered: printer profiles with sources (KDP paperback/hardcover, Lightning Source/DriveThruRPG, IngramSpark, Lulu, Mixam, generic, custom) saved in book.json; continuous readiness checks; profile change confirmation; print guides in the preview (never exported); print PDF export with per-edge bleed and page boxes; Word export (complete, per chapter, selected) with KDP trim and mirrored margins and a bleed warning; production-executable export check in CI (real Save dialog via UI Automation and keystrokes).
Native evidence: validation run 51973067808 (commit 82dde2f): launch and preview checks, artwork and editing checks, native PDF check (Letter/A4/A5, destination conflicts, extended-length path, 180-page book, Word 110 chapters / 92,400 words, print PDF: 20 pages with 20/20 trim and bleed boxes, 6 x 9 in trim, bleed only on the top, bottom and outside edges, 2630/2630 words once and in order) all PASSED; LibreOffice opened native-fixture.docx (11 pages) and native-large.docx (329 pages) with every word once and in order. Production executable export: run 51970905578 PASSED (production-export.pdf, 38,767 bytes, words present, fonts embedded). LibreOffice is not Microsoft Word. Nothing here is independent verification or owner acceptance.

## 2026-12-27 — IMP-007 manuscript discovery and import (branch feature/pdf-export)
Problem, cause and design: `docs/MANUSCRIPT-IMPORT.md`. Source files are never modified; import adds only `book.json` and `.imprint/book.css`.
Native evidence: validation run 52131932680 (commit 45bff67) passed 26 of 27 import checks; the one failure was a test fixture error (a picture path with a space written without angle brackets), fixed in the fixture. Final portable run 52133475330 (commit fc626fa39029115c3322c55fa24577ece8061607, success): native import check PASSED (25 checks on the real app and file system: discovery, refresh feedback, folder added after launch, natural ordering, consolidated file flagged, missing/unsupported reported, only book.json and .imprint/book.css added, SHA-256 of every source file unchanged, pictures from different folder levels rendered in WebView2, save to the original chapter file, standalone file import, imported books listed after refresh), plus the native PDF/Word checks and production export check. Artifact `cindrix-imprint-windows-portable` id 17986641251, digest sha256:edbd08d6edbd5cd80555e8f2fd88c9429909ef446ca02e4ee68056d9c0a1fa49.
Not covered natively: the OS folder and file pickers (a script cannot drive them; the check enters through the library's Import… button, which calls the same scan and import commands) and the Change Library Location dialog (Chromium-mocked, and parent-window and Stop-waiting logic reviewed in code only). Not independently verified; not owner accepted.

## 2026-12-29 — AMF agent instruction activation

Owner-authorized addition to `AGENTS.md`: `main` — `7da7ec9f73b578f85ea5b9f18775a7cf0090a3e0`; `claude/project-thread-0o86qv` — `1f99cb5ad573e1aa949c13681de6fd8d265d107f`; `feature/pdf-export` — `0a19d569f1b41a34857188fdfd5812921f2b48ff`. AMF authority consulted at `efc82b5495dadb77e9c849c069a046a71e459f5b` (AGENTS.md, AMF.md, AMF-REGISTER.json, BCR-0001–0004); original instructions retained and exact amended file read back. Documentation only; behavioral compliance and software tests not verified. No code, package or acceptance state changed; PRs remain unmerged.
