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

test.todo("PENDING renderer: render the sample book from the source tree before packaging (original: 'Test dynamic rendering pipeline')");
test.todo("PENDING renderer: render the sample book using the assembled portable package (original: 'Assemble portable engine and browser')");
test.todo("PENDING renderer: render unsaved manuscript drafts and stylesheet from a snapshot, including a draft-only marker (original: 'Portable draft regression marker')");
test.todo("PENDING renderer: render with extended-length (\\\\?\\) root and work paths on Windows");
test.todo("PENDING renderer: fail loudly when the renderer exits non-zero or produces no publication.pdf (original: 'Portable rendering failed')");
test.todo("PENDING renderer: a non-empty PDF is not enough; verify all manuscript text is present exactly once (no loss, no duplication)");
test.todo("PENDING renderer: verify page layout (page size, margins, no clipped or overset content) and consistency with the preview");
