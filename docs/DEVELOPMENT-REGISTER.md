# Development Register

Last updated: 2026-12-25 (UTC), at the end of M0.

## Approved decisions

All come from the owner's directive, preserved in [DESIGN-BASELINE.md](DESIGN-BASELINE.md).

| ID | Decision |
| --- | --- |
| A1 | New application foundation, identifier `com.cindrixgames.imprint`; the earlier DesignCraft-based repository stays untouched |
| A2 | Svelte 5, Tauri 2, TypeScript, CSS, and Rust where necessary |
| A3 | Fully offline; no cloud, compulsory accounts, subscriptions or telemetry |
| A4 | No SQL, SQLite or other databases, including transitive dependencies |
| A5 | Local files in human-readable formats: Markdown, JSON, YAML |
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
| D1 | Approve the renderer approach: the published `marked-hbfm` parser with a thin Imprint layer? | Approve. See [assessment, section 6](research/HOMEBREWERY-ASSESSMENT.md#6-recommendation-needs-owner-approval) |
| D2 | The system webview contains its own SQLite. Does that fall outside the no-database rule? | Accept it as part of the operating system, and forbid storing Imprint data in it. The alternative is leaving Tauri. See "Database inspection" below |
| D3 | How to handle `expr-eval`, which has unfixed security advisories? | Replace it during M1 with a small arithmetic evaluator or a patched fork, before opening any untrusted manuscript |
| D4 | What license should this public repository carry? | Owner's choice. Until then it grants no reuse rights |
| D5 | How should Windows installers provide WebView2? | Bundle the offline installer. Tauri's default downloads WebView2 if it is missing, which needs a connection |
| D6 | Where will Windows verification run? | An owner machine or a hosted Windows build, arranged before M1 needs PDF results |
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

### 2026-12-29 — Owner-wide AMF activation

Jay authorized adding AMF to existing agent instruction files. `AGENTS.md` amendments: `main` — `7da7ec9f73b578f85ea5b9f18775a7cf0090a3e0`; `claude/project-thread-0o86qv` — `1f99cb5ad573e1aa949c13681de6fd8d265d107f`; `feature/pdf-export` — `0a19d569f1b41a34857188fdfd5812921f2b48ff`. AMF authority consulted at `efc82b5495dadb77e9c849c069a046a71e459f5b` (AGENTS.md, AMF.md, AMF-REGISTER.json, BCR-0001–0004); original instructions retained and exact amended file read back. Documentation only; behavioral compliance and software tests not verified. Existing Imprint design, scope and outstanding acceptance gates unchanged; no runtime network requirement or implementation work authorized.
