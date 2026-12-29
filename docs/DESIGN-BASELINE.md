# Design Baseline

This document preserves the owner's approved **Initial Development Directive** for
Cindrix Imprint, issued by Cindrix Games on 2026-12-25 (UTC). The wording below is the
owner's; only the Markdown formatting was adapted.

It is the source of truth for scope and direction. Change it only with explicit
owner approval, and record each approved change in
[DEVELOPMENT-REGISTER.md](DEVELOPMENT-REGISTER.md).

> **Superseding directive, 2026-12-25 (UTC), owner, "Final Architecture Clarification".**
> Sections 1 to 13 below are the original directive of that day, preserved as issued. Where
> they conflict with this note, this note governs, and the conflicting wording is **not** an
> active requirement.
>
> - The technology stack in section 3 is approved and settled: Svelte 5, TypeScript, Tauri 2,
>   Rust where necessary, Markdown, JSON, YAML where appropriate, CSS and local filesystem
>   storage. Do not reopen it.
> - Application storage is a portable, human-readable, folder-based project comparable to an
>   Obsidian vault. Manuscripts are Markdown, metadata and configuration are JSON or YAML,
>   themes are CSS, artwork is ordinary image files, and generated publications are ordinary
>   PDF files.
> - The SQL, SQLite and database prohibition in section 3 applies to Imprint's own application
>   data, manuscript management, project storage, settings, indexing and persistence. It does
>   not apply to the internals of required system components: Tauri's system WebView, including
>   its internal SQLite and Chromium-based WebView2 on Windows, is explicitly permitted. SQL or
>   SQLite must not be added to Imprint's own architecture. The vault refers to filesystem
>   organization only, not Obsidian's code or runtime.
> - Required rendering-engine dependencies are judged on offline operation and compatibility.
>   Internal database use by them is not by itself grounds for rejection.
> - Replacing Tauri with Electron is not permitted.
> - A supplemental directive of the same day orders the existing Publisher repositories
>   (Blackbox-Publisher first, then Cindrix-Publisher) to be assessed as code donors, with both
>   left unchanged. Reuse of working code takes priority over rewriting it. No M1 integration
>   begins until the owner approves the resulting assessment.

---

## 1. Project Identity

- Application: Cindrix Imprint
- Developer: Cindrix Games
- Repository: `Stormchyld2/cindrix-imprint`
- Default branch: `main`
- Short name: Imprint
- Application identifier: `com.cindrixgames.imprint`
- Working tagline: From Manuscript to Publication.

Cindrix Imprint is a universal, offline-first, Markdown-based book composition and publishing application.

The application must support tabletop roleplaying game publications, sourcebooks, adventures, novels and other manuscripts without being tied to a particular game or genre.

This is a new application foundation. It supersedes the previous DesignCraft-based Publisher development approach but does not authorize modifying, deleting or migrating that historical repository.

## 2. Approved Development Philosophy

- Reuse existing functionality wherever practical.
- Build a focused publishing application rather than a professional desktop publishing suite.
- Prioritize working functionality over elaborate architecture.
- Validate technical risks before expanding implementation.
- Maintain strict scope discipline.
- Preserve user control over manuscript content and publication layout.
- Never equate passing tests with substantive feature completeness.
- Obtain owner approval before substantive architectural changes.
- Do not invent requirements or silently expand the approved scope.

## 3. Approved Technology Stack

- Svelte 5
- Tauri 2
- TypeScript
- Markdown
- JSON
- YAML
- CSS
- Local filesystem storage
- Rust for necessary Tauri backend functionality

The application must operate fully offline.

SQL, SQLite, SQL-backed indexes, database engines and database-dependent persistence are prohibited, including transitive dependencies. *(Scope narrowed by the superseding note above: this applies to Imprint's own application data, not to the internals of required system components.)*

Use human-readable, portable file formats wherever practical.

Do not introduce cloud services, compulsory accounts, subscriptions, telemetry or remote processing requirements.

## 4. Approved Application Foundation

Use the official Homebrewery open-source project as the source foundation for rendering and reusable publishing functionality:

`https://github.com/naturalcrit/homebrewery`

The approved direction is to:

- Preserve existing Markdown syntax and rendering capabilities wherever practical.
- Reuse suitable renderer, formatting and page composition functionality.
- Replace D&D-specific presentation with universal, genre-neutral CSS.
- Preserve applicable licensing, copyright notices and attribution.
- Avoid unnecessary rewrites of functioning components.
- Remove or replace incompatible online services and persistence dependencies.

The complete Homebrewery web application must not be blindly imported.

Its reusable renderer and supporting functionality must be evaluated against the approved Svelte 5, Tauri 2 and offline filesystem architecture.

Do not assume that existing page composition provides automatic pagination. This must be established through source inspection and technical verification.

## 5. Approved Initial Product Scope

The intended first functional version includes:

1. Homebrewery renderer integration.
2. Universal CSS and Cindrix branding.
3. Local manuscript storage and management.
4. Automatic pagination and overflow detection.
5. Book structure and chapter organization.
6. Image insertion, positioning, resizing and text wrapping.
7. Formatting and contextual editing tools.
8. Reusable publication themes.
9. PDF export and Windows testing.

These are approved product objectives. This initial assignment authorizes repository initialization, application scaffolding and read-only source assessment, not full implementation of every objective.

## 6. Initial Repository Structure

Inspect the repository before making changes.

Establish the following lightweight documentation structure:

```text
cindrix-imprint/
├── README.md
├── AGENTS.md
├── .gitignore
├── docs/
│   ├── DESIGN-BASELINE.md
│   ├── DEVELOPMENT-REGISTER.md
│   ├── DEVELOPMENT-LOG.md
│   ├── ROADMAP.md
│   ├── PARKING-LOT.md
│   └── research/
│       └── HOMEBREWERY-ASSESSMENT.md
```

Add the necessary Svelte 5 and Tauri 2 application scaffolding using conventional, maintainable project structure.

Do not create empty speculative modules for features that have not been designed.

### Documentation requirements

**README.md** — Document the application identity, purpose, approved technology stack, development status, intended capabilities and development instructions. Clearly distinguish intended functionality from implemented functionality.

**AGENTS.md** — Record the permanent development guardrails, approval requirements, source reuse principles, offline architecture, no-database restriction, scope restrictions and verification requirements.

**DESIGN-BASELINE.md** — Preserve the complete approved development direction contained in this directive.

**DEVELOPMENT-REGISTER.md** — Record approved decisions, outstanding decisions, implementation status and verification evidence.

**DEVELOPMENT-LOG.md** — Record completed work in chronological order, including commit references and known limitations.

**ROADMAP.md** — Establish the development milestones defined below.

**PARKING-LOT.md** — Record useful but deferred ideas without authorizing their implementation.

**HOMEBREWERY-ASSESSMENT.md** — Record the actual source assessment findings, source revision, compatibility risks, reusable components and outstanding decisions.

Do not populate research documentation with assumptions presented as verified facts.

## 7. Initial Application Scaffolding

Create the smallest functional Svelte 5 and Tauri 2 desktop application foundation.

The initial scaffold must provide:

- Application startup.
- Cindrix Imprint application identity.
- Basic application window.
- Minimal universal application shell.
- TypeScript configuration.
- Appropriate Rust and Tauri configuration.
- Local development and build commands.
- Minimal automated smoke tests where practical.

Do not invest time in elaborate interface design, artwork, editor implementation or speculative application services.

Use placeholder branding only where required for the application scaffold. Clearly identify placeholders.

Inspect direct and transitive dependencies for prohibited database technology.

Do not introduce a database merely because a starter template or dependency normally uses one.

## 8. Homebrewery Source Assessment

Perform a targeted, read-only assessment of the official Homebrewery repository.

Record:

- Exact source repository and commit examined.
- License and applicable attribution requirements.
- Renderer architecture and dependencies.
- Markdown parsing and custom syntax.
- HTML and CSS generation.
- Existing page composition and page-break behavior.
- Whether automatic pagination actually exists.
- Overflow detection capabilities.
- Image handling and positioning capabilities.
- Existing text-wrapping behavior.
- Print and PDF output mechanisms.
- Editor dependencies and reusable formatting functionality.
- Browser, server and database dependencies.
- Compatibility with an offline Tauri desktop application.
- Compatibility with Svelte 5.
- Components that can be reused directly.
- Components requiring adaptation.
- Components that should be excluded.

Distinguish verified source findings from recommendations and untested assumptions.

Do not import Homebrewery production code into Imprint during this initial assignment.

Recommend the smallest practical renderer integration approach for owner review.

Do not propose rewriting the renderer merely to make its implementation conform to Svelte if a smaller compatible integration is practical.

## 9. Development Roadmap

Establish the following milestone sequence.

### M0 — Repository Foundation

- Approved documentation.
- Application scaffolding.
- Initial build verification.
- Homebrewery source assessment.

### M1 — Renderer and Pagination Proof of Concept

- Integrate the minimum viable renderer.
- Verify representative Homebrewery Markdown.
- Establish genre-neutral rendering.
- Validate automatic pagination feasibility.
- Validate overflow detection.
- Identify critical image and page-layout constraints.
- Establish a viable Windows PDF output path.

This is the primary technical risk milestone and must precede extensive interface development.

### M2 — Manuscript and Book Structure

- Local project storage.
- Manuscript import and editing.
- Book and chapter organization.
- Document persistence and recovery.
- Preview synchronization.

### M3 — Composition and Formatting

- Contextual formatting tools.
- Image insertion and manipulation.
- Text wrapping.
- Page composition controls.
- Reusable publication themes.

### M4 — Publication Output

- PDF export.
- Print layout verification.
- Windows desktop testing.
- Representative manuscript testing.
- End-to-end usability verification.

### M5 — First Functional Release

- Targeted defect remediation.
- Documentation.
- Build and release preparation.
- Owner acceptance testing.

The detailed implementation decisions for M1 onward remain subject to owner approval.

## 10. Development Targets

The owner's initial planning targets are:

- Initial working application: 1–2 focused development days.
- Functional first version: 3–5 focused development days.
- Optimistic estimated effort: 22–38 focused development hours.

These are conditional planning targets, not guarantees.

Revise estimates when renderer and pagination feasibility have been established.

Do not compromise substantive completeness or conceal limitations to meet an estimate.

## 11. Explicitly Deferred Scope

Do not implement:

- Professional desktop publishing suite functionality.
- Advanced vector graphics editing.
- Full image editing.
- Cloud collaboration.
- Online publishing platforms.
- Marketplace functionality.
- Executable plugin systems.
- AI writing or image-generation tools.
- Integration with Cindrix TTRPG Codex.
- Audiobook production.
- Complex publishing automation unrelated to the approved initial scope.

Record worthwhile deferred ideas in the parking lot rather than expanding the current assignment.

## 12. Verification Requirements

For M0:

- Verify repository initialization.
- Verify documentation against this directive.
- Run applicable TypeScript checks.
- Run applicable automated tests.
- Run the frontend build.
- Run Rust and Tauri checks where supported.
- Verify application startup where the environment permits.
- Inspect dependency trees for prohibited database dependencies. *(Imprint's own dependencies; see the superseding note.)*
- Identify all untested platforms and environmental limitations.

Do not claim Windows verification unless an actual Windows build or test was performed.

Commit work in logical packages and push the completed initial foundation to `main`.

Read back the committed documentation and verify that the approved requirements were preserved.

Do not modify any other Cindrix repository.

## 13. Completion Report and Stop Condition

At the completion of M0, provide:

1. Repository structure.
2. Commit references.
3. Documentation status.
4. Application scaffolding status.
5. Build and verification results.
6. Homebrewery assessment findings.
7. Recommended renderer integration approach.
8. Automatic pagination feasibility findings.
9. Licensing and attribution requirements.
10. Outstanding owner decisions.
11. Known defects, blockers and unverified assumptions.
12. Recommended next implementation package.

Stop after completing M0.

Do not begin production renderer integration or substantive M1 implementation until the owner has reviewed the assessment and approved the recommended approach.

Proceed with the authorized initial repository foundation and scaffolding.
