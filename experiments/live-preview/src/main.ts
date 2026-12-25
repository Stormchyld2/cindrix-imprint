import { mount } from 'svelte';
import App from './App.svelte';
import { generate } from './bench';
import { runBench } from './bench';

const q = new URLSearchParams(location.search);
const engine = (q.get('engine') as 'paged' | 'vivliostyle') ?? 'paged';
const size = q.get('size') ?? 'S';
const initial = generate(size).text;
mount(App, { target: document.body, props: { engine, initial, expose: api => ((window as any).__poc = api) } });
if (q.has('bench')) {
  const fin = (r: unknown) => { (window as any).__result = JSON.stringify(r); document.title = 'DONE'; }; // titles are truncated at ~1000 chars
  runBench(engine, size).then(fin).catch(e => fin({ error: String((e && e.message) || e) }));
}
