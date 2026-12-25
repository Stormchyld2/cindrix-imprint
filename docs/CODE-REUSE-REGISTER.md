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
| Reused files | All 45 source files are accounted for in [inherited/MIGRATION-REGISTER.md](inherited/MIGRATION-REGISTER.md) (10 identical, 6 modified, 8 relocated, 13 replaced, 8 omitted) |
| Dependency closure | npm: `@vivliostyle/cli` 11.6.0, `codemirror` 6 with `@codemirror/*`, `pdfjs-dist` 5, `lucide-svelte`. Cargo: `serde`, `serde_json`, `rfd` 0.15, `tempfile`. Locked in `package-lock.json` and `src-tauri/Cargo.lock` |
| Licence provenance | Blackbox code has no licence file; the owner authorized reuse. Third-party: CodeMirror (MIT), pdf.js (Apache-2.0), lucide-svelte (ISC), serde and tempfile (MIT or Apache-2.0), rfd (MIT). **`@vivliostyle/cli` is AGPL-3.0** and is used only by the inherited PDF script; its future is open decision D9. A generated notice list is built into the portable package by the Windows workflow (not a legal review) |
| Assets | The Blackbox logo is archived only and not used. Fonts and icons were not checked for redistribution rights; the application icon is a placeholder |
| Modifications | Branding, template ids, sample-series naming, `lib.rs` command registration, window settings, extracted `scripts/path-normalize.mjs`. Details per file in the migration register |
| Tests and verification | Linux: `npm run check` (0 errors, 9 warnings), vitest, `node --test` prototype test, `cargo test` 6 of 6, debug build launches. Windows: CI run 51708023570 (commit b5411d5) passed check, tests and `cargo test`, built the app, and the extracted portable ZIP was still running after 15 s; using the app was not tested. PDF preview and export: not working (engine not packaged) |

## R2. Paged.js and Vivliostyle core (evaluation only)

Used only in `experiments/live-preview/` as throwaway proof of concept. Not part of the application.
Paged.js 0.5.0 (MIT), `@vivliostyle/core` 2.47.2 (AGPL-3.0), marked 14 (MIT), Svelte 5 (MIT). Results: `docs/research/RENDERER-ASSESSMENT.md` and `experiments/live-preview/results/`. No decision made (D8, D9).

## Homebrewery / marked-hbfm (selective reuse, 2026-12-25)

Source: github.com/naturalcrit/homebrewery at eafaba4 (MIT, Copyright (c) 2016 Scott Tolksdorf); marked-hbfm 1.0.3 (MIT per package.json, no licence file shipped). Licence text kept in `docs/third-party/HOMEBREWERY-LICENSE.txt` and copied into the portable build's `licenses/`.
Reused: the `{{...}}` span and block grammar, `processStyleTags` and the `:::` blank lines, adapted in `src/lib/hbfm-extensions.ts` (TypeScript, lodash removed, `url()` styles refused). npm packages added (all MIT): `marked-extended-tables`, `marked-definition-lists`, `marked-subsuper-text`. Not imported: the Homebrewery app, React UI, themes, fonts, icon sets.
Tests: `tests/preview-render.test.ts`; GUI run `scripts/e2e-homebrewery.cjs`. Unverified: Windows.

## Template for new entries

Source repository and exact revision; files reused; dependency closure; copyright and licence (and asset rights);
modifications; tests run and what remains unverified.
