import { expect, test } from "vitest";
import { renderDocument } from "../src/lib/markdown-render";
import { parseAttrs, serializeAttrs, updateImageInLine, imageStyle } from "../src/lib/image-attrs";

test("blocks carry their 1-based source line", () => {
  const html = renderDocument("# Title\n\nFirst paragraph\nsecond line.\n\n- a\n- b\n\nLast.\n");
  expect(html).toContain('<h1 data-src="1"');
  expect(html).toContain('<p data-src="3"');
  expect(html).toContain('<ul data-src="6"');
  expect(html).toContain('<p data-src="9"');
});
test("CRLF text gives the same lines", () => {
  expect(renderDocument("# T\r\n\r\ntext\r\n")).toContain('<p data-src="3"');
});
test("images keep their relative path, resolve for display and apply layout", () => {
  const html = renderDocument("Text\n\n![Map](artwork/map.png){width=40 align=left rotate=90 crop=5,0,10,0}\n", (p) => "blob:" + p);
  expect(html).toContain('src="blob:artwork/map.png"');
  expect(html).toContain('data-path="artwork/map.png"');
  expect(html).toContain("float:left");
  expect(html).toContain("width:40%");
  expect(html).toContain("rotate(90deg)");
  expect(html).toContain("inset(5% 0% 10% 0%)");
});
test("attribute edits change only the attributes and round trip", () => {
  const line = "see ![A](a.png){width=30 align=right} and ![B](b.png)";
  const out = updateImageInLine(line, 1, (a) => ({ ...a, width: 50, align: "center" }));
  expect(out).toBe("see ![A](a.png){width=30 align=right} and ![B](b.png){width=50 align=center}");
  expect(serializeAttrs(parseAttrs("width=50 align=center wrap=off"))).toBe("{width=50 align=center wrap=off}");
  expect(imageStyle({ align: "left", wrap: false })).toContain("display:block");
  expect(parseAttrs("width=500 rotate=45 crop=1,2")).toEqual({});
});

import { locateImage } from "../src/lib/image-attrs";
test("an image is located across the lines of its block", () => {
  const lines = ["# T", "", "one ![a](a.png) two", "![b](b.png) ![c](c.png)", "", "![d](d.png)"];
  expect(locateImage(lines, 2, 0)).toEqual({ line: 2, nth: 0 });
  expect(locateImage(lines, 2, 2)).toEqual({ line: 3, nth: 1 });
  expect(locateImage(lines, 2, 3)).toBeNull();
});

import { insertImage, cutImage, removeImage, moveImage, diffRange, imageMarkdown } from "../src/lib/image-edit";
const doc = "# T\n\nOne.\n\nTwo\nlines.\n\nThree.\n";
test("insert then remove restores the exact text", () => {
  const md = imageMarkdown("artwork/a.png", { width: 50 });
  const withImg = insertImage(doc, 5, false, md);
  expect(withImg).toBe("# T\n\nOne.\n\n![a](artwork/a.png){width=50}\n\nTwo\nlines.\n\nThree.\n");
  expect(removeImage(withImg, 5, 0)).toBe(doc);
  expect(insertImage(doc, 5, true, md)).toContain("lines.\n\n![a]");
});
test("moving an image keeps it and everything else", () => {
  const withImg = insertImage(doc, 3, false, "![a](artwork/a.png)");
  const moved = moveImage(withImg, 3, 0, 10, false, (a) => ({ ...a, align: "right" }))!;
  expect(moved.replace(/!\[a\]\(artwork\/a.png\)\{align=right\}\n\n/, "")).toBe(doc);
  expect(moved.indexOf("![a]")).toBeGreaterThan(moved.indexOf("Two"));
  expect(cutImage("no image", 1, 0)).toBeNull();
});
test("fixed-page anchor, spacing and manual page breaks", () => {
  const html = renderDocument("A\n\n\\pagebreak\n\nB ![m](artwork/m.png){width=50 page=5 x=20 y=30 space=12}\n");
  expect(html).toContain('class="page-break"'); // the rule itself lives in the engine stylesheet: Paged.js ignores inline break styles
  expect(html).toContain('data-fixed-page="5"');
  expect(html).toContain("position:absolute");
  expect(html).toContain("left:20%");
  expect(renderDocument("![m](a.png){align=left space=12}")).toContain("margin:0 12px 12px 0");
});
test("diffRange makes one minimal change", () => {
  const r = diffRange("abcdef", "abXYef");
  expect(r).toEqual({ from: 2, to: 4, insert: "XY" });
});

test("a floated image is placed at the start of the next paragraph and keeps its own source line", () => {
  const html = renderDocument("Intro.\n\n![m](a.png){width=30 align=left}\n\nNext paragraph.\n");
  expect(html).toMatch(/<p data-src="5"><img data-src="3"[^>]*float:left[^>]*>Next paragraph/);
});

test("Homebrewery-style blocks, spans, tables, definition lists and column breaks render and keep source lines", () => {
  const html = renderDocument("# T\n\n{{callout,#note,color:red\n**Careful** here.\n\n- one\n}}\n\nPlain with {{mark inline text}} and H^^2^^O x^2^.\n\n\\column\n\nTerm :: Meaning\n\n|a|b|\n|-|-|\n|1|2|\n\n:::\n");
  expect(html).toMatch(/<div data-src="3" class="block callout" id="note" style="color:red;">/);
  expect(html).toContain("<strong>Careful</strong>");
  expect(html).toContain('<span class="inline-block mark">inline text</span>');
  expect(html).toContain("<sub>2</sub>");
  expect(html).toContain("<sup>2</sup>");
  expect(html).toContain('class="column-break"');
  expect(html).toContain("<dl");
  expect(html).toContain("<table");
  expect(html).toContain('<div class="blank">');
  expect(renderDocument("{{x,background:url(http://evil/a.png) hi}}")).not.toContain("url(");
  expect(renderDocument("A\n\n\\page\n\nB")).toContain('class="page-break"');
});

import { snippetInsertion, MARKDOWN_SNIPPETS, CSS_SNIPPETS } from "../src/lib/snippets";
test("snippets insert with blank-line padding and every Markdown snippet renders", () => {
  expect(snippetInsertion("\\column", "text", "more")).toBe("\n\n\\column\n\n");
  expect(snippetInsertion("{{a b}}", "x ", " y", true)).toBe("{{a b}}");
  for (const s of MARKDOWN_SNIPPETS) expect(renderDocument(s.text)).not.toBe("");
  expect(CSS_SNIPPETS.map((s) => s.label)).toContain("Page numbers (footer)");
});

test("image syntax and break directives inside code stay literal; ordinary images still render", () => {
  const md = "Before ![a](artwork/a.png){width=50}\n\n```md\n![x](artwork/x.png){width=10}\n\\pagebreak\n\\column\n```\n\n~~~\n![y](artwork/y.png)\n~~~\n\nInline `![z](artwork/z.png)` and `\\page` text.\n\n\\pagebreak\n\n![b](artwork/b.png)\n";
  const html = renderDocument(md);
  expect(html).not.toContain('data-path="artwork/x.png"');
  expect(html).not.toContain('data-path="artwork/y.png"');
  expect(html).not.toContain('data-path="artwork/z.png"');
  expect(html).toContain("![x](artwork/x.png){width=10}");
  expect(html).toContain("\\pagebreak\n\\column");
  expect(html).toContain('data-path="artwork/a.png"');
  expect(html).toContain('data-path="artwork/b.png"');
  expect((html.match(/class="page-break"/g) ?? []).length).toBe(1); // only the real directive
  expect(html).not.toContain('class="column-break"');
  expect(renderDocument("```\n![u](u.png)\n")).not.toContain("<img"); // unclosed fence
});
