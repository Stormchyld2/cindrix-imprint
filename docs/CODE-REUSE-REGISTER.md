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

## Commercial distribution licensing assessment (owner directive, 2026-12-26)

Rule: Imprint may be sold as proprietary software. Permissive licences (MIT, BSD, Apache-2.0, ISC, Zlib, Unicode) are acceptable. No AGPL, GPL or other copyleft component enters the distributed application without the owner's explicit approval after a documented assessment. No licence is bought and no commercial agreement is accepted without the owner.

Scan of what ships on Windows (2026-12-26, tools: `license-checker-rseidelsohn --production`, `cargo metadata --filter-platform x86_64-pc-windows-msvc`):
- npm production dependencies: 76 packages, all MIT, ISC, Apache-2.0, BSD-3-Clause, CC0 or dual MIT/Apache. No GPL, AGPL or LGPL. Includes the new `docx` 9.21.0 (MIT), `fflate` (MIT), `nanoid` (MIT), `pdfjs-dist` (Apache-2.0), `pagedjs` (MIT), `marked` and its extensions (MIT), CodeMirror (MIT), `lucide-svelte` (ISC).
- Cargo dependencies for the Windows target: 229 crates, MIT, Apache-2.0, Unicode, Zlib, BSD, Unlicense or dual combinations, except five crates under MPL-2.0 (`cssparser`, `cssparser-macros`, `dtoa-short`, `selectors`, `option-ext`; transitive, from Tauri). MPL-2.0 is a file-level copyleft: using unmodified crates in a proprietary product is permitted, and the licence text and a pointer to the unmodified source must be shipped (the portable package's `licenses` folder is generated from this list). Owner approval is requested for this specific finding before the first commercial release; nothing was modified.
- The `cindrix-imprint` crate itself carries no licence field; the repository has no licence file (owner decision D4 remains open).
- No fonts, ICC profiles or other assets are bundled. The stylesheet names system fonts (Georgia, Consolas); Word and PDF output embed or reference what is installed on the author's computer. Any future bundled font or ICC profile needs its own redistribution check before inclusion.
- Microsoft Edge WebView2 is a system component with Microsoft's own redistribution terms; it is not bundled by Imprint.
- Linux builds exist for development only and are not distributed.
- LibreOffice is used on the CI runner only, to check that exported .docx files open elsewhere. It is not shipped.

Ghostscript (not adopted): dual licence from Artifex, AGPL-3.0 or a commercial licence. Artifex's published terms (artifex.com/licensing, ghostscript.com/licensing, read 2026-12-26) say the Community Edition may only be used in AGPL-compliant environments, modifications must be disclosed, the PDF producer line and AGPL notice must be kept in generated files, and a commercial licence is needed to keep an application proprietary; the commercial OEM licence has a per-copy fee with annual distribution reporting, and no price is published. Running it as a separate executable does not remove these obligations: the portable package would still distribute an AGPL program with its source offer and notices, and whether bundling it beside a proprietary application is an acceptable aggregate is a legal question the owner would need advice on. Capability on paper: `pdfwrite -dPDFX=1|3|4` (versions 1, 3 and 4), fonts embedded, trim and bleed boxes generated, colour conversion; the page read does not say how PDF/X-1a:2001 versus PDF/X-1a:2003 is chosen and compliance was not tested here. Decision: not bundled, not purchased; pending the owner.

Permissive alternatives (from general knowledge, NOT yet verified for this project; each must be checked before adoption): `lopdf` or `pdf-lib` (MIT) can edit PDF structure, page boxes, output intents and PDF/X identification but do not convert colour or flatten transparency; Little CMS (`lcms2`, MIT) is a colour-management engine that can transform RGB and grey values to a CMYK ICC profile; `qpdf` (Apache-2.0) restructures PDFs; `pdfium` (BSD-3/Apache-2.0) renders but does not produce PDF/X. Excluded as copyleft: MuPDF (AGPL), Poppler (GPL), veraPDF (GPL/MPL dual, and a PDF/A validator without PDF/X rules), Ghostscript Community Edition (AGPL). Apache PDFBox Preflight (Apache-2.0) validates PDF/A-1b only and needs Java.
Consequence for PDF/X under a permissive-only rule: PDF/X-4 (live transparency allowed, ICC output intent) looks achievable with a permissive stack. PDF/X-1a:2001 additionally needs every colour in CMYK, grey or spot and transparency flattened; no permissive flattener is known, so X-1a is an open technical blocker unless the owner approves a commercial Ghostscript licence or an in-house flattener that rasterises only the transparent objects. No open-source independent PDF/X validator was found, so independent compliance validation remains unresolved.

## PDF/X-4 finishing stage (2026-12-26) - REMOVED 16:06 UTC

- `lopdf` 0.48.0 (MIT, default features off; pulls only permissive crates, no new copyleft in the Windows dependency tree; the five MPL-2.0 Tauri crates are unchanged) is used by `src-tauri/src/pdfx.rs` to set page boxes, identification, XMP metadata and the output intent. Original code written from the published PDF structure and the library's own API documentation.
- `lcms2` 6.3.0 (MIT, wraps Little CMS, MIT) is a **test-only** dependency for now (builds an sRGB profile for tests). It becomes a runtime dependency with the colour stage; its C sources need an MSVC build on Windows, which can only be confirmed on the Windows runner.
- Provenance: no Scribus, Ghostscript, MuPDF or Poppler source was read. Scribus and Ghostscript public documentation were used as functional references only (see docs/research/PDF-X-TECHNICAL-SPECIFICATION.md).
- Status: **Implemented, self-tested (3 unit tests). Not wired into the export, not a compliance claim:** content colours stay DeviceRGB until the colour stage exists.

## Owner decisions, 2026-12-26 15:56 UTC (PDF/X development and clean-room research)

1. **Approved:** use of the five unmodified MPL-2.0 Tauri dependencies (`cssparser`, `cssparser-macros`, `dtoa-short`, `selectors`, `option-ext`), subject to satisfying all applicable licensing obligations (keep them unmodified, ship their licence text and notices with the portable build, offer their source on request). Obligations to check before a commercial release are tracked in the owner checklist.
2. **Approved:** PDF/X-4 is the first implementation target, starting with the bounded feasibility prototype (structure stage and colour stage are built; see `docs/research/PDF-X-TECHNICAL-SPECIFICATION.md`).
3. **Approved:** PDF/X-1a:2001 remains a required product feature. Substantial transparency-flattening development does not start until the independent research has been reviewed.
4. **Clean-room separation:** Atlas researches the Scribus and Ghostscript source archives separately. This implementation thread does not access either archive or their implementation code; it uses published documentation, public standards, permissive library documentation and independent functional specifications only. No Ghostscript, commercial SDK or copyleft dependency is purchased or integrated without further owner approval. Estimates are reassessed when the research identifies reusable, commercially compatible components.

## Final Clarification, 2026-12-26 16:06 UTC (commercial publishing requirements)

The owner removed native PDF/X output from scope: no Ghostscript, no native PDF/X engine, no separate editions, no PDF/X-1a flattening development. The owner performs external PDF/X conversion when needed. All printer-profile requirements stay (KDP, DriveThruRPG/Lightning Source, IngramSpark, Lulu, Mixam, generic); those Imprint cannot satisfy or verify (CMYK, ICC/output intent, ink coverage, pure-black text, flattened transparency, PDF/X) are shown as "cannot verify: needs external conversion or verification" and are never reported as passed.

Reconciliation done: the prototype colour stage (`pdfx_color.rs`), PDF/X structure (`pdfx.rs`), the `lcms2` dependency and the ICC chooser were deleted. What remains is `src-tauri/src/page_boxes.rs` (TrimBox/BleedBox/CropBox/MediaBox with per-edge bleed) using `lopdf` 0.48.0 (MIT, default features off). The Little CMS dependency is gone from the dependency tree. The earlier "Ghostscript not bundled" and MPL-2.0 approval notes above stand.
