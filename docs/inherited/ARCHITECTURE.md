# Architecture — approved direction, not yet implemented

BlackBox Publisher is a standalone, file-authoritative Markdown-to-book production tool. Do not fork Catalyst or LithoMark; selectively copy reviewed utilities into an independent codebase.

## Proposed stack
- Svelte 5, TypeScript and Vite: book selector, editor, CSS controls, preview.
- Tauri 2 and Rust: user-approved filesystem operations, validation, Vivliostyle invocation and output management.
- Vivliostyle CLI: Markdown publication assembly, CSS pagination and PDF output.
- No required database, cloud service or donor application at runtime.

Vivliostyle integration, offline bundling and exact print capability require an actual working prototype; they are not verified simply by this architecture.

## Pipeline

```text
Books on disk: Markdown + book.json + CSS + artwork
               |
         Validate / discover (Rust)
               |
       Workspace UI (Svelte)
               |
   Export coordinator (Rust)
               |
       Vivliostyle CLI
               |
       Preview and PDF
```

Book manifests are data, not code. The trusted app must constrain subprocess arguments and path resolution. Preview and export must share publication settings.

## Art and page design
Original owner-supplied left/right interiors, title/chapter designs, callout frames, dice, logos and covers are the design authority. Do not invent additional top/bottom decoration or replace approved art.

Actual source artwork, trim dimensions, bleed and effective resolution must be verified on physical files. Use shared theme CSS, then per-book CSS and explicitly inserted snippets. Content and presentation remain separate.

Digital PDF and print-oriented PDFs are distinct outputs. PDF/X, CMYK, printer profiles and vendor-specific readiness must be verified, never assumed.
