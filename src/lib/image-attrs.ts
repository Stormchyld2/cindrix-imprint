// Image layout lives in the Markdown itself, as trailing attributes: ![alt](artwork/a.png){width=40 align=left wrap=on rotate=90 crop=5,0,10,0}
// Originals are never changed; crop (top,right,bottom,left, percent) and rotate are applied by CSS only.
export interface ImageAttrs { width?: number; align?: 'left' | 'right' | 'center' | 'none'; wrap?: boolean; rotate?: 0 | 90 | 180 | 270; crop?: [number, number, number, number]; space?: number; page?: number; x?: number; y?: number; span?: 'all'; }
export const IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)\)(?:\{([^}]*)\})?/g;
export function parseAttrs(text = ''): ImageAttrs {
  const a: ImageAttrs = {};
  for (const part of text.trim().split(/\s+/)) {
    const [k, v = ''] = part.split('=');
    if (k === 'width') { const n = Number(v); if (n >= 5 && n <= 100) a.width = n; }
    else if (k === 'align' && ['left', 'right', 'center', 'none'].includes(v)) a.align = v as ImageAttrs['align'];
    else if (k === 'wrap') a.wrap = v !== 'off';
    else if (k === 'rotate' && [0, 90, 180, 270].includes(Number(v))) a.rotate = Number(v) as 0;
    else if (k === 'span') { if (v === 'all') a.span = 'all'; }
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
  if (a.span === 'all') out.push('span=all');
  if (a.space !== undefined && a.space !== 8) out.push(`space=${Math.round(a.space)}`);
  if (a.page) out.push(`page=${a.page}`, `x=${Math.round(a.x ?? 10)}`, `y=${Math.round(a.y ?? 10)}`);
  if (a.crop && a.crop.some((n) => n > 0)) out.push(`crop=${a.crop.join(',')}`);
  return out.length ? `{${out.join(' ')}}` : '';
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** Inline style for the preview. `wrap` (default on) lets text flow round a left or right image. */
export function imageStyle(a: ImageAttrs): string {
  const s: string[] = [`width:${a.width ?? 100}%`, 'height:auto', 'max-width:100%'];
  const sp = a.space ?? 8;
  const align = a.align ?? 'none';
  if (a.span === 'all' && !a.page) s.push('display:block', `margin:${sp}px auto`, 'column-span:all', 'float:none');
  else if (a.page) s.push('position:absolute', `left:${a.x ?? 10}%`, `top:${a.y ?? 10}%`, 'margin:0', 'z-index:2');
  else if (align === 'left' || align === 'right') {
    if (a.wrap === false) s.push('display:block', `margin:${sp}px 0`, align === 'right' ? 'margin-left:auto' : 'margin-right:auto');
    else s.push(`float:${align}`, align === 'left' ? `margin:0 ${sp}px ${sp}px 0` : `margin:0 0 ${sp}px ${sp}px`);
  } else if (align === 'center') s.push('display:block', `margin:${sp}px auto`);
  else s.push('display:block', `margin:${sp}px 0`);
  if (a.rotate) s.push(`transform:rotate(${a.rotate}deg)`);
  if (a.crop) s.push(`clip-path:inset(${a.crop.map((n) => n + '%').join(' ')})`);
  return s.join(';');
}
/** Replaces ![]() images (with optional attributes) by <img>; `resolve` maps a relative path to a displayable URL. */
export function renderImages(markdown: string, resolve: (path: string) => string): string {
  return markdown.replace(IMAGE_RE, (_m, alt: string, path: string, attrs?: string) =>
    `<img alt="${esc(alt)}" src="${esc(resolve(path))}" data-path="${esc(path)}"${parseAttrs(attrs).page ? ` data-fixed-page="${parseAttrs(attrs).page}"` : ''} style="${imageStyle(parseAttrs(attrs))}">`);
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
