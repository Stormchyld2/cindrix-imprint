<script lang="ts">
  import publicationTitles from '../templates/blackbox-publications.json';
  import fixture from '../prototype/book.json';
  import title from '../prototype/manuscript/title.md?raw';
  import chapter from '../prototype/manuscript/chapter.md?raw';
  import reference from '../prototype/manuscript/reference.md?raw';
  import css from '../prototype/book.css?raw';

  import { LayoutDashboard, BookOpen, FolderOpen, Plus, LibraryBig, PanelLeft, PanelRight, Save, FileDown, RefreshCw, FileText, Settings, Layers, ChevronRight } from 'lucide-svelte';
  import SourceEditor from './components/SourceEditor.svelte';
  import PdfViewer from './components/PdfViewer.svelte';
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  type Book = {schemaVersion:number;id:string;title:string;css:string;sections:{path:string;type:string;title?:string|null}[]};
  type Loaded = {book:Book; drafts:string[]; stylesheet:string; root:string; manifest:string};
  let book = $state<Book>(fixture);
  let originals = $state([title, chapter, reference]);
  let originalCss = $state(css);
  type Library = {root:string;books:{id:string;title:string;root:string}[];warnings:string[]};
  let library = $state<Library|null>(null);
  let manifest = $state('');
  let sectionKind = $state('chapter');
  let sectionTitle = $state('');
  let root = $state('');
  let busy = $state(false);
  let rendering = $state(false);
  let message = $state('');
  let drafts = $state([...originals]);
  let stylesheet = $state(css);
  let selected = $state(0);
  let openTabs = $state<number[]>([0]);
  let session = $state(0);
  let autoRefresh = $state(true);
  let renderedSignature = $state('');
  let attemptedSignature = $state('');
  let signature = $derived(JSON.stringify([session,drafts,stylesheet]));
  function selectDocument(index:number) {
    if(!openTabs.includes(index)) openTabs=[...openTabs,index];
    if(index===-1) tab='CSS'; else {selected=index;tab='Markdown';}
  }
  function closeDocument(index:number) {
    if(openTabs.length===1)return;
    openTabs=openTabs.filter(i=>i!==index);
    if((tab==='CSS'?-1:selected)===index)selectDocument(openTabs[0]);
  }
  function documentDirty(index:number){return index===-1?stylesheet!==originalCss:drafts[index]!==originals[index];}

  let tab = $state<'Markdown' | 'CSS'>('Markdown');
  let view = $state<'dashboard'|'workspace'|'publish'>('dashboard');
  let sidebar = $state(true);
  let preview = $state(true);
  let engineReady = $state(false);
  let engineStatus = $state('Checking integrated renderer…');
  let pdfData = $state.raw<Uint8Array|null>(null);
  let dirty = $derived(drafts.some((text, i) => text !== originals[i]) || stylesheet !== originalCss);

  let creating = $state(false);
  let collectionMode = $state(false);
  let preset = $state('');
  let newTitle = $state('');
  let newAuthor = $state('');
  let newTemplate = $state('blackbox');
  let pageSize = $state('letter');

  function adopt(result: Loaded) {
    view = 'workspace'; book = result.book; originals = [...result.drafts]; drafts = [...result.drafts];
    originalCss = result.stylesheet; stylesheet = result.stylesheet;
    manifest = result.manifest; root = result.root; selected = 0; tab = 'Markdown'; openTabs=[0]; session++;
    pdfData = null;
    renderedSignature='';attemptedSignature='';
  }

  async function createCollection() {
    if (busy || (dirty && !confirm('Discard unsaved changes?'))) return;
    busy = true; message = '';
    try {
      const result = await invoke<{library:Library;created:string[];errors:string[]} | null>('create_collection',{author:newAuthor,pageSize});
      if (!result) return;
      library = result.library;
      message = result.created.length + ' of 12 publications created. ' + result.errors.join('; ');
      if (!result.errors.length) { creating = false; collectionMode = false; }
    } catch(error) { message = String(error); } finally { busy = false; }
  }
  async function createBook() {
    if (busy || !newTitle.trim() || (dirty && !confirm('Discard unsaved changes?'))) return;
    busy = true; message = '';
    try {
      const result = await invoke<Loaded | null>('create_book', {title:newTitle, author:newAuthor, template:newTemplate, pageSize});
      if (!result) return;
      adopt(result); creating = false; newTitle = ''; newAuthor = ''; message = 'Book created.';
    } catch (error) { message = String(error); } finally { busy = false; }
  }

  async function chooseLibrary(refresh = false) {
    if (busy) return;
    busy = true; message = '';
    try {
      const result = refresh && library ? await invoke<Library>('refresh_library',{root:library.root}) : await invoke<Library|null>('open_library');
      if (result) { library = result; message = result.books.length + ' books discovered.'; }
    } catch (error) { message = String(error); } finally { busy = false; }
  }
  async function switchBook(bookRoot:string) {
    if (!library || !bookRoot || busy || bookRoot===root) { if(bookRoot===root) view='workspace'; return; }
    if (dirty && !confirm('Discard unsaved changes and switch books?')) return;
    busy = true; message = '';
    try { adopt(await invoke<Loaded>('open_library_book',{root:library.root,bookRoot})); }
    catch (error) { message = String(error); } finally { busy = false; }
  }
  async function openBook() {
    if (busy || (dirty && !confirm('Discard unsaved changes and open another book?'))) return;
    busy = true; message = '';
    try {
      const result = await invoke<Loaded | null>('open_book');
      if (!result) return;
      adopt(result);
    } catch (error) { message = String(error); } finally { busy = false; }
  }

  async function manage(action: string) {
    if (!root || busy) return;
    if (dirty) { message = 'Save all changed files before managing sections.'; return; }
    if (action === 'remove' && !confirm('Remove this section from publication? The source file will be retained.')) return;
    const title = action === 'rename' ? prompt('New section display title', book.sections[selected].title || book.sections[selected].path.split('/').at(-1)) : sectionTitle;
    if ((action === 'rename' || action === 'add') && !title?.trim()) return;
    const index = selected;
    busy = true; message = '';
    try {
      const result = await invoke<Loaded>('manage_section', {root, expected:manifest, action, index, title:title || '', kind:sectionKind});
      adopt(result);
      selected = action === 'add' ? book.sections.length-1 : Math.max(0,Math.min(book.sections.length-1,index+(action==='up'?-1:action==='down'?1:0)));
      selectDocument(selected); sectionTitle = ''; message = 'Publication sections updated.';
    } catch (error) { message = String(error); } finally { busy = false; }
  }
  async function validateBook() {
    if (!root || busy) return;
    busy = true;
    try { message = await invoke<string>('validate_book',{root}); }
    catch (error) { message = String(error); } finally { busy = false; }
  }

  async function saveCurrent() {
    if (!root || busy) return;
    busy = true; message = '';
    const index = selected;
    const isCss = tab === 'CSS';
    const content = isCss ? stylesheet : drafts[index];
    let saved=false;
    try {
      await invoke('save_source', { root, path: isCss ? book.css : book.sections[index].path,
        expected: isCss ? originalCss : originals[index], content });
      if (isCss) originalCss = content; else originals[index] = content;
      message = 'Saved to disk.'; saved=true;
    } catch (error) { message = String(error); } finally { busy = false; }
    if(saved && autoRefresh && engineReady && renderedSignature!==signature) attemptedSignature='';
  }

  onMount(() => {
    void invoke<string|null>('bundled_engine').then(result => {
      engineReady=!!result;engineStatus=result?'Vivliostyle ready':'Integrated renderer missing. Extract the complete portable package.';
    }).catch(error=>{engineStatus=String(error);});
  });
  $effect(()=>{
    const current=signature;
    if(!autoRefresh||!engineReady||busy||view!=='workspace'||!preview||current===renderedSignature||current===attemptedSignature)return;
    const timer=setTimeout(()=>{void render(false);},1200);
    return ()=>clearTimeout(timer);
  });
  async function render(exportPdf:boolean, chapterOnly=false) {
    if (!engineReady || busy) return;
    const current=signature;
    if(!chapterOnly)attemptedSignature=current;
    busy=true;rendering=true;message='Rendering publication…';
    try {
      const result=await invoke<number[]|null>('render_book',{root,expected:manifest,section:chapterOnly?selected:null,export:exportPdf,drafts:[...drafts],stylesheet});
      if (!result) {message='Export canceled.';return;}
      pdfData=new Uint8Array(result);
      if(!chapterOnly)renderedSignature=current;
      preview=true;message=exportPdf?'PDF saved.':'Preview rendered.';
    } catch(error) {message=String(error);} finally {rendering=false;busy=false;}
  }
  async function openPdf(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    try {pdfData=new Uint8Array(await file.arrayBuffer());message='PDF opened.';} catch(error){message=String(error);}
  }
  async function testViewer(){
    try {const result=await invoke<number[]>('sample_pdf');pdfData=new Uint8Array(result);preview=true;message='Reference PDF loaded.';}catch(error){message=String(error);}
  }

  function downloadDraft() {
    const text = tab === 'CSS' ? stylesheet : drafts[selected];
    const name = tab === 'CSS' ? 'book.css' : book.sections[selected].path.split('/').at(-1)!;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>

<header class="topbar">
  <div class="brand"><img class="brand-logo" src="/images/blackbox-publisher-logo.png" alt="BlackBox Publisher"></div>
  <nav class="main-nav" aria-label="Main navigation">
    <button class:active={view==='dashboard'} onclick={()=>view='dashboard'}><LayoutDashboard size={17}/> Dashboard</button>
    <button class:active={view==='workspace'} onclick={()=>view='workspace'}><BookOpen size={17}/> Workspace</button>
    <button class:active={view==='publish'} onclick={()=>view='publish'}><Layers size={17}/> Publishing</button>
  </nav>
  <div class="header-status"><span class:ready={engineReady} class="dot"></span>{engineReady?'Engine Ready':'Engine Offline'}</div>
</header>
{#if creating}
  <section class="new-book" aria-label="Create book">
    <form onsubmit={(event) => { event.preventDefault(); void (collectionMode ? createCollection() : createBook()); }}>
      <h2>{collectionMode ? 'New Blackbox Protocol collection' : 'New book'}</h2>
      {#if collectionMode}
        <p>Creates all 12 publication packages in a new blackbox-protocol folder.</p>
        <ul>{#each publicationTitles as name}<li>{name}</li>{/each}</ul>
      {:else}
        <label>Publication preset<select bind:value={preset} onchange={() => { if(preset) {newTitle=preset;newTemplate='blackbox';} }} disabled={busy}><option value="">Custom book</option>{#each publicationTitles as name}<option value={name}>{name}</option>{/each}</select></label>
        <label>Book title<input required maxlength="160" bind:value={newTitle} disabled={busy}></label>
      {/if}
      <label>Author<input bind:value={newAuthor} disabled={busy}></label>
      {#if !collectionMode}<label>Template<select bind:value={newTemplate} disabled={busy}><option value="blackbox">BlackBox Protocol (starter)</option><option value="blank">Blank</option></select></label>{/if}
      <label>Page size<select bind:value={pageSize} disabled={busy}><option value="letter">US Letter</option><option value="a4">A4</option></select></label>
      <p>Choose a parent folder. A new book folder will be created inside it.</p>
      <div class="toolbar"><button type="submit" disabled={busy || (!collectionMode && !newTitle.trim())}>Choose folder &amp; create</button><button type="button" disabled={busy} onclick={() => creating = false}>Cancel</button></div>
      <p role="status">{message}</p>
    </form>
  </section>
{/if}
{#if view==='dashboard'}
  <main class="dashboard">
    <div class="dashboard-inner">
      <div class="eyebrow">PUBLICATION STUDIO</div>
      <h1>Your publishing workspace</h1>
      <p class="lede">Create, organize and produce your books from one place.</p>
      <div class="action-grid">
        <button disabled={busy} onclick={()=>{collectionMode=false;creating=true;}}><Plus size={26}/><strong>New book</strong><span>Start a publication from a template</span></button>
        <button disabled={busy} onclick={()=>{collectionMode=true;creating=true;}}><LibraryBig size={26}/><strong>New collection</strong><span>Create the twelve Blackbox publications</span></button>
        <button disabled={busy} onclick={openBook}><FolderOpen size={26}/><strong>Open book</strong><span>Continue an existing book package</span></button>
        <button disabled={busy} onclick={()=>chooseLibrary()}><BookOpen size={26}/><strong>Open library</strong><span>Browse your publication collection</span></button>
      </div>
      <div class="dashboard-heading"><h2>Publication library</h2>{#if library}<button disabled={busy} onclick={()=>chooseLibrary(true)}><RefreshCw size={15}/> Refresh</button>{/if}</div>
      {#if library}
        <p class="muted">{library.root}</p>
        <div class="book-grid">{#each library.books as entry (entry.root)}<button disabled={busy} onclick={()=>switchBook(entry.root)}><div class="book-cover"><BookOpen size={30}/><span>BLACKBOX PUBLISHER</span></div><strong>{entry.title}</strong><span>Book package <ChevronRight size={14}/></span></button>{/each}</div>
        {#each library.warnings as warning}<p class="muted">{warning}</p>{/each}
      {:else}<div class="empty-library"><LibraryBig size={30}/><p>Open a library to display your books here.</p><button onclick={()=>view='workspace'}>Explore sample workspace</button></div>{/if}
    </div>
  </main>
{:else if view==='publish'}
  <main class="dashboard"><div class="dashboard-inner"><div class="eyebrow">OUTPUT &amp; VALIDATION</div><h1>Publishing center</h1><p class="lede">{book.title} · {book.sections.length} sections</p>
  <div class="publish-grid">
    <section><h2>Rendering engine</h2><p>{engineStatus}</p></section>
    <section><h2>Publication checks</h2><p>Preview and export use the current manuscript drafts.</p><button disabled={!root||busy} onclick={validateBook}>Validate book</button></section>
    <section><h2>PDF output</h2><p>Render the full publication or selected section.</p><div class="toolbar"><button disabled={busy||!engineReady} onclick={()=>{view='workspace';void render(false);}}>Render preview</button><button class="primary" disabled={busy||!engineReady} onclick={()=>render(true)}>Export PDF</button><button disabled={busy||!engineReady} onclick={()=>render(true,true)}>Export section</button></div></section>
  </div></div></main>
{/if}
<div class="workspace-shell" hidden={view!=='workspace'}>
<div class="workspace-toolbar"><div class="toolbar"><button aria-label="Toggle library" aria-pressed={sidebar} onclick={()=>sidebar=!sidebar}><PanelLeft size={17}/></button><strong>{book.title}</strong><span class="muted">/ Manuscript</span></div><div class="toolbar"><button disabled={!root||busy} onclick={saveCurrent}><Save size={16}/> Save</button><button onclick={downloadDraft}><FileDown size={16}/> Draft</button><button disabled={busy||!engineReady} onclick={()=>render(false)}><RefreshCw size={16}/> Render</button><button class="primary" disabled={busy||!engineReady} onclick={()=>render(true)}>Export PDF</button><button aria-label="Toggle preview" aria-pressed={preview} onclick={()=>preview=!preview}><PanelRight size={17}/></button></div></div>
<div class="workspace">
  {#if sidebar}
    <aside class="library">
      <div class="section-label">BOOK LIBRARY</div>
      <label for="book">Current book</label>
      <button disabled={busy} onclick={() => chooseLibrary()}>Open library</button>
      {#if library}
        <button disabled={busy} onclick={() => chooseLibrary(true)}>Refresh library</button>
        <p class="muted">{library.root}</p>
        <select id="book" disabled={busy} value={library.books.some(b => b.root===root) ? root : ''} onchange={(event) => { const target=event.currentTarget; const chosen=target.value; target.value=library?.books.some(b=>b.root===root)?root:''; void switchBook(chosen); }}>
          <option value="">{library.books.length ? 'Select a book' : 'No valid books found'}</option>
          {#each library.books as entry (entry.root)}<option value={entry.root}>{entry.title}</option>{/each}
        </select>
        {#each library.warnings as warning}<p class="muted">{warning}</p>{/each}
      {:else}
        <select id="book"><option>{book.title}</option></select>
      {/if}
      <details open class="nav-group"><summary>MANUSCRIPT</summary>
      {#each book.sections as section, i}
        <button class:active={selected === i && tab === 'Markdown'} class="tree" onclick={() => { selectDocument(i); }}>
          <FileText size={15}/>{section.title || section.path.split('/').at(-1)}
        </button>
      {/each}
      </details>
      {#if root}
        <details class="nav-group"><summary>SECTION TOOLS</summary>
        <label>Section type<select bind:value={sectionKind}><option value="chapter">Chapter</option><option value="front-matter">Front matter</option><option value="appendix">Appendix</option><option value="back-matter">Back matter</option></select></label>
        <label>Section title<input bind:value={sectionTitle} maxlength="160"></label>
        <button disabled={busy || dirty || !sectionTitle.trim()} onclick={() => manage('add')}>Add section</button>
        <button disabled={busy || dirty || selected===0} onclick={() => manage('up')}>Move up</button>
        <button disabled={busy || dirty || selected===book.sections.length-1} onclick={() => manage('down')}>Move down</button>
        <button disabled={busy || dirty} onclick={() => manage('rename')}>Rename display title</button>
        <button disabled={busy || dirty || book.sections.length===1} onclick={() => manage('remove')}>Remove from publication</button>
        <button disabled={busy} onclick={validateBook}>Validate book</button>
        </details>
      {/if}
      <div class="section-label">PRESENTATION</div>
      <button class="tree" class:active={tab === 'CSS'} onclick={() => selectDocument(-1)}>◈ Book stylesheet</button>
      <p class="muted">{root || "Bundled sample · open a book folder"}</p>
    </aside>
  {/if}
  <main class="editor">
    <div class="panel-header"><div><small>WORKSPACE</small><h1>{tab === 'CSS' ? 'Book stylesheet' : book.sections[selected].path.split('/').at(-1)}</h1></div><span class="status">{dirty ? 'Unsaved draft' : 'No unsaved changes'}</span></div>
    <nav class="tabs document-tabs" aria-label="Open documents">
      {#each openTabs as index (index)}
        <div class="document-tab" class:active={(tab==='CSS'?-1:selected)===index}>
          <button onclick={()=>selectDocument(index)}>{index===-1?'book.css':book.sections[index].title||book.sections[index].path.split('/').at(-1)}{documentDirty(index)?' •':''}</button>
          <button aria-label="Close document tab" disabled={openTabs.length===1} onclick={()=>closeDocument(index)}>×</button>
        </div>
      {/each}
      <button onclick={()=>selectDocument(-1)}>+ CSS</button>
    </nav>
    {#key session}
      {#each book.sections as section,index (section.path)}
        <div class="editor-slot" hidden={tab!=='Markdown'||selected!==index}>
          <SourceEditor mode="Markdown" value={drafts[index]} disabled={busy&&!rendering} onchange={value=>drafts[index]=value}/>
        </div>
      {/each}
      <div class="editor-slot" hidden={tab!=='CSS'}><SourceEditor mode="CSS" value={stylesheet} disabled={busy&&!rendering} onchange={value=>stylesheet=value}/></div>
    {/key}
    <footer>{tab === 'Markdown' ? drafts[selected].length : stylesheet.length} characters · {tab==='Markdown' ? drafts[selected].trim().split(/\s+/).filter(Boolean).length : 0} words · {root ? "Save file to persist edits." : "Sample drafts are in memory."} {message}</footer>
  </main>
  {#if preview}
    <aside class="preview">
      <div class="panel-header"><div><small>PUBLICATION</small><h2>PDF preview</h2></div><label class="auto-refresh"><input type="checkbox" bind:checked={autoRefresh}/> Auto refresh</label><button disabled={busy||!engineReady} onclick={()=>render(false)}>Refresh</button><button disabled={busy} onclick={testViewer}>Test viewer</button><label class="file-button">Open PDF<input type="file" accept="application/pdf" onchange={openPdf}></label></div>
      {#if pdfData}
        {#key pdfData}<PdfViewer data={pdfData}/>{/key}
      {:else}
        <div class="preview-empty"><div class="paper"><span>BLACKBOX</span><strong>PUBLICATION<br>PREVIEW</strong><hr><p>Open a generated PDF to inspect its pages.</p></div><p>{engineStatus}</p></div>
      {/if}
    </aside>
  {/if}
</div>

</div>
<div class="app-status" role="status"><span>{busy?'Working…':dirty?'Unsaved changes':'Ready'}</span><span>{message}</span></div>
