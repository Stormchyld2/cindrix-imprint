// Reusable printer profiles and the continuous print-readiness checks.
// Every number in a named preset comes from the printer's own published documentation (`source`, `verified`).
// Nothing here is a universal rule: a profile only applies when the author picks it, and "custom" has no built-in restrictions.
// Profiles are plain JSON, so a publication can keep its own overrides in book.json without touching the preset.

export type PdfStandard = 'none' | 'print' | 'x1a' | 'x4';
export type ColorMode = 'rgb' | 'cmyk' | 'gray';
export type Binding = 'perfect' | 'saddle' | 'hardcover' | 'digital';
export interface Gutter { fromPages: number; toPages: number; inches: number }
export interface Source { url: string; verified: string; note?: string }
export interface PrinterProfile {
  id: string;
  name: string;
  /** Required PDF standard for a printer-compliant export. */
  standard: PdfStandard;
  binding: Binding;
  /** Allowed trim sizes in inches; empty means any trim size is allowed. */
  trims: { label: string; w: number; h: number }[];
  /** Bleed in inches. `null` for a publication without bleed. Bleed is never applied on the binding edge unless `bleedGutter` is set. */
  bleed: number | null;
  bleedGutter: boolean;
  /** Minimum outside, top and bottom margins in inches (without and with bleed). */
  minOutside: { noBleed: number; withBleed: number } | null;
  /** Safe content distance from trim in inches, where the printer states one. */
  safeMargin: number | null;
  /** Minimum inside (gutter) margin in inches, by page count. */
  gutters: Gutter[];
  minGutter: number | null;
  pages: { min: number; max: number } | null;
  /** Even page count required by the printer. */
  evenPages: boolean;
  color: ColorMode;
  /** Maximum total ink coverage in percent, where stated. */
  maxInk: number | null;
  /** Text at or below this size (pt) must be 100% K only, where stated. */
  blackTextPt: number | null;
  transparency: 'live' | 'flatten' | 'any';
  /** Minimum effective resolution in ppi for images; `null` = not stated. */
  minPpi: number | null;
  recommendedPpi: number | null;
  embedFonts: boolean;
  iccAllowed: boolean;
  notes: string[];
  sources: Source[];
}

const none = (id: string, name: string, extra: Partial<PrinterProfile> = {}): PrinterProfile => ({
  id, name, standard: 'none', binding: 'digital', trims: [], bleed: null, bleedGutter: false, minOutside: null, safeMargin: null, gutters: [], minGutter: null, pages: null,
  evenPages: false, color: 'rgb', maxInk: null, blackTextPt: null, transparency: 'any', minPpi: null, recommendedPpi: null, embedFonts: true, iccAllowed: true, notes: [], sources: [], ...extra,
});

const KDP_GUTTERS: Gutter[] = [
  { fromPages: 24, toPages: 150, inches: 0.375 }, { fromPages: 151, toPages: 300, inches: 0.5 }, { fromPages: 301, toPages: 500, inches: 0.625 },
  { fromPages: 501, toPages: 700, inches: 0.75 }, { fromPages: 701, toPages: 828, inches: 0.875 },
];
const KDP_URL = 'https://kdp.amazon.com/en_US/help/topic/GVBQ3CMEQW3W2VL6';
const KDP_TRIMS = [
  ['5 × 8 in', 5, 8], ['5.06 × 7.81 in', 5.06, 7.81], ['5.25 × 8 in', 5.25, 8], ['5.5 × 8.5 in', 5.5, 8.5], ['6 × 9 in', 6, 9], ['6.14 × 9.21 in', 6.14, 9.21], ['6.69 × 9.61 in', 6.69, 9.61],
  ['7 × 10 in', 7, 10], ['7.44 × 9.69 in', 7.44, 9.69], ['7.5 × 9.25 in', 7.5, 9.25], ['8 × 10 in', 8, 10], ['8.25 × 6 in', 8.25, 6], ['8.25 × 8.25 in', 8.25, 8.25],
  ['8.5 × 8.5 in', 8.5, 8.5], ['8.5 × 11 in', 8.5, 11], ['8.27 × 11.69 in', 8.27, 11.69],
].map(([label, w, h]) => ({ label: label as string, w: w as number, h: h as number }));

/** Generic profiles and the printer presets whose numbers were read from the printer's own documentation. */
export const BUILT_IN_PROFILES: PrinterProfile[] = [
  none('digital', 'Digital distribution (no print restrictions)', { notes: ['Ordinary PDF or Word export; no printer rules are applied.'] }),
  none('general-print', 'General printing (digital PDF at trim size)', {
    standard: 'print', binding: 'perfect', embedFonts: true, notes: ['Embedded fonts and the chosen trim size only. Printer-specific bleed, margins and colour are not assumed.'],
  }),
  none('pod-x1a', 'Print-on-demand PDF/X-1a:2001 (generic)', {
    standard: 'x1a', binding: 'perfect', color: 'cmyk', transparency: 'flatten', embedFonts: true, iccAllowed: false,
    notes: ['Generic PDF/X-1a:2001 settings. Bleed, ink limit and margins are NOT assumed: set them from your printer\'s specification or use a named preset.'],
  }),
  none('commercial-x4', 'Commercial printing PDF/X-4 (generic)', {
    standard: 'x4', binding: 'perfect', color: 'cmyk', transparency: 'live', embedFonts: true,
    notes: ['Generic PDF/X-4 settings. Bleed, ink limit and margins are NOT assumed: set them from your printer\'s specification.'],
  }),
  none('custom', 'Custom printer configuration', { standard: 'print', binding: 'perfect', notes: ['No built-in restrictions; every value is yours.'] }),
  none('kdp-paperback', 'Amazon KDP paperback', {
    standard: 'print', binding: 'perfect', trims: KDP_TRIMS, bleed: 0.125, bleedGutter: false, minOutside: { noBleed: 0.25, withBleed: 0.375 }, gutters: KDP_GUTTERS, minGutter: 0.375,
    pages: { min: 24, max: 828 }, color: 'rgb', embedFonts: true,
    notes: ['Bleed is optional for the interior, but if any page needs bleed the whole interior must be set up with bleed; bleed needs a fixed-format file (print-ready PDF), not Word.', 'Page limits depend on trim size and ink: 24 to 828 for black ink, 72 to 600 for standard colour. The widest range is used here; the exact limit for your trim is checked by KDP.', 'Minimum outside, top and bottom margin is 0.25 in without bleed and 0.375 in with bleed.'],
    sources: [{ url: KDP_URL, verified: '2026-12-26', note: 'Trim sizes, page counts, bleed, margin table' }, { url: 'https://kdp.amazon.com/en_US/help/topic/G201834180', verified: '2026-12-26', note: 'Custom trim range 4–8.5 in wide, 6–11.69 in high' }],
  }),
  none('kdp-hardcover', 'Amazon KDP hardcover', {
    standard: 'print', binding: 'hardcover', trims: [['5.5 × 8.5 in', 5.5, 8.5], ['6 × 9 in', 6, 9], ['6.14 × 9.21 in', 6.14, 9.21], ['7 × 10 in', 7, 10], ['8.25 × 11 in', 8.25, 11]].map(([label, w, h]) => ({ label: label as string, w: w as number, h: h as number })),
    bleed: 0.125, minOutside: { noBleed: 0.25, withBleed: 0.375 }, gutters: KDP_GUTTERS, minGutter: 0.375, pages: { min: 75, max: 550 }, embedFonts: true, color: 'rgb',
    notes: ['The general KDP margin and bleed rules are used; KDP\'s separate hardcover element guide was not available to read, so hardcover-specific interior rules are NOT included.'],
    sources: [{ url: 'https://kdp.amazon.com/en_US/help/topic/G201834180', verified: '2026-12-26', note: 'Hardcover trim sizes and page counts' }, { url: KDP_URL, verified: '2026-12-26' }],
  }),
  none('lightning-source', 'DriveThruRPG / Lightning Source interior', {
    standard: 'x1a', binding: 'perfect', bleed: 0.125, bleedGutter: false, safeMargin: 0.5, minGutter: 0.125, color: 'cmyk', maxInk: 240, transparency: 'flatten', minPpi: 72, recommendedPpi: 300,
    embedFonts: true, iccAllowed: false, evenPages: false,
    notes: ['PDF/X-1a:2001 (or X-3:2002) with all fonts embedded and transparency flattened.', 'Black-and-white interiors use grayscale images; colour interiors use CMYK with spot colours converted.', 'Single-page (1-up) format, no printer marks. Lightning Source adds a final blank page if needed.', 'A 1/16 in printing variance applies.'],
    sources: [{ url: 'https://help.lightningsource.com/hc/en-us/articles/5293943284237-Designing-and-Creating-Print-Ready-Digital-Files', verified: '2026-12-26' }],
  }),
  none('ingramspark', 'IngramSpark interior', {
    standard: 'print', binding: 'perfect', bleed: 0.125, bleedGutter: false, safeMargin: 0.5, color: 'cmyk', blackTextPt: 24, recommendedPpi: 300, embedFonts: true, iccAllowed: false, evenPages: true,
    notes: ['Single-page (1-up) PDF with no marks; the final page count must be even (a barcode page may be added).', 'Text 24 pt or smaller must be 100% black only; spot colours converted to CMYK; no ICC profiles.', 'The page read did not state a required PDF/X version or a total ink limit: neither is assumed.'],
    sources: [{ url: 'https://www.ingramspark.com/blog/file-requirements-for-print-books', verified: '2026-12-26' }],
  }),
  none('lulu', 'Lulu interior', {
    standard: 'print', binding: 'perfect', bleed: 0.125, safeMargin: 0.5, minGutter: 0.2, color: 'rgb', maxInk: 270, transparency: 'flatten', recommendedPpi: 300, embedFonts: true, iccAllowed: true,
    notes: ['sRGB or CMYK accepted; solid black at 100% K only; total area coverage at most 270%.', 'Transparent layers and vector objects must be flattened; no trim or bleed marks; no password protection.', 'Lulu does not name a PDF/X standard on the page read.'],
    sources: [{ url: 'https://help.api.lulu.com/en/support/solutions/articles/64000254609-pdf-creation-settings', verified: '2026-12-26' }],
  }),
  none('mixam', 'Mixam (generic quiet-area rules)', {
    standard: 'print', binding: 'perfect', bleed: 3 / 25.4, safeMargin: 5 / 25.4, color: 'cmyk', embedFonts: true,
    notes: ['3 mm bleed on most products; 5 mm quiet area from the trim; 12 mm from the binding edge (15 mm for hardcover). Preferred colour profile: GRACoL2006_Coated1v2.', 'Mixam asks for text outlines or reliably embedded fonts; no PDF/X version, resolution or ink limit was stated on the page read, so none is assumed.'],
    sources: [{ url: 'https://mixam.co.uk/support/filesetup', verified: '2026-12-26' }],
  }),
];

/** Per-publication choices on top of a profile. Stored in book.json (`print`); the preset itself is never modified. */
export interface PrintSettings {
  profileId: string;
  trimW: number | null;
  trimH: number | null;
  bleed: number | null;
  /** Inside and outside margins in inches (null = use the layout margin). */
  inside: number | null;
  outside: number | null;
  minPpi: number | null;
  maxInk: number | null;
}
export const DEFAULT_PRINT: PrintSettings = { profileId: 'digital', trimW: null, trimH: null, bleed: null, inside: null, outside: null, minPpi: null, maxInk: null };

export function profileById(id: string, custom: PrinterProfile[] = []): PrinterProfile {
  return [...BUILT_IN_PROFILES, ...custom].find((p) => p.id === id) ?? BUILT_IN_PROFILES[0];
}
export function parsePrintSettings(raw: unknown): PrintSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : null);
  return {
    profileId: typeof r.profileId === 'string' && r.profileId.length < 80 ? r.profileId : DEFAULT_PRINT.profileId,
    trimW: num(r.trimW, 2, 20), trimH: num(r.trimH, 2, 30), bleed: num(r.bleed, 0, 1), inside: num(r.inside, 0, 3), outside: num(r.outside, 0, 3), minPpi: num(r.minPpi, 36, 1200), maxInk: num(r.maxInk, 100, 400),
  };
}
/** The profile with the publication's overrides applied; the preset object is not changed. */
export function effectiveProfile(base: PrinterProfile, s: PrintSettings): PrinterProfile {
  return { ...base, bleed: s.bleed ?? base.bleed, minPpi: s.minPpi ?? base.minPpi, maxInk: s.maxInk ?? base.maxInk };
}
/** Minimum inside margin for a page count; null when the profile states none. */
export function requiredGutter(p: PrinterProfile, pages: number): number | null {
  const row = p.gutters.find((g) => pages >= g.fromPages && pages <= g.toPages);
  if (row) return row.inches;
  if (p.gutters.length && pages > p.gutters[p.gutters.length - 1].toPages) return p.gutters[p.gutters.length - 1].inches;
  if (p.gutters.length) return p.gutters[0].inches;
  return p.minGutter;
}

export type Level = 'ok' | 'warn' | 'error' | 'pending' | 'unverifiable';
export interface Finding { id: string; level: Level; message: string; fix?: string; where?: string }
export interface Artwork { path: string; widthPx: number; heightPx: number; placedWIn: number; placedHIn: number; missing?: boolean }
export interface Situation {
  pages: number | null;
  trimW: number; trimH: number;
  inside: number; outside: number; top: number; bottom: number;
  bleed: number | null;
  artwork: Artwork[];
  fonts: { name: string; installed: boolean }[];
  blankPages: number[];
}

const f2 = (n: number) => (Math.round(n * 1000) / 1000).toString();
const near = (a: number, b: number) => Math.abs(a - b) < 0.006;

/** Requirements that can be judged while the book is being written. Anything that needs the finished PDF is reported as `pending`. */
export function evaluate(profile: PrinterProfile, s: Situation): Finding[] {
  const out: Finding[] = [];
  const add = (id: string, level: Level, message: string, fix?: string, where?: string) => out.push({ id, level, message, fix, where });
  if (profile.id === 'digital') { add('digital', 'ok', 'Digital distribution: no printer rules apply.'); return out; }
  // trim size
  if (profile.trims.length) {
    const match = profile.trims.find((t) => near(t.w, s.trimW) && near(t.h, s.trimH));
    if (match) add('trim', 'ok', `Trim size ${match.label} is supported by ${profile.name}.`);
    else add('trim', 'error', `Trim size ${f2(s.trimW)} × ${f2(s.trimH)} in is not one of the sizes ${profile.name} supports.`, 'Set a supported trim size under Print production.');
  } else add('trim', 'ok', `Trim size ${f2(s.trimW)} × ${f2(s.trimH)} in (this profile restricts no sizes).`);
  // page count
  if (s.pages === null) add('pages', 'unverifiable', 'Page count is not known until the preview has been laid out.');
  else {
    if (profile.pages) {
      if (s.pages < profile.pages.min || s.pages > profile.pages.max) add('pages', 'error', `${s.pages} pages is outside the ${profile.pages.min} to ${profile.pages.max} pages this profile accepts.`, s.pages < profile.pages.min ? 'Add content or pages.' : 'Reduce the page count or split the book.');
      else add('pages', 'ok', `${s.pages} pages is within ${profile.pages.min} to ${profile.pages.max}.`);
    }
    if (profile.evenPages) add('even', s.pages % 2 === 0 ? 'ok' : 'warn', s.pages % 2 === 0 ? 'Page count is even.' : `Page count ${s.pages} is odd; ${profile.name} needs an even count.`, s.pages % 2 === 0 ? undefined : 'Add or remove one page (a blank page is not added automatically).');
  }
  // gutter
  const gut = s.pages === null ? profile.minGutter : requiredGutter(profile, s.pages);
  if (gut !== null) {
    if (s.inside + 1e-6 < gut) add('gutter', 'error', `Inside margin ${f2(s.inside)} in is below the ${f2(gut)} in this profile needs${s.pages !== null ? ` for ${s.pages} pages` : ''}.`, `Set the inside margin to at least ${f2(gut)} in.`);
    else add('gutter', 'ok', `Inside margin ${f2(s.inside)} in meets the ${f2(gut)} in minimum${s.pages !== null ? ` for ${s.pages} pages` : ''}.`);
  }
  // outside / top / bottom
  if (profile.minOutside) {
    const need = s.bleed ? profile.minOutside.withBleed : profile.minOutside.noBleed;
    const low = [['outside', s.outside], ['top', s.top], ['bottom', s.bottom]].filter(([, v]) => (v as number) + 1e-6 < need).map(([k]) => k);
    if (low.length) add('margins', 'error', `The ${low.join(', ')} margin is below the ${f2(need)} in minimum (${s.bleed ? 'with' : 'without'} bleed).`, `Raise those margins to at least ${f2(need)} in.`);
    else add('margins', 'ok', `Outside, top and bottom margins meet the ${f2(need)} in minimum.`);
  }
  if (profile.safeMargin !== null) {
    const low = [['inside', s.inside], ['outside', s.outside], ['top', s.top], ['bottom', s.bottom]].filter(([, v]) => (v as number) + 1e-6 < (profile.safeMargin as number)).map(([k]) => k);
    add('safe', low.length ? 'warn' : 'ok', low.length ? `The ${low.join(', ')} margin is inside the ${f2(profile.safeMargin)} in safe area; text and artwork there may be trimmed.` : `Margins keep content inside the ${f2(profile.safeMargin)} in safe area.`, low.length ? 'Increase those margins, or keep text and artwork out of that strip.' : undefined);
  }
  // bleed
  if (profile.bleed !== null) {
    if (s.bleed === null) add('bleed', 'ok', 'Publication has no bleed (allowed unless artwork must reach the page edge).');
    else if (profile.bleed !== null && !near(s.bleed, profile.bleed)) add('bleed', 'warn', `Bleed is ${f2(s.bleed)} in; ${profile.name} specifies ${f2(profile.bleed)} in.`, `Set bleed to ${f2(profile.bleed)} in.`);
    else add('bleed', 'ok', `Bleed is ${f2(s.bleed)} in.`);
  } else if (s.bleed !== null) add('bleed', 'warn', 'Bleed is set but this profile states no bleed requirement.');
  // artwork
  const min = profile.minPpi;
  let low = 0;
  for (const a of s.artwork) {
    if (a.missing) { add('art-missing', 'error', `Artwork file is missing: ${a.path}.`, 'Restore the file or remove the picture.', a.path); continue; }
    const ppi = Math.min(a.widthPx / Math.max(a.placedWIn, 0.01), a.heightPx / Math.max(a.placedHIn, 0.01));
    const need = min ?? 0;
    if (need && ppi + 0.5 < need) { low++; add('art-ppi', 'error', `${a.path} prints at ${Math.round(ppi)} ppi at its placed size; ${need} ppi is required.`, 'Use a larger source image or place it smaller.', a.path); }
    else if (profile.recommendedPpi && ppi + 0.5 < profile.recommendedPpi) add('art-ppi-rec', 'warn', `${a.path} prints at ${Math.round(ppi)} ppi; ${profile.recommendedPpi} ppi is recommended.`, undefined, a.path);
  }
  if (!low && s.artwork.length && !s.artwork.some((a) => a.missing)) add('art-ok', 'ok', `${s.artwork.length} picture${s.artwork.length === 1 ? '' : 's'} meet the resolution requirement.`);
  // fonts
  const missingFonts = s.fonts.filter((f) => !f.installed).map((f) => f.name);
  if (missingFonts.length) add('fonts', 'error', `Font${missingFonts.length === 1 ? '' : 's'} not installed on this computer: ${missingFonts.join(', ')}. A substitute would be embedded instead.`, 'Install the font or change the stylesheet.');
  else if (s.fonts.length) add('fonts', 'ok', 'All fonts named in the stylesheet are installed.');
  if (profile.embedFonts) add('embed', 'pending', 'Font embedding is confirmed after the PDF is generated.');
  if (s.blankPages.length) add('blank', 'warn', `Blank page${s.blankPages.length === 1 ? '' : 's'}: ${s.blankPages.slice(0, 8).join(', ')}${s.blankPages.length > 8 ? '…' : ''}. Check they are intended.`, undefined, 'pages ' + s.blankPages.join(','));
  // Requirements Imprint cannot satisfy or verify itself: its PDFs are RGB with live transparency. They stay on the profile, never reported as passed.
  const ext = 'Needs external conversion or verification (Imprint does not convert colour or certify PDF/X).';
  if (profile.standard === 'x1a' || profile.standard === 'x4') add('pdfx', 'unverifiable', `${profile.standard === 'x1a' ? 'PDF/X-1a:2001' : 'PDF/X-4'} is required. ${ext}`);
  if (profile.color === 'cmyk') add('color', 'unverifiable', `${profile.name} wants CMYK output. Imprint exports RGB. ${ext}`);
  if (profile.color === 'gray') add('color', 'unverifiable', `${profile.name} wants grayscale output. ${ext}`);
  if (profile.transparency === 'flatten') add('transparency', 'unverifiable', `${profile.name} requires flattened transparency. ${ext}`);
  if (profile.standard !== 'none' && profile.color === 'cmyk') add('icc', 'unverifiable', `Output profile (ICC) and output intent for the printer. ${ext}`);
  if (profile.maxInk !== null) add('ink', 'unverifiable', `Total ink coverage (limit ${profile.maxInk}%) cannot be measured by Imprint. ${ext}`);
  if (profile.blackTextPt !== null) add('black', 'unverifiable', `100% black for text of ${profile.blackTextPt} pt or smaller cannot be checked by Imprint. ${ext}`);
  return out;
}

export interface Readiness { errors: number; warnings: number; pending: number; unverifiable: number; ok: number; ready: boolean }
export function readiness(findings: Finding[]): Readiness {
  const c = (l: Level) => findings.filter((f) => f.level === l).length;
  const r = { errors: c('error'), warnings: c('warn'), pending: c('pending'), unverifiable: c('unverifiable'), ok: c('ok') };
  return { ...r, ready: r.errors === 0 };
}
