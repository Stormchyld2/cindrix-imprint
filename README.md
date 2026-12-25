# Cindrix Imprint

**From Manuscript to Publication.** *(working tagline)*

Cindrix Imprint is an offline-first, Markdown-based application for composing and
publishing books. It is being built by Cindrix Games for tabletop roleplaying
publications, sourcebooks, adventures, novels and other manuscripts, and is not tied to
any particular game or genre.

## Status

**Milestone M0, repository foundation.** Imprint cannot edit, render or export a book yet.

| Works today | Intended, not implemented |
| --- | --- |
| Opens a desktop window showing the application name, tagline and version | Markdown rendering based on [Homebrewery](https://github.com/naturalcrit/homebrewery) |
| Development and build commands | Universal, genre-neutral page styles and Cindrix branding |
| Smoke tests, including a check for prohibited database packages | Local manuscript storage and management |
| | Automatic pagination and overflow detection |
| | Book structure and chapter organization |
| | Image insertion, positioning, resizing and text wrapping |
| | Formatting and contextual editing tools |
| | Reusable publication themes |
| | PDF export |

The application icon is a **placeholder**, not approved branding.

Windows is a target platform but **has not been built or tested yet**. See the
[development register](docs/DEVELOPMENT-REGISTER.md) for what has been verified.

## Technology

Svelte 5, Tauri 2, TypeScript and CSS, with Rust where the Tauri backend needs it.
Content will be stored as Markdown, JSON and YAML files on the local filesystem.

Imprint works offline. It has no accounts, cloud services or telemetry. A project is a plain
folder of Markdown, JSON or YAML, CSS and image files, laid out like an Obsidian-style vault,
and Imprint never uses a database for its own data.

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
No Homebrewery code is included at this stage.
