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
let nextId = 1;

/** One hidden iframe running one render; destroying it cancels the render. */
class FrameJob {
  readonly id = nextId++;
  readonly el: HTMLIFrameElement;
  destroyed = false;
  private ready: Promise<void>;
  private waiting = new Map<string, (m: any) => void>();
  constructor(host: HTMLElement, private onClick: (c: ClickInfo) => void, private onAction: (a: PageAction) => void, url: string) {
    this.el = document.createElement('iframe');
    this.el.src = url;
    this.el.title = 'Page preview';
    this.el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;visibility:hidden';
    let res!: () => void; this.ready = new Promise((r) => (res = r));
    this.waiting.set('ready', () => res());
    this.onMsg = this.onMsg.bind(this);
    window.addEventListener('message', this.onMsg);
    host.appendChild(this.el);
  }
  private onMsg(e: MessageEvent) {
    const d = e.data;
    if (d?.type === 'ready') { if (e.source !== this.el.contentWindow) return; }
    else if (d?.job !== this.id) return;
    if (d.type === 'click') { this.onClick(d); return; }
    if (['resize', 'move', 'remove', 'drop', 'edit'].includes(d.type)) { this.onAction(d); return; }
    this.waiting.get(d?.type)?.(d);
  }
  private call<T>(type: string, payload: object, reply: string): Promise<T> {
    return this.ready.then(() => new Promise<T>((resolve) => {
      this.waiting.set(reply, (m) => { this.waiting.delete(reply); resolve(m as T); });
      this.el.contentWindow!.postMessage({ type, job: this.id, ...payload }, '*');
    }));
  }
  render(body: string, css: string, anchor: Pos | null, selection: Sel | null) { return this.call<RenderInfo>('render', { body, css, anchor, selection }, 'done'); }
  getAnchor() { return this.call<{ pos: Pos | null; selection: Sel | null }>('getAnchor', {}, 'anchor'); }
  async reveal(pos: Pos) { return (await this.call<{ ok: boolean }>('reveal', { pos }, 'revealed')).ok; }
  show() { this.el.style.visibility = 'visible'; }
  destroy() { this.destroyed = true; window.removeEventListener('message', this.onMsg); this.el.remove(); }
}

/** Debounced, latest-wins renderer. A newer request cancels the render in flight; the visible pages are replaced only by a finished render, at the reading position of the old one. */
export class PreviewScheduler {
  front: FrameJob | null = null;
  private timer: number | undefined;
  private gen = 0;
  private inflight: { job: FrameJob; gen: number } | null = null;
  pendingSelection: Sel | null = null;
  private latest: { body: string; css: string } | null = null;
  constructor(private host: HTMLElement, private onUpdate: (i: RenderInfo) => void, private onClick: (c: ClickInfo) => void, private onAction: (a: PageAction) => void, public debounceMs = 350, private url = '/preview-frame.html') {}
  request(body: string, css: string, delay = this.debounceMs) {
    this.latest = { body, css };
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.timer = undefined; void this.start(); }, delay);
  }
  private async start() {
    if (!this.latest) return;
    if (this.inflight) { this.inflight.job.destroy(); this.inflight = null; }
    const gen = ++this.gen, { body, css } = this.latest;
    const job = new FrameJob(this.host, this.onClick, this.onAction, this.url);
    this.inflight = { job, gen };
    const kept = this.front ? await this.front.getAnchor().catch(() => null) : null;
    const anchor = kept?.pos ?? null, selection = kept?.selection ?? this.pendingSelection;
    this.pendingSelection = null;
    if (job.destroyed) return;
    const info = await job.render(body, css, anchor, selection).catch(() => null);
    if (job.destroyed || !info || this.inflight?.gen !== gen) return; // cancelled or stale
    this.inflight = null;
    if (info.error) { job.destroy(); this.onUpdate(info); return; } // keep the last good pages on screen
    job.show();
    const old = this.front; this.front = job; old?.destroy();
    this.onUpdate(info);
  }
  reveal(pos: Pos) { return this.front?.reveal(pos) ?? Promise.resolve(false); }
  destroy() { clearTimeout(this.timer); this.inflight?.job.destroy(); this.front?.destroy(); }
}
