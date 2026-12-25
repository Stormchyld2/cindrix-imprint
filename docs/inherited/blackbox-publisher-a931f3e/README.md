# BlackBox Publisher

Offline-first, Markdown-and-CSS book production for Blackbox Protocol. The planned application uses Svelte 5, TypeScript, Tauri 2, Rust, and Vivliostyle CLI for paginated PDF output.

## Status

Foundation and publishing proof-of-concept planning. No application build or PDF export has been verified.

## Principles

- Markdown manuscripts and book manifests are authoritative files.
- CSS and supplied artwork control presentation, not source text.
- Discover books by folder; never execute arbitrary code from a book folder.
- Generate PDFs into ignored local export directories.
- Do not copy unpublished manuscripts, restricted artwork, or licensed fonts into Git.
- Work through feature branches and pull requests; do not merge into main without owner approval.
- Catalyst and LithoMark are read-only donors; any code reuse must be independently audited and attributed as applicable.

See `AGENTS.md` and `docs/` for implementation constraints and the first milestones.
