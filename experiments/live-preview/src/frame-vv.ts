import { CoreViewer } from '@vivliostyle/core';
import { countWords, blockText } from './md';

const host = window.parent; // captured early: Vivliostyle code runs in this page too
const vp = document.getElementById('vp')!;
let viewer: CoreViewer | null = null;
let docUrl = '';
function containers() { return [...vp.querySelectorAll<HTMLElement>('[data-vivliostyle-page-container]')]; }
function stats() {
  let text = '';
  const ids: string[] = [];
  for (const c of containers()) {
    text += ' ' + blockText(c);
    c.querySelectorAll('[id^=P]').forEach(e => { if (/^P\d+$/.test(e.id)) ids.push(e.id); });
  }
  return { pages: containers().length, words: countWords(text), ids: new Set(ids).size, dupIds: ids.length - new Set(ids).size };
}
function anchorKey(): string | null {
  const r0 = vp.getBoundingClientRect();
  for (const c of containers()) {
    const r = c.getBoundingClientRect();
    if (r.width === 0 || r.bottom < r0.top + 4 || r.top > r0.bottom || getComputedStyle(c).display === 'none') continue;
    const p = c.querySelector('[id^=P]'); if (p && /^P\d+$/.test(p.id)) return p.id;
  }
  return null;
}
function render(body: string, css: string, anchor: string | null) {
  const t0 = performance.now();
  const html = `<!doctype html><html><head><meta charset="utf-8"><base href="${location.origin}/"><style>${css}</style></head><body>${body}</body></html>`;
  const url = (docUrl = URL.createObjectURL(new Blob([html], { type: 'text/html' })));
  return new Promise<object>(resolve => {
    viewer = new CoreViewer({ viewportElement: vp }, {});
    let fired = false;
    viewer.addListener('readystatechange', () => {
      if (viewer!.readyState !== 'complete' || fired) return;
      fired = true; // navigation re-enters 'complete'; handle the first one only
      const finish = () => resolve({ ...stats(), renderMs: Math.round(performance.now() - t0) });
      if (anchor) { viewer!.navigateToInternalUrl(docUrl + '#' + anchor); setTimeout(finish, 150); } else finish();
    });
    viewer.loadDocument({ url }, {}, {});
  });
}
function visible(key: string): boolean {
  const vr = vp.getBoundingClientRect();
  for (const c of containers()) {
    if (getComputedStyle(c).display === 'none') continue;
    const r = c.getBoundingClientRect(); if (r.width === 0 || r.bottom < vr.top || r.top > vr.bottom) continue;
    if (c.querySelector(`[id="${key}"]`)) return true;
  }
  return false;
}
let JOB = 0;
window.addEventListener('message', async e => {
  const m = e.data;
  if (!m || typeof m.job !== 'number') return;
  JOB = m.job;
  if (m.type === 'render') host.postMessage({ job: JOB, type: 'done', ...(await render(m.body, m.css, m.anchor)) }, '*');
  else if (m.type === 'getAnchor') host.postMessage({ job: JOB, type: 'anchor', key: anchorKey() }, '*');
  else if (m.type === 'isVisible') host.postMessage({ job: JOB, type: 'visible', visible: visible(m.key) }, '*');
  else if (m.type === 'scrollTo') {
    let error = '';
    try { viewer?.navigateToInternalUrl(docUrl + '#' + m.key); } catch (err) { error = String(err); }
    setTimeout(() => host.postMessage({ job: JOB, type: 'scrolled', error }, '*'), 150);
  }
});
host.postMessage({ type: 'ready' }, '*');
