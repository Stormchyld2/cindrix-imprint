// Image layout lives in the Markdown itself, as trailing attributes: ![alt](artwork/a.png){width=40 align=left wrap=on rotate=90 crop=5,0,10,0}
// Originals are never changed; crop (top,right,bottom,left, percent) and rotate are applied by CSS only.
export interface ImageAttrs { width?: number; align?: 'left' | 'right' | 'center' | 'none'; wrap?: boolean; rotate?: 0 | 90 | 180 | 270; crop?: [number, number, number, number]; space?: number; page?: number; x?: number; y?: number; span?: 'all' | 'page'; flip?: 'h' | 'v' | 'hv'; border?: [number, string]; radius?: number; caption?: string; }
export const IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)\)(?:\{([^}]*)\})?/g;
export function parseAttrs(text = ''): ImageAttrs {
  const a: ImageAttrs = {};
  for (const m of text.matchAll(/(\w+)=(?:"([^"]*)"|(\S+))/g)) {
    const k = m[1], v = m[2] ?? m[3] ?? '';
    if (k === 'width') { const n = Number(v); if (n >= 5 && n <= 100) a.width = n; }
    else if (k === 'align' && ['left', 'right', 'center', 'none'].includes(v)) a.align = v as ImageAttrs['align'];
    else if (k === 'wrap') a.wrap = v !== 'off';
    else if (k === 'rotate' && [0, 90, 180, 270].includes(Number(v))) a.rotate = Number(v) as 0;
    else if (k === 'span') { if (v === 'all' || v === 'page') a.span = v; }
    else if (k === 'flip') { if (v === 'h' || v === 'v' || v === 'hv') a.flip = v; }
    else if (k === 'border') { const [w, c = '#333333'] = v.split(','); const n = Number(w); if (n >= 1 && n <= 20 && /^#[0-9a-fA-F]{3,8}$/.test(c)) a.border = [n, c]; }
    else if (k === 'radius') { const n = Number(v); if (n >= 1 && n <= 60) a.radius = n; }
    else if (k === 'caption') { const c = v.replace(/[{}"\n]/g, ' ').trim(); if (c) a.caption = c; }
    else if (k === 'space') { const n = Number(v); if (n >= 0 && n <= 80) a.space = n; }
    else if (k === 'page') { const n = Number(v); if (Number.isInteger(n) && n >= 1 && n <= 999) a.page = n; }
    else if (k === 'x' || k === 'y') { const n = Number(v); if (n >= 0 && n <= 100) a[k] = n; }
    else if (k === 'crop') { const n = v.split(',').map(Number); if (n.length === 4 && n.every((x) => x >= 0 && x < 90)) a.crop = n as [number, number, number, number]; }
  }
  return a;
}
export function serializeAttrs(a: ImageAttrs): string {
  const out: string[] = [];
  if (a.width) out.push(`width=${Math.round(a.width)}`);
  if (a.align && a.align !== 'none') out.push(`align=${a.align}`);
  if (a.wrap === false) out.push('wrap=off');
  if (a.rotate) out.push(`rotate=${a.rotate}`);
  if (a.span) out.push(`span=${a.span}`);
  if (a.flip) out.push(`flip=${a.flip}`);
  if (a.border) out.push(`border=${Math.round(a.border[0])},${a.border[1]}`);
  if (a.radius) out.push(`radius=${Math.round(a.radius)}`);
  if (a.caption) out.push(`caption="${a.caption.replace(/[{}"\n]/g, ' ')}"`);
  if (a.space !== undefined && a.space !== 8) out.push(`space=${Math.round(a.space)}`);
  if (a.page) out.push(`page=${a.page}`, `x=${Math.round(a.x ?? 10)}`, `y=${Math.round(a.y ?? 10)}`);
  if (a.crop && a.crop.some((n) => n > 0)) out.push(`crop=${a.crop.join(',')}`);
  return out.length ? `{${out.join(' ')}}` : '';
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** Placement of the picture (size, float, margins, spans); with a caption this goes on the figure, else on the image. */
export function placementStyle(a: ImageAttrs): string {
  const s: string[] = [`width:${a.width ?? 100}%`, 'height:auto', 'max-width:100%'];
  const sp = a.space ?? 8;
  const align = a.align ?? 'none';
  if (a.span === 'page' && !a.page) s.push('display:block', 'margin:0 auto', 'column-span:all', 'float:none', 'width:100%', 'max-height:var(--page-content-h,9in)', 'object-fit:contain');
  else if (a.span === 'all' && !a.page) s.push('display:block', `margin:${sp}px auto`, 'column-span:all', 'float:none');
  else if (a.page) s.push('position:absolute', `left:${a.x ?? 10}%`, `top:${a.y ?? 10}%`, 'margin:0', 'z-index:2');
  else if (align === 'left' || align === 'right') {
    if (a.wrap === false) s.push('display:block', `margin:${sp}px 0`, align === 'right' ? 'margin-left:auto' : 'margin-right:auto');
    else s.push(`float:${align}`, align === 'left' ? `margin:0 ${sp}px ${sp}px 0` : `margin:0 0 ${sp}px ${sp}px`);
  } else if (align === 'center') s.push('display:block', `margin:${sp}px auto`);
  else s.push('display:block', `margin:${sp}px 0`);
  return s.join(';');
}
/** Non-destructive adjustments (rotate, flip, crop, border, rounded corners): CSS on the image, the file is never touched. */
export function adjustStyle(a: ImageAttrs): string {
  const s: string[] = [], t: string[] = [];
  if (a.rotate) t.push(`rotate(${a.rotate}deg)`);
  if (a.flip) t.push(`scale(${a.flip.includes('h') ? -1 : 1},${a.flip.includes('v') ? -1 : 1})`);
  if (t.length) s.push(`transform:${t.join(' ')}`);
  if (a.crop) s.push(`clip-path:inset(${a.crop.map((n) => n + '%').join(' ')})`);
  if (a.border) s.push(`border:${a.border[0]}px solid ${a.border[1]}`, 'box-sizing:border-box');
  if (a.radius) s.push(`border-radius:${a.radius}px`);
  return s.join(';');
}
/** Inline style for the preview image. `wrap` (default on) lets text flow round a left or right image. */
export function imageStyle(a: ImageAttrs): string { return [placementStyle(a), adjustStyle(a)].filter(Boolean).join(';'); }
/** Replaces ![]() images (with optional attributes) by <img>; `resolve` maps a relative path to a displayable URL. */
export function renderImages(markdown: string, resolve: (path: string) => string): string {
  return markdown.replace(IMAGE_RE, (_m, alt: string, path: string, attrs?: string) => {
    const a = parseAttrs(attrs);
    const common = `alt="${esc(alt)}" src="${esc(resolve(path))}" data-path="${esc(path)}"${a.page ? ` data-fixed-page="${a.page}"` : ''}${a.span === 'page' ? ' class="imprint-fullpage"' : ''}`;
    if (!a.caption) return `<img ${common} style="${imageStyle(a)}">`;
    return `<figure class="imprint-fig${a.span === 'page' ? ' imprint-fullpage' : ''}" style="${placementStyle(a)}"><img ${common} style="width:100%;height:auto;display:block;${adjustStyle(a)}"><figcaption>${esc(a.caption)}</figcaption></figure>`;
  });
}
/** Rewrites the attributes of the Nth image on a line (0-based) and returns the new line. */
export function updateImageInLine(line: string, nth: number, change: (a: ImageAttrs) => ImageAttrs): string {
  let i = -1;
  return line.replace(IMAGE_RE, (m, alt: string, path: string, attrs?: string) => {
    i++;
    return i === nth ? `![${alt}](${path})${serializeAttrs(change(parseAttrs(attrs)))}` : m;
  });
}
/** Finds the Nth image of a block that starts at `start` (index into `lines`); the block ends at the first blank line. */
export function locateImage(lines: string[], start: number, index: number): { line: number; nth: number } | null {
  let seen = 0;
  for (let i = start; i < lines.length && (i === start || lines[i].trim() !== ''); i++) {
    const count = [...lines[i].matchAll(IMAGE_RE)].length;
    if (index < seen + count) return { line: i, nth: index - seen };
    seen += count;
  }
  return null;
}

/** Alt text of the Nth image of a line, rewritten (alternative text is part of the Markdown, not a separate store). */
export function setImageAlt(line: string, nth: number, alt: string): string {
  let i = -1;
  return line.replace(IMAGE_RE, (m, _a: string, path: string, attrs?: string) => { i++; return i === nth ? `![${alt.replace(/[\[\]\n]/g, ' ')}](${path})${attrs !== undefined ? `{${attrs}}` : ''}` : m; });
}
/** Points the Nth image of a line at another library file; every formatting attribute is kept. */
export function setImagePath(line: string, nth: number, path: string): string {
  let i = -1;
  return line.replace(IMAGE_RE, (m, alt: string, _p: string, attrs?: string) => { i++; return i === nth ? `![${alt}](${path})${attrs !== undefined ? `{${attrs}}` : ''}` : m; });
}
