# Parking Lot

Ideas recorded here are **deferred and not authorized**. Moving one into the roadmap needs
owner approval.

## Deferred by the directive

- Professional desktop publishing suite functionality
- Advanced vector graphics editing
- Full image editing
- Cloud collaboration
- Online publishing platforms
- Marketplace functionality
- Executable plugin systems
- AI writing or image-generation tools
- Integration with Cindrix TTRPG Codex
- Audiobook production
- Complex publishing automation unrelated to the approved initial scope

## Raised during M0

- **Automated Windows builds:** a hosted build job would give real Windows evidence for
  every change.
- **Commercial print output:** bleed, trim marks, PDF/X and CMYK. Homebrewery does not
  provide these.
- **Legacy Homebrewery documents:** opening files written for its older renderer.
- **Watercolor image masks:** attractive and reusable, if their provenance can be cleared.

## Raised during the Windows manual acceptance remediation (2026-12-25)

Worthwhile Homebrewery capabilities that were not authorized, for owner review:
- **Table of contents and index** generated from headings (upstream `tableOfContents.gen`, `index.gen`, `--TOC` include/exclude classes).
- **Cover pages** (front, inside, back) as dedicated page types.
- **Footnotes** and **running headers** (Paged.js supports `string-set` and footnote areas; not wired).
- **Licence and footer snippets** (OGL/GNU style text) and **page-number overrides** (`skipCounting`, `resetCounting`).
- **Side-by-side tables** and the other `.columnWrapper`-style helpers.
- **Legacy upstream theme CSS** (needs a `.page` compatibility wrapper).
- **Panel-width restore for narrow windows**, **Windows-native keyboard shortcuts help**.

## Raised during Remediation Package 01
- **Single very long chapter:** one flat chapter of 170+ pages still renders slowly inside Paged.js (19 s at 176 pages). Splitting it into documents avoids it.
- **Keep rendered chapters alive** (instant switching between chapters) and **chapter insertion/reorder tests through the UI**.
- **Unlocked picture aspect ratio** (needs natural image size at edit time).
- **Native harness seed for the Artwork Library** (validation-only Rust command).
