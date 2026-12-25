# Provenance of inherited code

The application in `src/`, `src-tauri/src/books.rs`, `scripts/`, `templates/`, `prototype/`, `test/` and
`vivliostyle.config.js` was imported from the owner's own project
**Stormchyld2/Blackbox-Publisher**, branch `feature/publisher-workspace`, commit
`a931f3e449d1f7808ce7f4e1685c19cb0ecf71e3` (2026-11-29). The owner authorized its reuse and modification in
Cindrix Imprint on 2026-12-25. The original repository was only read; it is unchanged.

Documents under `docs/inherited/` are the original files from that commit, kept for reference. They are not
current Imprint documentation and may describe Blackbox naming and the PDF-based preview.

Not imported: `public/images/blackbox-publisher-logo.png` (Blackbox branding), the Blackbox agent rules, and the
`.github/workflows` files (to be adapted separately).

Third-party code: the inherited application uses CodeMirror 6, pdf.js, lucide-svelte and the Vivliostyle CLI.
`@vivliostyle/cli` is **AGPL-3.0**; it is kept only because the inherited PDF path calls it, and its future is
open decision D9 in `docs/DEVELOPMENT-REGISTER.md`.
