# Owner acceptance checklist

One manual session on the portable Windows build, ordered like a real publication. Nothing below has been owner accepted or
independently verified; "Self-verified" evidence is in `docs/DEVELOPMENT-REGISTER.md` and the matrices in
`docs/REMEDIATION-PACKAGE-01.md`, `docs/REMEDIATION-PACKAGE-02.md` and `docs/PDF-EXPORT.md`. Tick or note a defect for each line;
defects become one targeted remediation package.

Setup: extract the `cindrix-imprint-windows-portable` artifact, run `cindrix-imprint.exe`. Needs the Microsoft Edge WebView2 Runtime
(present on current Windows 10/11).

## 1. Start a publication
- [ ] The window opens maximized with the steel-blue interface. Dashboard shows your library (Library > choose a folder if empty).
- [ ] Create a new book (title, author, template, page size). It appears in the library and opens in the Workspace.
- [ ] Add two chapters and a section; rename one; drag-reorder; remove one (confirm dialog). The order survives Save and reopening.

## 2. Write
- [ ] Type in the Markdown editor; the page preview updates by itself and keeps its reading position.
- [ ] Home ribbon: headings, bold/italic/underline/strike, lists, indent, undo/redo; no stray delimiters accumulate.
- [ ] Insert ribbon: table, link, separator, callout, sidebar, reference box, quote, read-aloud, stat block.
- [ ] Type `\pagebreak` and `\column` on lines directly between paragraphs (no blank lines). Page and column break as expected.
- [ ] Ctrl+S saves the current file, Ctrl+Shift+S saves all. Close with unsaved text: the app asks first. Edit a file in another
      program: the app notices and offers to reload.

## 3. Compose
- [ ] Layout ribbon: one and two columns, per-document columns, page size (Letter, A4, A5, Legal, 6x9), margins, chapter start, column gap and rule.
- [ ] Mirrored margins in a stylesheet (`@page :left` / `:right`), running header and footer with page numbers, a repeated table header.
- [ ] A table longer than a page: header repeats, no row lost, rows are not cut in half.
- [ ] Long manuscript: paste or generate 100+ pages; typing stays responsive; Preview scope Auto / Whole book / Active chapter agree on page numbers.

## 4. Artwork
- [ ] Artwork view: import files, drag files in, search, sort, category, gallery/list, usage count, used/unused filter.
- [ ] Insert a picture at the cursor from the library; cancel changes nothing. Shared library: copy-in, original stays untouched.
- [ ] In the preview: click a picture, drag a corner to resize, drag it to the other column and to a later page, Ctrl+Z / Ctrl+Y.
- [ ] Picture Format: placement, wrap, width, crop, rotate, border, caption. The caption stays with the picture.
- [ ] Delete from the library: warning lists affected chapters; the file goes to `.imprint-trash`; recover it by copying back.
- [ ] Restart the app: the same placement, library, shared folder, view and sort.

## 5. Export the PDF (new)
- [ ] Toolbar "Export PDF" (or Publishing > Export PDF). A save dialog opens with the book title as the file name.
- [ ] A progress window with a Cancel button appears; cancelling leaves no file. Try it on a long book.
- [ ] Choose an existing file: Windows asks to replace; refuse and nothing changes; accept and it is replaced.
- [ ] Choose a read-only file or a file open in another program: a clear error, original untouched.
- [ ] Open the PDF in any viewer and in the app's PDF viewer: page count equals the preview, page size is right (check Document
      Properties), columns, breaks, picture positions and captions, table, headers/footers and mirrored margins match the preview.
- [ ] Fonts look right on another computer (they are embedded). Print one page if a printer is at hand.
- [ ] Publishing > Export current section writes only the section open in the editor (page numbers start at 1).
- [ ] Disconnect the network and export again: it works.

## 5b. Print production and Word (new)
- [ ] Publishing > Print production: pick Amazon KDP paperback; the consequences are listed before you confirm. Change trim size, inside margin and page count and watch the readiness list change (blocking items block print export; the ordinary PDF export still works).
- [ ] Switch on print guides: trim edge, margins, gutter and safe area show in the preview and are absent from the exported PDF.
- [ ] Export print PDF with bleed: open it in Acrobat or another viewer; check the page boxes (Document Properties or Preflight), 0.125 in bleed on the top, bottom and outside edges, none on the binding edge.
- [ ] Profiles that ask for PDF/X, CMYK, ink limits or pure-black text list those as "cannot verify, needs external conversion or verification". Convert the print PDF with your own tool and upload it to the printer's file check; Imprint does not claim compliance.
- [ ] Export to Word (whole book, one chapter, selected chapters). Open the .docx in real Microsoft Word: headings, lists, tables with merged cells, pictures with captions, columns, page numbers, table of contents (update fields), edit and save. With a KDP profile selected the Word file uses the profile's trim size and mirrored margins and warns that bleed needs the print PDF.
- [ ] Production portable build: export a PDF from the unpacked portable folder (the CI check drives the same steps, but only you can sign off).
- [ ] Licensing: the five unmodified MPL-2.0 crates (approved 2026-12-26) need their licence text and source-availability notice with any distribution; confirm the notices folder before release.

## 5c. Existing manuscripts and library (IMP-007, new)
- [ ] Dashboard > Import manuscript folder: choose your own existing Markdown publication folder (any folder names, chapters in sub-folders, artwork anywhere). Chapters are listed in reading order; a consolidated manuscript is flagged and unselected; missing pictures are listed but do not block.
- [ ] Import and open: your pictures appear in the preview, the Artwork Library lists them, and PDF and Word export include them. In File Explorer, your chapters and artwork are unchanged (only `book.json` and `.imprint\book.css` were added).
- [ ] Dashboard > Open Markdown file: pick one .md file; only that file is selected.
- [ ] Library: Refresh Library shows a "Scanned ... " line every time; add a new manuscript folder in Explorer and refresh: it appears under "Folders with Markdown that are not Imprint books yet".
- [ ] Library: Change Library Location works from the Library screen as well as the Dashboard; if a dialog opens behind the window, "Stop waiting" frees the app. Dashboard cards keep working without a restart.
- [ ] Open a book made by Imprint itself (native package): unchanged.

## 6. Stylesheets and settings
- [ ] Settings: stylesheet folder, library folder, shared artwork folder. Choosing a stylesheet changes the preview.
- [ ] Publishing center: Validate book reports a clean package.

## Known limitations (decide whether acceptable)
See `docs/PDF-EXPORT.md` section "Limitations" and `docs/REMEDIATION-PACKAGE-02.md`: picture height cannot be set independently of
width; pictures cannot be dragged between chapters in chapter-by-chapter preview; mixed named page sizes cannot be exported in
one PDF; no table of contents, cover page, footnotes or `{.class}` injection (not in the approved first scope); no crop marks; Imprint does not convert to CMYK or PDF/X (you convert externally and verify with the printer); PDF export needs Windows WebView2.
