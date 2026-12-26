# Cindrix Imprint

**From Manuscript to Publication.** *(working tagline)*

Cindrix Imprint is an offline-first, Markdown-based application for composing and
publishing books. It is being built by Cindrix Games for tabletop roleplaying
publications, sourcebooks, adventures, novels and other manuscripts, and is not tied to
any particular game or genre.

## Development direction

Imprint continues the development of Cindrix Games' own unfinished [Blackbox Publisher](https://github.com/Stormchyld2/Blackbox-Publisher) application. The `feature/publisher-workspace` branch is the intended functional starting point, adapted into this repository while preserving Imprint's existing history and governance. The original repository remains unchanged.

The goal is a genre-neutral publishing workspace, not a rewrite of existing usable functionality. Existing book and library management, manuscript organization, Markdown/CSS editing, filesystem persistence and publication tools will be retained where compatible.

### Planned capabilities

- Local book packages, collections, chapters and reusable publication themes.
- Side-by-side Markdown/CSS editing and automatically updating paginated HTML preview.
- Automatic pagination, overflow detection and continuous text reflow.
- Artwork insertion, visual positioning, resizing and text wrapping.
- Formatting and contextual editing controls.
- On-demand PDF export and a separate finished-PDF inspection viewer.
- Offline Windows desktop operation.

Live preview must not depend on repeatedly generating and reloading complete PDFs. Renderer selection remains open between Paged.js and Vivliostyle, subject to targeted live-preview testing, PDF fidelity and licensing review. Homebrewery remains a potential source of compatible Markdown authoring functionality, not the application foundation.

## Status

**Migration in progress.** The Blackbox Publisher application (`feature/publisher-workspace`, a931f3e) has been imported and rebranded as Imprint; see [docs/inherited/PROVENANCE.md](docs/inherited/PROVENANCE.md) and the [migration register](docs/inherited/MIGRATION-REGISTER.md). Checked on Linux only: build, tests and launch. The paginated HTML live preview is not integrated, PDF export is unavailable until a PDF engine is packaged (the app shows "Engine Offline"), and nothing has been verified on Windows. The application icon is a placeholder, not approved branding.

See the [development register](docs/DEVELOPMENT-REGISTER.md) for recorded implementation evidence. Existing milestone documentation may still reflect the earlier development direction until reconciled during integration.

## Technology

Svelte 5, Tauri 2, TypeScript, CSS and Rust. Manuscripts, metadata and settings use ordinary local Markdown, JSON, YAML where appropriate, CSS and artwork files in a vault-style folder structure.

Imprint is designed for offline operation without accounts, cloud services or telemetry. Application-managed SQL, SQLite and other database engines are prohibited for content, settings, indexing and persistence. Internal storage used by required system WebViews is permitted; it is not Imprint's application data store. No Electron or Obsidian runtime is required.

## Development

You need:

- Node.js 22.22.2 or later in the 22 series, 24.15 or later in the 24 series, or 26+
- A stable [Rust toolchain](https://rustup.rs)
- The [Tauri 2 system prerequisites](https://v2.tauri.app/start/prerequisites/) for your
  platform

Installing dependencies needs a network connection. Running the application does not.

```sh
npm ci                # install the locked dependencies
npm run tauri dev     # run the desktop application with live reload
npm run tauri build   # build the application and installers for this platform
```

Checks:

```sh
npm run check         # Svelte and TypeScript checks
npm test              # smoke tests and the database-dependency check
npm run build         # frontend only

cd src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
```

`npm run build` must have run at least once before the Cargo commands, because Tauri
embeds the `dist/` folder.

### Layout

| Path | Contents |
| --- | --- |
| `src/` | Svelte frontend |
| `src-tauri/` | Rust backend, Tauri configuration and icons |
| `tests/` | Automated tests |
| `docs/` | Design baseline, register, log, roadmap and research |

## External PDF/X conversion

Imprint exports ordinary PDFs; native PDF/X conversion is outside the current release scope. When a print-on-demand provider requires PDF/X-1a, the owner has previously used [Heather Cash's PDF Converter](https://www.heathercash.art/pdf-converter) for external conversion. This is an optional third-party resource, not an integrated dependency. Check the converted document against the printer's current requirements before submission.

## Documentation

- [AGENTS.md](AGENTS.md): rules for anyone, human or AI, working on this repository
- [Design baseline](docs/DESIGN-BASELINE.md): the owner's approved direction
- [Development register](docs/DEVELOPMENT-REGISTER.md): decisions, status and evidence
- [Development log](docs/DEVELOPMENT-LOG.md): completed work in order
- [Roadmap](docs/ROADMAP.md): milestones M0 to M5
- [Parking lot](docs/PARKING-LOT.md): deferred ideas
- [Homebrewery assessment](docs/research/HOMEBREWERY-ASSESSMENT.md): source findings

## License

No license has been chosen for Cindrix Imprint, so no permission to reuse it is granted.
Reuse of the owner's original Blackbox Publisher code is intended. Third-party components remain subject to their respective licenses and attribution requirements. Renderer licensing must be resolved before distribution.
