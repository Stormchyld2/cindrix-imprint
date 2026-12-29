# Development Log

Entries are in chronological order. Each records what was completed, the commits, and known
limitations.

## 2026-12-25 (UTC) — M0, Repository Foundation

The repository was empty when work began: no commits and no branches.

| Commit | Work |
| --- | --- |
| `a0e27f3` | README, guardrails, design baseline, roadmap and parking lot |
| `ab4d76b` | Svelte 5 and Tauri 2 application, placeholder icon and smoke tests |
| `1223da2` | Homebrewery source assessment |
| The commit adding this entry | Development register and this log |

**Verification:** see [DEVELOPMENT-REGISTER.md](DEVELOPMENT-REGISTER.md#verification-evidence).

**Known limitations**

- The application only opens a window. No publishing feature exists.
- Nothing has been built or tested on Windows or macOS.
- The Linux system webview creates its own SQLite file (decision D2).
- The icon is a placeholder, and the repository has no license.
- Pagination and overflow results come from a throwaway probe in Chromium on Linux, not from
  Imprint or Windows.

**Next:** stopped for owner review. M1 is not authorized.

## 2026-12-29 — AMF agent instruction activation

Owner-authorized addition to `AGENTS.md`: `main` — `7da7ec9f73b578f85ea5b9f18775a7cf0090a3e0`; `claude/project-thread-0o86qv` — `1f99cb5ad573e1aa949c13681de6fd8d265d107f`; `feature/pdf-export` — `0a19d569f1b41a34857188fdfd5812921f2b48ff`. AMF authority consulted at `efc82b5495dadb77e9c849c069a046a71e459f5b` (AGENTS.md, AMF.md, AMF-REGISTER.json, BCR-0001–0004); original instructions retained and exact amended file read back. Documentation only; behavioral compliance and software tests not verified. No code, package or acceptance state changed; PRs remain unmerged.
