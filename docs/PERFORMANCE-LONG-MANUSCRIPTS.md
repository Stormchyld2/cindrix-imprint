# Long-manuscript performance (Remediation Package 01)

Owner approval: chapter-scoped rendering and incremental repagination where measurement justifies it, keeping the
Paged.js pipeline and the publication model. No new renderer.

## What was slow (measured)
A CPU profile of a 43-page render showed the time in Paged.js `renderTo`/page creation and forced browser layout
(`addResizeObserver`, `create`), not in our column patch (removing the patch changed nothing) and not in Markdown
parsing. Every page Paged.js appends made the browser lay out the whole, growing list of pages again, so cost grew
faster than linearly. Fix: pages are laid out as independent boxes (`.pagedjs_pages{display:block}`,
`.pagedjs_page{contain:strict}`, `src/preview/frame.css`). Same fixture (flat 24,000-word manuscript, two columns,
Chromium): 43 pages 7.6 s to 1.4 s; 113 pages 57 s to 8 s.
Some superlinear growth remains inside Paged.js for one very long chapter (176 flat pages: 19 s).

## Chapter-scoped working preview
Chapters that start on a new page paginate independently of each other. So:
- **Unit** = a document that starts a page plus any following documents that continue it (`chapterUnits`).
- **Working preview**: when the book is large (over 150,000 characters in Auto) or the user picks "Active chapter",
  only the active unit is rendered. Its first page carries the book-wide number (`counter-reset: page N`), so footers read
  the real page, not 1.
- **Cache**: page count per unit, keyed by a hash of (stylesheet + page geometry + column settings + the unit's text). A
  stylesheet, page-size, margin or column change changes every key. An edit changes only its unit's key; later units are
  renumbered by addition, with no re-layout.
- **Book pass**: 1.5 s after edits settle, a hidden frame counts the pages of every unit without a cached count, one at
  a time, so the editor stays responsive. The status line shows "Book: N pages, every chapter measured" when current,
  "measuring k of n chapters" while running, "outdated" if it did not finish. While earlier chapters are still unmeasured the
  chapter's page numbers are labelled provisional. Nothing approximate is presented as final.
- Whole book remains available ("Preview: Whole book"), is the only mode for short books, and is what a final
  complete-publication pass means.
- **Mirrored margins** (`@page :left/:right`) are supported: a unit that starts on an even page is laid out with the two
  rules swapped, and counts are cached per start-page parity (a chapter can paginate differently on a left page). Verified
  with asymmetric left/right page margins (`MIRROR=1 node scripts/e2e-scope.cjs`); the same test fails when the swap is
  disabled (38 vs 39 pages).
- **Fallbacks to whole book** (the status line says why): one unit only; or the stylesheet uses `@page :first`,
  `:blank` or `:nth()` (their result depends on the position in the book).
- Switching chapter re-renders that chapter (page counts are cached; the pages themselves are not kept).

## Measurements (Chromium, mocked Tauri; `scripts/perf-scope.cjs`, 30 chapters, 270 pages, 82,800 words)
See the table in the final report and `docs/REMEDIATION-PACKAGE-01.md`. Native WebView2 numbers come from the CI
harness (`BENCH` lines in `native-preview-diagnostics`).

## Verified (scripts/e2e-scope.cjs, tests/chapter-scope.test.ts)
Sum of separately measured chapters equals the whole-book page count; chapter 7 prints page 19 and holds exactly its
words in order; an early edit moves later chapters by exactly the added pages and agrees with a fresh whole-book render;
no lost or duplicated words. Not yet automated: chapter insertion/deletion/reordering through the UI (the cache is keyed
by content, so units are recomputed), artwork drag across chapters in scoped mode, and stylesheet/geometry change through
the UI.

## Limitations
- A drag between chapters is not possible in a chapter preview (only one chapter is on screen).
- Layouts where a chapter's pagination depends on the previous chapter (continuous-start chapters inside one unit are
  handled; a future "start on right page" policy would need parity handling) are not supported by the scoped mode.
- Figures from Chromium; WebView2 numbers are separate.
