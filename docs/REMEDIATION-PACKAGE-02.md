# Remediation Package 02: native artwork, editing and chapter validation

Baseline: `0afbba3` on PR 1 (unmerged). Scope per the owner's assignment of 2026-12-26: verify and remediate the Artwork
Library, direct artwork manipulation and chapter-mode behaviour on the real Windows app and file system, and remove the
blank-line requirement around `\pagebreak` and `\column`. No change of renderer or stack; independent picture height stays
deferred. Status words as in Remediation Package 01. Nothing here is independently verified or owner accepted.

## How the native evidence is produced
- The `cdp-validation` build (never the production executable) reads `IMPRINT_VALIDATION_ROOT` at start-up and creates
  `library/` (one real book made by the normal book-creation code) and `shared/` (the shared artwork folder) on the
  runner's disk, remembers the library and sets the shared folder in the app's real settings file.
- `scripts/native-artwork-check.cjs` attaches to the real WebView2 over CDP and uses only the UI (clicks, file chooser,
  drag-and-drop events, mouse drags in the preview). Every claim about files is checked by reading the disk with node `fs`.
- The CI step launches the app twice with the same profile: phase 1 runs the workflows, phase 2 runs after a real restart.
- Reports and screenshots are in the `native-preview-diagnostics` artifact (`native-check.artwork-*`).

## Requirement matrix
| Requirement | Status | Evidence |
|---|---|---|
| Import (file chooser and drag-and-drop) writes into `artwork/` | Self-verified (native) | files on disk after import; drop writes `dropped.png` |
| Duplicate detection (identical bytes) | Self-verified (native) | `red-copy.png` not stored, message shown |
| Relative paths; insertion at the preserved cursor; cancel changes nothing; focus returns | Self-verified (native) | saved chapter contains `![red](artwork/red.png)` between the two paragraphs |
| Preview loads the real file from the Windows disk | Self-verified (native) | `naturalWidth` 300 for a 300 px PNG |
| Replace usages | Self-verified (native) | after Save All the chapter references the new file; the old file is kept |
| Remove placement keeps the asset; delete moves to `.imprint-trash`; recovery | Self-verified (native) | file listing before/after; a file copied back from the trash is listed again |
| Delete warning names the affected document | Self-verified (native) | warning text |
| Shared library copy-in, shared trash, shared deletion does not break the publication | Self-verified (native) | copy is byte-identical; manuscript never names the shared folder |
| Gallery and list views, search, sort, categories, usage, used/unused filter | Self-verified (native) | UI assertions; `artwork/library.json` content |
| Persistence across a real restart (library, shared folder, view mode, sort, category) | Self-verified (native) | phase 2 of the CI step, after a real restart |
| Selection and resize handles; resize writes `width=`; undo/redo | Self-verified (native) | mouse drag on a handle; Markdown line before/after; Ctrl+Z / Ctrl+Y |
| Dragging between columns; between pages | Self-verified (native) | mouse drag in the preview; Markdown block moves; position after the move |
| Captions: render as a figure, survive resize and move | Self-verified (native) | `caption="..."` kept in the Markdown line |
| Markdown is authoritative | Self-verified (native) | placement after a real restart equals the placement before, with no state other than the files |
| Chapter mode: insert, reorder, remove, early edit, page size, margins | Self-verified (native) | per chapter, the start page in chapter mode equals the start page in a whole-book render; totals equal |
| Chapter mode: artwork with captions, column break, page break, spanning table | Self-verified (native) | same facts in both modes |
| `\pagebreak` / `\column` without blank lines | Implemented, Self-verified (unit, Chromium, native) | `tests/breaks.test.ts`, `scripts/e2e-breaks.cjs`, native Beta chapter fixture |

## Defects found by the native run and corrected
- **N-01 (application):** with the Picture Format toolbar open on a small window the page preview collapsed to 20 px high,
  so the resize handles could not be reached. The preview now keeps a minimum height, the toolbar scrolls when tall, and the pane
  scrolls instead of clipping.
- Native-harness mistakes (not application defects): a selector that matched the hidden editor's ribbon; `waitForFunction`
  is refused by the app's CSP; reading a virtualised editor instead of the saved file; smooth scrolling during a drag.

## Break syntax
A line holding only `\pagebreak` (alias `\page`) or `\column` (alias `\columnbreak`) is replaced before parsing by an HTML
comment block (`<!--imprint-break:page-->`). A type-2 HTML block ends on its own line and interrupts a paragraph, list item
or heading, so no blank line is needed. The comment is then turned into the break element, and `data-src` line numbers are
unchanged. Code fences and inline code are left literal. A backslash command inside a sentence is not a break.

## Limitations
- Independent picture height remains deferred (aspect ratio locked).
- Dragging a picture between chapters is not possible in chapter mode (one chapter is on screen).
- The native evidence comes from the CI runner (Windows, WebView2, 1024-pixel-class window). Jay's manual Windows
  acceptance is still required.

## Independent review finding RP02-IV-01 (Atlas) — resolved
Finding: the validation-only start-up seeding in `src-tauri/src/lib.rs` ran on every launch where `IMPRINT_VALIDATION_ROOT` was set, so the
restart phase rewrote the remembered library and the shared-folder setting before asserting that they survived. Those two earlier passes did not
demonstrate persistence. Confirmed correct.
Correction (validation build only; production code unchanged, so the portable build was not rebuilt):
- Seeding now needs `IMPRINT_VALIDATION_SEED`, which CI sets for phase 1 only and removes for phase 2. `IMPRINT_VALIDATION_ROOT` stays set for the filesystem assertions.
- Phase 2 asserts the seed variable is unset, so nothing re-seeds the settings.
- The restart manuscript check is stronger: the chapter file's SHA-256 after the restart equals its SHA-256 at the end of phase 1, and scrolling the whole editor shows every non-empty saved line (40 of 40) and no other text. The editor comparison is by trimmed non-empty lines, not a raw character diff.
Result: run 51896512146 on f1f9a9b: 142 native checks passed, 0 failed. The library, shared folder, view mode, sort, category and picture placement survived a real restart with no re-seeding. The first rerun (51895199756) already showed the persistence checks passing without the seed; its only failure was my first editor assertion, which I replaced.
