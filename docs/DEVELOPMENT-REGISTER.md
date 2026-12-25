# Development Register

Last updated: 2026-12-25 (UTC), after the donor assessment.

## Approved decisions

All come from the owner's directive, preserved in [DESIGN-BASELINE.md](DESIGN-BASELINE.md).

| ID | Decision |
| --- | --- |
| A1 | New application foundation, identifier `com.cindrixgames.imprint`; the earlier DesignCraft-based repository stays untouched |
| A2 | Svelte 5, Tauri 2, TypeScript, CSS, and Rust where necessary |
| A3 | Fully offline; no cloud, compulsory accounts, subscriptions or telemetry |
| A4 | No SQL, SQLite or other database for Imprint's own application data, project storage, settings or indexing. The system WebView and its internals are explicitly permitted (owner directive 2026-12-25) |
| A5 | Obsidian-style vault: a project is a folder of Markdown manuscripts, JSON or YAML metadata, CSS themes, image artwork and PDF output (owner directives 2026-12-25) |
| A8 | The stack is settled: Svelte 5, TypeScript, Tauri 2, Rust where necessary. Electron is not permitted. Not to be reopened (2026-12-25) |
| A9 | Reuse working code from the owner's earlier Publisher repositories wherever practical; both stay unchanged (2026-12-25) |
| A6 | Homebrewery is the source foundation, assessed first and never imported whole |
| A7 | Milestones M0 to M5; only M0 is authorized |

## Implementation choices made in M0

Small and reversible, listed so the owner can object.

| Choice | Reason |
| --- | --- |
| Plain Svelte with Vite, not SvelteKit | One window needs no router or server framework |
| TypeScript 6.0, not 7 | The version range used by Tauri's own Svelte template |
| No Tauri plugins, commands or window permissions | Nothing needs them yet |
| Content security policy limited to local sources | Enforces the offline rule |
| Neutral placeholder icon | Avoids shipping Tauri's logo; not approved branding |

## Outstanding decisions

| ID | Question | Recommendation |
| --- | --- | --- |
| D1 | *Superseded.* The Homebrewery-only approach was approved at 00:56 UTC, then paused by the donor directive. See D8 | See D8 |
| D2 | *Closed 2026-12-25.* SQLite inside the system webview is permitted by the owner. Not to be investigated further | Nothing to do |
| D3 | How to handle `expr-eval`, which has unfixed security advisories? | Replace it during M1 with a small arithmetic evaluator or a patched fork, before opening any untrusted manuscript |
| D4 | What license should this public repository carry? | Owner's choice. Until then it grants no reuse rights |
| D5 | How should Windows installers provide WebView2? | Bundle the offline installer. Tauri's default downloads WebView2 if it is missing, which needs a connection |
| D6 | Where will Windows verification run? | An owner machine or a hosted Windows build, arranged before M1 needs PDF results |
| D8 | Which renderer architecture for M1? | Paged.js preview, marked-hbfm, Blackbox books.rs and editor; see [RENDERER-ASSESSMENT.md](research/RENDERER-ASSESSMENT.md), section 8 |
| D9 | Vivliostyle is AGPL-3.0. Accept that, or use the MIT Paged.js route? | Use Paged.js, and keep Vivliostyle as a later option only if owner accepts AGPL |
| D10 | *Closed 2026-12-25.* The owner confirmed that his own Blackbox-Publisher code may be reused and modified in Imprint | Provenance recorded in `docs/inherited/PROVENANCE.md`; no further action |
| D7 | Which page sizes matter first? | Decide before M1 styles are written; Homebrewery offers US Letter only |

## Implementation status

| Item | Status |
| --- | --- |
| Documentation set | Complete for M0 |
| Desktop window, identity, minimal shell | Implemented |
| Smoke tests | Implemented |
| Homebrewery assessment | Complete; recommendation awaiting approval |
| All nine product objectives in the baseline, section 5 | **Not started** |

## Verification evidence

Environment: Ubuntu 24.04 x86-64 container, Node.js 22.24.0, Rust 1.97.0, WebKitGTK 2.52.6,
Tauri 2.13.1, Svelte 5.63.0.

| Check | Result |
| --- | --- |
| `npm run check` | 0 errors, 0 warnings |
| `npm test` | 4 of 4 passed |
| `npm run build` | Succeeded |
| `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings` | Clean |
| `cargo test` | Compiles; there are no Rust tests, because there is no Rust logic yet |
| `npm run tauri build -- --bundles deb` | Produced the release binary and a 2.2 MiB `.deb` |
| Release binary startup, networking disabled | Window titled "Cindrix Imprint" opened and showed the shell |
| `npm run tauri dev` startup | Window opened; screenshot identical to the release build |
| `npm audit` | 0 vulnerabilities |

### Database inspection

*Superseded in scope by the owner's directive of 2026-12-25: only Imprint's own dependencies and storage are restricted. The webview notes below are kept as evidence.*

- **Application dependencies:** `package-lock.json` and `Cargo.lock` contain no known
  database packages. `Cargo.lock` covers all platforms, including Windows. This is
  repeated by `tests/dependencies.test.ts`.
- **System webview:** on Linux, WebKitGTK loads the system `libsqlite3` library. During
  startup it created `hsts-storage.sqlite` in the application's data folder. Imprint did not
  request this, does not use it, and cannot disable it with Tauri's private-window setting,
  which was tried. Windows WebView2 is Chromium-based and is expected to keep similar
  internal files, but that was **not checked**. See decision D2.

### Not verified

- **Windows:** nothing has been built or run there.
- **macOS:** nothing has been built or run there.
- Installing the `.deb`, and AppImage or RPM packages.
- Startup on a physical display; a virtual display was used, with WebKit's process sandbox
  turned off because the container does not support it.
- Accessibility, high-DPI and multi-monitor behavior.
