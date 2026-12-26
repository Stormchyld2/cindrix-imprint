// Editable Word (.docx) export. The document is built from the authoritative Markdown and the publication settings, not from the
// rendered pages: paragraphs, headings, lists and tables stay editable, pictures are embedded, styles are named Word styles.
// Word and Paged.js paginate differently, so page numbers will not match the preview; everything that cannot be carried over is
// reported as a warning instead of being dropped silently.
import { AlignmentType, BorderStyle, ColumnBreak, Document, ExternalHyperlink, Footer, Header, HeadingLevel, ImageRun, LevelFormat, MultiplePagesType, Packer,
  PageBreak, PageNumber, Paragraph, ShadingType, SimpleField, Table, TableCell, TableOfContents, TableRow, TextRun, VerticalAlign, WidthType, SectionType,
  HorizontalPositionAlign, HorizontalPositionRelativeFrom, VerticalPositionRelativeFrom, TextWrappingType, TextWrappingSide } from 'docx';
import type { Token, Tokens } from 'marked';
import { IMAGE_RE, parseAttrs, type ImageAttrs } from './image-attrs';
import { lexMarkdown, outsideCode } from './markdown-render';
import { PAGE_SIZES, effectiveColumns, effectiveStart, type Layout } from './layout';

export interface DocxSectionInput { title: string; type: string; markdown: string; columns?: 1 | 2; start?: 'page' | 'continuous' | 'default' }
export interface DocxImage { bytes: Uint8Array; mime: string }
export interface DocxInput {
  title: string; author?: string; sections: DocxSectionInput[]; layout: Layout;
  /** Printer-profile geometry in inches, applied instead of the generic layout when present. */
  geometry?: { trimW: number; trimH: number; inside: number; outside: number; top: number; bottom: number; mirror: boolean; profileName: string; /** Bleed the profile asks for, in inches; Word cannot carry it. */ bleed?: number };
  images: Record<string, DocxImage>;
  includeToc?: boolean;
}
export interface DocxResult { bytes: Uint8Array; warnings: string[]; stats: { paragraphs: number; tables: number; images: number; sections: number } }

const TWIP = 1440, PX = 96;
const tw = (inch: number) => Math.round(inch * TWIP);

export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return { w: ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0, h: ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0 };
  if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49) return { w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return null;
}
const normPath = (p: string) => p.replace(/^(\.\.?\/)+/, '');

interface Fmt { bold?: boolean; italics?: boolean; strike?: boolean; code?: boolean; sup?: boolean; sub?: boolean; style?: string }
interface Ctx { warnings: Set<string>; images: Record<string, DocxImage>; refs: { alt: string; path: string; a: ImageAttrs }[]; textW: number; stats: DocxResult['stats']; listInstance: number; used: Set<string>; pendingFloat: ImageRun[] }

const warn = (c: Ctx, m: string) => c.warnings.add(m);
const MARK = /\uE000(\d+)\uE001/g;

function imageRun(c: Ctx, ref: Ctx['refs'][number], floating: boolean): ImageRun | null {
  const path = normPath(ref.path), img = c.images[path];
  if (!img) { warn(c, `Picture not found, not embedded: ${path}`); return null; }
  if (!/^image\/(png|jpe?g|gif)$/.test(img.mime)) { warn(c, `${path}: ${img.mime} pictures cannot be embedded in Word; it is left out (convert to PNG or JPEG).`); return null; }
  const size = imageSize(img.bytes); if (!size || !size.w || !size.h) { warn(c, `${path}: picture size could not be read; not embedded.`); return null; }
  const a = ref.a, maxW = c.textW * PX;
  let w = Math.min(size.w, maxW); if (a.width) w = (maxW * a.width) / 100;
  const h = (w * size.h) / size.w;
  if (a.rotate || a.flip || a.crop || a.border || a.radius) warn(c, `${path}: rotation, flip, crop, border and rounded corners are not applied in Word; the original picture is embedded.`);
  if (a.page || a.span) warn(c, `${path}: fixed page position and column or page spanning are not reproduced in Word; the picture is placed in the text flow.`);
  c.stats.images++;
  const type = img.mime === 'image/png' ? 'png' : img.mime === 'image/gif' ? 'gif' : 'jpg';
  const opts: Record<string, unknown> = { type, data: img.bytes, transformation: { width: Math.round(w), height: Math.round(h) }, altText: { name: path.split('/').pop() ?? path, description: ref.alt || path, title: ref.alt || path } };
  if (floating) {
    const left = a.align === 'left', sp = Math.round((a.space ?? 8) * 9525);
    opts.floating = { horizontalPosition: { relative: HorizontalPositionRelativeFrom.COLUMN, align: left ? HorizontalPositionAlign.LEFT : HorizontalPositionAlign.RIGHT }, verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: 0 },
      wrap: { type: TextWrappingType.SQUARE, side: left ? TextWrappingSide.RIGHT : TextWrappingSide.LEFT }, margins: { top: 0, bottom: sp, left: left ? 0 : sp, right: left ? sp : 0 } };
  }
  return new ImageRun(opts as never);
}

function runs(c: Ctx, tokens: Token[] | undefined, f: Fmt = {}): (TextRun | ExternalHyperlink | ImageRun)[] {
  const out: (TextRun | ExternalHyperlink | ImageRun)[] = [];
  const text = (t: string, g: Fmt) => {
    let last = 0; MARK.lastIndex = 0;
    for (let m = MARK.exec(t); m; m = MARK.exec(t)) {
      if (m.index > last) out.push(plain(t.slice(last, m.index), g));
      const ref = c.refs[Number(m[1])]; const r = ref ? imageRun(c, ref, false) : null; if (r) out.push(r);
      last = m.index + m[0].length;
    }
    if (last < t.length) out.push(plain(t.slice(last), g));
  };
  const plain = (t: string, g: Fmt) => new TextRun({ text: t, bold: g.bold, italics: g.italics, strike: g.strike, superScript: g.sup, subScript: g.sub, font: g.code ? 'Consolas' : undefined, style: g.style });
  for (const t of tokens ?? []) {
    const k = t as Tokens.Generic;
    switch (t.type) {
      case 'text': case 'escape': if (k.tokens?.length) out.push(...runs(c, k.tokens, f)); else text(decode(k.text ?? ''), f); break;
      case 'strong': out.push(...runs(c, k.tokens, { ...f, bold: true })); break;
      case 'em': out.push(...runs(c, k.tokens, { ...f, italics: true })); break;
      case 'del': out.push(...runs(c, k.tokens, { ...f, strike: true })); break;
      case 'codespan': text(decode(k.text), { ...f, code: true }); break;
      case 'br': out.push(new TextRun({ break: 1 })); break;
      case 'link': {
        const inner = runs(c, k.tokens, { ...f, style: 'Hyperlink' }).filter((r): r is TextRun => r instanceof TextRun);
        if (/^(https?:|mailto:)/i.test(k.href)) out.push(new ExternalHyperlink({ link: k.href, children: inner })); else { warn(c, `Link to "${k.href}" is not an external address; kept as text.`); out.push(...inner); }
        break;
      }
      case 'subSuperText': out.push(...runs(c, k.tokens, { ...f, sup: k.tag === 'sup', sub: k.tag === 'sub' })); break;
      case 'mustacheSpans': warn(c, 'Styled spans ({{...}}) are exported as plain text; their CSS styling is not carried over.'); out.push(...runs(c, k.tokens, f)); break;
      case 'html': { const h = String(k.raw); if (/^<br\s*\/?>$/i.test(h)) out.push(new TextRun({ break: 1 })); else if (!/^<\/?(sup|sub|span|em|strong|i|b)\b/i.test(h)) warn(c, `Inline HTML ${h.slice(0, 40)} is not supported in Word and was left out.`); break; }
      default: if (k.text) text(decode(String(k.text)), f);
    }
  }
  return out;
}
function decode(s: string): string { return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"); }

type Block = Paragraph | Table | TableOfContents;
const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];

function para(c: Ctx, kids: (TextRun | ExternalHyperlink | ImageRun)[], opts: Record<string, unknown> = {}): Paragraph {
  c.stats.paragraphs++;
  const lead = c.pendingFloat.splice(0);
  return new Paragraph({ ...opts, children: [...lead, ...kids] } as never);
}

function blocks(c: Ctx, tokens: Token[], style: { quote?: boolean; callout?: boolean; indent?: number } = {}): Block[] {
  const out: Block[] = [];
  const sty = (o: Record<string, unknown> = {}) => (style.quote ? { style: 'Quote', ...o } : style.callout ? { style: 'Callout', ...o } : o);
  for (const t of tokens) {
    const k = t as Tokens.Generic;
    switch (t.type) {
      case 'space': break;
      case 'heading': out.push(para(c, runs(c, k.tokens), { heading: HEADINGS[Math.min(k.depth, 6) - 1] })); break;
      case 'paragraph': {
        const only = k.tokens?.length === 1 && k.tokens[0].type === 'text' && /^\uE000\d+\uE001$/.test(String(k.tokens[0].raw).trim());
        if (only) {
          const ref = c.refs[Number(/\d+/.exec(String(k.tokens![0].raw))![0])];
          const a = ref.a, floating = (a.align === 'left' || a.align === 'right') && a.wrap !== false && !a.caption && !a.span && !a.page;
          const r = imageRun(c, ref, floating);
          if (!r) { out.push(para(c, [new TextRun({ text: `[Picture not exported: ${ref.path}]`, italics: true })], sty())); break; }
          if (floating) { c.pendingFloat.push(r); break; }
          if ((a.align === 'left' || a.align === 'right') && a.wrap !== false && a.caption) warn(c, `${ref.path}: a captioned picture is placed in the text flow, not wrapped by text, in Word.`);
          out.push(para(c, [r], { alignment: a.align === 'center' ? AlignmentType.CENTER : a.align === 'right' ? AlignmentType.RIGHT : AlignmentType.LEFT, keepNext: !!a.caption, spacing: { before: 120, after: a.caption ? 40 : 120 } }));
          if (a.caption) out.push(para(c, [new TextRun({ text: a.caption })], { style: 'Caption', alignment: a.align === 'center' ? AlignmentType.CENTER : AlignmentType.LEFT }));
        } else out.push(para(c, runs(c, k.tokens), sty()));
        break;
      }
      case 'text': out.push(para(c, runs(c, k.tokens ?? [t]), sty())); break;
      case 'list': {
        const instance = ++c.listInstance;
        const walk = (list: Tokens.List, level: number) => {
          for (const item of list.items) {
            const kids: Token[] = item.tokens ?? [];
            const inline = kids.filter((x) => x.type === 'text' || x.type === 'paragraph').flatMap((x) => (x as Tokens.Generic).tokens ?? []);
            out.push(para(c, runs(c, inline), list.ordered ? { numbering: { reference: 'imprint-numbered', level, instance } } : { numbering: { reference: 'imprint-bullets', level } }));
            for (const sub of kids) if (sub.type === 'list') walk(sub as Tokens.List, Math.min(level + 1, 3)); else if (sub.type !== 'text' && sub.type !== 'paragraph' && sub.type !== 'space') out.push(...blocks(c, [sub]));
          }
        };
        walk(t as Tokens.List, 0); break;
      }
      case 'table': case 'spanTable': out.push(table(c, t as unknown as { header: unknown[]; rows: unknown[][] })); break;
      case 'blockquote': out.push(...blocks(c, k.tokens ?? [], { quote: true })); break;
      case 'code': for (const line of String(k.text).split('\n')) out.push(para(c, [new TextRun({ text: line || ' ', font: 'Consolas' })], { style: 'Code' })); break;
      case 'hr': out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '888888', space: 1 } }, children: [] })); c.stats.paragraphs++; break;
      case 'mustacheDivs': { warn(c, 'Styled blocks ({{...}}) are exported as shaded "Callout" paragraphs; their individual CSS styling is not carried over.'); out.push(...blocks(c, k.tokens ?? [], { callout: true })); break; }
      case 'hardBreaks': for (let i = 0; i < Number(k.length); i++) out.push(para(c, [])); break;
      case 'html': {
        const h = String(k.raw).trim();
        if (h === '<!--imprint-break:page-->') out.push(new Paragraph({ children: [new PageBreak()] }));
        else if (h === '<!--imprint-break:column-->') out.push(new Paragraph({ children: [new ColumnBreak()] }));
        else if (!/^<!--/.test(h)) warn(c, `HTML block "${h.slice(0, 50)}" is not supported in Word and was left out.`);
        break;
      }
      case 'def': break;
      default: if (k.text || k.raw) { warn(c, `Content of type "${t.type}" was exported as plain text.`); out.push(para(c, [new TextRun({ text: decode(String(k.text ?? k.raw)) })])); }
    }
  }
  return out;
}

function table(c: Ctx, t: { header: unknown[]; rows: unknown[][]; align?: unknown }): Table {
  c.stats.tables++;
  type Cell = { tokens: Token[]; header?: boolean; align?: string | null; colspan?: number; rowspan?: number };
  const mk = (cell: Cell, header: boolean) => new TableCell({
    children: [para(c, runs(c, cell.tokens), { alignment: cell.align === 'right' ? AlignmentType.RIGHT : cell.align === 'center' ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { before: 20, after: 20 } })],
    columnSpan: cell.colspan && cell.colspan > 1 ? cell.colspan : undefined, rowSpan: cell.rowspan && cell.rowspan > 1 ? cell.rowspan : undefined,
    shading: header ? { type: ShadingType.CLEAR, color: 'auto', fill: 'E8ECF1' } : undefined, verticalAlign: VerticalAlign.TOP,
  });
  const row = (cells: Cell[], header: boolean) => new TableRow({ tableHeader: header, cantSplit: true, children: cells.filter((x) => x.colspan !== 0 && x.rowspan !== 0).map((x) => mk(x, header)) });
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [...(Array.isArray(t.header[0]) ? (t.header as Cell[][]) : [t.header as Cell[]]).map((r) => row(r, true)), ...t.rows.map((r) => row(r as Cell[], false))] });
}

function prepare(c: Ctx, markdown: string): string {
  return outsideCode(markdown.replace(/\r\n/g, '\n'), (text) => text
    .replace(IMAGE_RE, (_m, alt: string, path: string, attrs?: string) => { c.refs.push({ alt, path, a: parseAttrs(attrs) }); return `\uE000${c.refs.length - 1}\uE001`; })
    .replace(/^\\(?:pagebreak|page)[ \t]*$/gm, '<!--imprint-break:page-->').replace(/^\\column(?:break)?[ \t]*$/gm, '<!--imprint-break:column-->'));
}

export async function buildDocx(input: DocxInput): Promise<DocxResult> {
  const L = input.layout, size = L.pageSize ? PAGE_SIZES[L.pageSize] : PAGE_SIZES.letter;
  const g = input.geometry ?? { trimW: size.w, trimH: size.h, inside: L.margin ?? 0.75, outside: L.margin ?? 0.75, top: L.margin ?? 0.75, bottom: L.margin !== null ? L.margin + 0.1 : 0.85, mirror: false, profileName: '' };
  const textW = g.trimW - g.inside - g.outside;
  const c: Ctx = { warnings: new Set(), images: input.images, refs: [], textW, stats: { paragraphs: 0, tables: 0, images: 0, sections: 0 }, listInstance: 0, used: new Set(), pendingFloat: [] };
  const gap = (/^(\d+(?:\.\d+)?)(in|pt|mm|cm|px|em)$/.exec(L.columnGap)); const gapIn = gap ? Number(gap[1]) * ({ in: 1, pt: 1 / 72, mm: 1 / 25.4, cm: 1 / 2.54, px: 1 / 96, em: 11 / 72 } as Record<string, number>)[gap[2]] : 0.3;
  const sections = input.sections.map((s, i) => {
    const cols = effectiveColumns(L, { type: s.type, columns: s.columns }), start = effectiveStart(L, { type: s.type, start: s.start });
    const lexed = lexMarkdown(prepare(c, s.markdown));
    const kids: Block[] = [];
    if (i === 0 && input.includeToc) { kids.push(new Paragraph({ text: 'Contents', style: 'TOCHeading' }), new TableOfContents('Contents', { hyperlink: true, headingStyleRange: '1-3' })); }
    kids.push(...blocks(c, lexed)); if (c.pendingFloat.length) kids.push(para(c, []));
    if (!kids.length) kids.push(new Paragraph({ children: [] }));
    c.stats.sections++;
    return {
      properties: {
        type: i === 0 ? SectionType.NEXT_PAGE : start === 'continuous' ? SectionType.CONTINUOUS : SectionType.NEXT_PAGE,
        page: { size: { width: tw(g.trimW), height: tw(g.trimH) }, margin: { top: tw(g.top), bottom: tw(g.bottom), left: tw(g.inside), right: tw(g.outside), header: tw(0.4), footer: tw(0.4) } },
        column: cols === 2 ? { count: 2, space: tw(gapIn), separate: L.columnRule, equalWidth: true } : undefined,
        titlePage: s.type === 'title',
      },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new SimpleField('STYLEREF "Heading 1"', input.title)] })] }), first: new Header({ children: [new Paragraph({ children: [] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT] })] })] }), first: new Footer({ children: [new Paragraph({ children: [] })] }) },
      children: kids,
    };
  });
  const quoteIndent = tw(0.4);
  const doc = new Document({
    creator: input.author || 'Cindrix Imprint', title: input.title, description: 'Exported from Cindrix Imprint',
    ...(g.mirror ? { multiplePages: { type: MultiplePagesType.MIRROR_MARGINS } } : {}),
    features: input.includeToc ? { updateFields: true } : undefined,
    styles: {
      default: { document: { run: { font: 'Georgia', size: 22 }, paragraph: { spacing: { after: 120, line: 276 } } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: 'Georgia', size: 48, bold: true, color: '263E53' }, paragraph: { spacing: { before: 240, after: 200 }, keepNext: true, border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: '4682B4', space: 2 } } } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: 'Georgia', size: 32, bold: true, color: '263E53' }, paragraph: { spacing: { before: 280, after: 120 }, keepNext: true } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: 'Georgia', size: 26, bold: true }, paragraph: { spacing: { before: 200, after: 100 }, keepNext: true } },
        { id: 'Heading4', name: 'Heading 4', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: 'Georgia', size: 23, bold: true }, paragraph: { spacing: { before: 160, after: 80 }, keepNext: true } },
        { id: 'Caption', name: 'Caption', basedOn: 'Normal', next: 'Normal', run: { size: 18, italics: true, color: '555555' }, paragraph: { spacing: { before: 0, after: 160 } } },
        { id: 'Quote', name: 'Quote', basedOn: 'Normal', run: { italics: true }, paragraph: { indent: { left: quoteIndent }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'AAAAAA', space: 8 } } } },
        { id: 'Callout', name: 'Callout', basedOn: 'Normal', paragraph: { indent: { left: 120, right: 120 }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F3EFE4' }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: '4682B4', space: 6 } } } },
        { id: 'Code', name: 'Code', basedOn: 'Normal', run: { font: 'Consolas', size: 19 }, paragraph: { spacing: { after: 0 }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F4F4F4' } } },
        { id: 'TOCHeading', name: 'TOC Heading', basedOn: 'Heading1', next: 'Normal' },
      ],
      characterStyles: [{ id: 'Hyperlink', name: 'Hyperlink', run: { color: '1F5FA8', underline: {} } }],
    },
    numbering: { config: [
      { reference: 'imprint-bullets', levels: [0, 1, 2, 3].map((level) => ({ level, format: LevelFormat.BULLET, text: ['•', '–', '▪', '‣'][level], alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360 * (level + 1), hanging: 260 } } } })) },
      { reference: 'imprint-numbered', levels: [0, 1, 2, 3].map((level) => ({ level, format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN, LevelFormat.DECIMAL][level], text: `%${level + 1}.`, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360 * (level + 1), hanging: 300 } } } })) },
    ] },
    sections,
  });
  warn(c, 'Page numbers and line breaks in Word will differ from the Imprint preview: Word and Paged.js paginate independently.');
  warn(c, 'Fonts, colours and CSS decoration from the stylesheet are not mapped; Word styles (Normal, Heading 1–4, Caption, Quote, Callout, Code) start from Imprint defaults and can be edited in Word.');
  if (g.profileName && g.bleed) warn(c, `Printer profile "${g.profileName}" uses ${g.bleed} in bleed. Word cannot carry bleed: this file has none. For a print-ready interior with bleed, export the print PDF from Imprint (KDP accepts bleed only in a fixed-format PDF).`);
  if (g.profileName) warn(c, `Printer profile "${g.profileName}": trim size, margins and mirrored margins are applied in the Word file. Bleed, PDF/X, colour profiles and ink limits cannot be represented in Word; produce the print PDF from Imprint.`);
  if (input.includeToc) warn(c, 'The table of contents is a Word field: Word asks to update fields when the file is opened, and page numbers appear after the update.');
  warn(c, 'The running header uses a STYLEREF field showing the current chapter heading; some word processors other than Word show it empty until fields are updated.');
  const bytes = new Uint8Array(await Packer.toArrayBuffer(doc));
  return { bytes, warnings: [...c.warnings], stats: c.stats };
}
