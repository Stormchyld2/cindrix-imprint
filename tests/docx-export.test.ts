import { describe, expect, test } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { buildDocx, imageSize } from '../src/lib/docx-export';
import { DEFAULT_LAYOUT } from '../src/lib/layout';

// 2×2 PNG
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4EIwESMolGFxCsEAMBdAwJmlo0aAAAAAElFTkSuQmCC'), (c) => c.charCodeAt(0));
const title = '# Title\n\nSubtitle';
const chapter = [
  '# Chapter One', '', 'Plain **bold** and *italic* and `code` with a [link](https://example.com) and H^^2^^O.', '',
  '## Section', '', '- apple', '- banana', '  - nested', '', '1. first', '2. second', '',
  '| A | B | C |', '|---|---|---|', '| 1 | 2 | 3 |', '| 4 | 5 | 6 |', '',
  '![A map](artwork/map.png){width=50 align=center caption="Figure one"}', '',
  '![Float](artwork/map.png){width=25 align=left}', '', 'Text that wraps the floated picture.', '',
  '![Gone](artwork/missing.png)', '', '\\pagebreak', 'After the page break', '', '\\column', 'After the column break', '',
  '{{callout', '**Note** inside a callout', '}}', '',
  '> A quotation', '', '```', 'code line', '```', '',
].join('\n');
const read = async (opts: Record<string, unknown> = {}) => {
  const r = await buildDocx({ title: 'Test Book', sections: [{ title: 'Title', type: 'title', markdown: title }, { title: 'One', type: 'chapter', markdown: chapter, columns: 2 }], layout: { ...DEFAULT_LAYOUT, pageSize: 'a5' }, images: { 'artwork/map.png': { bytes: PNG, mime: 'image/png' } }, ...opts } as never);
  const files = unzipSync(r.bytes); return { r, files, doc: strFromU8(files['word/document.xml']), settings: strFromU8(files['word/settings.xml']), styles: strFromU8(files['word/styles.xml']) };
};

describe('DOCX export', () => {
  test('reads PNG sizes', () => { expect(imageSize(PNG)).toEqual({ w: 2, h: 2 }); });
  test('is a real Office Open XML package with editable structure', async () => {
    const { r, files, doc } = await read();
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml', '_rels/.rels']));
    expect(doc).toContain('<w:pStyle w:val="Heading1"/>'); expect(doc).toContain('<w:pStyle w:val="Heading2"/>');
    for (const text of ['Chapter One', 'bold', 'italic', 'code', 'apple', 'nested', 'second', 'Text that wraps the floated picture.', 'After the page break', 'After the column break', 'code line', 'A quotation', 'Figure one', 'Subtitle']) expect(doc, text).toContain(text);
    expect(doc).toContain('<w:tbl>'); expect(doc).toContain('<w:b/>'); expect(doc).toContain('<w:i/>'); expect(doc).toContain('w:hyperlink'); expect(doc).toContain('w:vertAlign');
    expect(doc).toContain('<w:br w:type="page"/>'); expect(doc).toContain('<w:br w:type="column"/>');
    expect(doc).toContain('w:numPr'); expect(doc).toMatch(/<w:cols [^>]*w:num="2"/); expect(doc).toContain('w:pgSz');
    expect((doc.match(/<w:drawing>/g) ?? []).length).toBe(2); expect(doc).toContain('wp:anchor'); expect(doc).toContain('<wp:wrapSquare');
    expect(Object.keys(files).some((f) => /^word\/media\//.test(f))).toBe(true);
    expect(r.stats).toMatchObject({ tables: 1, images: 2, sections: 2 });
    expect(r.warnings.join('\n')).toContain('Picture not found, not embedded: artwork/missing.png');
  });
  test('content order is the manuscript order and nothing is duplicated', async () => {
    const { doc } = await read(); const text = [...doc.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(' ');
    const at = ['Subtitle', 'Chapter One', 'apple', 'Figure one', 'After the page break', 'After the column break', 'code line'].map((w) => text.indexOf(w));
    expect(at.every((n) => n >= 0)).toBe(true); expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text.split('Chapter One').length - 1).toBe(1);
  });
  test('page size, margins and mirrored margins follow the printer geometry', async () => {
    const { doc, settings } = await read({ geometry: { trimW: 6, trimH: 9, inside: 0.5, outside: 0.375, top: 0.5, bottom: 0.5, mirror: true, profileName: 'Amazon KDP paperback' } });
    expect(doc).toContain('w:w="8640"'); expect(doc).toContain('w:h="12960"'); expect(doc).toContain('w:left="720"'); expect(doc).toContain('w:right="540"');
    expect(settings).toContain('mirrorMargins');
  });
  test('printer limits that Word cannot hold are reported, not silently dropped', async () => {
    const { r } = await read({ geometry: { trimW: 6, trimH: 9, inside: 0.5, outside: 0.5, top: 0.5, bottom: 0.5, mirror: true, profileName: 'Amazon KDP paperback' } });
    expect(r.warnings.join('\n')).toMatch(/Bleed, PDF\/X, colour profiles and ink limits cannot be represented in Word/);
    expect(r.warnings.join('\n')).toMatch(/paginate independently/);
  });
  test('a profile with bleed says plainly that the Word file has none', async () => {
    const { r } = await read({ geometry: { trimW: 6, trimH: 9, inside: 0.5, outside: 0.5, top: 0.5, bottom: 0.5, mirror: true, profileName: 'Amazon KDP paperback', bleed: 0.125 } });
    expect(r.warnings.join('\n')).toMatch(/uses 0\.125 in bleed\. Word cannot carry bleed/);
  });
  test('merged table cells become native column and row spans', async () => {
    const md = '| A | B ||\n|---|---|---|\n| 1 | 2 | 3 |\n| x ^ | y | z |\n';
    const { doc } = await read({ sections: [{ title: 'T', type: 'chapter', markdown: md }] });
    expect(doc).toContain('<w:gridSpan w:val="2"/>'); expect(doc).toContain('<w:tbl>'); for (const t of ['A', 'B', '1', '2', '3', 'y', 'z']) expect(doc, t).toContain('>' + t + '<');
  });
  test('a table of contents is a native field', async () => { const { doc } = await read({ includeToc: true }); expect(doc).toMatch(/TOC \\/); });
});
