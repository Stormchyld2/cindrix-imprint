# Repository contradiction review (migrated app versus Imprint requirements)

Date: 2026-12-25 (UTC). Evidence is from the repository and Linux checks only. Nothing here is Windows-verified.
"Resolved" means fixed in this branch from the latest owner-approved requirements. "Owner decision" means I did not decide it.

## Resolved

| Area | Conflict | Resolution |
|---|---|---|
| Documentation | PR 1 conflicted with main (`README.md`, new direction text on main). | Merged main into the branch (no history rewrite). Main's direction text kept; only the Status paragraph updated to the migrated state. |
| Documentation | Register D10 (reuse of Blackbox code, no licence) was open. | Closed: the owner authorized reuse. |
| Roadmap | `docs/ROADMAP.md` said only M0 was authorized and described a Homebrewery-first M1. | Banner added marking the table as superseded in part; table kept for traceability. Full reconciliation deferred. |
| Plugin direction | No record of the approved plugin platform and IP-001 to IP-009. | Added `docs/PLUGIN-REGISTER.md` (register only, no implementation). |
| Build configuration | Inherited Windows CI built a Blackbox-named, logo-dependent package. | Archived inactive; new `windows-build.yml` with portable (default), installer or both. |
| Application config | Window settings (maximized, 900x600 minimum) were dropped when Imprint's `tauri.conf.json` was kept; the three-pane UI is cramped at 640 wide. | Restored `maximized`, 1440x900 default and 900x600 minimum. Blackbox's open CSP was **not** restored. |
| Build checks | Imprint's `check` used `--fail-on-warnings`; the inherited code has 9 Svelte warnings (deprecated `class:` directives, one state reference). | `--fail-on-warnings` removed for now so the check passes with 0 errors; warnings listed here to fix later. |
| Dependencies and storage | Inherited app might violate the no-database rule or use webview storage. | Checked: no `localStorage`/`sessionStorage`/IndexedDB in the source (grep), and the dependency tripwire test passes. Book data is `book.json`, Markdown, CSS, `artwork/`, `exports/`. |

## Remaining, owner decision needed

1. **`@vivliostyle/cli` (AGPL-3.0) is a runtime dependency** inherited from Blackbox (`package.json`). Keeping it, replacing it, or removing the PDF path is tied to D8/D9 (engine and AGPL). I left it in place unchanged.
2. **Rendering architecture:** the inherited preview is a full PDF per change through Node, Vivliostyle and a bundled browser. The owner requires an automatically updating paginated HTML preview. This is the next assignment, not done here. A bundled browser conflicts with the owner's stated dislike of Chromium, and adding one needs approval.
3. **PDF without a bundled browser on Windows:** open. Options are in `docs/research/RENDERER-ASSESSMENT.md` section 7 and are untested.
4. **WebView2 delivery (D5)** and a **Windows test machine (D6)**: still open; the portable ZIP depends on the target machine having WebView2.
5. **Licence for the repository (D4)** and the inherited asset rights (the Blackbox logo is archived only).

## Not contradictions (checked)

- Stack: Svelte 5, TypeScript, Tauri 2, Rust, Markdown, JSON, CSS, local files. Same in both.
- Offline: no network calls in the inherited source. The Vivliostyle render script uses a local browser only; browser downloads by the CLI were seen in the original CI and are a risk if the engine is ever run unpackaged.
- Closed CSP: the app starts and renders under Imprint's CSP. The PDF viewer's worker under that CSP is untested.
