# BlackBox Publisher — Agent Instructions

Read this file and `CODING-GUARDRAILS.md` before any implementation.

## Product
BlackBox Publisher is an independent, offline-first Windows desktop application for turning editable Markdown manuscripts, reusable CSS, and owner-supplied artwork into publication PDFs. Target stack: Svelte 5, TypeScript, Vite, Tauri 2/Rust, and Vivliostyle CLI. Catalyst and LithoMark are read-only code donors, not runtime dependencies.

## Authority and scope
1. Owner-approved requirements and page artwork.
2. `docs/ARCHITECTURE.md`, `docs/BOOK-PACKAGE-SPECIFICATION.md`, `docs/PUBLISHING-PIPELINE.md`.
3. `docs/ROADMAP.md` and `docs/CODE-REUSE-REGISTER.md`.
4. Actual tested implementation. Investigate discrepancies; do not quietly choose between code and specs.

Do not import unrelated Catalyst campaign, character, worldbuilding or editorial features. Implement the smallest Markdown/CSS-to-book workflow.

## Ownership and filesystem rules
- Markdown manuscripts, book manifests and CSS are authoritative; PDF and preview caches are derived.
- Never silently rewrite approved manuscript text or source formatting.
- Book packages are declarative folders, not executable plugins. Never execute untrusted commands or scripts from a book.
- Validate all paths within explicitly selected roots; prevent traversal, symlink escape and unexpected overwrites.
- Preserve unknown fields and whitespace. Detect external changes before writing.
- Use a local-first model: no mandatory account, cloud, database or telemetry.
- Do not modify either donor repository. Before code copying, audit dependencies, licenses, callers and tests.
- Public repository status is the owner's deliberate choice. Project content may be committed with owner authorization; still exclude secrets, access credentials and third-party material without appropriate rights.

## Engineering
- UI → typed domain services → Rust disk/process commands. Do not add competing stores.
- Reuse proven engines only after inspection. Prefer plain functions and small diffs over speculative abstractions.
- Use one publication configuration for preview and export.
- Keep original user-provided artwork unchanged; additional decorations need approval.
- Passing PDF generation does not establish print readiness or vendor compliance.
- Check bundling and distribution obligations for Vivliostyle and copied dependencies.

## Git and testing
- One task per feature branch and PR. Do not merge into main without owner's approval. Never force-push.
- Add tests for changed behavior; never weaken failing tests.
- Run relevant typecheck, tests and build before claiming success.
- Report changed files, branch, commits, commands actually executed, unverified features and remaining issues.
