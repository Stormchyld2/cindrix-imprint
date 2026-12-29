import { countWords } from './md';
import type { DoneInfo, Scheduler } from './preview';

const SIZES: Record<string, number> = { S: 12, M: 100, L: 400, XL: 1200 };
const WORDS = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua'.split(' ');

export function generate(size: string) {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const n = SIZES[size] ?? 12;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    if (i % 80 === 0) out.push(`# Chapter ${i / 80 + 1}`);
    else if (i % 10 === 0) out.push(`## Section ${i}`);
    if (i % 30 === 5) out.push('<img class="art" src="circle.png" alt="">');
    out.push(`P${i} ` + Array.from({ length: 90 }, () => WORDS[Math.floor(rnd() * WORDS.length)]).join(' '));
  }
  const text = out.join('\n\n') + '\n';
  return { text, paras: n, words: countWords(text) };
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const r1 = (x: number) => Math.round(x * 10) / 10;

export async function runBench(engine: string, size: string) {
  const api = await (async () => { while (!(window as any).__poc) await sleep(20); return (window as any).__poc; })();
  const sch: Scheduler = api.scheduler;
  const gen = generate(size);
  let text = gen.text;

  // Heartbeat: the main thread is shared with the render iframes (same origin), so a late tick = blocked input.
  const ticks: Array<[number, number]> = [];
  let last = performance.now();
  setInterval(() => { const t = performance.now(); ticks.push([t, t - last - 10]); last = t; }, 10);
  const gaps = (t0: number, t1: number) => {
    const g = ticks.filter(([t]) => t >= t0 && t <= t1).map(([, d]) => Math.max(0, d)).sort((a, b) => a - b);
    return { maxGapMs: r1(g[g.length - 1] ?? 0), p95GapMs: r1(g[Math.floor(g.length * 0.95)] ?? 0) };
  };
  const integrity = (i: DoneInfo, t: string) => ({
    wordsOk: i.words === countWords(t), ids: i.ids, idsExpected: (t.match(/^P\d+ /gm) ?? []).length, splitFragments: i.dupIds,
  });
  const edit = (t: string) => { text = t; api.setText(t); };
  const appendTo = (t: string, k: number) => t.replace(new RegExp(`^(P${k} .*)$`, 'm'), '$1 lorem');
  const settle = async (final: string, limitMs = 240000) => {
    const t0 = performance.now();
    while (sch.lastRendered !== final) {
      if (performance.now() - t0 > limitMs) throw new Error('timeout waiting for final render');
      await Promise.race([sch.nextDone(), sleep(1000)]);
    }
  };

  const step=(n:string)=>{document.title='STEP '+n};
  const res: any = { engine, size, paragraphs: gen.paras, userAgent: navigator.userAgent.replace(/.*AppleWebKit/, 'AppleWebKit') };

  step('cold');
  // 1. cold render (initial text is rendered on mount)
  
  await settle(text);
  const first = sch.log.filter(l => l.status === 'done')[0];
  res.cold = { totalMs: Math.round(performance.now() - 0), renderMs: first.info!.renderMs, pages: first.info!.pages, ...integrity(first.info!, text) };
  await sleep(300);

  step('edits');
  // 2. single edits at start, middle and end; 3 repeats each. Latency includes the 300 ms debounce.
  res.edits = {};
  for (const [name, k] of [['start', 1], ['middle', Math.floor(gen.paras / 2)], ['end', gen.paras - 2]] as const) {
    const lat: number[] = [], rms: number[] = []; let ok = true; let g = { maxGapMs: 0, p95GapMs: 0 };
    for (let rep = 0; rep < 3; rep++) {
      const t = appendTo(text, k); const t0 = performance.now();
      edit(t); await settle(t);
      const t1 = performance.now();
      const e = sch.log.filter(l => l.status === 'done').at(-1)!;
      lat.push(t1 - t0); rms.push(e.info!.renderMs);
      const it = integrity(e.info!, t); ok = ok && it.wordsOk && it.ids === it.idsExpected;
      const gg = gaps(e.start, e.end); g = { maxGapMs: Math.max(g.maxGapMs, gg.maxGapMs), p95GapMs: Math.max(g.p95GapMs, gg.p95GapMs) };
      await sleep(200);
    }
    res.edits[name] = { editToVisibleMedianMs: Math.round(median(lat)), renderMedianMs: Math.round(median(rms)), integrityOk: ok, ...g };
  }

  step('burst');
  // 4. typing burst: 8 edits, 400 ms apart (just over the 300 ms debounce, so every edit starts a render), in the middle paragraph, both scheduling policies
  res.burst = {};
  for (const policy of ['cancel', 'queue'] as const) {
    sch.policy = policy; const logStart = sch.log.length;
    const k = Math.floor(gen.paras / 2); let t = text; const t0 = performance.now();
    for (let i = 0; i < 8; i++) { t = appendTo(t, k); edit(t); await sleep(400); }
    const tLast = performance.now();
    await settle(t); const t1 = performance.now();
    const entries = sch.log.slice(logStart); const done = entries.filter(e => e.status === 'done');
    const last = done.at(-1)!; const gg = gaps(t0, t1);
    res.burst[policy] = {
      rendersStarted: entries.length, completed: done.length, cancelled: entries.filter(e => e.status === 'cancelled').length,
      lastKeystrokeToFinalMs: Math.round(t1 - tLast), ...gg, finalIntegrity: integrity(last.info!, t),
      finalMatchesEditor: sch.lastRendered === t,
    };
    await sleep(300);
  }
  sch.policy = 'cancel';

  step('reflow');
  // 5. reflow + position: scroll preview to the middle paragraph, insert a 400-word paragraph at the top
  {
    const key = `P${Math.floor(gen.paras / 2)}`;
    step('reflow-scroll'); (window as any).__mlog = []; window.addEventListener('message', e => (window as any).__mlog.push([Math.round(performance.now()), e.data?.type, e.data?.error])); const tScroll = performance.now(); await Promise.race([sch.front!.scrollTo(key), sleep(8000).then(() => { throw new Error('scrollTo timeout; front destroyed=' + sch.front!.destroyed + ' iframes=' + document.querySelectorAll('iframe').length + ' mlog=' + JSON.stringify((window as any).__mlog) + ' now=' + Math.round(performance.now()) + ' t0=' + Math.round(tScroll)); })]); await sleep(150); step('reflow-anchor'); const visibleBefore = await sch.front!.isVisible(key);
    const before = key;
    const pagesBefore = sch.log.filter(l => l.status === 'done').at(-1)!.info!.pages;
    const big = 'P0 ' + 'lorem ipsum '.repeat(200);
    const t = text.replace(/^P0 .*$/m, m => big + '\n\n' + m.replace(/^P0 /, 'P0b '));
    // keep ids unique: the original P0 paragraph becomes P0b, and counts as words except the P0b token
    step('reflow-edit'); const t0 = performance.now(); edit(t); await settle(t); step('reflow-settled');
    const e = sch.log.filter(l => l.status === 'done').at(-1)!;
    const after = await sch.front!.getAnchor();
    const targetVisible = await sch.front!.isVisible(key);
    res.reflowAndPosition = {
      targetParagraph: before, targetVisibleBeforeEdit: visibleBefore, firstVisibleParagraphAfter: after, targetStillVisible: targetVisible,
      pagesBefore, pagesAfter: e.info!.pages, editToVisibleMs: Math.round(performance.now() - t0),
      wordsAddedOk: e.info!.words === countWords(t),
      splitFragments: e.info!.dupIds,
    };
  }
  res.totalHeartbeatMaxMs = r1(Math.max(...ticks.map(t => t[1])));
  return res;
}
