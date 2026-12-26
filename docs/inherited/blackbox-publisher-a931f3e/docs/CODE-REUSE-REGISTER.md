# Code Reuse Register

Source repository: `Stormchyld2/Catalyst` at observed main tree `69eab1a5bbed37b9b36ef24b94bd0859879e6796`. Read-only. Original `Stormchyld2/LithoMark` remains a secondary historical reference. No implementation files have been copied in this foundation batch.

| Candidate | Actual observed location | Decision | Reason / dependency |
|---|---|---|---|
| File-authoritative project discovery | `src-tauri/src/project_discovery.rs` | Evaluate selective adaptation | Validates existing manifests, stable IDs and paths; currently tied to Catalyst Project and project.yaml structures |
| Project root access | `src-tauri/src/project_root.rs`, `src-tauri/src/commands/project_root.rs` | Evaluate minimal extraction | Existing Rust boundary, but author project model is more complex than publisher books |
| Frontend root adapter | `src/lib/project/projectRoot.ts` | Adapt concept only | Tauri invocation helper uses Catalyst-specific `ProjectPaths` |
| Prose editor | `src/lib/components/NovelEditor.svelte` | Do not copy as-is | Tiptap HTML editor calls `onUpdate(html)`; Markdown is authoritative here |
| Export commands | `src-tauri/src/commands/export.rs` | Do not copy into first prototype | Manuscript/scene layout and DOCX-focused implementation differs from Vivliostyle |
| Existing tests | Project discovery Rust tests | Reimplement relevant test cases | Validate duplicate IDs, missing manifests, moves and non-destructive initialization |
| Agent rules | `AGENTS.md`, `CODING-GUARDRAILS.md` | Adapted as publisher rules | Read; not copied verbatim due to RPG-specific requirements |
| Vite/Svelte/Tauri dependency versions | `package.json`, `src-tauri/Cargo.toml` | Reference only | Full donor dependencies include SQLite and unrelated plugins; prefer minimal independent dependencies |

Before copying any source, document its exact commit, dependency closure, copyright/license provenance, test status and modifications here. Never import a donor repository as a runtime package by default. License and provenance of each copied file must be reviewed individually.
