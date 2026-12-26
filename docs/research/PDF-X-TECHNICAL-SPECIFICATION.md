# Independent technical specification: commercial print PDF (PDF/X-1a:2001 and PDF/X-4)

> **SUPERSEDED (2026-12-26 16:06 UTC, owner's Final Clarification):** Imprint will NOT include a native PDF/X engine, colour conversion, Ghostscript or separate editions. PDF/X conversion and verification are done externally by the owner. The feasibility prototype (page boxes, XMP/output intent, RGB-to-CMYK with Little CMS) was built and tested, then removed from the product; only page boxes and bleed remain. This document is kept as research record only. Do not start development from sections 4 to 7.

Status: research and specification only (owner directive 2026-12-26, "Scribus Technical Reference Research"). No production code was written from it.

## 1. Provenance and clean-room rule

- Scribus is GPL-2.0-or-later. **No Scribus source code was read, copied, translated or adapted.** Only its published user documentation was consulted (the documentation page for PDF/X-3 export and the FLOSS Manuals chapter on its preflight verifier), plus the PDF Association's public description of the PDF/X family. Their text is cited as fact sources; none is reproduced.
- Anyone implementing from this document must not read Scribus, Ghostscript, MuPDF, Poppler or other GPL/AGPL source. Allowed inputs: the standards (ISO 15930-1 for PDF/X-1a, ISO 15930-7 for PDF/X-4, ISO 32000-1 for PDF 1.7, the ICC specification), library documentation for the permissive libraries named below, and this document. Every adopted library and any algorithm taken from a public paper goes into `docs/CODE-REUSE-REGISTER.md` with its licence and revision.
- Statements marked "(to verify)" come from general knowledge, not from a source read during this research, and must be checked against the standard or the library before they drive code.

## 2. What the standards require (functional requirements)

From the PDF Association summary: **PDF/X-1a** (ISO 15930-1:2001): CMYK, grey and spot colours only, no RGB or device-independent colour; no transparency or layers; every font embedded; no external data, encryption, JavaScript or visible annotations; content tied to an Output Intent. **PDF/X-3** adds colour-managed spaces (ICC-based, Lab) and requires an Output Intent. **PDF/X-4** (ISO 15930-7, based on PDF 1.6): allows live transparency, layers, 16-bit images and OpenType; the Output Intent's ICC profile must be embedded; colour-managed workflow.
Also needed, to verify against the standard text: TrimBox (or ArtBox) present and inside the MediaBox; BleedBox containing TrimBox; identification keys (`GTS_PDFXVersion`, `GTS_PDFXConformance` in the Info dictionary for X-1a; XMP `pdfxid:GTS_PDFXVersion` and PDF/A-style metadata for X-4); `Trapped` key; document ID; output-intent dictionary with `S /GTS_PDFX`, `OutputConditionIdentifier`, `DestOutputProfile`; DeviceRGB only where the output intent permits it (to verify).

What Scribus's documentation shows about the approach (functional, not code): PDF/X-3 export is available only when colour management is on; the print condition is set by an ICC profile chosen as output intent, with a required descriptive note; all fonts are embedded and subset; the PDF/X-3 mode is based on PDF 1.3, so transparency is not exported (it is reduced before export); its older manual described X-1a and X-4 as "in testing", and its preflight verifier checks missing glyphs, off-page objects, text overflow, transparency, missing images, image resolution, embedded PDFs, GIFs, annotations and fields, unprintable layers. These confirm that the same building blocks are needed here: output-intent selection, colour conversion, transparency reduction, font embedding and a preflight report.

## 3. What Imprint already has

- Layout and pagination (Paged.js) shared by preview and export; WebView2 `PrintToPdf` output with fonts embedded as subsets, selectable text and artwork embedded (native-verified).
- A PDF reader for inspection: `pdfjs-dist` (Apache-2.0), already used by the test scripts, giving operator lists (positions, transforms, images), fonts and page sizes.
- Printer profiles, trim and margin geometry, live readiness checks and a Publishing center panel (this branch).
- A Rust backend that writes files atomically and can host a post-processing stage, and a native Windows validation harness that opens and measures real PDFs.

## 4. What needs original development (processing sequence)

Chromium's Skia PDF backend writes PDF 1.4 with DeviceRGB colour, a transparency group on each page, soft masks for alpha images, shadings for gradients and ExtGState alpha for opacity (to verify on a sample file). The print stage therefore post-processes that file:

1. **Page geometry.** Print with the bleed included, then set per page: MediaBox, BleedBox, TrimBox (and ArtBox). Per-edge bleed (no bleed on the binding edge) is done by boxes: render with a uniform bleed, then crop the MediaBox/BleedBox on the binding side of each page, mirrored for odd and even pages. This is box editing only (no content change). Library: `lopdf` (MIT) or `pdf-lib` (MIT) (to verify API).
2. **Colour conversion.** Parse each content stream with a small tokenizer; rewrite colour-setting operators (`g G rg RG k K cs CS sc SC scn SCN`), shading dictionaries and image XObjects from sRGB to the target (CMYK printer profile, grey, or ICC-tagged RGB where the standard allows). Engine: Little CMS (`lcms2`, MIT): transform with the chosen intent and black-point compensation; the sRGB source profile can be built in code, so no profile file needs redistribution. **CMYK profiles are never bundled**: the author selects the printer's `.icc` file (redistribution terms of common profiles differ and must be checked before bundling any). Rules of our own: RGB (0,0,0) text and rules become K-only black (0 0 0 1 k), never a rich black; total ink above the profile's limit is reduced by scaling C, M and Y while keeping K (original, approximate method; the limit is checked again by preflight); images are converted without resampling (lossless Flate, or JPEG re-encode only when the author accepts it).
3. **Transparency.** X-4: keep as is, make the page group colour space consistent with the output intent. X-1a: no transparency may remain. Two original options: (A) PDF level: find objects using alpha, soft masks, blend modes or shadings with alpha, compute the page regions they affect, render those regions to a bitmap at the target ppi (a permissive renderer such as PDFium, BSD-3, via a Rust binding of about 6 to 10 MB, or Chromium itself), convert to CMYK and replace the region content, keeping unaffected text and vectors live; (B) HTML level: rasterise only the offending elements (shadows, alpha backgrounds, filters, alpha PNGs) in the export window before printing. Option A is more general and keeps text selectable; option B is simpler but misses what CSS cannot express per element. Whole pages are never rasterised and artwork keeps its resolution.
4. **Fonts.** Chromium embeds subsets; Type 3 fallbacks (restricted or bitmap fonts) are detected in preflight. The preflight lists fonts without an embedded font file and fonts that were substituted.
5. **Identification and output intent.** Write the output-intent dictionary with the embedded profile, the Info and XMP identification, `Trapped`, and the trailer ID.
6. **Preflight (a separate analysis pass on the finished file).** Page count and order; box consistency with the profile (trim size, bleed); fonts embedded; colour spaces used (nothing outside the standard's list); effective image resolution (image size divided by placed size, from the transform tracked in the operator list, which `pdfjs-dist` already exposes); total ink coverage (image pixels and vector colours); pure-K check for small text; transparency presence; forbidden features (encryption, JavaScript, annotations, external references); output intent present. Results are the five classes the owner asked for: passed, warning, blocking, cannot be verified, and awaiting final PDF.

## 5. Permissive building blocks (all to verify for this project before adoption)

`lopdf` or `pdf-lib` (MIT, PDF structure); `lcms2` (MIT, colour transforms and ink limiting building blocks); `pdfjs-dist` (Apache-2.0, already shipped); PDFium (BSD-3-Clause/Apache-2.0, rendering of regions for X-1a); `qpdf` (Apache-2.0, optional restructuring). Not usable: Ghostscript Community Edition (AGPL), MuPDF (AGPL), Poppler (GPL), Scribus (GPL), veraPDF (GPL/MPL dual, and it has no PDF/X rules).

## 6. Feasibility and effort (development days, with a wide range; no substantial code written yet)

- Page boxes, bleed handling, output intent, identification (X-4 skeleton): 3 to 5 days.
- Colour conversion for operators, shadings and images, pure-K and ink limit: 6 to 10 days.
- Preflight analyser and report in the Publishing center: 5 to 8 days.
- Self-built PDF/X conformance checker and negative-test fixtures: 3 to 5 days.
- **PDF/X-4 total: about 3 to 5 weeks.**
- X-1a transparency flattening (option A): 10 to 20 days, high risk; X-1a total about 6 to 9 weeks.
The work fits the existing Rust, TypeScript, Tauri and Chromium-print architecture and does not need a new publishing engine.

## 7. Remaining blockers and decisions for the owner

1. **Independent PDF/X validation.** No permissive or open validator for PDF/X was found. A self-built checker is self-verification only. Credible independent evidence would be Acrobat Pro's PDF/X preflight run on the sample files, a commercial validator, or a printer's own upload check (DriveThruRPG, IngramSpark, Lulu, Mixam). Until one of these runs, compliance must be reported as not independently verified.
2. **X-1a flattening** is the largest technical risk (section 4.3) and should be approved before work starts; PDF/X-4 can be built first.
3. **CMYK profiles:** the author supplies them; bundling any profile needs a licence check first.
4. **Skia output assumptions** (page transparency group, RGB colour, soft masks) must be confirmed on real exports before estimating tightly.

Recommendation: approve PDF/X-4 first (about 3 to 5 weeks), keep PDF/X-1a pending the flattening decision and a validation route. Substantial original development has not started and will not until the owner decides.

## 8. Addendum (2026-12-26): second functional reference and a measured sample

**Ghostscript public documentation (read as a functional reference only; no source read, no code or text reused; Ghostscript is not bundled).** Its high-level device page describes, as behaviour: a selectable PDF/X level (1, 3 or 4); all fonts embedded; the permitted colour spaces differ by level (X-1: grey, CMYK and separation with a grey or CMYK alternate; X-3 adds DeviceN); unsupported colour spaces are converted to a configured target space; transparency content is rendered to a bitmap only when the output is limited to a PDF version below 1.4; page boxes (TrimBox, BleedBox, ArtBox) are generated when missing and can be offset from the media box; creation and modification dates are mandatory; a document identifier is generated when none is given. The page does not state the output-intent rules for PDF/X. Confirms our plan: output intent, conversion to a target colour space, boxes with offsets, dates and identifiers are all required parts of a PDF/X writer.

**Measured sample (Chromium print-to-PDF, same Skia backend as WebView2, run in this sandbox, 2026-12-26).** One page with serif text, a coloured heading, a translucent box, a linear gradient and an inline SVG circle gave: header `%PDF-1.4`; a single `MediaBox` (432 x 648 pt for 6 x 9 in) and no TrimBox, BleedBox or ArtBox; colours written as `DeviceRGB` throughout; translucency as `ExtGState` `/ca` values; the gradient as an axial shading (`ShadingType 2`); an `Info` dictionary but no XMP metadata; **no trailer `ID`**; no output intent. So the post-processor must: raise the version to 1.6, add boxes, add `ID`, XMP and output intent, convert every RGB colour to the target space, and convert shading function colours and RGB images. It need not touch the transparency for PDF/X-4. These observations come from one sample and must be re-checked on the application's real exports (fonts, images, soft masks) before the estimate is final.

**Implementation order agreed with the owner (2026-12-26):** PDF/X-4 in-house first; PDF/X-1a held.
1. Structure stage (boxes, version, ID, Info dates, XMP identification, output intent from an author-supplied profile) with `lopdf` (MIT).
2. Colour stage (content-stream operators, shadings, images; Little CMS, MIT).
3. Preflight analyser and a self-built conformance check (self-verification only; independent validation remains an open blocker).
