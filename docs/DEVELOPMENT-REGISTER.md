# Development Register

Last updated: 2026-12-25 (UTC), after the donor assessment.

## Approved decisions

All come from the owner's directive, preserved in [DESIGN-BASELINE.md](DESIGN-BASELINE.md).

| ID | Decision |
| --- | --- |
| A1 | New application foundation, identifier `com.cindrixgames.imprint`; the earlier DesignCraft-based repository stays untouched |
| A2 | Svelte 5, Tauri 2, TypeScript, CSS, and Rust where necessary |
| A3 | Fully offline; no cloud, compulsory accounts, subscriptions or telemetry |
| A4 | No SQL, SQLite or other database for Imprint's own application data, project storage, settings or indexing. The system WebView and its internals are explicitly permitted (owner directive 2026-12-25) |
| A5 | Obsidian-style vault: a project is a folder of Markdown manuscripts, JSON or YAML metadata, CSS themes, image artwork and PDF output (owner directives 2026-12-25) |
| A8 | The stack is settled: Svelte 5, TypeScript, Tauri 2, Rust where necessary. Electron is not permitted. Not to be reopened (2026-12-25) |
| A9 | Reuse working code from the owner's earlier Publisher repositories wherever practical; both stay unchanged (2026-12-25) |
| A6 | Homebrewery is the source foundation, assessed first and never imported whole |
| A7 | Milestones M0 to M5; only M0 is authorized |

## Implementation choices made in M0

Small and reversible, listed so the owner can object.

| Choice | Reason |
| --- | --- |
| Plain Svelte with Vite, not SvelteKit | One window needs no router or server framework |
| TypeScript 6.0, not 7 | The version range used by Tauri's own Svelte template |
| No Tauri plugins, commands or window permissions | Nothing needs them yet |
| Content security policy limited to local sources | Enforces the offline rule |
| Neutral placeholder icon | Avoids shipping Tauri's logo; not approved branding |

## Outstanding decisions

| ID | Question | Recommendation |
| --- | --- | --- |
| D1 | *Superseded.* The Homebrewery-only approach was approved at 00:56 UTC, then paused by the donor directive. See D8 | See D8 |
| D2 | *Closed 2026-12-25.* SQLite inside the system webview is permitted by the owner. Not to be investigated further | Nothing to do |
| D3 | How to handle `expr-eval`, which has unfixed security advisories? | Replace it during M1 with a small arithmetic evaluator or a patched fork, before opening any untrusted manuscript |
| D4 | What license should this public repository carry? | Owner's choice. Until then it grants no reuse rights |
| D5 | How should Windows installers provide WebView2? | Bundle the offline installer. Tauri's default downloads WebView2 if it is missing, which needs a connection |
| D6 | Where will Windows verification run? | An owner machine or a hosted Windows build, arranged before M1 needs PDF results |
| D8 | Which renderer architecture for M1? | Paged.js preview, marked-hbfm, Blackbox books.rs and editor; see [RENDERER-ASSESSMENT.md](research/RENDERER-ASSESSMENT.md), section 8 |
| D9 | Vivliostyle is AGPL-3.0. Accept that, or use the MIT Paged.js route? | Use Paged.js, and keep Vivliostyle as a later option only if owner accepts AGPL |
| D10 | *Closed 2026-12-25.* The owner confirmed that his own Blackbox-Publisher code may be reused and modified in Imprint | Provenance recorded in `docs/inherited/PROVENANCE.md`; no further action |
| D7 | Which page sizes matter first? | Decide before M1 styles are written; Homebrewery offers US Letter only |

## Implementation status

*Current as of the Native Windows Acceptance Remediation (2026-12-25). Earlier M0 status lines are kept in the repository history.*

| Item | Status |
| --- | --- |
| Desktop window, identity, maximize on start | Works on Windows (owner test) |
| Book create/open, chapters (add, rename, reorder by arrows and drag, remove), Markdown editor, toolbar, table dialog, undo/redo | Works on Windows (owner test) |
| Safe save, Save All, unsaved-change warnings, external-change detection and reload | Works on Windows (owner test) |
| Library folder selection, refresh, open books, remembered location | Works on Windows (owner test); Library view reworked, see defect W-04 |
| Live paginated page preview (Paged.js), source mapping, image tools, Homebrewery-derived syntax and snippets | Verified in Chromium with mocked Tauri; **failed in the Windows app** (defect W-01); fix awaiting owner retest |
| PDF viewer | Opens existing PDFs |
| PDF export | Implemented and self-verified natively on branch `feature/pdf-export` (WebView2 print-to-PDF of the Paged.js layout; native run 51911160789 at dbab501: preview, artwork and PDF scripts all PASSED, Letter/A4/A5, 180-page book 180=180 pages in reading order, offline). Not independently verified, not owner accepted. See `docs/PDF-EXPORT.md`, `docs/OWNER-ACCEPTANCE-CHECKLIST.md`. Not on the PR 1 branch |
| Print production (profiles, readiness, guides, print PDF with bleed and boxes) | Implemented and self-verified natively (run 51973067808). Not PDF/X, not CMYK; those need external conversion and verification (owner decision 2026-12-26). |
| Word (.docx) export | Implemented and self-verified natively; opened by LibreOffice (not Microsoft Word). Real Word check is on the owner checklist. |
| Export from the production portable executable | Automated in CI through the real Save dialog (run 51970905578 PASSED); owner confirmation pending |
| Windows acceptance | Not yet accepted |

## Windows acceptance defects (first owner test)

| ID | Defect | Root cause | Correction | Evidence | Status |
| --- | --- | --- | --- | --- | --- |
| W-01 | Pages pane blank; "Cannot read properties of null (reading 'insertRule')" | Tauri adds a nonce or hash to `style-src` when a page has inline styles; WebView2 then ignores `'unsafe-inline'`, the `<style>` elements Paged.js creates get no style sheet (`sheet` is null) and `insertRule` fails. Reproduced in Chromium with a nonce CSP. Not yet observed in WebView2 itself | `dangerousDisableAssetCspModification: ["style-src"]`; inline styles removed from the frame page; plain diagnostic if styles are blocked; Render is now a manual page refresh | `scripts/e2e-csp.cjs` (Chromium, nonce CSP reproduces, real CSP renders, empty stylesheet renders); `tests/preview-csp.test.ts`; native WebView2 check in CI (`NATIVE-CHECK.txt` in the artifact) | Fix awaiting owner retest |
| W-02 | Chapter actions clipped; no visible remove | Actions sat on the label line and were hidden until hover; the panel clips overflow | Actions on their own always-visible line per chapter | Chromium at 1000 px wide: 12 of 12 buttons inside the panel | Fixed in mocked run; owner retest |
| W-03 | Renaming changed only the title, not the file | Rename only edited `book.json` | `rename_section`: sanitised, unique, reserved-name-safe, case-only safe, manifest and Markdown links updated, no overwrite, rolled back if the manifest write fails | 4 new Rust tests | Fixed; owner retest. Limit: only Markdown `](path)` links are rewritten; other mentions are reported |
| W-04 | Library interface "not working as expected" (no specific symptom) | Not reproduced. Observed: the sidebar Library buttons were unlabelled icons that went to the dashboard, where the book list is below the action cards (scrollbars are hidden) | Dedicated Library view (nav item and every Open Library button) | Chromium: book card visible without scrolling | Needs owner confirmation of the original symptom |
| W-05 | Notification "Setting changed outside Imprint and was reloaded" (chapter name unverified) | The name comes from the chapter list by path; no defect found | Added a test: right chapter named after reordering; a dirty chapter is never reloaded and shows a conflict banner | `tests/app-save.test.ts` | No defect confirmed |
| W-06 | Image syntax and breaks in fenced code treated as real | The preprocessor ran on the whole text | Fences and inline code are left literal | `tests/preview-render.test.ts` | Fixed |

## Verification evidence (M0, historical)

Environment: Ubuntu 24.04 x86-64 container, Node.js 22.24.0, Rust 1.97.0, WebKitGTK 2.52.6,
Tauri 2.13.1, Svelte 5.63.0.

| Check | Result |
| --- | --- |
| `npm run check` | 0 errors, 0 warnings |
| `npm test` | 4 of 4 passed |
| `npm run build` | Succeeded |
| `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings` | Clean |
| `cargo test` | Compiles; there are no Rust tests, because there is no Rust logic yet |
| `npm run tauri build -- --bundles deb` | Produced the release binary and a 2.2 MiB `.deb` |
| Release binary startup, networking disabled | Window titled "Cindrix Imprint" opened and showed the shell |
| `npm run tauri dev` startup | Window opened; screenshot identical to the release build |
| `npm audit` | 0 vulnerabilities |

### Database inspection

*Superseded in scope by the owner's directive of 2026-12-25: only Imprint's own dependencies and storage are restricted. The webview notes below are kept as evidence.*

- **Application dependencies:** `package-lock.json` and `Cargo.lock` contain no known
  database packages. `Cargo.lock` covers all platforms, including Windows. This is
  repeated by `tests/dependencies.test.ts`.
- **System webview:** on Linux, WebKitGTK loads the system `libsqlite3` library. During
  startup it created `hsts-storage.sqlite` in the application's data folder. Imprint did not
  request this, does not use it, and cannot disable it with Tauri's private-window setting,
  which was tried. Windows WebView2 is Chromium-based and is expected to keep similar
  internal files, but that was **not checked**. See decision D2.

### Not verified

- **Windows:** nothing has been built or run there.
- **macOS:** nothing has been built or run there.
- Installing the `.deb`, and AppImage or RPM packages.
- Startup on a physical display; a virtual display was used, with WebKit's process sandbox
  turned off because the container does not support it.
- Accessibility, high-DPI and multi-monitor behavior.


### Current verification override — 2026-12-25
Windows portable launch and owner manuscript persistence tests passed; live preview at d3ade64 renders styled content but fails viewport fit and remount. Targeted lifecycle/zoom repair authorized; native interactive acceptance pending. Historical Windows-unverified statements above refer to the initial shell, not current builds.


### Renderer consolidation — owner approved, in progress
Paged.js sole active composition controller; frontend and Rust legacy PDF command retirement checkpoint. Dependency lockfile, archived script disposition, native testing and regression closure remain pending. PDF export separate and unavailable. No portable package authorized.


### Remediation Package 02 — native artwork, editing and chapter validation (2026-12-26)
Baseline 0afbba3 on PR 1 (unmerged). Detail, method and matrix: `docs/REMEDIATION-PACKAGE-02.md`.

| Item | Status |
| --- | --- |
| Artwork Library on the real Windows file system (import, drop, duplicates, insert, replace usages, remove placement, delete to `.imprint-trash`, recovery, shared and publication libraries, gallery/list, search, sort, categories, usage) | Self-verified (native WebView2 on a CI Windows runner, real disk checks). Not independently verified, not owner accepted |
| Persistence across a real restart (library, shared folder, view mode, sort, category, picture placement) | Self-verified (native, two launches). After finding RP02-IV-01 the restart launch no longer re-seeds the settings; run 51896512146, 142 passed |
| Selection, resize handles, drag between columns and pages, undo/redo, captions, Markdown authoritative | Self-verified (native) |
| Chapter mode: insert, reorder, remove, early edit, page size, margins, captions, column and page breaks, spanning table, whole-book numbering | Self-verified (native: per-chapter start pages and totals equal a whole-book render) |
| `\pagebreak` and `\column` without blank lines | Implemented; unit (`tests/breaks.test.ts`), Chromium (`scripts/e2e-breaks.cjs`) and native evidence |
| Defect N-01: preview pane collapsed to 20 px under a tall Picture Format toolbar | Fixed in `src/app.css`; found by the native run |
| Independent picture height | Deferred (unchanged) |
| Cross-chapter drag in chapter mode | Not possible by design (one chapter on screen) |
| Native 300-350 page benchmark | Not done (120-page native and 270-page Chromium results stand) |
| PR 1 mergeability | Conflict with main resolved 2026-12-26 by merge eb3189b keeping the superset workflow; automatic PR checks verified (run 51893257113). PR remains unmerged |
| Independent verification (Atlas), manual Windows acceptance (Jay) | Not done |
| RP02-IV-01 (Atlas): restart phase re-seeded library/shared settings | Resolved in the validation build (d80c30e, f1f9a9b); rerun passed; awaiting Atlas's re-check |

### IMP-007 — manuscript discovery and import (2026-12-27, branch feature/pdf-export, PR 2 unmerged)
Detail: `docs/MANUSCRIPT-IMPORT.md`. Implemented: read-only recursive discovery, import that adds only `book.json` and `.imprint/book.css`, per-document relative picture resolution (preview, PDF, Word, print readiness), nested library scan with not-yet-imported folders, visible refresh/scan reports, dialogs parented to the window with "Stop waiting". Self-verified: cargo (47), vitest (105), Chromium (mocked), native Windows run recorded in the development log. Not independently verified; not owner accepted. Open: owner acceptance with the owner's own publication folder; native folder/file dialogs are not script-drivable.

### 2026-12-29 — Owner-wide AMF activation

Jay authorized adding AMF to existing agent instruction files. `AGENTS.md` amendments: `main` — `7da7ec9f73b578f85ea5b9f18775a7cf0090a3e0`; `claude/project-thread-0o86qv` — `1f99cb5ad573e1aa949c13681de6fd8d265d107f`; `feature/pdf-export` — `0a19d569f1b41a34857188fdfd5812921f2b48ff`. AMF authority consulted at `efc82b5495dadb77e9c849c069a046a71e459f5b` (AGENTS.md, AMF.md, AMF-REGISTER.json, BCR-0001–0004); original instructions retained and exact amended file read back. Documentation only; behavioral compliance and software tests not verified. Existing Imprint design, scope and outstanding acceptance gates unchanged; no runtime network requirement or implementation work authorized.
