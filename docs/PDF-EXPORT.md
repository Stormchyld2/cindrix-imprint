# PDF export

Branch `feature/pdf-export` (from the verified PR 1 head `2c18f23`). Authorized by the owner on 2026-12-26. Status words as in
`docs/REMEDIATION-PACKAGE-01.md`: Implemented / Self-verified / Independently verified / Owner accepted. Nothing here is
independently verified or owner accepted.

## How it works
1. **Export PDF** (workspace toolbar, or Publishing > PDF output) asks for a destination with the Windows save dialog (Windows confirms
   replacing an existing file). `Export current section` exports only the open section (page numbers start at 1).
2. The app gathers exactly what the live preview shows: every section in order (unsaved edits included), the same generated
   publication CSS (`buildPreviewCss`: page size, margins, columns, stylesheet), and every referenced picture as a `data:` URL.
3. The Rust command `pdf_export_run` opens a hidden second window (`export-frame.html`) that loads the same Paged.js renderer and the
   same column-aware overflow code as the preview, lays out the whole book, and reports the page count and page size.
4. Rust asks the system WebView2 to print that window to a PDF (`ICoreWebView2_7::PrintToPdf`, margins 0, backgrounds on, page size
   from the laid-out pages). Fonts are embedded by WebView2. No bundled browser, no network, no installed software.
5. The PDF is written to a temporary file in the destination folder, checked (`%PDF-` header, `%%EOF` trailer), then moved into place.
   A cancelled or failed export removes the temporary file; the destination is never partly written. A file that appears at the
   destination while the export runs is not replaced. Replacement happens only when the user confirmed it in the save dialog.
6. A progress window shows the stage (collecting pictures, laying out pages, writing, saving) and a Cancel button. Failures are shown in
   the status bar with the cause and what to do (folder missing, access denied or file open elsewhere, WebView2 too old, layout error).

The manuscript is never modified. The preview and the export share one publication configuration (AGENTS.md).

## Defects found by checking real PDFs and fixed
- **E-01 (preview too):** a paragraph that filled column one was flagged as overflowing and Paged.js deferred it behind the text after
  it (text order scrambled on A4). Fix in `src/preview/columns.ts`: only the last column fragment is checked against the page bottom.
- **E-02 (print only):** Chromium repeats a table header at the top of every column only when printing, which pushed the last row of a column
  into an off-page third column (a row lost from the PDF). The export page prints headers as ordinary rows
  (`@media print { thead { display: table-row-group } }`); Paged.js still repeats headers on every page.

## Verification (Self-verified)
| Check | Where | Result |
|---|---|---|
| Real PDFs for Letter, A4, A5: page count equals the preview, exact page size in points, every word exactly once, pages in reading order, 90-row table complete, caption and embedded picture, book-wide page numbers, running headers, mirrored margins, column break, page break, fonts embedded | `scripts/e2e-pdf-export.cjs` (Chromium prints; mocked Tauri) | passes |
| Same assertions on the real app, real WebView2, real Windows file system | `scripts/native-pdf-check.cjs` in CI | see the evidence section of the Register |
| Save dialog cancel, destination exists (not confirmed / confirmed), folder missing, read-only file, file locked by another program, cancel during export, no temporary files | native script | PASSED, native run 51911160789 (dbab501) |
| 22-chapter book: page count equals the preview, all words, cancellation, wall time | native script | PASSED, native run 51911160789 (dbab501) |
| Outbound network blocked for the app and WebView2 during export; no external request recorded | native script + firewall rules | PASSED, native run 51911160789 (dbab501) |
| The exported PDF opens in the built-in PDF viewer | native script | PASSED, native run 51911160789 (dbab501) |
| Non-PDF output is rejected | `only_complete_pdfs_are_accepted` (Rust unit test) | passes |

Validation instrumentation (`export-dialog.json`, `IMPRINT_VALIDATION_*`, remote debugging) exists only with the `cdp-validation` Cargo feature; the
workflow fails the production build if any of those strings is in the production executable.

## Limitations
- Windows only (WebView2). On another platform the command reports that export is unavailable.
- One page size per PDF: a publication whose pages differ in size (named pages) is reported as an error rather than guessed.
- Fonts that are not installed on the computer are substituted exactly as in the preview; web fonts are not bundled.
- `Export current section` numbers pages from 1.
- Print PDF: page boxes and bleed are written (see "Print production"). Crop marks are not drawn. CMYK, ICC profiles, ink limits, pure-black text, transparency flattening and PDF/X conversion are NOT done by Imprint (owner decision 2026-12-26): they need external conversion and verification.
- Layout can differ in small ways between machines with different installed fonts; the PDF always matches the preview on the same machine.
- Export from the production portable executable is automated in CI through UI Automation and the real Windows Save dialog (see Register); it is still on the owner checklist.

## Print production
- Publishing center > Print production: choose a printer profile (Amazon KDP paperback/hardcover, DriveThruRPG/Lightning Source, IngramSpark, Lulu, Mixam, generic, custom). Values come from the printers' own pages with source URL and date; nothing is assumed universal.
- Continuous readiness checks (trim, page count, gutter by page count, margins, safe area, bleed, artwork ppi, missing artwork, fonts installed, blank pages). Mandatory failures block print export; digital export always stays available. Changing profile needs confirmation and lists the consequences.
- Preview guides (trim edge, margins, binding gutter, safe area) can be switched on in the preview; they are never exported. The preview is drawn at trim size, so bleed is not shown there.
- "Export print PDF": pages are laid out at trim size plus bleed (per-edge bleed, none on the binding edge) and the PDF gets TrimBox, BleedBox, CropBox and MediaBox. The file is RGB and is **not PDF/X**.
- Requirements Imprint cannot meet or check (PDF/X-1a/X-4, CMYK, ICC/output intent, ink coverage, pure-black text, flattened transparency) are listed per profile as "cannot verify: needs external conversion or verification". Imprint never reports full printer compliance.
- Word export uses the profile's trim size and mirrored margins and warns that Word cannot carry bleed.
