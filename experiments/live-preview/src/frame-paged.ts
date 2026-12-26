import { Previewer } from 'pagedjs';
import { countWords, blockText } from './md';

const out = document.getElementById('out')!;
function stats() {
  const content = out.querySelectorAll('.pagedjs_page_content');
  let text = '';
  content.forEach(c => (text += ' ' + blockText(c)));
  const ids = [...out.querySelectorAll('.pagedjs_page_content [data-id]')].map(e => e.getAttribute('data-id')!).filter(i => /^P\d+$/.test(i));
  return { pages: out.querySelectorAll('.pagedjs_page').length, words: countWords(text), ids: new Set(ids).size, dupIds: ids.length - new Set(ids).size };
}
function anchorKey(): string | null {
  for (const e of out.querySelectorAll('.pagedjs_page_content [data-id]')) {
    const r = e.getBoundingClientRect(), k = e.getAttribute('data-id')!;
    if (r.bottom > 4 && /^P\d+$/.test(k)) return k;
  }
  return null;
}
async function render(body: string, css: string, anchor: string | null) {
  const t0 = performance.now();
  const previewer = new Previewer();
  await previewer.preview(body, [{ 'book.css': css }], out);
  if (anchor) out.querySelector(`[data-id="${anchor}"]`)?.scrollIntoView({ block: 'start' });
  return { ...stats(), renderMs: Math.round(performance.now() - t0) };
}
function visible(key: string): boolean {
  const e = out.querySelector(`[data-id="${key}"]`); if (!e) return false;
  const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight;
}
let JOB = 0;
window.addEventListener('message', async e => {
  const m = e.data;
  if (!m || typeof m.job !== 'number') return;
  JOB = m.job;
  if (m.type === 'render') parent.postMessage({ job: JOB, type: 'done', ...(await render(m.body, m.css, m.anchor)) }, '*');
  else if (m.type === 'getAnchor') parent.postMessage({ job: JOB, type: 'anchor', key: anchorKey() }, '*');
  else if (m.type === 'isVisible') parent.postMessage({ job: JOB, type: 'visible', visible: visible(m.key) }, '*');
  else if (m.type === 'scrollTo') { out.querySelector(`[data-id="${m.key}"]`)?.scrollIntoView({ block: 'start' }); parent.postMessage({ job: JOB, type: 'scrolled' }, '*'); }
});
parent.postMessage({ type: 'ready' }, '*');
