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

## 6. Stylesheets and settings
- [ ] Settings: stylesheet folder, library folder, shared artwork folder. Choosing a stylesheet changes the preview.
- [ ] Publishing center: Validate book reports a clean package.

## Known limitations (decide whether acceptable)
See `docs/PDF-EXPORT.md` section "Limitations" and `docs/REMEDIATION-PACKAGE-02.md`: picture height cannot be set independently of
width; pictures cannot be dragged between chapters in chapter-by-chapter preview; mixed named page sizes cannot be exported in
one PDF; no table of contents, cover page, footnotes or `{.class}` injection (not in the approved first scope); no commercial
print output (bleed, crop marks, PDF/X, CMYK); PDF export needs Windows WebView2.
