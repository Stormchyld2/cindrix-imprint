# Rendering regression tests (inherited, adapted, partly pending)

Source: Blackbox-Publisher `windows-desktop.yml` and `prototype.yml` at a931f3e (archived inactive under
`docs/inherited/blackbox-publisher-a931f3e/.github/workflows/`). They exercised the Vivliostyle CLI PDF path. That path
is not part of the approved architecture yet (renderer decisions D8 and D9 are open), so the tests that need a renderer
are recorded as **pending** (`test.todo` in `tests/rendering-regression.test.ts`). They are not deleted.

| Original check | Status in Imprint |
|---|---|
| Render the sample book from the source tree before packaging | Pending: needs a renderer |
| Render using the assembled portable package | Pending: needs a renderer in the package |
| Render unsaved drafts (snapshot of drafts and stylesheet, with a draft-only marker) | Pending: the draft-snapshot logic still lives in `scripts/render-book.mjs`; the test needs a renderer |
| Windows extended-length path handling | **Active**: `normalPath` extracted to `scripts/path-normalize.mjs`, unit-tested for win32 and other platforms. Rendering with `\\?\` paths is pending |
| Detect missing or failed rendering output (non-zero exit, no `publication.pdf`) | Pending: needs a renderer |
| Linux prototype PDF build and non-empty check | Not carried: a non-empty PDF alone is not evidence of correct rendering |

Requirements for the future rendering tests: a non-empty PDF is insufficient. They must also verify that all
manuscript text is preserved exactly once, that the page layout is correct (size, margins, no clipping or overset), and
that the result is consistent with the preview.

Not carried over as active: the Linux prototype PDF workflow, the web-only workspace workflow, and the bundled Node.js,
Vivliostyle and Chrome assembly. The portable package therefore has no PDF engine and is a **development build**.
