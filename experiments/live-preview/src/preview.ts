export type Engine = 'paged' | 'vivliostyle';
export interface DoneInfo { pages: number; renderMs: number; words: number; ids: number; dupIds: number; }

let nextId = 1;

/** One hidden iframe running one render. Destroying it cancels the render. */
export class FrameJob {
  readonly id = nextId++;
  readonly el: HTMLIFrameElement;
  private ready: Promise<void>;
  private handlers = new Map<string, (m: any) => void>();
  destroyed = false;
  constructor(engine: Engine, host: HTMLElement) {
    this.el = document.createElement('iframe');
    this.el.src = engine === 'paged' ? 'frame_paged.html' : 'frame_vv.html';
    this.el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;background:#888;visibility:hidden';
    let resolveReady!: () => void;
    this.ready = new Promise(r => (resolveReady = r));
    this.onMsg = this.onMsg.bind(this);
    window.addEventListener('message', this.onMsg);
    this.handlers.set('ready', () => resolveReady());
    host.appendChild(this.el);
  }
  private onMsg(e: MessageEvent) {
    // 'ready' is matched by source window; replies are matched by the echoed job id (e.source is unreliable after
    // Vivliostyle navigation in WebKitGTK: the reply arrived with the top window as source).
    if (e.data?.type === 'ready' ? e.source !== this.el.contentWindow : e.data?.job !== this.id) return;
    const h = this.handlers.get(e.data?.type);
    if (h) h(e.data);
  }
  private call<T>(type: string, payload: object, reply: string): Promise<T> {
    return this.ready.then(() => new Promise<T>(res => {
      this.handlers.set(reply, m => { this.handlers.delete(reply); res(m as T); });
      this.el.contentWindow!.postMessage({ type, job: this.id, ...payload }, '*');
    }));
  }
  render(body: string, css: string, anchor: string | null): Promise<DoneInfo> {
    return this.call<DoneInfo & { type: string }>('render', { body, css, anchor }, 'done');
  }
  async getAnchor(): Promise<string | null> {
    const m = await this.call<{ key: string | null }>('getAnchor', {}, 'anchor');
    return m.key;
  }
  scrollTo(key: string): Promise<void> {
    return this.call<{ error?: string }>('scrollTo', { key }, 'scrolled').then(m => { if (m.error) throw new Error(m.error); });
  }
  async isVisible(key: string): Promise<boolean> {
    return (await this.call<{ visible: boolean }>('isVisible', { key }, 'visible')).visible;
  }
  show() { this.el.style.visibility = 'visible'; }
  destroy() {
    this.destroyed = true;
    window.removeEventListener('message', this.onMsg);
    this.el.remove();
  }
}

export interface RenderLogEntry { gen: number; start: number; end: number; status: 'done' | 'cancelled'; info?: DoneInfo; }
export type Policy = 'cancel' | 'queue';

/**
 * Debounced, latest-wins render scheduler.
 *  - input() restarts a debounce timer.
 *  - policy 'cancel': a newer request destroys the in-flight render (its iframe) and starts at once.
 *  - policy 'queue': a newer request waits for the in-flight render, then one render runs for the latest text.
 *  - The visible preview is only replaced by a finished, non-stale render (double buffering).
 */
export class Scheduler {
  front: FrameJob | null = null;
  log: RenderLogEntry[] = [];
  private gen = 0;
  private latestText = '';
  private timer: number | undefined;
  private inflight: { job: FrameJob; gen: number; start: number } | null = null;
  private pending = false;
  private doneWaiters: Array<(i: DoneInfo) => void> = [];
  lastRendered = '';
  constructor(private engine: Engine, private host: HTMLElement,
              private toHtml: (t: string) => string, private css: string,
              public debounceMs = 300, public policy: Policy = 'cancel',
              private onUpdate: (i: DoneInfo) => void = () => {}) {}

  input(text: string) {
    this.latestText = text;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.schedule(), this.debounceMs);
  }
  /** Resolves with the next completed (non-stale) render. */
  nextDone(): Promise<DoneInfo> { return new Promise(r => this.doneWaiters.push(r)); }
  get idle() { return !this.inflight && !this.pending && this.timer === undefined; }

  private schedule() {
    this.timer = undefined;
    if (this.inflight) {
      if (this.policy === 'cancel') {
        this.inflight.job.destroy();
        this.log.push({ gen: this.inflight.gen, start: this.inflight.start, end: performance.now(), status: 'cancelled' });
        this.inflight = null;
      } else { this.pending = true; return; }
    }
    void this.start();
  }
  private async start() {
    const gen = ++this.gen;
    const text = this.latestText;
    const start = performance.now();
    const job = new FrameJob(this.engine, this.host);
    this.inflight = { job, gen, start };
    const anchor = this.front ? await this.front.getAnchor().catch(() => null) : null;
    if (job.destroyed) return;
    const info = await job.render(this.toHtml(text), this.css, anchor).catch(() => null);
    if (job.destroyed || !info || this.inflight?.gen !== gen) return; // cancelled or stale
    this.inflight = null;
    const old = this.front;
    job.show();
    this.front = job;
    old?.destroy();
    this.lastRendered = text;
    this.log.push({ gen, start, end: performance.now(), status: 'done', info });
    this.onUpdate(info);
    const w = this.doneWaiters; this.doneWaiters = [];
    w.forEach(f => f(info));
    if (this.pending) { this.pending = false; this.schedule(); }
  }
}
