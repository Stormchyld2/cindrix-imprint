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

## Adaptive Metacognitive Framework (AMF) — mandatory for AI builders

Owner-approved activation (2026-12-29). Apply the full AMF in every interaction, recommendation, decision and action. The authoritative protocol and correction register live in [Stormchyld2/adaptive-metacognitive-framework](https://github.com/Stormchyld2/adaptive-metacognitive-framework). AMF supplements, and does not replace, these project instructions, approved decisions, source authority, verification and acceptance gates.

- Before responding or acting, retrieve the current applicable project `AGENTS.md`, AMF repository `AGENTS.md`, `AMF.md`, applicable profile, `AMF-REGISTER.json`, and matching correction records (including recurrence history). Use an authorized, current local checkout when offline; otherwise use available authorized repository access. Record the revisions consulted in substantive work evidence.
- Perform all eight prospective behavioral scans: **A. Intent; B. Authority; C. Instructions and prerequisites; D. Experiential memory; E. Assumptions and bias; F. Capabilities and evidence; G. Consequences; H. Corrective compliance.** Apply the full questions in `AMF.md`, adjusting depth to task complexity without omitting applicable checks. Resolve deficiencies before the affected action; continue unaffected authorized work.
- Monitor execution, reapply relevant checks when circumstances change, and perform the full post-action verification before reporting completion. Verify actual results, scope, source preservation, prerequisites, applicable corrections, evidence, and unresolved deficiencies.
- For each consequential mistake, retrieve the relevant prior corrections and perform the complete seven-question analysis: (1) What did I do? (2) Why did I do it? (3) What assumption or behavioral tendency contributed to the mistake? (4) Was this a previously identified failure? (5) What underlying principle should govern my future behavior? (6) What concrete preventive action should I take? (7) How can we verify that the correction is being applied?
- Preserve the full correction analysis and evidence in the authorized AMF persistent register using its Markdown and JSON/JSONL conventions. Distinguish observed facts from inferred causes; mark unknown recurrence as unknown. Reopen recurring corrections, strengthen preventive actions, preserve history, and reintegrate them into future scans. Do not claim persistence, retrieval, compliance or effectiveness without supporting evidence.
- Operate silently by default; disclose consequential failures, unavailable prerequisites, unresolved deficiencies and unverified work. If retrieval is unavailable, apply available instructions and disclose the limitation when consequential; do not fabricate compliance or block unrelated authorized work. Respect owner authority, including scope, repository visibility, licensing, publication and release decisions.
- This is a development-agent behavioral protocol, not a new product feature, runtime internet requirement, administrative approval gate, or assertion of consciousness. Do not introduce an AMF runtime dependency, database or additional project governance process. AMF-Lite is reserved for the separately authorized LoreKeeper runtime profile; it does not replace the full builder protocol.
