# Book Package Specification — draft v0

Each book is a declarative folder in a user-selected library, not an executable plugin.

```text
Books/
  player-handbook/
    book.json
    book.css
    manuscript/
      front-matter/
        01-title.md
        02-copyright.md
      chapters/
        01-introduction.md
      appendices/
      back-matter/
    artwork/
    exports/
```

Candidate `book.json` (not yet implemented):

```json
{
  "schemaVersion": 1,
  "id": "player-handbook",
  "title": "Blackbox Protocol Player Handbook",
  "theme": "blackbox-core",
  "sections": [
    { "path": "manuscript/front-matter/01-title.md", "type": "title" },
    { "path": "manuscript/chapters/01-introduction.md", "type": "chapter" }
  ],
  "css": "book.css"
}
```

Implementation rules:
- Validate schema version, identity and nonempty title.
- Detect duplicate book IDs across a library.
- Preserve explicit section order rather than deriving publication order from filenames.
- Resolve every path within the canonical selected book root, rejecting absolute paths, traversal and symlink escape.
- Never execute manifest-provided shell commands.
- Keep sources unchanged during export; output is derived.
- Book CSS overrides shared CSS; optional snippets are reviewable edits.
- Report invalid/missing paths instead of using fake runtime data.
- Refresh folder discovery to pick up additional book packages, with no new application code required.

## New Book creation
The New Book command creates a new slug-named child directory in a selected parent; existing directories are rejected. Starter templates are stored under `templates/` and embedded at build time. Both templates share the structure.json directory and section definitions. Author, theme and pageSize are optional manifest metadata. Artwork subdirectories: covers, backgrounds, illustrations, frames, logos. Export subdirectories: digital and print. BlackBox starter CSS is provisional, not final approved page artwork. External template installation is not yet implemented.

## Section management
Section title is optional display metadata; rename changes this field, not source filenames or headings. New sections append to publication order; move controls reorder manifest entries. Removal retains source files and at least one section. Structural edits require saved drafts and matching manifest snapshot. Validation checks readable Markdown/CSS and standard folders; artwork and inline reference validation is pending.

## Library discovery
Open Library selects a parent directory. Immediate child directories containing book.json are scanned in deterministic folder order, validated, and displayed by title. Duplicate IDs and invalid manifests are reported; only the first valid duplicate is listed. Refresh rescans without changing the open manuscript. Book switching protects unsaved drafts. Nested libraries and persistent library settings are not yet supported.

## Blackbox Protocol publication collection
The shared preset `templates/blackbox-publications.json` contains the twelve F29 publications with owner-approved Player Handbook naming. New Book can prefill any title. New Collection creates a fresh blackbox-protocol directory with all twelve independent starter packages, refuses an existing collection folder, and reports partial failures without deleting source files. No release order or completed manuscript content is implied.
