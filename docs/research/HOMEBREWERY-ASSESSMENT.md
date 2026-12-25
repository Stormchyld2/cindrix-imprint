# Homebrewery Source Assessment

- **Date:** 2026-12-25 (UTC)
- **Type:** targeted, read-only. No Homebrewery code was imported into Imprint.
- **Status:** the recommendation in section 6 awaits owner approval.

Findings are labelled by how they were established:

- **[Source]** read directly in the revisions listed below.
- **[Probe]** observed by running the published parser and the compiled Blank theme
  in headless Chromium on Linux, in a throwaway directory outside this repository.
- **[Untested]** an expectation nobody has checked yet.

## 1. Sources examined

| Source | Revision | License |
| --- | --- | --- |
| https://github.com/naturalcrit/homebrewery | v3.24.3, commit `eafaba4956f0f3d01c0aee1a93cbe4e63dab5122` (2026-12-23) | MIT |
| https://github.com/naturalcrit/marked-hbfm | commit `58dc7293b6babc072cc7c6d356c193738d988b2c` (2026-10-20) | MIT, declared in `package.json` only |
| npm `marked-hbfm` | 1.0.3; its `src/` matches that commit apart from line endings | as above |

## 2. Summary

1. The Markdown engine is already a separate package, `marked-hbfm`. It turns text
   into an HTML string and needs no React, server or database.
2. **Homebrewery has no automatic pagination.** Pages exist only where the author
   writes `\page`.
3. **Homebrewery has no overflow detection.** Text that does not fit is cut off, in
   the preview and in the PDF, without a warning.
4. Both can be built on top of the existing output: a small probe detected overflow
   and split a long text into pages with nothing lost.
5. PDF output is the browser's print dialog. There is no PDF generator to reuse.
6. The parser depends on `expr-eval`, which has published critical and high
   security advisories with no fixed version. This needs a decision before M1 ships it.
7. The D&D fonts and artwork must not be carried over. Their licensing is not
   documented in the repository.

## 3. Verified findings

### 3.1 Renderer architecture

- [Source] `client/homebrew/brewRenderer/brewRenderer.jsx` is a React component. It
  splits the text on `\page`, calls `hbfm.render(pageText, index)` for each page,
  sanitises the result with `safeHTML.js`, and inserts it as
  `.page > .columnWrapper` inside a sandboxed `iframe`.
- [Source] React handles the iframe, toolbar, zoom, visible-page tracking and partial
  re-rendering. It takes no part in Markdown parsing.
- [Source] Two renderers exist: `V3` (`marked-hbfm`) and `legacy`
  (`shared/markdownLegacy.js` on Marked 0.3.19).
- [Source] The parser keeps module-level state for variables and heading IDs. Pages
  must be rendered in order, and rendering page 0 resets the heading IDs.

### 3.2 Markdown parsing and custom syntax

[Source] `marked-hbfm` configures Marked with these additions; the ones marked † were
also confirmed by the probe.

| Syntax | Purpose |
| --- | --- |
| `{{class,key:value … }}` † | Styled block or inline span |
| `{…}` after an element † | Adds classes, styles or attributes to it |
| `\page`, `\pagebreak`, optionally `{…}` † | New page (handled by the renderer, not the parser) |
| `\column`, `\columnbreak` † | Column break |
| `:` lines † | Vertical space |
| `Term :: Definition` † | Definition lists |
| `[name]: value`, `$[name]`, arithmetic | Variables, including `HB_pageNumber` |
| `:icon_name:` † | Icon-font glyphs |
| Tables with spans †(basic table only), alignment, super/subscript, smart quotes, ASCII diagrams | Marked extensions |

- [Source] The locked Marked version is 15.0.12. Several extensions require
  `marked <16`, although `marked-hbfm` itself allows `<19`. Imprint must pin Marked 15.
- [Source] `hbfm.validate()` reports unbalanced `div`, `span` and `a` tags.

### 3.3 HTML and CSS generation

- [Source] The parser emits HTML with class names only. All appearance comes from
  themes written in LESS.
- [Source] Themes stack: `Blank` is the base, and `5ePHB`, `5eDMG`, `Journal` and
  `UnearthedArcana` build on it.
- [Source] `Blank/style.less` is mostly genre-neutral: page box, columns, tables,
  lists, page numbers, table of contents, image wrapping and masks. It nevertheless
  imports the 5e fonts, the `assets.less` list and all icon fonts.
- [Source] Stylesheets refer to assets by absolute path, such as `/assets/…`.
- [Source] The Blank page is US Letter (215.9 × 279.4 mm) with two columns. Trim size,
  bleed, safety space, column count and gutter exist as document metadata, but no
  code in the examined revision applies them to layout. **Other page sizes are
  therefore not a feature we inherit;** they need custom CSS.

### 3.4 Page composition and automatic pagination

- [Source] The only page-splitting mechanism is the regular expression
  `^(?=\\page(?:break)?(?: *{[^\n{}]*})?$)`. No code measures content to place a break.
- [Source] CSS flows text between the two columns of one page, never to the next page.
- [Probe] 60 paragraphs without `\page` produced **one** page. Its content was
  5147 px wide in a 672 px text area, and its PDF was one page containing 9 of the
  60 paragraphs.

### 3.5 Overflow detection

- [Source] None. `.page` uses `overflow: clip` with `contain: strict`. No code compares
  content size with page size.
- [Probe] Overflow becomes extra columns to the right. The first extra column can show
  partly inside the right margin, so detection must compare against the **text area**
  edge. An early version of the probe compared against the page edge, and lost text.

### 3.6 Images and positioning

- [Source] Images are Markdown images with injected CSS, for example
  `{width:280px,wrapLeft}` or `{position:absolute,top:50px,right:30px}`. There is no
  visual insertion, dragging or resizing.
- [Source] Watercolor edge, corner and center masks are available through CSS classes.
- [Probe] Embedded `data:` images lose part of their address when a style is injected:
  the text at the `;` in `data:image/png;base64` is mangled inside the `--HB_src` CSS
  value. The picture shows, but shape-based wrapping does not work. Images should be
  separate files.

### 3.7 Text wrapping

- [Source] `.wrapLeft` and `.wrapRight` use CSS `float` with `shape-outside` taken from
  the image's own transparency.
- [Source] The names describe where the **text** goes: `wrapLeft` floats the image right.
- [Probe] Text followed the outline of a circular image in Chromium.
- [Untested] `shape-outside` requires images to be served with cross-origin
  permission. Tauri's asset protocol source sets that header, but this has not been
  tried in a Tauri window. The probe's test server could not settle the question.

### 3.8 Print and PDF

- [Source] "Get PDF" loads lazy images, then calls `window.print()` on the iframe. The
  user saves a PDF from the browser dialog. There is no server-side or library PDF
  generation.
- [Source] The project supports only Chrome and says other browsers may render differently.
- [Probe] Chromium's PDF function produced correct US Letter pages from this markup.
- [Source, Tauri] `wry` 0.58.2 exposes `print()`, which opens a dialog. The
  `webview2-com` 0.39.1 bindings already in our dependency tree include
  `ICoreWebView2PrintToPdf…`, a direct-to-file route on Windows.
- [Untested] PDF output from WebView2 on Windows, font embedding, bookmarks, bleed and
  print-shop requirements such as PDF/X or CMYK.

### 3.9 Editor and formatting tools

- [Source] The editor is CodeMirror 6 inside a React component. The files in
  `client/components/codeEditor/extensions/` (key bindings, folding, highlighting,
  icon autocomplete) import CodeMirror, not React.
- [Source] Snippets are plain JavaScript menu data plus text generators. Many are
  D&D-specific or licence texts for particular publishers, and image snippets point at
  the website's own addresses. `footer.gen.js` refers to an undefined `Markdown`
  variable and appears broken in this revision.

### 3.10 Browser, server and database dependencies

- [Source] Server: Express with **MongoDB through Mongoose**, Google Drive, and
  NaturalCrit accounts. **Prohibited in Imprint.**
- [Source] Browser: version history uses **IndexedDB** through `idb-keyval`, and
  interface state uses `localStorage`. **Neither may be carried over.**
- [Source] `shared/helpers.js` mixes useful functions, such as the metadata and style
  splitter, with network requests. It cannot be imported whole.
- [Probe] Rendering made no network requests other than for images named in the text.

### 3.11 Security

- [Source] `$[…]` arithmetic is evaluated by `expr-eval` 2.0.2. `npm audit` reports
  GHSA-8gw3-rxh4-v6jx, GHSA-jc85-fpwf-qm7x and GHSA-q9v2-7m5w-4693 (one critical and
  two high entries across the affected packages), with **no fix available**. The parser
  disables most operators, but whether a hostile manuscript can still reach the
  vulnerable code was not tested.
- [Probe] The parser passes raw HTML through, including `<script>` and `onerror`.
  Homebrewery relies on `safeHTML.js`, a deny-list. Imprint must sanitise parser output
  and keep a strict content security policy.

### 3.12 Compatibility

**Tauri, offline:** [Probe] the parser and Blank CSS ran from local files with no
server. [Untested] inside a Tauri window. Windows uses WebView2, which is Chromium-based
like Homebrewery's supported browser; Linux uses WebKitGTK, which may lay out
differently. Page breaks should be judged on Windows.

**Svelte 5:** [Source] the parser returns a string, so Svelte only has to place it in an
iframe. No renderer rewrite is needed. [Untested] in Svelte.

**Packaging problems in `marked-hbfm` 1.0.3:**

- [Probe] Its `browser` entry point does not export anything a bundler can use, and
  bundling it failed at run time. Selecting its `module` entry (`src/index.js`) worked.
  Vite may pick the broken entry by default.
- [Source] It lists two ESLint plugins as runtime dependencies. Installing it with
  Marked added 217 top-level package folders, though only 17 packages reach the bundle
  (334 KB minified).

## 4. Component classification

| Component | Decision proposed |
| --- | --- |
| `marked-hbfm` parser | **Reuse directly**, pinned, once the `expr-eval` issue is settled |
| `hbfm.validate()` | **Reuse directly** |
| `Blank/style.less` layout rules | **Adapt**: remove 5e fonts, artwork, credits and icon fonts not needed |
| Page splitting and `\page {…}` handling in `brewRenderer.jsx` | **Adapt**: small, extract from React |
| `safeHTML.js` | **Adapt** or replace with a maintained allow-list sanitiser |
| Metadata and style splitting in `shared/helpers.js` | **Adapt**: extract from network code |
| Print preparation in `shared/helpers.js` | **Adapt** for WebView2 PDF output |
| CodeMirror extensions; generic snippets (contents, index, footer, images) | **Adapt** in M2 and M3 |
| Watercolor masks | **Undecided**: useful, but provenance is undocumented |
| `server/`, MongoDB, Google Drive, accounts, vault, admin | **Exclude** |
| IndexedDB history, `localStorage` state | **Exclude** |
| React interface, navigation bar, notifications | **Exclude** |
| 5e, DMG, Unearthed Arcana and Journal themes, fonts, artwork, publisher logos | **Exclude** |
| Legacy renderer and Marked 0.3.19 | **Exclude** unless old documents must be supported |

## 5. Automatic pagination feasibility

**Feasible for ordinary text; not solved for every layout.**

[Probe] A throwaway routine rendered groups of blocks, measured whether they fitted the
text area, and searched for the largest group that did. For 400 paragraphs and 50
headings it made 45 pages, none overflowing, in about half a second. All 400 paragraphs
were present in the resulting PDF.

What this did **not** show:

- Splitting inside a paragraph. The probe broke only between blocks, so it can leave
  gaps at the bottom of pages.
- Splitting long tables, lists or `{{ }}` blocks. A block taller
  than a page can be detected, but not placed.
- Keeping headings with the text that follows, and widow and orphan control.
- Real manuscripts, images that load late, web fonts, spanning (`wide`) blocks, or
  re-pagination while typing.
- Any result in WebView2 on Windows.

## 6. Recommendation (needs owner approval)

**Use the published parser as it is, and write a thin Imprint layer around it.**

1. Depend on `marked-hbfm`, pinned to an exact version, with Marked 15 pinned.
2. Render pages into a sandboxed iframe owned by one small Svelte component. Do not
   port the React component.
3. Derive a genre-neutral base stylesheet from `Blank`, with openly licensed fonts.
4. Add Imprint's own measuring step for overflow warnings and automatic breaks.
   Keep `\page` as the author's explicit override.
5. Produce PDFs on Windows through WebView2's print-to-PDF function.

This keeps existing syntax working and avoids a rewrite. The alternatives are weaker:
embedding the whole Homebrewery client brings React, network calls and IndexedDB, and
copying the parser into this repository gives up upstream fixes. Copying does become
reasonable if `expr-eval` cannot be replaced cleanly.

## 7. Licensing and attribution

- [Source] Homebrewery: MIT, "Copyright (c) 2016 Scott Tolksdorf". The copyright and
  permission notice must accompany any copy or substantial portion, including adapted CSS.
- [Source] `marked-hbfm`: declares MIT and author David Bolack, but ships no license
  file. Attribute it along with Homebrewery, from which its README says it derives.
- [Source] Bundled parser dependencies are MIT, except `github-slugger` (ISC) and the
  Markdeep diagram code inside `marked-diagrams-markdeep` (BSD-2-Clause, Copyright
  2015-2021 Morgan McGuire). Their notices belong in a third-party notices file.
- [Source] Fonts and icons are licensed separately: Font Awesome Free (icons CC BY 4.0, fonts
  SIL OFL 1.1, code MIT), TeX Gyre Pagella (GUST Font
  License), DiceFont (SIL OFL 1.1), Game Icons (CC BY 3.0, credit required) and
  Permanent Marker (Apache 2.0).
- [Source] No license statement was found for the 5e-style fonts, Elderberry Inn icons,
  or most artwork and masks. The root MIT license does not make third-party material
  safe to reuse. **Do not import these.**

This is a technical reading, not legal advice.

## 8. Decisions needed

See "Outstanding decisions" in [DEVELOPMENT-REGISTER.md](../DEVELOPMENT-REGISTER.md).
