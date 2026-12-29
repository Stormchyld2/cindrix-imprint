import { expect, test } from "vitest";
// @ts-expect-error plain JavaScript module shared with the render script
import { normalPath } from "../scripts/path-normalize.mjs";

// Rendering regression tests inherited from Blackbox-Publisher (windows-desktop.yml, prototype.yml).
// See docs/RENDERING-REGRESSION.md. The renderer-dependent ones are PENDING, not deleted: no PDF engine is
// packaged yet, and the final rendering architecture is an open owner decision.

test("Windows extended-length paths are normalised for browser and URL tooling", () => {
  expect(normalPath("\\\\?\\C:\\Users\\a\\book", "win32")).toBe("C:\\Users\\a\\book");
  expect(normalPath("\\\\?\\UNC\\server\\share\\book", "win32")).toBe("\\\\server\\share\\book");
  expect(normalPath("C:\\plain\\path", "win32")).toBe("C:\\plain\\path");
});

test("paths are left alone on non-Windows platforms", () => {
  expect(normalPath("/home/a/book", "linux")).toBe("/home/a/book");
  expect(normalPath("\\\\?\\C:\\x", "linux")).toBe("\\\\?\\C:\\x");
});

// PDF export exists since the feature/pdf-export branch. The renderer-dependent checks that are now automated are NOT vitest tests, because
// they need a real browser and a real PDF writer; they live in scripts/e2e-pdf-export.cjs (Chromium, mocked Tauri) and
// scripts/native-pdf-check.cjs (the real WebView2 app, run in CI). Mapping: text present exactly once, page size, margins, mirrored margins,
// breaks, tables, captions, numbering, page count equal to the preview, unsaved drafts, failure and cancel paths -> those two scripts;
// "fail loudly on a missing or invalid PDF" -> `only_complete_pdfs_are_accepted` in src-tauri/src/pdf_export.rs.
// Items that were pending, and where they are covered now:
// Production export: covered natively by scripts/production-export-check.ps1 (assembled production executable, real Save dialog through UI Automation), run by the portable workflow.
// Extended-length paths: covered natively by scripts/native-pdf-check.cjs (destination of more than 300 characters with the \\?\ prefix) and by the Rust unit tests in pdf_export.rs.
// Mixed named page sizes: resolved by decision. The layout engine (preview and export alike) uses the book's single page size; scripts/e2e-pdf-export.cjs proves the export equals the preview for a stylesheet with a named @page size. Per-section page sizes are not an approved feature (docs/PDF-EXPORT.md).
