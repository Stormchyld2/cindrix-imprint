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

## Manuscript and file integrity

Carried forward from the Blackbox Publisher rules (archived in `docs/inherited/`), adjusted to Imprint's
approved architecture.

- Markdown manuscripts, JSON/YAML metadata and CSS presentation are authoritative. Generated HTML, pagination
  results, previews and PDFs are derived representations, never competing sources of truth. Do not create
  competing authoritative application stores.
- Preserve manuscript whitespace, unknown metadata, custom syntax and the meaning of user files. Never silently
  rewrite, remove, duplicate or obscure manuscript content.
- Detect external file modifications before overwriting a file.
- Confine file access to the folders the user selected. Protect against path traversal, symlink escapes,
  unintended overwrites and Windows path-handling failures (extended-length paths, path length).
- Keep original artwork unchanged. Visual changes (crop, rotation, scaling) must be non-destructive.
- Book packages are declarative. Never execute commands or scripts found in a book.
- Do not adopt an HTML-oriented editor unless it is proven to round-trip Markdown losslessly.

## Engineering practice

- Before adapting donor code, inspect its source, callers, dependencies, licensing and tests, and record it in
  [docs/CODE-REUSE-REGISTER.md](docs/CODE-REUSE-REGISTER.md).
- Keep frontend `invoke` signatures synchronized with the Rust commands.
- Prefer the existing owner of a concern and established interfaces over new abstractions. Do not build speculative
  architecture or unrelated functionality.
- Preview and export must share one authoritative publication configuration.
- A generated PDF, even a non-empty one, is not proof of publication quality or print readiness. Rendering tests
  must also check content preservation, page layout and consistency with the preview.
- Do not commit credentials, secrets or third-party material without the rights to it.

## Git and review

- Never merge into `main` without explicit owner approval. Never force-push.
- Never weaken or skip a failing test to get a passing result. Preserve unrelated approved changes.
- Report the commands actually run, changed files, commits, verified behavior and unverified functionality.
  A successful compile is not evidence that a feature works.
- Keep donor repositories unchanged.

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

## Adaptive Metacognitive Framework (AMF) — mandatory for AI builders

Owner-approved activation (2026-12-29). Apply the full AMF in every interaction, recommendation, decision and action. The authoritative protocol and correction register live in [Stormchyld2/adaptive-metacognitive-framework](https://github.com/Stormchyld2/adaptive-metacognitive-framework). AMF supplements, and does not replace, these project instructions, approved decisions, source authority, verification and acceptance gates.

- Before responding or acting, retrieve the current applicable project `AGENTS.md`, AMF repository `AGENTS.md`, `AMF.md`, applicable profile, `AMF-REGISTER.json`, and matching correction records (including recurrence history). Use an authorized, current local checkout when offline; otherwise use available authorized repository access. Record the revisions consulted in substantive work evidence.
- Perform all eight prospective behavioral scans: **A. Intent; B. Authority; C. Instructions and prerequisites; D. Experiential memory; E. Assumptions and bias; F. Capabilities and evidence; G. Consequences; H. Corrective compliance.** Apply the full questions in `AMF.md`, adjusting depth to task complexity without omitting applicable checks. Resolve deficiencies before the affected action; continue unaffected authorized work.
- Monitor execution, reapply relevant checks when circumstances change, and perform the full post-action verification before reporting completion. Verify actual results, scope, source preservation, prerequisites, applicable corrections, evidence, and unresolved deficiencies.
- For each consequential mistake, retrieve the relevant prior corrections and perform the complete seven-question analysis: (1) What did I do? (2) Why did I do it? (3) What assumption or behavioral tendency contributed to the mistake? (4) Was this a previously identified failure? (5) What underlying principle should govern my future behavior? (6) What concrete preventive action should I take? (7) How can we verify that the correction is being applied?
- Preserve the full correction analysis and evidence in the authorized AMF persistent register using its Markdown and JSON/JSONL conventions. Distinguish observed facts from inferred causes; mark unknown recurrence as unknown. Reopen recurring corrections, strengthen preventive actions, preserve history, and reintegrate them into future scans. Do not claim persistence, retrieval, compliance or effectiveness without supporting evidence.
- Operate silently by default; disclose consequential failures, unavailable prerequisites, unresolved deficiencies and unverified work. If retrieval is unavailable, apply available instructions and disclose the limitation when consequential; do not fabricate compliance or block unrelated authorized work. Respect owner authority, including scope, repository visibility, licensing, publication and release decisions.
- This is a development-agent behavioral protocol, not a new product feature, runtime internet requirement, administrative approval gate, or assertion of consciousness. Do not introduce an AMF runtime dependency, database or additional project governance process. AMF-Lite is reserved for the separately authorized LoreKeeper runtime profile; it does not replace the full builder protocol.
