<script lang="ts">
 import {onMount} from 'svelte';
 import {basicSetup} from 'codemirror';
 import {EditorState,Compartment} from '@codemirror/state';
 import {EditorView} from '@codemirror/view';
 import {markdown} from '@codemirror/lang-markdown';
 import {css} from '@codemirror/lang-css';
 import {oneDark} from '@codemirror/theme-one-dark';
 import {HighlightStyle,syntaxHighlighting} from '@codemirror/language';
 import {tags} from '@lezer/highlight';
 import {undo,redo} from '@codemirror/commands';
 import {openSearchPanel} from '@codemirror/search';
 import {Heading2,Bold,Italic,List,Image as ImageIcon,Table2,Undo2,Redo2,Search} from 'lucide-svelte';
 import {buildMarkdownTable,tableInsertion,clampTable,TABLE_LIMITS} from '../lib/markdown-table';
 let {value,mode,disabled,onchange}:{value:string;mode:'Markdown'|'CSS';disabled:boolean;onchange:(v:string)=>void}=$props();
 let host:HTMLDivElement;
 let view:EditorView|undefined;
 const readOnly=new Compartment();
 // Interface accents for the editor come from the CSS variables in app.css (steel blue palette).
 const appearance=EditorView.theme({
   '&':{backgroundColor:'var(--bg-panel)',color:'var(--text)'},
   '.cm-gutters':{backgroundColor:'var(--bg-panel)',color:'var(--text-2)',border:'none'},
   '.cm-activeLine,.cm-activeLineGutter':{backgroundColor:'var(--selected-soft)'},
   '.cm-cursor,.cm-dropCursor':{borderLeftColor:'var(--accent)'},
   '&.cm-focused>.cm-scroller>.cm-selectionLayer .cm-selectionBackground,.cm-selectionBackground,.cm-content ::selection':{backgroundColor:'var(--selected)'},
   '.cm-panels':{backgroundColor:'var(--bg-main)',color:'var(--text)'},
   '.cm-button':{backgroundImage:'none',backgroundColor:'var(--bg-panel)',border:'1px solid var(--border)',color:'var(--text)'},
   '.cm-textfield':{backgroundColor:'var(--bg-main)',border:'1px solid var(--border)',color:'var(--text)'},
   '.cm-searchMatch':{backgroundColor:'var(--selected)',outline:'1px solid var(--accent)'},
   '.cm-searchMatch-selected':{backgroundColor:'var(--accent)'},
 },{dark:true});
 const headingStyle=syntaxHighlighting(HighlightStyle.define([{tag:tags.heading,color:'var(--accent-hover)',fontWeight:'bold'}]));
 onMount(()=>{
   view=new EditorView({parent:host,state:EditorState.create({doc:value,extensions:[basicSetup,oneDark,appearance,headingStyle,mode==='CSS'?css():markdown(),EditorView.lineWrapping,readOnly.of([EditorState.readOnly.of(disabled),EditorView.editable.of(!disabled)]),EditorView.updateListener.of(u=>{if(u.docChanged && u.state.doc.toString()!==value) onchange(u.state.doc.toString());})]})});
   return ()=>{view?.destroy();view=undefined;};
 });
 $effect(()=>{const next=value;if(view && view.state.doc.toString()!==next) view.dispatch({changes:{from:0,to:view.state.doc.length,insert:next}});});
 $effect(()=>{const locked=disabled;view?.dispatch({effects:readOnly.reconfigure([EditorState.readOnly.of(locked),EditorView.editable.of(!locked)])});});
 function wrap(before:string,after='',fallback='text'){
   if(!view||disabled)return;
   const {from,to}=view.state.selection.main;
   const text=view.state.sliceDoc(from,to)||fallback;
   view.dispatch({changes:{from,to,insert:before+text+after},selection:{anchor:from+before.length,head:from+before.length+text.length}});view.focus();
 }
 // Table dialog
 let tableOpen=$state(false);
 let tableColumns=$state(3);
 let tableRows=$state(2);
 let tableHeader=$state(true);
 let colInput:HTMLInputElement|undefined;
 $effect(()=>{if(tableOpen)queueMicrotask(()=>colInput?.focus());});
 function openTable(){if(!disabled)tableOpen=true;}
 function insertTable(){
   if(!view)return;
   const opts=clampTable({columns:tableColumns,rows:tableRows,header:tableHeader});
   const {from,to}=view.state.selection.main;
   const doc=view.state.doc;
   const text=tableInsertion(buildMarkdownTable(opts),doc.sliceString(0,from),doc.sliceString(to));
   view.dispatch({changes:{from,to,insert:text},selection:{anchor:from+text.length}});
   tableOpen=false;view.focus();
 }
 function dialogKey(e:KeyboardEvent){if(e.key==='Escape'){e.stopPropagation();tableOpen=false;}}
</script>
<div class="format-toolbar">
 {#if mode==='Markdown'}
 <button class="icon-btn" title="Heading 2" aria-label="Heading 2" disabled={disabled} onclick={()=>wrap('## ','','Heading')}><Heading2 size={17}/></button>
 <button class="icon-btn" title="Bold (wrap selection in **)" aria-label="Bold" disabled={disabled} onclick={()=>wrap('**','**')}><Bold size={17}/></button>
 <button class="icon-btn" title="Italic (wrap selection in *)" aria-label="Italic" disabled={disabled} onclick={()=>wrap('*','*')}><Italic size={17}/></button>
 <button class="icon-btn" title="Bulleted list item" aria-label="Bulleted list" disabled={disabled} onclick={()=>wrap('- ','','Item')}><List size={17}/></button>
 <button class="icon-btn" title="Insert image reference" aria-label="Insert image" disabled={disabled} onclick={()=>wrap('![',' ](../../artwork/illustrations/image.png)','Description')}><ImageIcon size={17}/></button>
 <button class="icon-btn" title="Insert table…" aria-label="Insert table" disabled={disabled} onclick={openTable}><Table2 size={17}/></button>
 <span class="toolbar-sep"></span>
 {/if}
 <button class="icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={disabled} onclick={()=>{if(view)undo(view);}}><Undo2 size={17}/></button>
 <button class="icon-btn" title="Redo (Ctrl+Y or Ctrl+Shift+Z)" aria-label="Redo" disabled={disabled} onclick={()=>{if(view)redo(view);}}><Redo2 size={17}/></button>
 <button class="icon-btn" title="Find and replace (Ctrl+F)" aria-label="Find and replace" onclick={()=>{if(view)openSearchPanel(view);}}><Search size={17}/></button>
</div>
<div class="code-host" bind:this={host}></div>
{#if tableOpen}
 <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
 <div class="modal-backdrop" role="presentation" onkeydown={dialogKey}>
  <form class="modal" role="dialog" aria-modal="true" aria-labelledby="table-title" onsubmit={(e)=>{e.preventDefault();insertTable();}}>
   <h2 id="table-title">Insert table</h2>
   <label>Columns<input bind:this={colInput} type="number" min="1" max={TABLE_LIMITS.maxColumns} bind:value={tableColumns}></label>
   <label>Body rows<input type="number" min="0" max={TABLE_LIMITS.maxRows} bind:value={tableRows}></label>
   <label class="check"><input type="checkbox" bind:checked={tableHeader}> Header row</label>
   {#if !tableHeader}<p class="muted">Markdown tables need a header row, so it will be inserted with empty cells.</p>{/if}
   <div class="toolbar"><button type="button" onclick={()=>tableOpen=false}>Cancel</button><button type="submit" class="primary">Insert Table</button></div>
  </form>
 </div>
{/if}
