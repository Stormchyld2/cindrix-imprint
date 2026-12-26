export type Pos = { doc: number; line: number };
export interface ClickInfo extends Pos { image: { path: string; index: number } | null; }
export type Sel = Pos & { index: number };
export type PageAction =
  | { type: 'resize'; sel: Sel; width: number }
  | { type: 'move'; sel: Sel; to: Pos | null; after: boolean; side: 'left' | 'right' | 'center'; page: number; x: number; y: number; fixed: boolean }
  | { type: 'remove'; sel: Sel }
  | ({ type: 'edit' } & Pos)
  | { type: 'drop'; art: string | null; files: { name: string; bytes: ArrayBuffer }[]; to: Pos | null; after: boolean; side: 'left' | 'right' | 'center' };
export interface RenderInfo { pages: number; renderMs: number; error?: string; }
export type PreviewStatus = 'Initializing' | 'Ready' | 'Rendering' | 'Rendered' | 'Preview outdated' | 'Rendering error';
export type ZoomMode = 'width' | 'page' | number;
let nextId = 1;

/** One hidden iframe running one render; destroying it cancels the render. */
class FrameJob {
  readonly id = nextId++;
  readonly el: HTMLIFrameElement;
  destroyed = false;
  private ready: Promise<void>;
  private waiting = new Map<string, (m: any) => void>();
  private abort = new AbortController();
  constructor(host: HTMLElement, private onClick: (c: ClickInfo) => void, private onAction: (a: PageAction) => void, url: string, onReady: () => void) {
    this.el = document.createElement('iframe');
    this.el.src = url;
    this.el.title = 'Page preview';
    this.el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;visibility:hidden';
    let res!: () => void; this.ready = new Promise((r) => (res = r));
    this.waiting.set('ready', () => { res(); onReady(); });
    this.onMsg = this.onMsg.bind(this);
    window.addEventListener('message', this.onMsg);
    host.appendChild(this.el);
  }
  onScroll: (p: Pos | null) => void = () => {};
  private onMsg(e: MessageEvent) {
    const d = e.data;
    if (e.source !== this.el.contentWindow || !d || this.destroyed) return;
    if (d.type !== 'ready' && d.job !== this.id) return;
    if (d.type === 'unit') { this.waiting.get('unit')?.(d); return; }
    if (d.type === 'click') { this.onClick(d); return; }
    if (d.type === 'scrolled') { this.onScroll(d.pos); return; }
    if (['resize', 'move', 'remove', 'drop', 'edit'].includes(d.type)) { this.onAction(d); return; }
    this.waiting.get(d?.type)?.(d);
  }
  private call<T>(type: string, payload: object, reply: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const signal = this.abort.signal;
      const finish = () => { clearTimeout(timer); signal.removeEventListener('abort', cancel); this.waiting.delete(reply); };
      const cancel = () => { finish(); reject(new Error('Preview frame cancelled')); };
      const timer = window.setTimeout(() => { finish(); reject(new Error('Preview frame timed out: ' + type)); }, type === 'render' ? 60000 : type === 'measure' ? 1800000 : 3000);
      if (signal.aborted) { cancel(); return; }
      signal.addEventListener('abort', cancel, { once: true });
      void this.ready.then(() => {
        if (signal.aborted) return;
        this.waiting.set(reply, (m) => { finish(); resolve(m as T); });
        this.el.contentWindow?.postMessage({ type, job: this.id, ...payload }, '*');
      });
    });
  }
  render(body: string, css: string, anchor: Pos | null, selection: Sel | null) { return this.call<RenderInfo>('render', { body, css, anchor, selection }, 'done'); }
  onUnit: (index: number, key: string, pages: number) => void = () => {};
  measure(units: { key: string; body: string }[], css: string, known: Record<string, number>) {
    this.waiting.set('unit', (m) => this.onUnit(m.index, m.key, m.pages));
    return this.call<{ pages: number[]; error?: string }>('measure', { units, css, known }, 'measured');
  }
  getAnchor() { return this.call<{ pos: Pos | null; selection: Sel | null }>('getAnchor', {}, 'anchor'); }
  async reveal(pos: Pos) { return (await this.call<{ ok: boolean }>('reveal', { pos }, 'revealed')).ok; }
  setZoom(zoom: ZoomMode) { this.el.contentWindow?.postMessage({ type: 'zoom', job: this.id, zoom }, '*'); }
  show() { this.el.style.visibility = 'visible'; }
  destroy() { this.destroyed = true; this.abort.abort(); this.waiting.clear(); window.removeEventListener('message', this.onMsg); this.el.remove(); }
}

/** Debounced, latest-wins renderer. A newer request cancels the render in flight; the visible pages are replaced only by a finished render, at the reading position of the old one. */
export class PreviewScheduler {
  front: FrameJob | null = null;
  private timer: number | undefined;
  private gen = 0;
  private inflight: { job: FrameJob; gen: number } | null = null;
  pendingSelection: Sel | null = null;
  /** Where the reader was when this preview was last closed; used for the first render only. */
  initialAnchor: Pos | null = null;
  onScroll: (p: Pos | null) => void = () => {};
  private zoom: ZoomMode = 'width';
  private disposed = false;
  private latest: { body: string; css: string } | null = null;
  constructor(private host: HTMLElement, private onUpdate: (i: RenderInfo) => void, private onClick: (c: ClickInfo) => void, private onAction: (a: PageAction) => void, public debounceMs = 350, private url = '/preview-frame.html', private onStatus: (status: PreviewStatus) => void = () => {}) {}
  request(body: string, css: string, delay = this.debounceMs) {
    if (this.disposed) return;
    this.latest = { body, css };
    this.onStatus('Preview outdated');
    this.inflight?.job.destroy(); this.inflight = null;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.timer = undefined; void this.start(); }, delay);
  }
  private async start() {
    if (!this.latest || this.disposed || !this.host.isConnected) return;
    if (this.inflight) { this.inflight.job.destroy(); this.inflight = null; }
    const gen = ++this.gen, { body, css } = this.latest;
    this.onStatus('Initializing');
    const job = new FrameJob(this.host, this.onClick, this.onAction, this.url, () => { if (this.inflight?.gen === gen) { this.onStatus('Ready'); this.onStatus('Rendering'); } });
    job.onScroll = (p) => { if (this.front === job) this.onScroll(p); };
    this.inflight = { job, gen };
    const kept = this.front ? await this.front.getAnchor().catch(() => null) : null;
    const anchor = kept?.pos ?? this.initialAnchor, selection = kept?.selection ?? this.pendingSelection;
    this.pendingSelection = null;
    if (job.destroyed) return;
    const info = await job.render(body, css, anchor, selection).catch(err => ({ pages: 0, renderMs: 0, error: String(err) }));
    if (job.destroyed || !info || this.inflight?.gen !== gen) return; // cancelled or stale
    this.inflight = null;
    if (info.error) { job.destroy(); this.onStatus('Rendering error'); this.onUpdate(info); return; } // keep the last good pages on screen
    this.initialAnchor = null;
    job.setZoom(this.zoom); job.show();
    const old = this.front; this.front = job; old?.destroy();
    this.onStatus('Rendered'); this.onUpdate(info);
  }
  private measuring: FrameJob | null = null;
  /** Counts the pages of each unit in a hidden frame, one at a time, reporting each as it finishes. A newer call cancels the one running. */
  async measure(units: { key: string; body: string }[], css: string, known: Record<string, number>, onUnit: (key: string, pages: number) => void): Promise<boolean> {
    this.measuring?.destroy(); this.measuring = null;
    if (this.disposed || !units.length || !this.host.isConnected) return false;
    const job = new FrameJob(this.host, () => {}, () => {}, this.url, () => {});
    this.measuring = job; job.onUnit = (_i, key, pages) => onUnit(key, pages);
    try { const r = await job.measure(units, css, known); return !r.error && !job.destroyed; } catch { return false; }
    finally { if (this.measuring === job) this.measuring = null; job.destroy(); }
  }
  /** Drops the pages on screen (another book is opening) so old content never shows under new text. */
  reset() { clearTimeout(this.timer); this.inflight?.job.destroy(); this.inflight = null; this.front?.destroy(); this.front = null; this.latest = null; }
  setZoom(zoom: ZoomMode) { this.zoom = zoom; this.front?.setZoom(zoom); }
  reveal(pos: Pos) { return this.front?.reveal(pos).catch(() => false) ?? Promise.resolve(false); }
  destroy() { this.disposed = true; this.measuring?.destroy(); this.measuring = null; clearTimeout(this.timer); this.inflight?.job.destroy(); this.front?.destroy(); this.inflight = null; this.front = null; }
}
