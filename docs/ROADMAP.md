# Roadmap

> **Superseded in part (owner directives of 2026-12-25).** The milestone table below is the original M0-based plan, kept
> for traceability. The owner has since directed that the Blackbox Publisher application is the functional foundation
> (migration done, see `docs/inherited/MIGRATION-REGISTER.md`) and set the development sequence and the 22-step core
> acceptance test. The "Only the milestone marked authorized" rule still applies: do not start later stages without
> owner approval. Full roadmap reconciliation is deferred. See `docs/CONTRADICTION-REVIEW.md`.

Only the milestone marked **authorized** may be worked on. Implementation decisions for M1
onward need owner approval.

| Milestone | Status |
| --- | --- |
| M0 Repository Foundation | Authorized; delivered for owner review |
| M1 Renderer and Pagination Proof of Concept | Not authorized |
| M2 Manuscript and Book Structure | Not authorized |
| M3 Composition and Formatting | Not authorized |
| M4 Publication Output | Not authorized |
| M5 First Functional Release | Not authorized |

## M0 — Repository Foundation

- Approved documentation
- Application scaffolding
- Initial build verification
- Homebrewery source assessment

## M1 — Renderer and Pagination Proof of Concept

The primary technical risk milestone. It must precede extensive interface development.

- Integrate the minimum viable renderer
- Verify representative Homebrewery Markdown
- Establish genre-neutral rendering
- Validate automatic pagination feasibility
- Validate overflow detection
- Identify critical image and page-layout constraints
- Establish a viable Windows PDF output path

## M2 — Manuscript and Book Structure

- Local project storage
- Manuscript import and editing
- Book and chapter organization
- Document persistence and recovery
- Preview synchronization

## M3 — Composition and Formatting

- Contextual formatting tools
- Image insertion and manipulation
- Text wrapping
- Page composition controls
- Reusable publication themes

## M4 — Publication Output

- PDF export
- Print layout verification
- Windows desktop testing
- Representative manuscript testing
- End-to-end usability verification

## M5 — First Functional Release

- Targeted defect remediation
- Documentation
- Build and release preparation
- Owner acceptance testing

## Planning targets

The owner's initial targets are conditional, not guarantees:

- Initial working application: 1–2 focused development days
- Functional first version: 3–5 focused development days
- Optimistic estimated effort: 22–38 focused development hours

Revise them once M1 has established renderer and pagination feasibility.
