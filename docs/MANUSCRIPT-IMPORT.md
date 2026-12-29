# Manuscript discovery and import (IMP-007)

Status: **Implemented, self-verified (see Evidence). Not independently verified. Not owner accepted.**

## Finding

The owner pointed Imprint at an existing publication folder (one Markdown file per chapter, artwork in its own folder) and was told
"No valid book packages were found in this folder." Cause: Imprint understood exactly one layout, its own package
(`book.json` + `manuscript/…` + `artwork/`). `scan_library` looked only at immediate child folders that contained `book.json`;
`read_book` refused anything else; and every picture lookup was hard-wired to a top-level `artwork/` folder, so even a
hand-written `book.json` would not have shown pictures kept anywhere else.

Related defects, investigated in the shared state and handlers rather than assumed to be unwired buttons:

| Report | Cause found | Change |
|---|---|---|
| Dashboard and Library "Refresh Library" show nothing | The result was only a line in the small status bar, and a scan that found the same books changed nothing visible. | Visible scan report in the screen ("Scanned <folder> at <time>: N books, M folders checked; X new, Y gone; K folders with Markdown not imported yet") with a short spinner. |
| "Change Library Location" works from Dashboard, not from Library | Same handler, but `busy` stayed true if a native folder dialog never returned. `rfd` dialogs were opened with no parent window, so a dialog could open behind the maximised app and the shared `busy` flag then disabled every button. | Every dialog command now takes the window and sets it as the dialog parent. A pending dialog shows "Waiting for the folder dialog… It may have opened behind this window. [Stop waiting]"; Stop waiting always frees the buttons. |
| Dashboard action cards unresponsive until restart | The same stuck `busy` flag (all cards use `disabled={busy}`) after a dialog that was cancelled or hidden. | Same fix (parent window + Stop waiting). Dialog results from an abandoned wait are ignored. |

## Behaviour

* **Dashboard → Import manuscript folder** and **Open Markdown file**; **Library → Import…** next to every folder that holds
  Markdown but no `book.json`. Nothing is imported automatically.
* The scan is read-only: nested folders to depth 12, hidden folders, `node_modules` and links skipped, natural ordering
  (`chapter 2` before `chapter 10`). Each Markdown file gets its first heading as title, a word count and its picture references.
* Picture references are resolved **from the Markdown file that contains them** (`../art/a.png`, `pics/a%20b.png`, `<pics/a b.png>`,
  `<img src>`, query/fragment stripped, case-insensitive on Windows). Imprint's own root-relative `artwork/x.png` still works.
  Each reference is reported as found, **missing**, **outside** the folder (not used) or **web** (left alone; Imprint is offline).
  A missing picture never rejects the import.
* A file whose headings repeat the titles of other files is flagged as a consolidated manuscript and left unselected, so content is not duplicated.
  The author can select, deselect, rename and reorder files. Opening a single `.md` file scans its folder but preselects only that file.
* Import writes only `book.json` and `.imprint/book.css` (create-new; refused if `book.json` exists, in which case the folder is opened as a native book).
  **Source Markdown, artwork and folder layout are never modified.** Sections keep their original relative paths at any depth.
* Pictures are indexed per publication (`list_images`, any folder) and each document is normalised **in memory** (`src/lib/image-resolve.ts`) before
  preview, PDF, Word and print readiness; the Markdown on disk is not rewritten. Native packages are unaffected (identity transform).
* No database: all state is `book.json`, `.imprint/book.css` and the existing settings JSON.

## Deliberate limits

* One publication per folder root (the app expects `book.json` at the root); a folder holding several novels is imported as one publication and the author deselects files.
* The native open dialogs (folder and file) cannot be driven by a script. The native check enters through the library's Import… button, which calls the same scan and import commands the pickers call.
* Word/PDF behaviour of imported books is the existing export code; the change only feeds it resolved picture paths.

## Evidence

| Check | Result |
|---|---|
| `cargo test` (9 fixture tests in `manuscripts.rs`, nested-library test in `books.rs`) | 47 passed. Fixtures: standalone file; nested chapters with arbitrary folder names; relative pictures from different levels; consolidated manuscript beside chapters; missing / outside / remote pictures; spaces and Unicode names; existing native package; unrelated/hidden/unsupported files; refused imports write nothing. Every test compares source bytes before and after. |
| `npx vitest run` (`tests/image-resolve.test.ts`) | 105 passed |
| Chromium with mocked Tauri (`scripts/e2e-import.cjs`) | UI flow, ordering, warnings, refresh feedback, location change from the Library screen, Stop waiting. Mocked: not native proof. |
| Existing Chromium suites (artwork, print, pdf-export, docx-export, layout, preview) | still pass after the image-resolution change |
| Native Windows (`scripts/native-import-check.cjs`, real WebView2 and file system, source files SHA-256 hashed) | see the build report of the final run (recorded in `docs/DEVELOPMENT-LOG.md`) |
