<script lang="ts">
  import { onMount } from 'svelte';
  import { Scheduler, type Engine, type DoneInfo } from './preview';
  import { renderBody, BOOK_CSS } from './md';

  let { engine, initial, expose }: { engine: Engine; initial: string; expose: (api: any) => void } = $props();
  let text = $state(initial);
  let host: HTMLDivElement;
  let status = $state('idle');
  let info = $state<DoneInfo | null>(null);
  let scheduler: Scheduler;

  onMount(() => {
    scheduler = new Scheduler(engine, host, renderBody, BOOK_CSS, 300, 'cancel', i => { info = i; status = 'up to date'; });
    expose({ scheduler, setText: (t: string) => { text = t; onInput(); } });
    onInput();
  });
  function onInput() { status = 'updating…'; scheduler.input(text); }
</script>

<div class="app">
  <div class="pane">
    <header>Manuscript ({engine})</header>
    <textarea bind:value={text} oninput={onInput} spellcheck="false"></textarea>
  </div>
  <div class="pane">
    <header>Preview: {status}{info ? ` · ${info.pages} pages · ${info.renderMs} ms` : ''}</header>
    <div class="host" bind:this={host}></div>
  </div>
</div>

<style>
  .app { display: grid; grid-template-columns: 1fr 1fr; height: 100vh; font: 13px sans-serif; }
  .pane { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid #aaa; }
  header { padding: 4px 8px; background: #eee; }
  textarea { flex: 1; font: 12px monospace; border: 0; padding: 8px; resize: none; }
  .host { position: relative; flex: 1; min-height: 0; background: #888; }
</style>
