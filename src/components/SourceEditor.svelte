<script lang="ts">
 import {onMount} from 'svelte';
 import {basicSetup} from 'codemirror';
 import {EditorState,Compartment,Prec} from '@codemirror/state';
 import {EditorView,keymap} from '@codemirror/view';
 import {markdown} from '@codemirror/lang-markdown';
 import {css} from '@codemirror/lang-css';
 import {oneDark} from '@codemirror/theme-one-dark';
 import {HighlightStyle,syntaxHighlighting} from '@codemirror/language';
 import {tags} from '@lezer/highlight';
 import {undo,redo} from '@codemirror/commands';
 import {openSearchPanel} from '@codemirror/search';
 import {Plus,Bold,Italic,List,Image as ImageIcon,Table2,Undo2,Redo2,Search} from 'lucide-svelte';
import {setHeading,toggleEmphasis,toggleBullets,type Edit} from '../lib/format';
 import {MARKDOWN_SNIPPETS,CSS_SNIPPETS,snippetInsertion} from '../lib/snippets';
 import {buildMarkdownTable,tableInsertion,clampTable,TABLE_LIMITS} from '../lib/markdown-table';
 import type {ViewState} from '../lib/workspace-state';
 let {value,mode,disabled,onchange,oncursor,importImages,restore,onstate}:{value:string;mode:'Markdown'|'CSS';disabled:boolean;onchange:(v:string)=>void;oncursor?:(line:number)=>void;importImages?:(files:File[])=>Promise<string[]>;restore?:ViewState;onstate?:(s:ViewState)=>void}=$props();
 // Used by the page preview (bidirectional editing) through bind:this.
 export function revealLine(line:number){
   if(!view)return;const n=Math.max(1,Math.min(line,view.state.doc.lines));const l=view.state.doc.line(n);
   view.dispatch({selection:{anchor:l.from},effects:EditorView.scrollIntoView(l.from,{y:'center'})});view.focus();
 }
export function getText():string{return view?view.state.doc.toString():value;}
 /** Applies new text as one minimal change: cursor, scroll and undo history are kept, and Undo reverses it. */
 export function applyText(next:string){
   if(!view)return;const cur=view.state.doc.toString();if(cur===next)return;
   let s=0;const max=Math.min(cur.length,next.length);while(s<max&&cur[s]===next[s])s++;
   let e=0;while(e<max-s&&cur[cur.length-1-e]===next[next.length-1-e])e++;
   view.dispatch({changes:{from:s,to:cur.length-e,insert:next.slice(s,next.length-e)},userEvent:'input.imprint'});
 }
 export function lineText(line:number):string|null{if(!view||line<1||line>view.state.doc.lines)return null;return view.state.doc.line(line).text;}
 export function replaceLine(line:number,text:string){
   if(!view||line<1||line>view.state.doc.lines)return;const l=view.state.doc.line(line);
   if(l.text!==text)view.dispatch({changes:{from:l.from,to:l.to,insert:text}});
 }
 function imageMarkdown(path:string){const name=path.split('/').at(-1)!.replace(/\.[^.]+$/,'');return `![${name}](${path})`;}
 function insertImages(paths:string[],pos:number){
   if(!view||!paths.length)return;const text=paths.map(imageMarkdown).join('\n\n');
   const doc=view.state.doc;const before=pos>0&&doc.sliceString(pos-1,pos)!=='\n'?'\n\n':'';
   view.dispatch({changes:{from:pos,insert:before+text+'\n\n'},selection:{anchor:pos+before.length+text.length}});view.focus();
 }
 const drops=EditorView.domEventHandlers({
   dragover(e){const t=e.dataTransfer;if(t&&(t.types.includes('Files')||t.types.includes('text/x-imprint-artwork'))){e.preventDefault();return true;}return false;},
   drop(e,v){
     const t=e.dataTransfer;if(!t||disabled||mode!=='Markdown')return false;
     const pos=v.posAtCoords({x:e.clientX,y:e.clientY})??v.state.selection.main.head;
     const art=t.getData('text/x-imprint-artwork');
     if(art){e.preventDefault();insertImages([art],pos);return true;}
     const files=[...t.files].filter(f=>/^image\//.test(f.type)||/\.(png|jpe?g|gif|webp|svg)$/i.test(f.name));
     if(files.length&&importImages){e.preventDefault();void importImages(files).then(paths=>insertImages(paths,pos));return true;}
     return false;
   },
 });

 // Cursor, selection and scroll position. A hidden editor (display:none) forgets its scroll offset, so the last known
 // offset is kept here and put back when the editor becomes visible again; the same state is handed to the app so it
 // also survives closing the tab, switching books and restarting.
 let remembered:ViewState={anchor:restore?.anchor??0,head:restore?.head??0,top:restore?.top??0};
 let stateTimer:number|undefined;
 function emitState(){clearTimeout(stateTimer);stateTimer=window.setTimeout(()=>onstate?.({...remembered}),400);}
 export function getViewState():ViewState{return {...remembered};}
 function applyScroll(){if(!view||host.offsetHeight===0)return;const top=remembered.top;requestAnimationFrame(()=>{if(view&&host.offsetHeight>0)view.scrollDOM.scrollTop=top;});}
 let hLevel=$state(0);
 let lastLine=0;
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
 const headingStyle=syntaxHighlighting(HighlightStyle.define([{tag:[tags.heading,tags.heading1,tags.heading2,tags.heading3,tags.heading4],color:'var(--accent-hover)',fontWeight:'bold'}]));
 onMount(()=>{
   view=new EditorView({parent:host,state:EditorState.create({doc:value,extensions:[Prec.high(keymap.of(mode==='Markdown'?[{key:'Mod-b',run:()=>{emphasis('bold');return true;}},{key:'Mod-i',run:()=>{emphasis('italic');return true;}}]:[])),basicSetup,oneDark,appearance,headingStyle,mode==='CSS'?css():markdown(),EditorView.lineWrapping,drops,readOnly.of([EditorState.readOnly.of(disabled),EditorView.editable.of(!disabled)]),EditorView.updateListener.of(u=>{if(u.selectionSet||u.docChanged){const m=u.state.selection.main;remembered={...remembered,anchor:m.anchor,head:m.head};emitState();const hm=/^(#{1,6})[ \t]+\S/.exec(u.state.doc.lineAt(m.head).text);hLevel=hm?hm[1].length:0;}if(oncursor&&u.selectionSet&&!u.docChanged){const ln=u.state.doc.lineAt(u.state.selection.main.head).number;if(ln!==lastLine){lastLine=ln;oncursor(ln);}}if(u.docChanged && u.state.doc.toString()!==value) onchange(u.state.doc.toString());})]})});
   if(restore){const len=view.state.doc.length;const a=Math.min(restore.anchor,len);lastLine=view.state.doc.lineAt(a).number;view.dispatch({selection:{anchor:a,head:Math.min(restore.head,len)}});}
   const onScroll=()=>{if(host.offsetHeight>0){remembered={...remembered,top:view!.scrollDOM.scrollTop};emitState();}};
   view.scrollDOM.addEventListener('scroll',onScroll);
   let visible=host.offsetHeight>0;if(visible)applyScroll();
   const ro=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(()=>{const now=host.offsetHeight>0;if(now&&!visible)applyScroll();visible=now;});ro?.observe(host);
   return ()=>{ro?.disconnect();clearTimeout(stateTimer);view?.scrollDOM.removeEventListener('scroll',onScroll);view?.destroy();view=undefined;};
 });
 $effect(()=>{const next=value;if(view && view.state.doc.toString()!==next) view.dispatch({changes:{from:0,to:view.state.doc.length,insert:next}});});
 $effect(()=>{const locked=disabled;view?.dispatch({effects:readOnly.reconfigure([EditorState.readOnly.of(locked),EditorView.editable.of(!locked)])});});
 function applyEdit(e:Edit|null){
   if(!view||disabled||!e)return;
   view.dispatch({changes:{from:e.from,to:e.to,insert:e.insert},selection:{anchor:e.anchor,head:e.head},userEvent:'input.format'});view.focus();
 }
 function heading(level:number){if(!view)return;const {from,to}=view.state.selection.main;applyEdit(setHeading(view.state.doc.toString(),from,to,level));}
 function emphasis(kind:'bold'|'italic'){if(!view)return;const {from,to}=view.state.selection.main;applyEdit(toggleEmphasis(view.state.doc.toString(),from,to,kind));}
 function bullets(){if(!view)return;const {from,to}=view.state.selection.main;applyEdit(toggleBullets(view.state.doc.toString(),from,to));}
 function wrap(before:string,after='',fallback='text'){
   if(!view||disabled)return;
   const {from,to}=view.state.selection.main;
   const text=view.state.sliceDoc(from,to)||fallback;
   view.dispatch({changes:{from,to,insert:before+text+after},selection:{anchor:from+before.length,head:from+before.length+text.length}});view.focus();
 }
 let snippetsOpen=$state(false);
 function insertSnippet(sn:{text:string;inline?:boolean}){
   if(!view||disabled)return;snippetsOpen=false;
   const {from,to}=view.state.selection.main;const doc=view.state.doc;
   const ins=snippetInsertion(sn.text,doc.sliceString(0,from),doc.sliceString(to),!!sn.inline);
   view.dispatch({changes:{from,to,insert:ins},selection:{anchor:from+ins.length}});view.focus();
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
 <select class="heading-select" title="Heading level of the current line" aria-label="Heading level" disabled={disabled} value={String(hLevel)} onchange={(e)=>{heading(Number(e.currentTarget.value));e.currentTarget.value=String(hLevel);}}>
  <option value="0">Paragraph</option>{#each [1,2,3,4,5,6] as n}<option value={String(n)}>Heading {n}</option>{/each}
 </select>
 <button class="icon-btn" title="Bold: wrap the selection or word, or remove bold again (Ctrl+B)" aria-label="Bold" disabled={disabled} onclick={()=>emphasis('bold')}><Bold size={17}/></button>
 <button class="icon-btn" title="Italic: wrap the selection or word, or remove italic again (Ctrl+I)" aria-label="Italic" disabled={disabled} onclick={()=>emphasis('italic')}><Italic size={17}/></button>
 <button class="icon-btn" title="Bulleted list: add or remove bullets on the selected lines" aria-label="Bulleted list" disabled={disabled} onclick={bullets}><List size={17}/></button>
 <button class="icon-btn" title="Insert image reference" aria-label="Insert image" disabled={disabled} onclick={()=>wrap('![',' ](../../artwork/illustrations/image.png)','Description')}><ImageIcon size={17}/></button>
 <button class="icon-btn" title="Insert table…" aria-label="Insert table" disabled={disabled} onclick={openTable}><Table2 size={17}/></button>
 <span class="toolbar-sep"></span>
 {/if}
 <div class="snippet-menu"><button class="icon-btn" title={mode==='CSS'?'Insert a style snippet':'Insert a block, break or note'} aria-label="Insert snippet" aria-expanded={snippetsOpen} disabled={disabled} onclick={()=>snippetsOpen=!snippetsOpen}><Plus size={17}/> <span class="menu-label">Insert</span></button>
  {#if snippetsOpen}<div class="snippet-list" role="menu">{#each (mode==='CSS'?CSS_SNIPPETS:MARKDOWN_SNIPPETS) as sn (sn.label)}<button role="menuitem" title={sn.hint} onclick={()=>insertSnippet(sn)}><strong>{sn.label}</strong><small>{sn.hint}</small></button>{/each}</div>{/if}</div>
 <span class="toolbar-sep"></span>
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
