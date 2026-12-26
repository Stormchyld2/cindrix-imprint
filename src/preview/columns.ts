// Paged.js decides whether a block overflows the page by comparing its single bounding box with the page area. That is
// wrong once the page content is a multi-column container: a paragraph that runs from the bottom of column one to the top of
// column two has a bounding box as tall as the page, so the block after it is pushed to the next page and the text is
// reordered (verified: P5 moved behind P8). This replacement checks every fragment (one rectangle per column) instead.
// The rest of Paged.js (word-level splitting, break tokens, tables, repeated headers) is used unchanged.
// Paged.js is MIT licensed; the logic below follows Layout.firstOverflowingChild in pagedjs 0.5.0 (src/chunker/layout.js).

interface PagedLayoutLike {
  getAncestorPaddingBorderAndMarginSums(node: Element): Record<string, number>;
}
// In a fixed-height multi-column container Chromium moves a block to the next column when it is within a few pixels of the
// bottom even though its box still ends inside the bounds (seen natively: the last row of a full-width table that filled a page
// was left in an off-page column, FULLT049). A few pixels of slack make such a block break onto the next page instead.
const BOTTOM_SLACK = 4;
function fragmentRects(node: Node): DOMRect[] {
  let rects: DOMRect[];
  if (node.nodeType === 1) {
    rects = [...(node as Element).getClientRects()];
    // A table row that has been pushed into an overflow column of a spanning table can report a box inside the page while its
    // cells sit far outside it (seen on WebView2/Chromium: row text at x=1539 on a 563px page), so the cells are measured as well.
    if ((node as Element).tagName === 'TR') for (const cell of (node as Element).children) rects.push(...cell.getClientRects());
  }
  else { const range = document.createRange(); range.selectNode(node); rects = [...range.getClientRects()]; }
  return rects.filter((r) => r.width || r.height);
}

export function columnAwareFirstOverflowingChild(this: PagedLayoutLike, node: Element, bounds: DOMRect): ChildNode | null | undefined {
  const bLeft = Math.ceil(bounds.left), bRight = Math.floor(bounds.right), bTop = Math.ceil(bounds.top), bBottom = Math.floor(bounds.bottom);
  let result: null | undefined = undefined, skipRange = false, parentBottomPaddingBorder = 0, parentBottomMargin = 0;
  if (node.nodeType === 1) {
    const sums = this.getAncestorPaddingBorderAndMarginSums(node);
    parentBottomPaddingBorder = sums['border-bottom-width']; parentBottomMargin = sums['margin-bottom'];
  }
  for (const child of node.childNodes) {
    if ((child as Element).tagName === 'COLGROUP') continue;
    let bottomMargin = 0;
    if (child.nodeType === 1) {
      const el = child as HTMLElement;
      bottomMargin = parseInt(getComputedStyle(el).marginBottom) || 0;
      if (el.dataset.rangeStartOverflow !== undefined) { skipRange = true; result = null; }
      if (el.dataset.rangeEndOverflow !== undefined) { skipRange = false; result = undefined; continue; }
      if (el.dataset.overflowTagged !== undefined) continue;
      // Owner decision: \column advances to the next available column, and from the last column to the next page. Chromium
      // honours the break only between columns; a break in the last column is turned into a break of the page here, by
      // pushing whatever follows it to the next page.
      if (el.classList.contains('column-break')) {
        const holder = el.closest('.pagedjs_page_content > div') as HTMLElement | null, r0 = el.getClientRects()[0];
        if (holder && r0 && getComputedStyle(holder).columnCount === '2' && Math.ceil(r0.left) >= bLeft + (bRight - bLeft) / 2 - 2) {
          let next = el.nextElementSibling; if (next) return next;
        }
      }
    } else bottomMargin = parentBottomMargin;
    if (skipRange) continue;
    const rects = fragmentRects(child);
    const holder = (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest('.pagedjs_page_content > div') as HTMLElement | null | undefined;
    const twoCols = !!holder && getComputedStyle(holder).columnCount === '2';
    if (!rects.length || !(rects.reduce((sum, r) => sum + r.height, 0) + bottomMargin)) continue;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i], last = i === rects.length - 1;
      const bottom = Math.floor(r.bottom + (last ? bottomMargin + (node.lastChild === child ? parentBottomPaddingBorder : 0) : 0));
      // Every fragment but the last one ends at the bottom of its column by construction (the block carries on in the next column), so only
      // the last fragment is checked against the bottom. Checking them all flagged a paragraph that filled column one as overflowing,
      // and Paged.js then deferred it behind the text that followed it (found by comparing exported PDF pages with the source order).
      // The few pixels of slack exist for a block pushed against the bottom of the LAST column. A block that ends just above the bottom of
      // column one is not at risk (the next block simply starts column two), and flagging it made Paged.js defer a different, later block
      // behind text that followed it (reproduced at several font sizes by comparing page word order).
      const inFirstOfTwo = twoCols && (child as Element).tagName === "P" && Math.ceil(r.left) < bLeft + (bRight - bLeft) / 2 - 2;
      const slack = last && !inFirstOfTwo ? BOTTOM_SLACK : 0;
      const shown = inFirstOfTwo && last ? Math.floor(r.bottom) : bottom;
      if (Math.ceil(r.left) < bLeft || Math.floor(r.right) > bRight || Math.ceil(r.top) < bTop || shown > bBottom - slack + (last ? 0 : 2)) return child;
    }
  }
  return result;
}

/** Call once per Previewer before preview(); patches the shared Layout prototype the first time a page is laid out. */
export function installColumnAwareOverflow(previewer: { chunker: { hooks: { onPageLayout: { register(fn: (wrapper: unknown, token: unknown, layout: object) => void): void } } } }) {
  previewer.chunker.hooks.onPageLayout.register((_w, _t, layout) => {
    const proto = Object.getPrototypeOf(layout) as { firstOverflowingChild: unknown };
    if (proto.firstOverflowingChild !== columnAwareFirstOverflowingChild) proto.firstOverflowingChild = columnAwareFirstOverflowingChild;
  });
}
