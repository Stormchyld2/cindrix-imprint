import { Previewer } from 'pagedjs';
import { invoke } from '@tauri-apps/api/core';
import { installColumnAwareOverflow } from './columns';

// Runs in the hidden export window. It lays out the WHOLE publication with the same Paged.js settings as the live preview,
// then tells the Rust side how many pages there are and how big a page is; Rust asks WebView2 to write the PDF.
// This window is never shown to anyone, so the browser may treat it as hidden and stop animation frames and throttle timers. Paged.js
// waits on both; message-channel callbacks are not throttled, so they stand in for them.
function immediate(cb: (t: number) => void) { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); cb(performance.now()); }; c.port2.postMessage(0); }
window.requestAnimationFrame = ((cb: FrameRequestCallback) => { immediate(cb); return 0; }) as typeof window.requestAnimationFrame;
(window as unknown as { requestIdleCallback: unknown }).requestIdleCallback = (cb: (d: { didTimeout: boolean; timeRemaining: () => number }) => void) => { immediate(() => cb({ didTimeout: false, timeRemaining: () => 50 })); return 0; };
const out = document.getElementById('out')!;
const report = (r: object) => invoke('pdf_export_report', { report: r });

/** Fixed-page pictures sit on their page, as in the preview. */
function placeFixed() {
  const pages = [...out.querySelectorAll<HTMLElement>('.pagedjs_page_content')];
  out.querySelectorAll<HTMLImageElement>('img[data-fixed-page]').forEach((img) => {
    const host = pages[Math.min(pages.length, Number(img.getAttribute('data-fixed-page'))) - 1]; if (!host) return;
    host.style.position = 'relative'; host.appendChild(img);
  });
}

async function main() {
  const job = await invoke<{ body: string; css: string }>('pdf_export_take_job');
  const probe = document.createElement('style'); document.head.appendChild(probe);
  const blocked = !probe.sheet; probe.remove();
  if (blocked) throw new Error("Inline styles are blocked by the Content Security Policy, so Paged.js cannot create its style sheets.");
  const previewer = new Previewer();
  installColumnAwareOverflow(previewer);
  await previewer.preview(job.body, [{ 'book.css': job.css }], out);
  placeFixed();
  // Fonts and pictures must be ready before WebView2 prints.
  await document.fonts.ready;
  await Promise.all([...out.querySelectorAll('img')].map((i) => (i.complete && i.naturalWidth ? Promise.resolve() : i.decode().catch(() => {}))));
  const pages = [...out.querySelectorAll<HTMLElement>('.pagedjs_page')];
  if (!pages.length) throw new Error('No pages were produced.');
  const box = pages[0].getBoundingClientRect();
  const odd = pages.filter((p) => Math.abs(p.getBoundingClientRect().width - box.width) > 1 || Math.abs(p.getBoundingClientRect().height - box.height) > 1).length;
  if (odd) throw new Error(`${odd} pages differ in size from page 1; mixed page sizes cannot be exported to one PDF yet.`);
  (window as unknown as { __exportPages: number }).__exportPages = pages.length;
  await report({ ok: true, pages: pages.length, widthPx: box.width, heightPx: box.height });
}

main().catch((e) => { void report({ ok: false, message: String((e as Error)?.message ?? e) }); });
