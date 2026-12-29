<script lang="ts">
 // Artwork Library: a media-library style gallery/list of pictures (publication or shared scope). It holds no preview engine.
 // The parent owns the data and every file operation; this component only presents, filters and reports choices.
 import type {ArtworkPrefs} from '../lib/workspace-state';
 export interface ArtItem {path:string;name:string;size:number;modified:number;category:string;scope:'book'|'shared'}
 export interface Usage {count:number;docs:string[]}
 let {items,scope,hasShared,prefs,usage,missing,mode,thumb,note,canImport,onscope,onprefs,onpick,onimport,ondelete,onreplace,oncategory,onclose}:{
  items:ArtItem[];scope:'book'|'shared';hasShared:boolean;prefs:ArtworkPrefs;usage:Record<string,Usage>;missing:string[];mode:'browse'|'insert'|'replace';thumb:(i:ArtItem)=>string;note:string;canImport:boolean;
  onscope:(s:'book'|'shared')=>void;onprefs:(p:Partial<ArtworkPrefs>)=>void;onpick:(i:ArtItem)=>void;onimport:(files:File[])=>void;ondelete:(i:ArtItem)=>void;onreplace:(i:ArtItem)=>void;oncategory:(i:ArtItem,c:string)=>void;onclose?:()=>void}=$props();
 let query=$state(''),category=$state(''),chosen=$state<string|null>(null),dims=$state<Record<string,string>>({}),over=$state(false);
 const cats=$derived([...new Set(items.map(i=>i.category).filter(Boolean))].sort());
 const used=(i:ArtItem)=>scope==='book'?(usage[i.path]?.count??0):0;
 const shown=$derived.by(()=>{
  const q=query.trim().toLowerCase();
  const list=items.filter(i=>(!q||i.name.toLowerCase().includes(q)||i.category.toLowerCase().includes(q))&&(!category||i.category===category)&&(prefs.filter==='all'||scope==='shared'||(prefs.filter==='used')===(used(i)>0)));
  const by={name:(a:ArtItem,b:ArtItem)=>a.name.localeCompare(b.name),newest:(a:ArtItem,b:ArtItem)=>b.modified-a.modified,size:(a:ArtItem,b:ArtItem)=>b.size-a.size,usage:(a:ArtItem,b:ArtItem)=>used(b)-used(a)||a.name.localeCompare(b.name)};
  return [...list].sort(by[prefs.sort]);
 });
 const current=$derived(items.find(i=>i.path===chosen)??null);
 const kb=(n:number)=>n<1024?`${n} B`:n<1048576?`${(n/1024).toFixed(1)} KB`:`${(n/1048576).toFixed(1)} MB`;
 const fmt=(p:string)=>(p.split('.').at(-1)??'').toUpperCase();
 function size(e:Event,i:ArtItem){const im=e.currentTarget as HTMLImageElement;if(im.naturalWidth)dims[i.path]=`${im.naturalWidth} × ${im.naturalHeight} px`;}
 function drop(e:DragEvent){e.preventDefault();over=false;const f=[...(e.dataTransfer?.files??[])].filter(x=>/^image\//.test(x.type)||/\.(png|jpe?g|gif|webp|svg)$/i.test(x.name));if(f.length)onimport(f);}
</script>
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="artlib" class:over ondragover={(e)=>{e.preventDefault();over=true;}} ondragleave={()=>over=false} ondrop={drop} role="region" aria-label="Artwork Library">
 <div class="artlib-bar">
  <div class="seg" role="tablist" aria-label="Artwork scope"><button role="tab" aria-selected={scope==='book'} class:active={scope==='book'} onclick={()=>onscope('book')}>Publication artwork</button><button role="tab" aria-selected={scope==='shared'} class:active={scope==='shared'} disabled={!hasShared} title={hasShared?'Reusable artwork shared by all publications':'Choose a shared Artwork Library folder in Settings'} onclick={()=>onscope('shared')}>Shared library</button></div>
  <input type="search" aria-label="Search artwork" placeholder="Search name or category" bind:value={query}>
  <label>Sort <select aria-label="Sort artwork" value={prefs.sort} onchange={(e)=>onprefs({sort:e.currentTarget.value as ArtworkPrefs['sort']})}><option value="name">Name</option><option value="newest">Newest</option><option value="size">Size</option><option value="usage">Most used</option></select></label>
  {#if scope==='book'}<label>Show <select aria-label="Filter used or unused" value={prefs.filter} onchange={(e)=>onprefs({filter:e.currentTarget.value as ArtworkPrefs['filter']})}><option value="all">All</option><option value="used">Used</option><option value="unused">Unused</option></select></label>{/if}
  {#if cats.length}<label>Category <select aria-label="Filter by category" bind:value={category}><option value="">All</option>{#each cats as c}<option value={c}>{c}</option>{/each}</select></label>{/if}
  <div class="seg" aria-label="Layout"><button class:active={prefs.view==='grid'} aria-label="Gallery view" aria-pressed={prefs.view==='grid'} onclick={()=>onprefs({view:'grid'})}>Gallery</button><button class:active={prefs.view==='list'} aria-label="List view" aria-pressed={prefs.view==='list'} onclick={()=>onprefs({view:'list'})}>List</button></div>
  <label class="file-btn" class:disabled={!canImport} title={canImport?'Copy picture files into this library':'Open a publication (or choose a shared folder) to import'}>Import…<input type="file" accept="image/*" multiple disabled={!canImport} aria-label="Import artwork files" onchange={(e)=>{onimport([...(e.currentTarget.files??[])]);e.currentTarget.value='';}}></label>
  {#if onclose}<button onclick={onclose}>{mode==='browse'?'Close':'Cancel'}</button>{/if}
 </div>
 {#if mode!=='browse'}<p class="muted artlib-hint">{mode==='insert'?'Choose a picture to insert at the cursor.':'Choose the picture to use instead.'}</p>{/if}
 {#if note}<p class="muted" role="status">{note}</p>{/if}
 {#if missing.length&&scope==='book'}<div class="banner warn" role="alert">Missing artwork referenced by the manuscript: {missing.join(', ')}</div>{/if}
 <div class="artlib-body">
  <div class="artlib-main">
   {#if !items.length}<p class="muted artlib-empty">No artwork here yet. Drag picture files onto this view or use Import…{scope==='shared'?'':' Imported files are copied into the publication\'s artwork/ folder.'}</p>
   {:else if !shown.length}<p class="muted artlib-empty">No artwork matches the search or filter.</p>{/if}
   {#if prefs.view==='grid'}
    <div class="library-grid" role="listbox" aria-label="Artwork gallery">{#each shown as i (i.path)}
     <button class="lib-item" role="option" aria-selected={chosen===i.path} class:highlight={chosen===i.path} data-path={i.path} title={i.path} onclick={()=>chosen=i.path} ondblclick={()=>mode!=='browse'&&onpick(i)}>
      <img src={thumb(i)} alt={i.name} onload={(e)=>size(e,i)}><span>{i.name}</span>{#if scope==='book'}<small>{used(i)?`used ${used(i)}×`:'unused'}</small>{/if}</button>{/each}</div>
   {:else}
    <table class="artlib-list" aria-label="Artwork list"><thead><tr><th></th><th>Name</th><th>Format</th><th>Size</th><th>Dimensions</th><th>Category</th><th>Used</th></tr></thead><tbody>
     {#each shown as i (i.path)}<tr class:highlight={chosen===i.path} data-path={i.path} onclick={()=>chosen=i.path} ondblclick={()=>mode!=='browse'&&onpick(i)}><td><img src={thumb(i)} alt="" width="36" height="28" onload={(e)=>size(e,i)}></td><td>{i.name}</td><td>{fmt(i.path)}</td><td>{kb(i.size)}</td><td>{dims[i.path]??'…'}</td><td>{i.category}</td><td>{scope==='book'?used(i):''}</td></tr>{/each}</tbody></table>
   {/if}
  </div>
  {#if current}
   <aside class="artlib-detail" aria-label="Artwork details">
    <img src={thumb(current)} alt={current.name} class="artlib-preview" onload={(e)=>size(e,current)}>
    <h3 title={current.path}>{current.name}</h3>
    <dl><dt>Format</dt><dd>{fmt(current.path)}</dd><dt>Dimensions</dt><dd>{dims[current.path]??'…'}</dd><dt>File size</dt><dd>{kb(current.size)}</dd><dt>Location</dt><dd>{current.path}</dd>
     {#if scope==='book'}<dt>Used</dt><dd>{used(current)?`${used(current)} placement${used(current)===1?'':'s'} in ${usage[current.path].docs.join(', ')}`:'Not used in any document'}</dd>{/if}</dl>
    <label>Category <input type="text" aria-label="Artwork category" list="art-cats" value={current.category} maxlength="40" onchange={(e)=>oncategory(current,e.currentTarget.value)}></label>
    <datalist id="art-cats">{#each cats as c}<option value={c}></option>{/each}</datalist>
    <div class="toolbar">
     {#if mode!=='browse'}<button class="primary" onclick={()=>onpick(current)}>{mode==='insert'?'Insert':'Use this artwork'}</button>{/if}
     {#if mode==='browse'&&scope==='book'}<button onclick={()=>onreplace(current)} title="Point every placement of this picture at another one">Replace usages…</button>{/if}
     {#if mode==='browse'}<button class="danger" onclick={()=>ondelete(current)}>Delete…</button>{/if}
    </div>
   </aside>
  {/if}
 </div>
</div>
