# Development Guardrails

These rules apply permanently to every contributor and AI agent. The full approved
direction is in [docs/DESIGN-BASELINE.md](docs/DESIGN-BASELINE.md), which wins if the two
ever disagree.

## Stop and ask the owner first

Get explicit owner approval before you:

- Start a milestone, or any work beyond the one currently authorized in
  [docs/ROADMAP.md](docs/ROADMAP.md).
- Make a substantive architectural change. The technology stack (Svelte 5, TypeScript, Tauri 2,
  Rust, Markdown, JSON, YAML, CSS, local files) is settled; do not reopen it.
- Add scope, or build anything in [docs/PARKING-LOT.md](docs/PARKING-LOT.md).
- Import Homebrewery production code. The approach in the
  [assessment](docs/research/HOMEBREWERY-ASSESSMENT.md) is a proposal until approved.
- Change the design baseline.

Never modify another Cindrix repository from this project.

## Offline and local

- Every feature must work with no network connection.
- No cloud services, compulsory accounts, subscriptions, telemetry or remote processing.
- Keep the content security policy in `src-tauri/tauri.conf.json` closed to remote origins.

## Storage: an Obsidian-style vault of plain files

The following is settled by the owner (directive of 2026-12-25) and is not to be reopened.

- A project is a portable, human-readable folder, comparable in organization to an Obsidian
  vault. Only the folder layout is borrowed. Do not use Obsidian's code, architecture or runtime.
- Manuscripts are Markdown files. Project metadata and configuration are JSON or YAML files.
  Themes and publication styling are CSS files. Artwork is ordinary local image files.
  Generated publications are ordinary PDF files.
- Do not use SQL, SQLite or any database engine for Imprint's own application data, manuscript
  management, project storage, settings, indexing or persistence. Do not add a database
  package, plugin or crate to the dependency tree for those purposes.
- Do not keep Imprint data in webview storage (IndexedDB, `localStorage`, Cache Storage,
  cookies). Keep it in the project folder or in a settings file.
- Required system components are outside this restriction. Tauri's system WebView is
  explicitly permitted, including the SQLite it uses internally and Chromium-based WebView2 on
  Windows. Do not investigate other runtimes because of that, and do not replace Tauri with
  Electron.
- `tests/dependencies.test.ts` is a tripwire for database packages in Imprint's own npm and
  Cargo dependency lists. Never loosen it without owner approval.

## Reusing source

- Prefer adapting working functionality to rewriting it. Do not rewrite the renderer just
  to make it look like Svelte.
- Never import the whole Homebrewery application.
- Keep license texts, copyright notices and attribution with any reused code, and record
  the source revision.
- Check fonts, icons and artwork separately. A repository's code license does not
  establish rights to them.
- Replace D&D-specific presentation with genre-neutral styles.

## Scope

- Build a focused publishing application, not a desktop publishing suite.
- Do not invent requirements or add empty modules for undesigned features.
- Put worthwhile extra ideas in the parking lot.
- Preserve the author's control. Never silently change, drop or hide manuscript content.
- Label placeholders clearly.

## Verification

- Run the checks in [README.md](README.md#development) before committing.
- Passing tests are not evidence that a feature is complete. Try the feature.
- Record what was verified, how, and on which platform. State what was not tested.
- **Never claim Windows verification without an actual Windows build or test.**
- Do not present assumptions as findings.
- Do not hide limitations to meet an estimate.

## Records

- Decisions, status and evidence go in `docs/DEVELOPMENT-REGISTER.md`.
- Completed work goes in `docs/DEVELOPMENT-LOG.md`, with commit references and known
  limitations.
- Commit in logical packages.
