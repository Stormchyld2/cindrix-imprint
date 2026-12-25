// Paged.js decides whether a block overflows the page by comparing its single bounding box with the page area. That is
// wrong once the page content is a multi-column container: a paragraph that runs from the bottom of column one to the top of
// column two has a bounding box as tall as the page, so the block after it is pushed to the next page and the text is
// reordered (verified: P5 moved behind P8). This replacement checks every fragment (one rectangle per column) instead.
// The rest of Paged.js (word-level splitting, break tokens, tables, repeated headers) is used unchanged.
// Paged.js is MIT licensed; the logic below follows Layout.firstOverflowingChild in pagedjs 0.5.0 (src/chunker/layout.js).

interface PagedLayoutLike {
  getAncestorPaddingBorderAndMarginSums(node: Element): Record<string, number>;
}
function fragmentRects(node: Node): DOMRect[] {
  let rects: DOMRect[];
  if (node.nodeType === 1) rects = [...(node as Element).getClientRects()];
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
    } else bottomMargin = parentBottomMargin;
    if (skipRange) continue;
    const rects = fragmentRects(child);
    if (!rects.length || !(rects.reduce((sum, r) => sum + r.height, 0) + bottomMargin)) continue;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i], last = i === rects.length - 1;
      const bottom = Math.floor(r.bottom + (last ? bottomMargin + (node.lastChild === child ? parentBottomPaddingBorder : 0) : 0));
      if (Math.ceil(r.left) < bLeft || Math.floor(r.right) > bRight || Math.ceil(r.top) < bTop || bottom > bBottom) return child;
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
