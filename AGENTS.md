# Development Guardrails

These rules apply permanently to every contributor and AI agent. The full approved
direction is in [docs/DESIGN-BASELINE.md](docs/DESIGN-BASELINE.md), which wins if the two
ever disagree.

## Stop and ask the owner first

Get explicit owner approval before you:

- Start a milestone, or any work beyond the one currently authorized in
  [docs/ROADMAP.md](docs/ROADMAP.md).
- Make a substantive architectural change, or change the technology stack.
- Add scope, or build anything in [docs/PARKING-LOT.md](docs/PARKING-LOT.md).
- Import Homebrewery production code. The approach in the
  [assessment](docs/research/HOMEBREWERY-ASSESSMENT.md) is a proposal until approved.
- Change the design baseline.

Never modify another Cindrix repository from this project.

## Offline and local

- Every feature must work with no network connection.
- No cloud services, compulsory accounts, subscriptions, telemetry or remote processing.
- Keep the content security policy in `src-tauri/tauri.conf.json` closed to remote origins.
- Store user content in human-readable, portable files: Markdown, JSON, YAML and CSS.

## No databases

- SQL, SQLite, SQL-backed indexes, database engines and database-dependent persistence are
  prohibited, **including transitive dependencies**.
- Do not store anything in IndexedDB, `localStorage`, Cache Storage or cookies. The webview
  implements these with embedded databases, and users cannot read or move them.
- Review the lockfile changes whenever you add or update a dependency.
  `tests/dependencies.test.ts` catches known names only. Never loosen it to get a pass
  without owner approval.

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
