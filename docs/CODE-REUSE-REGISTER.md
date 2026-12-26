# Code reuse register (active)

Records every donor or third-party component adapted into Imprint: exact source and revision, reused files,
dependency closure, copyright and licence provenance, modifications, and test and verification status. Required
by AGENTS.md before donor code is adapted. The original Blackbox-Publisher register (Catalyst and LithoMark
candidates) is preserved as historical research in
`docs/inherited/blackbox-publisher-a931f3e/docs/CODE-REUSE-REGISTER.md`; **its candidates are not approved
implementation work.**

## R1. Blackbox-Publisher application

| Field | Entry |
|---|---|
| Source repository and revision | `Stormchyld2/Blackbox-Publisher`, branch `feature/publisher-workspace`, commit `a931f3e449d1f7808ce7f4e1685c19cb0ecf71e3` |
| Authorization | The owner's own code; reuse and modification authorized 2026-12-25 (register D10 closed) |
| Reused files | All 45 source files are accounted for in [inherited/MIGRATION-REGISTER.md](inherited/MIGRATION-REGISTER.md) (8 identical, 6 modified, 8 relocated, 14 replaced, 9 omitted) |
| Dependency closure | npm: `codemirror` 6 with `@codemirror/*`, `pdfjs-dist` 5, `lucide-svelte`. Cargo: `serde`, `serde_json`, `rfd` 0.15, `tempfile`. Locked in `package-lock.json` and `src-tauri/Cargo.lock` |
| Licence provenance | Blackbox code has no licence file; the owner authorized reuse. Third-party: CodeMirror (MIT), pdf.js (Apache-2.0), lucide-svelte (ISC), serde and tempfile (MIT or Apache-2.0), rfd (MIT). The former `@vivliostyle/cli` (AGPL-3.0) and CLI implementation are retired from active dependencies and commands; historical source is preserved in the inherited archive. A generated notice list is built into the portable package by the Windows workflow (not a legal review) |
| Assets | The Blackbox logo is archived only and not used. Fonts and icons were not checked for redistribution rights; the application icon is a placeholder |
| Modifications | Branding, template ids, sample-series naming, `lib.rs` command registration, window settings, extracted `scripts/path-normalize.mjs`. Details per file in the migration register |
| Tests and verification | Linux: `npm run check` (0 errors, 9 warnings), vitest, `node --test` prototype test, `cargo test` 6 of 6, debug build launches. Windows: CI run 51708023570 (commit b5411d5) passed check, tests and `cargo test`, built the app, and the extracted portable ZIP was still running after 15 s; using the app was not tested. PDF preview and export: not working (engine not packaged) |

## R2. Paged.js (active) and Vivliostyle core (historical evaluation)

The historical comparison in `experiments/live-preview/` is not part of the application build. Paged.js 0.5.0 (MIT) is now the active live HTML pagination engine, with the frame and scheduler in src. Vivliostyle is not an active application dependency.
Paged.js 0.5.0 (MIT), `@vivliostyle/core` 2.47.2 (AGPL-3.0), marked 14 (MIT), Svelte 5 (MIT). Results: `docs/research/RENDERER-ASSESSMENT.md` and `experiments/live-preview/results/`. Native preview validation passed in run 51807816238; PDF export remains unavailable.

## Homebrewery / marked-hbfm (selective reuse, 2026-12-25)

Source: github.com/naturalcrit/homebrewery at eafaba4 (MIT, Copyright (c) 2016 Scott Tolksdorf); marked-hbfm 1.0.3 (MIT per package.json, no licence file shipped). Licence text kept in `docs/third-party/HOMEBREWERY-LICENSE.txt` and copied into the portable build's `licenses/`.
Reused: the `{{...}}` span and block grammar, `processStyleTags` and the `:::` blank lines, adapted in `src/lib/hbfm-extensions.ts` (TypeScript, lodash removed, `url()` styles refused). npm packages added (all MIT): `marked-extended-tables`, `marked-definition-lists`, `marked-subsuper-text`. Not imported: the Homebrewery app, React UI, themes, fonts, icon sets.
Tests: `tests/preview-render.test.ts`; GUI run `scripts/e2e-homebrewery.cjs`. Windows native preview passed run 51807816238; full artwork and Homebrewery-specific native acceptance remains outstanding.

## Template for new entries

Source repository and exact revision; files reused; dependency closure; copyright and licence (and asset rights);
modifications; tests run and what remains unverified.

## Manual acceptance remediation (2026-12-25)

Paged.js 0.5.0 (MIT): `src/preview/columns.ts` replaces `Layout.prototype.firstOverflowingChild` at run time with a per-fragment check; the structure follows `src/chunker/layout.js` of pagedjs 0.5.0 (MIT, copyright the Paged.js authors). Homebrewery 3.24.3 (MIT): the `.wide` class name and the idea of `column-span: all` for full-width content; no code copied. No new npm dependencies.

## Word export and print production (2026-12-26)

- `docx` 9.21.0 (MIT, https://github.com/dolanmiu/docx; depends on `fflate` MIT and `nanoid` MIT, both permissive): npm dependency used by `src/lib/docx-export.ts` to write Office Open XML offline. No source is copied; it is used as a library and is listed in the generated npm licence notices of the portable package. Reasons: runs in the existing WebView with no native component, writes real .docx (styles, numbering, tables with spans, images, headers, footers, fields, sections with columns, mirrored margins), no SQL or database dependency. `tests/dependencies.test.ts` passes.
- Printer requirements in `src/lib/print-profiles.ts` are facts read from each printer's own documentation (URL and verification date stored with each preset). They are data, not copied text. Ghostscript has NOT been adopted: it is AGPL-3.0 or a commercial licence from Artifex, and bundling needs the owner's decision (decision card posted 2026-12-26).
- LibreOffice is used only on the CI runner, to check that the exported .docx opens in a second word processor. It is not shipped and not a dependency of the application.
