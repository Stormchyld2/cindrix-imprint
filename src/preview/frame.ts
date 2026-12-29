import { Previewer } from 'pagedjs';
import './frame.css';
import { installColumnAwareOverflow } from './columns';
import { swapSides } from '../lib/layout';

// Runs inside the preview iframe. The pages are derived from the Markdown; this file only reports what the user did
// (click, resize, move, drop, delete) to the app, which edits the Markdown. It never edits the pages as a document.
const out = document.getElementById('out')!;
type Pos = { doc: number; line: number };
type Sel = Pos & { index: number };
let zoomMode: 'width'|'page'|number = 'width';
let selected: HTMLImageElement | null = null;
const handlesEl = document.createElement('div');
handlesEl.id = 'handles';
document.body.appendChild(handlesEl);

function posOf(el: Element): Pos | null {
  const src = el.closest('[data-src]'), doc = el.closest('[data-doc]');
  if (!src || !doc) return null;
  return { doc: Number(doc.getAttribute('data-doc')), line: Number(src.getAttribute('data-src')) };
}
function selOf(img: HTMLImageElement): Sel | null {
  const pos = posOf(img); if (!pos) return null;
  const block = img.closest('[data-src]')!;
  const index = block === img ? 0 : [...block.querySelectorAll('img[data-path]')].indexOf(img);
  return { ...pos, index: Math.max(0, index) };
}
function imageAt(sel: Sel): HTMLImageElement | null {
  for (const img of out.querySelectorAll<HTMLImageElement>('img[data-path]')) {
    const s = selOf(img); if (s && s.doc === sel.doc && s.line === sel.line && s.index === sel.index) return img;
  }
  return null;
}
function anchor(): Pos | null {
  for (const e of out.querySelectorAll('.pagedjs_page_content [data-src]')) if (e.getBoundingClientRect().bottom > 4) return posOf(e);
  return null;
}
function find(pos: Pos): Element | null {
  let best: Element | null = null, bestLine = -1;
  for (const e of out.querySelectorAll(`.pagedjs_page_content [data-doc="${pos.doc}"] [data-src], .pagedjs_page_content [data-doc="${pos.doc}"][data-src]`)) {
    const l = Number(e.getAttribute('data-src'));
    if (l <= pos.line && l >= bestLine) { best = e; bestLine = l; }
  }
  return best;
}
function reveal(pos: Pos, center: boolean) { const el = find(pos); if (!el) return false; el.scrollIntoView({ block: center ? 'center' : 'start' }); return true; }
function flash(pos: Pos) {
  out.querySelectorAll('.imprint-hit').forEach((e) => e.classList.remove('imprint-hit'));
  const el = find(pos); if (!el) return;
  el.classList.add('imprint-hit'); setTimeout(() => el.classList.remove('imprint-hit'), 1200);
}
function post(m: object) { parent.postMessage(m, '*'); }
let JOB = 0;

/** Scales the pages down to the pane width (never up) so a letter page is not cut off in a narrow split. */
function fit() {
  const pages = [...out.querySelectorAll<HTMLElement>('.pagedjs_page')];
  const collection = out.querySelector<HTMLElement>('.pagedjs_pages');
  if (!pages.length || !collection || window.innerWidth <= 24 || window.innerHeight <= 24) return;
  const width = Math.max(...pages.map(p => p.offsetWidth));
  const height = Math.max(...pages.map(p => p.offsetHeight));
  if (!width || !height) return;
  const fitWidth = (window.innerWidth - 24) / width;
  const scale = typeof zoomMode === 'number' ? zoomMode / 100 : Math.min(1, fitWidth, zoomMode === 'page' ? (window.innerHeight - 28) / height : Infinity);
  // Scale with a transform, not CSS `zoom`: zoom changes layout units, so column breaks decided at 100% (a table row that
  // just fitted at the bottom of a column) can move after scaling and leave a row outside the page. A transform leaves the
  // layout Paged.js measured exactly as it was.
  collection.style.setProperty('width', width + 'px', 'important');
  collection.style.setProperty('transform-origin', '0 0', 'important');
  collection.style.setProperty('transform', scale === 1 ? 'none' : `scale(${scale})`, 'important');
  collection.dataset.scale = String(scale);
  collection.style.setProperty('margin-left', Math.max(0, (window.innerWidth - 24 - width * scale) / 2) + 'px', 'important');
  collection.style.setProperty('margin-right', '0', 'important');
  collection.style.setProperty('margin-bottom', -(1 - scale) * collection.offsetHeight + 'px', 'important');
  out.style.setProperty('min-width', Math.ceil(width * scale + 24) + 'px', 'important');
}
/** Fixed-page images are taken out of the text flow and placed on their page, so they overlay it and never reflow it. */
function placeFixed() {
  const pages = [...out.querySelectorAll<HTMLElement>('.pagedjs_page_content')];
  out.querySelectorAll<HTMLImageElement>('img[data-fixed-page]').forEach((img) => {
    const n = Math.min(pages.length, Number(img.getAttribute('data-fixed-page'))) - 1;
    const host = pages[n]; if (!host) return;
    host.style.position = 'relative';
    host.appendChild(img);
  });
}
async function render(body: string, css: string, a: Pos | null, sel: Sel | null) {
  const t0 = performance.now();
  out.innerHTML = ''; selected = null; handlesEl.innerHTML = '';
  // Paged.js builds its own <style> elements. If the Content Security Policy blocks them, `sheet` is null and Paged.js later
  // fails with "Cannot read properties of null (reading 'insertRule')"; say what is really wrong instead.
  const probe = document.createElement('style'); document.head.appendChild(probe);
  const blocked = !probe.sheet; probe.remove();
  if (blocked) throw new Error("Inline styles are blocked by the Content Security Policy (style-src), so Paged.js cannot create its style sheets. Check 'security' in tauri.conf.json.");
  const previewer = new Previewer();
  installColumnAwareOverflow(previewer);
  await previewer.preview(body, [{ 'book.css': css }], out);
  placeFixed();
  // Publication body columns/margins must not become viewport layout rules.
  for (const [key,value] of Object.entries({'column-count':'1','column-width':'auto','margin':'0','padding':'0','width':'auto','min-width':'0','max-width':'none','overflow':'visible'})) document.body.style.setProperty(key,value,'important');
  fit();
  if (a) reveal(a, false);
  if (sel) { const img = imageAt(sel); if (img) select(img); }
  return { pages: out.querySelectorAll('.pagedjs_page').length, renderMs: Math.round(performance.now() - t0) };
}

// ---- selection, handles ---------------------------------------------------------------------------------------
function select(img: HTMLImageElement | null) {
  if (img !== selected) handlesEl.innerHTML = '';
  out.querySelectorAll('img.imprint-selected').forEach((i) => i.classList.remove('imprint-selected'));
  selected = img; img?.classList.add('imprint-selected'); drawHandles();
}
function drawHandles() {
  if (!selected) { handlesEl.innerHTML = ''; return; }
  const r = selected.getBoundingClientRect();
  handlesEl.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;pointer-events:none;z-index:50`;
  if (handlesEl.childElementCount) return; // keep the same elements while dragging
  for (const c of ['nw', 'ne', 'sw', 'se']) {
    const h = document.createElement('div');
    h.className = 'handle'; h.dataset.corner = c;
    h.style.cssText = `position:absolute;width:12px;height:12px;background:#4682B4;border:2px solid #fff;border-radius:2px;pointer-events:auto;cursor:${c === 'nw' || c === 'se' ? 'nwse-resize' : 'nesw-resize'};${c[0] === 'n' ? 'top:-7px' : 'bottom:-7px'};${c[1] === 'w' ? 'left:-7px' : 'right:-7px'}`;
    handlesEl.appendChild(h);
  }
}
window.addEventListener('scroll', drawHandles, true);
// Tell the app where the reader is (document and source line), so the position survives leaving the workspace and restarts.
let scrollTimer: number | undefined;
window.addEventListener('scroll', () => { clearTimeout(scrollTimer); scrollTimer = window.setTimeout(() => post({ job: JOB, type: 'scrolled', pos: anchor() }), 300); }, { passive: true });

// Resize: dragging a corner changes the image width (percent of its container); the app writes it to the Markdown.
handlesEl.addEventListener('pointerdown', (e) => {
  const h = (e.target as HTMLElement).closest('.handle') as HTMLElement | null;
  if (!h || !selected) return;
  e.preventDefault(); h.setPointerCapture(e.pointerId);
  const img = selected, box = (img.closest('figure.imprint-fig') as HTMLElement | null) ?? img; // with a caption the figure carries the size
  const start = box.getBoundingClientRect().width, x0 = e.clientX, west = h.dataset.corner![1] === 'w';
  const base = (box.parentElement as HTMLElement).getBoundingClientRect().width;
  let width = Number.parseFloat(box.style.width) || 100;
  const move = (ev: PointerEvent) => {
    const w = start + (west ? x0 - ev.clientX : ev.clientX - x0);
    width = Math.max(5, Math.min(100, Math.round((w / base) * 100)));
    box.style.width = `${width}%`; drawHandles();
  };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); const s = selOf(img); if (s) post({ job: JOB, type: 'resize', sel: s, width }); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
});

// Move: dragging the selected image drops it before/after the block under the pointer (or onto a place on a fixed page).
let drag: { img: HTMLImageElement; x: number; y: number; moved: boolean; ghost?: HTMLElement } | null = null;
out.addEventListener('pointerdown', (e) => {
  const img = (e.target as Element).closest('img[data-path]') as HTMLImageElement | null;
  if (!img || e.button !== 0) return;
  select(img); e.preventDefault(); window.focus();
  drag = { img, x: e.clientX, y: e.clientY, moved: false };
  const sel = selOf(img); const pos = posOf(img);
  if (pos) post({ job: JOB, type: 'click', ...pos, image: { path: img.getAttribute('data-path'), index: sel?.index ?? 0 } });
});
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
  if (!drag.moved) {
    drag.moved = true;
    const g = document.createElement('div');
    g.style.cssText = 'position:fixed;z-index:60;pointer-events:none;border:2px dashed #6399C5;background:#4682B455';
    const r = drag.img.getBoundingClientRect(); g.style.width = Math.min(r.width, 200) + 'px'; g.style.height = Math.min(r.height, 150) + 'px';
    document.body.appendChild(g); drag.ghost = g;
  }
  drag.ghost!.style.left = e.clientX + 6 + 'px'; drag.ghost!.style.top = e.clientY + 6 + 'px';
});
function target(x: number, y: number) {
  handlesEl.style.display = 'none'; drag?.ghost && (drag.ghost.style.display = 'none');
  const el = document.elementFromPoint(x, y);
  handlesEl.style.display = ''; drag?.ghost && (drag.ghost.style.display = '');
  if (!el) return null;
  const page = el.closest('.pagedjs_page') as HTMLElement | null;
  const content = page?.querySelector('.pagedjs_page_content') as HTMLElement | null;
  let block = el.closest('[data-src]') as HTMLElement | null;
  if (block && block === drag?.img) block = block.parentElement?.closest('[data-src]') as HTMLElement | null;
  let pos = block ? posOf(block) : null;
  let after = false;
  if (block && pos) { const r = block.getBoundingClientRect(); after = y > r.top + r.height / 2; }
  if (!pos && content) { // empty page area: use the nearest block on that page
    const blocks = [...content.querySelectorAll<HTMLElement>('[data-src]')].filter((b) => b !== drag?.img);
    const last = blocks.at(-1); if (last) { pos = posOf(last); after = true; }
  }
  let side: 'left' | 'right' | 'center' = 'center', fx = 50, fy = 50, pageNo = 0;
  if (content) {
    const c = content.getBoundingClientRect();
    const rel = (x - c.left) / c.width; side = rel < 0.33 ? 'left' : rel > 0.67 ? 'right' : 'center';
    fx = Math.max(0, Math.min(90, Math.round(rel * 100))); fy = Math.max(0, Math.min(90, Math.round(((y - c.top) / c.height) * 100)));
    pageNo = [...out.querySelectorAll('.pagedjs_page')].indexOf(page!) + 1;
  }
  return { pos, after, side, x: fx, y: fy, page: pageNo };
}
window.addEventListener('pointerup', (e) => {
  const d = drag; drag = null;
  if (!d) return;
  d.ghost?.remove();
  if (!d.moved) return;
  const t = target(e.clientX, e.clientY); const s = selOf(d.img);
  if (t && s) post({ job: JOB, type: 'move', sel: s, to: t.pos, after: t.after, side: t.side, page: t.page, x: t.x, y: t.y, fixed: d.img.hasAttribute('data-fixed-page') });
});
window.addEventListener('keydown', (e) => {
  if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { const s = selOf(selected); if (s) { e.preventDefault(); post({ job: JOB, type: 'remove', sel: s }); } }
  if (e.key === 'Escape') select(null);
});

// ---- clicks on text, drops -----------------------------------------------------------------------------------
out.addEventListener('click', (e) => {
  const t = e.target as Element;
  if (t.closest('img[data-path]')) return; // handled on pointerdown
  select(null);
  const pos = posOf(t); if (pos) post({ job: JOB, type: 'click', ...pos, image: null });
});
document.addEventListener('dragover', (e) => {
  const t = e.dataTransfer; if (t && (t.types.includes('Files') || t.types.includes('text/x-imprint-artwork'))) e.preventDefault();
});
document.addEventListener('drop', async (e) => {
  const t = e.dataTransfer; if (!t) return;
  e.preventDefault();
  const tg = target(e.clientX, e.clientY);
  const art = t.getData('text/x-imprint-artwork');
  const files: { name: string; bytes: ArrayBuffer }[] = [];
  if (!art) for (const f of t.files) if (/^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|svg)$/i.test(f.name)) files.push({ name: f.name, bytes: await f.arrayBuffer() });
  if (!art && !files.length) return;
  post({ job: JOB, type: 'drop', art: art || null, files, to: tg?.pos ?? null, after: tg?.after ?? true, side: tg?.side ?? 'center' });
});
out.addEventListener('dblclick', (e) => {
  const t = e.target as Element; if (t.closest('img[data-path]')) return;
  const pos = posOf(t); if (pos) post({ job: JOB, type: 'edit', ...pos });
});
window.addEventListener('resize', () => { fit(); drawHandles(); });
window.addEventListener('message', async (e) => {
  const m = e.data; if (!m || typeof m.job !== 'number') return;
  JOB = m.job;
  if (m.type === 'zoom') { zoomMode = m.zoom; fit(); drawHandles(); }
  else if (m.type === 'render') post({ job: JOB, type: 'done', ...(await render(m.body, m.css, m.anchor, m.selection).catch((err) => ({ error: String(err) }))) });
  else if (m.type === 'measure') {
    // Lays out each unit alone, only to count its pages; nothing is kept on screen. Units are walked in book order so each
    // knows its start page: an even start page swaps the :left/:right page rules. Counts the app already has are reused.
    const pages: number[] = []; let start = 1;
    for (let i = 0; i < m.units.length; i++) {
      const key = `${m.units[i].key}|${start % 2}`; let n: number | undefined = m.known?.[key];
      if (n === undefined) {
        const r = await render(m.units[i].body, start % 2 === 0 ? swapSides(m.css) : m.css, null, null).catch((err) => ({ error: String(err) })) as { pages?: number; error?: string };
        if (r.error) { post({ job: JOB, type: 'measured', error: r.error, pages }); return; }
        n = r.pages ?? 0; post({ job: JOB, type: 'unit', index: i, key, pages: n });
        document.querySelectorAll('style[data-pagedjs-inserted-styles]').forEach((el) => el.remove());
      }
      pages.push(n); start += n;
    }
    out.innerHTML = '';
    post({ job: JOB, type: 'measured', pages });
  }
  else if (m.type === 'getAnchor') post({ job: JOB, type: 'anchor', pos: anchor(), selection: selected ? selOf(selected) : null });
  else if (m.type === 'reveal') { const ok = reveal(m.pos, true); if (ok) flash(m.pos); post({ job: JOB, type: 'revealed', ok }); }
});
post({ type: 'ready' });
