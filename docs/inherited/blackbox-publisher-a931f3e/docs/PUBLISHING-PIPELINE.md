# Publishing Pipeline — design and acceptance criteria

```text
validate book.json + paths
  → resolve explicit manuscript section order
  → apply local CSS and owner-selected artwork
  → run Vivliostyle CLI with constrained arguments
  → inspect generated PDF and record diagnostics
  → save into selected exports directory
```

## Required workflows
- Export full-book PDF and selected chapter PDF.
- Add page-range extraction only after page indices are reliable.
- Support digital and print-oriented PDF settings; do not conflate successful rendering with print compliance.
- Separate cover and interior files where required by the destination marketplace/printer.

## Rendering proof
Test a representative multi-page book including title, chapter opener, odd/even interior pages, body text, stat block, callout, table, page numbers and original border artwork. The first prototype should use placeholder text in Git; owner-approved proprietary assets remain local.

## Publication preflight
Inspect PDF trim dimensions, bleed, margins/gutter, font embedding, images (effective resolution), page numbering, blank pages, overflows and missing assets. PDF/X, CMYK and vendor-specific compatibility are unverified until tested using suitable tooling and the service's current specifications.

## Security and process
All source paths must resolve inside an approved book root. Do not download remote fonts/images during an offline build. Do not let a book manifest choose arbitrary commands or execution arguments. Capture actionable errors without logging manuscript contents.

## Unverified dependencies
Vivliostyle CLI integration, the print export profile, font licensing, artwork quality, PDF inspection and Windows packaging have not yet been executed or verified.

## Desktop integration (initial)
The desktop invokes Node directly, without a shell, using a user-selected trusted Publisher checkout with npm dependencies installed. scripts/render-book.mjs generates a JSON-only configuration from the manifest, uses the same CLI for preview and export, and writes derived files to a temporary workspace. Full-book and selected-section PDF supported. Existing export files are not overwritten. The engine is not bundled in the EXE; Node 22 and installed Vivliostyle/browser dependencies are required. Only trusted book packages should be rendered: network isolation, asset-reference confinement, cancellation and timeout are not implemented. No print compliance claim.

## Portable Windows packaging
The portable Actions artifact stages Node, production npm dependencies and Playwright Chromium beside the executable under engine/. Startup detects this directory automatically; manual engine selection remains a development fallback. The workflow runs a second rendering smoke test against the staged runtime. This is an internal test artifact, not a cleared public software release. Browser selection, offline behavior and clean-machine operation still require verification; WebView2 remains a Windows prerequisite.
