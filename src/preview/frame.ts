import { Previewer } from 'pagedjs';

// Runs inside the preview iframe. All messages carry the job id of the render they belong to.
const out = document.getElementById('out')!;
type Pos = { doc: number; line: number };
function posOf(el: Element): Pos | null {
  const src = el.closest('[data-src]'); const doc = el.closest('[data-doc]');
  if (!src || !doc) return null;
  return { doc: Number(doc.getAttribute('data-doc')), line: Number(src.getAttribute('data-src')) };
}
function anchor(): Pos | null {
  for (const e of out.querySelectorAll('.pagedjs_page_content [data-src]')) {
    if (e.getBoundingClientRect().bottom > 4) return posOf(e);
  }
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
function reveal(pos: Pos, center: boolean) {
  const el = find(pos); if (!el) return false;
  el.scrollIntoView({ block: center ? 'center' : 'start' });
  return true;
}
function flash(pos: Pos) {
  out.querySelectorAll('.imprint-hit').forEach((e) => e.classList.remove('imprint-hit'));
  const el = find(pos); if (!el) return;
  el.classList.add('imprint-hit'); setTimeout(() => el.classList.remove('imprint-hit'), 1200);
}
/** Scales the pages down to the pane width (never up) so a letter page is not cut off in a narrow split. */
function fit() {
  const page = out.querySelector('.pagedjs_page') as HTMLElement | null;
  (out.style as CSSStyleDeclaration & { zoom: string }).zoom = '1';
  if (!page) return;
  const width = page.getBoundingClientRect().width;
  (out.style as CSSStyleDeclaration & { zoom: string }).zoom = String(Math.min(1, (window.innerWidth - 24) / width));
}
window.addEventListener('resize', fit);
function post(m: object) { parent.postMessage(m, '*'); }
let JOB = 0;
async function render(body: string, css: string, a: Pos | null) {
  const t0 = performance.now();
  out.innerHTML = '';
  const previewer = new Previewer();
  await previewer.preview(body, [{ 'book.css': css }], out);
  fit();
  if (a) reveal(a, false);
  return { pages: out.querySelectorAll('.pagedjs_page').length, renderMs: Math.round(performance.now() - t0) };
}
out.addEventListener('click', (e) => {
  const t = e.target as Element;
  const img = t.closest('img[data-path]');
  out.querySelectorAll('img.imprint-selected').forEach((i) => i.classList.remove('imprint-selected'));
  if (img) img.classList.add('imprint-selected');
  const pos = posOf(t); if (!pos) return;
  let index = 0;
  if (img) {
    // which image on its source line (the Nth <img> inside the same block)
    const block = img.closest('[data-src]')!; index = block === img ? 0 : [...block.querySelectorAll('img[data-path]')].indexOf(img);
  }
  post({ job: JOB, type: 'click', ...pos, image: img ? { path: img.getAttribute('data-path'), index } : null });
});
window.addEventListener('message', async (e) => {
  const m = e.data; if (!m || typeof m.job !== 'number') return;
  JOB = m.job;
  if (m.type === 'render') post({ job: JOB, type: 'done', ...(await render(m.body, m.css, m.anchor).catch((err) => ({ error: String(err) }))) });
  else if (m.type === 'getAnchor') post({ job: JOB, type: 'anchor', pos: anchor() });
  else if (m.type === 'reveal') { const ok = reveal(m.pos, true); if (ok) flash(m.pos); post({ job: JOB, type: 'revealed', ok }); }
});
post({ type: 'ready' });
