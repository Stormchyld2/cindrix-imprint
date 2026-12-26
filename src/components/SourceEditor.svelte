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
 import {Plus,Bold,Italic,Underline,Strikethrough,List,ListOrdered,IndentIncrease,IndentDecrease,AlignLeft,AlignCenter,AlignRight,AlignJustify,Image as ImageIcon,Link as LinkIcon,Minus,Table2,Undo2,Redo2,Search,Rows3,Columns3,Merge,Split} from 'lucide-svelte';
import {setHeading,toggleEmphasis,toggleBullets,toggleNumbers,indentLines,toggleStrike,toggleUnderline,type Edit} from '../lib/format';
 import * as T from '../lib/table-edit';
 import * as B from '../lib/block-edit';
 import {PAGE_SIZES,type Layout,type PageSize} from '../lib/layout';
 import {MARKDOWN_SNIPPETS,CSS_SNIPPETS,snippetInsertion} from '../lib/snippets';
 import {buildMarkdownTable,tableInsertion,clampTable,TABLE_LIMITS} from '../lib/markdown-table';
 import type {ViewState} from '../lib/workspace-state';
 let {value,mode,disabled,onchange,oncursor,importImages,restore,onstate,layout,sectionColumns,onlayout,onsection,onartwork}:{layout?:Layout;sectionColumns?:1|2|null;onlayout?:(p:Partial<Layout>)=>void;onsection?:(c:1|2|null)=>void;onartwork?:()=>void;value:string;mode:'Markdown'|'CSS';disabled:boolean;onchange:(v:string)=>void;oncursor?:(line:number)=>void;importImages?:(files:File[])=>Promise<string[]>;restore?:ViewState;onstate?:(s:ViewState)=>void}=$props();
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
   view=new EditorView({parent:host,state:EditorState.create({doc:value,extensions:[Prec.high(keymap.of(mode==='Markdown'?[{key:'Mod-b',run:()=>{emphasis('bold');return true;}},{key:'Mod-i',run:()=>{emphasis('italic');return true;}}]:[])),basicSetup,oneDark,appearance,headingStyle,mode==='CSS'?css():markdown(),EditorView.lineWrapping,drops,readOnly.of([EditorState.readOnly.of(disabled),EditorView.editable.of(!disabled)]),EditorView.updateListener.of(u=>{if(u.selectionSet||u.docChanged){const m=u.state.selection.main;remembered={...remembered,anchor:m.anchor,head:m.head};emitState();const hm=/^(#{1,6})[ \t]+\S/.exec(u.state.doc.lineAt(m.head).text);hLevel=hm?hm[1].length:0;queueMicrotask(refreshCtx);}if(oncursor&&u.selectionSet&&!u.docChanged){const ln=u.state.doc.lineAt(u.state.selection.main.head).number;if(ln!==lastLine){lastLine=ln;oncursor(ln);}}if(u.docChanged && u.state.doc.toString()!==value) onchange(u.state.doc.toString());})]})});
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

 // ---- ribbon: Home / Insert / Layout, plus Table Format and Block Format while the cursor is inside such an element -------
 type Ctx={table:boolean;block:string|null;image:boolean};
 let ctx=$state<Ctx>({table:false,block:null,image:false});
 let ribbonTab=$state<'home'|'insert'|'layout'|'table'|'block'>('home');
 function refreshCtx(){
   if(!view||mode!=='Markdown'){ctx={table:false,block:null,image:false};return;}
   const doc=view.state.doc,ln=doc.lineAt(view.state.selection.main.head).number;
   const a=Math.max(1,ln-300),b=Math.min(doc.lines,ln+300),lines:string[]=[];for(let i=a;i<=b;i++)lines.push(doc.line(i).text);
   const at=ln-a,tb=!!T.findTable(lines,at),bl=B.findBlock(lines,at),img=/!\[[^\]]*\]\([^)\s]+\)/.test(lines[at]);
   const next:Ctx={table:tb,block:bl?(bl.classes[0]??'block'):null,image:img};
   if(next.table!==ctx.table||next.block!==ctx.block||next.image!==ctx.image){
     if(next.table&&!ctx.table)ribbonTab='table';else if(next.block&&!ctx.block&&!next.table)ribbonTab='block';
     if(ribbonTab==='table'&&!next.table)ribbonTab='home';if(ribbonTab==='block'&&!next.block)ribbonTab='home';
     ctx=next;
   }
 }
 /** Cursor position as (lines, line index, column) over the whole document, for the edit functions. */
 function where(){const doc=view!.state.doc,h=view!.state.selection.main.head,l=doc.lineAt(h);return {text:doc.toString(),lines:doc.toString().split('\n'),at:l.number-1,ch:h-l.from,line:l};}
 /** Applies the new text of the whole document as ONE minimal undoable change. */
 function commit(next:string,focus=true){applyText(next);if(focus)view?.focus();refreshCtx();}
 function applyAt(text:string,e:Edit|null){if(!e)return;commit(text.slice(0,e.from)+e.insert+text.slice(e.to));}
 export function insertAtCursor(markup:string):number{
   if(!view||disabled)return 0;const {from,to}=view.state.selection.main,doc=view.state.doc;
   const ins=snippetInsertion(markup,doc.sliceString(0,from),doc.sliceString(to),false);
   view.dispatch({changes:{from,to,insert:ins},selection:{anchor:from+ins.length},userEvent:'input.insert'});view.focus();
   return view.state.doc.lineAt(from+Math.max(0,ins.indexOf(markup))).number;
 }
 export function cursorLineNumber():number{return view?view.state.doc.lineAt(view.state.selection.main.head).number:1;}
 export function focusEditor(){view?.focus();}
 function strike(){if(!view)return;const {from,to}=view.state.selection.main;applyEdit(toggleStrike(view.state.doc.toString(),from,to));}
 function underline(){if(!view)return;const {from,to}=view.state.selection.main;applyEdit(toggleUnderline(view.state.doc.toString(),from,to));}
 function numbers(){if(!view)return;const {from,to}=view.state.selection.main;applyEdit(toggleNumbers(view.state.doc.toString(),from,to));}
 function indent(out:boolean){if(!view)return;const {from,to}=view.state.selection.main;applyEdit(indentLines(view.state.doc.toString(),from,to,out));}
 // alignment: text-align on the surrounding {{block}}, or a new {{align-center ...}} block around the paragraph
 function align(kind:'left'|'center'|'right'|'justify'){
   if(!view||disabled)return;const w=where();const bl=B.findBlock(w.lines,w.at);
   if(bl&&!bl.classes.some(c=>c.startsWith('align-'))){applyAt(w.text,B.setBlockStyle(w.text,bl,'text-align',kind==='left'?'':kind));return;}
   if(bl){ // an alignment wrapper made earlier: change or remove it
     const cls=bl.classes.filter(c=>!c.startsWith('align-'));if(kind==='left'&&!cls.length){applyAt(w.text,B.unwrapBlock(w.text,bl));return;}
     applyAt(w.text,B.setBlockType(w.text,{...bl,classes:cls},kind==='left'?(cls[0]??'block'):`align-${kind}`));return;
   }
   if(kind==='left')return;
   let a=w.at,z=w.at;while(a>0&&w.lines[a-1].trim())a--;while(z<w.lines.length-1&&w.lines[z+1].trim())z++;
   applyAt(w.text,B.wrapLines(w.text,a,z,`align-${kind}`));
 }
 // links
 let linkOpen=$state(false),linkUrl=$state('https://'),linkText=$state('');
 function openLink(){if(disabled||!view)return;const {from,to}=view.state.selection.main;linkText=view.state.sliceDoc(from,to);linkUrl='https://';linkOpen=true;}
 function insertLink(){
   if(!view)return;const url=linkUrl.trim();if(!/^(https?:\/\/|mailto:|#)[^\s)]*$/i.test(url)){return;}
   const {from,to}=view.state.selection.main;const label=(linkText||url).replace(/[\[\]]/g,'');const md=`[${label}](${url})`;
   view.dispatch({changes:{from,to,insert:md},selection:{anchor:from+md.length},userEvent:'input.insert'});linkOpen=false;view.focus();
 }
 function separator(){insertAtCursor('---');}
 // Table Format
 function tableOp(fn:(text:string,t:T.TableRef,row:number,col:number)=>Edit|null){
   if(!view||disabled)return;const w=where();const t=T.findTable(w.lines,w.at);if(!t)return;
   const row=w.at-t.start,col=Math.min(T.columnAt(w.lines[w.at],w.ch),Math.max(...t.rows.map(r=>r.length))-1);
   applyAt(w.text,fn(w.text,t,row,col));
 }
 const tAddRow=()=>tableOp((x,t,r)=>T.addRow(x,t,Math.max(2,r)));
 const tDelRow=()=>tableOp((x,t,r)=>T.deleteRow(x,t,r));
 const tAddCol=()=>tableOp((x,t,_r,c)=>T.addColumn(x,t,c));
 const tDelCol=()=>tableOp((x,t,_r,c)=>T.deleteColumn(x,t,c));
 const tAlign=(a:T.Align)=>tableOp((x,t,_r,c)=>T.setAlign(x,t,c,a));
 const tMergeR=()=>tableOp((x,t,r,c)=>T.mergeRight(x,t,r,c));
 const tMergeD=()=>tableOp((x,t,r,c)=>T.mergeDown(x,t,r,c));
 const tSplit=()=>tableOp((x,t,r,c)=>T.splitCell(x,t,r,c));
 let colWidth=$state(25);
 const tWidth=(w:number|null)=>tableOp((x,t,_r,c)=>T.setWidth(x,t,c,w));
 /** Table appearance lives in a {{table-wrap,flags}} block around the table; it is created on first use. */
 function tableStyle(change:(b:B.BlockInfo,text:string)=>Edit|null){
   if(!view||disabled)return;let w=where();const t=T.findTable(w.lines,w.at);if(!t)return;
   let bl=B.findBlock(w.lines,w.at);
   if(!bl||!bl.classes.includes('table-wrap')||bl.start>t.start||bl.end<t.end){
     const wrapped=B.wrapLines(w.text,t.start,t.end,'table-wrap');const text=w.text.slice(0,wrapped.from)+wrapped.insert+w.text.slice(wrapped.to);
     const lines=text.split('\n');bl=B.findBlock(lines,t.start+1)!;const e=change(bl,text);
     commit(e?text.slice(0,e.from)+e.insert+text.slice(e.to):text);return;
   }
   applyAt(w.text,change(bl,w.text));
 }
 const tFlag=(flag:string)=>tableStyle((b,x)=>B.toggleBlockFlag(x,b,flag));
 const tValign=(v:string)=>tableStyle((b,x)=>{let cl=b.classes.filter(c=>!c.startsWith('table-valign-'));if(v)cl.push('table-valign-'+v);return B.setBlockType(x,{...b,classes:cl},cl[0]??'table-wrap');});
 const tPad=(v:string)=>tableStyle((b,x)=>{let cl=b.classes.filter(c=>!c.startsWith('table-pad-'));if(v)cl.push('table-pad-'+v);return B.setBlockType(x,{...b,classes:cl},cl[0]??'table-wrap');});
 let cellColor=$state('#e8eef4');
 function cellShade(on:boolean){
   if(!view||disabled)return;const w=where();const l=w.lines[w.at];const t=T.findTable(w.lines,w.at);if(!t)return;
   const col=T.columnAt(l,w.ch);const parts=l.split(/(?<!\\)\|/);const idx=col+1;let c=parts[idx];if(c===undefined)return;
   const m=/^(\s*)\{\{cellbg,background:#[0-9a-fA-F]{3,8} ([\s\S]*)\}\}(\s*)$/.exec(c);
   const inner=m?m[2]:c.trim();if(!on&&!m)return;
   parts[idx]=on?` {{cellbg,background:${cellColor} ${inner||' '}}} `:` ${inner} `;
   const line=parts.join('|');const doc=view.state.doc,ln=doc.line(w.at+1);view.dispatch({changes:{from:ln.from,to:ln.to,insert:line},userEvent:'input.format'});view.focus();refreshCtx();
 }
 // Block Format
 function blockOp(fn:(text:string,b:B.BlockInfo)=>Edit|null){
   if(!view||disabled)return;const w=where();const b=B.findBlock(w.lines,w.at);if(!b)return;applyAt(w.text,fn(w.text,b));
 }
 const bType=(t:string)=>blockOp((x,b)=>B.setBlockType(x,b,t));
 const bFlag=(f:string,on?:boolean)=>blockOp((x,b)=>B.toggleBlockFlag(x,b,f,on));
 const bStyle=(p:string,v:string)=>blockOp((x,b)=>B.setBlockStyle(x,b,p,v));
 const bUnwrap=()=>blockOp((x,b)=>B.unwrapBlock(x,b));
 let blockBg=$state('#eef2f6');
 // Layout
 function fullWidth(){
   if(!view||disabled)return;const w=where();const b=B.findBlock(w.lines,w.at);
   if(b){bFlag('full');return;}
   const {from,to}=view.state.selection.main;
   if(from!==to){const a=view.state.doc.lineAt(from).number-1,z=view.state.doc.lineAt(to).number-1;applyAt(w.text,B.wrapLines(w.text,a,z,'full'));return;}
   let a=w.at,z=w.at;while(a>0&&w.lines[a-1].trim())a--;while(z<w.lines.length-1&&w.lines[z+1].trim())z++;applyAt(w.text,B.wrapLines(w.text,a,z,'full'));
 }
 function breakAt(kind:'page'|'column'){insertAtCursor(kind==='page'?'\\pagebreak':'\\column');}
</script>
<div class="ribbon">
 {#if mode==='Markdown'}
 <div class="ribbon-tabs" role="tablist" aria-label="Formatting groups">
  {#each [['home','Home'],['insert','Insert'],['layout','Layout']] as [id,label]}<button role="tab" aria-selected={ribbonTab===id} class:active={ribbonTab===id} onclick={()=>ribbonTab=id as typeof ribbonTab}>{label}</button>{/each}
  {#if ctx.table}<button role="tab" class="contextual" aria-selected={ribbonTab==='table'} class:active={ribbonTab==='table'} onclick={()=>ribbonTab='table'}>Table Format</button>{/if}
  {#if ctx.block}<button role="tab" class="contextual" aria-selected={ribbonTab==='block'} class:active={ribbonTab==='block'} onclick={()=>ribbonTab='block'}>Block Format ({ctx.block})</button>{/if}
  {#if ctx.image}<span class="contextual-note" title="The picture under the cursor is selected in the pages: its Picture Format tools are shown above the pages.">Picture Format: above the pages</span>{/if}
 </div>
 {/if}
<div class="format-toolbar" role="toolbar" aria-label={mode==='Markdown'?ribbonTab+' tools':'Style tools'}>
 {#if mode==='Markdown'}
 {#if ribbonTab==='home'}
 <select class="heading-select" title="Heading level of the current line" aria-label="Heading level" disabled={disabled} value={String(hLevel)} onchange={(e)=>{heading(Number(e.currentTarget.value));e.currentTarget.value=String(hLevel);}}>
  <option value="0">Paragraph</option>{#each [1,2,3,4,5,6] as n}<option value={String(n)}>Heading {n}</option>{/each}
 </select>
 <button class="icon-btn" title="Bold (Ctrl+B)" aria-label="Bold" disabled={disabled} onclick={()=>emphasis('bold')}><Bold size={17}/></button>
 <button class="icon-btn" title="Italic (Ctrl+I)" aria-label="Italic" disabled={disabled} onclick={()=>emphasis('italic')}><Italic size={17}/></button>
 <button class="icon-btn" title="Underline (written as an underline styled span)" aria-label="Underline" disabled={disabled} onclick={underline}><Underline size={17}/></button>
 <button class="icon-btn" title="Strikethrough: ~~text~~" aria-label="Strikethrough" disabled={disabled} onclick={strike}><Strikethrough size={17}/></button>
 <span class="toolbar-sep"></span>
 <button class="icon-btn" title="Bulleted list" aria-label="Bulleted list" disabled={disabled} onclick={bullets}><List size={17}/></button>
 <button class="icon-btn" title="Numbered list" aria-label="Numbered list" disabled={disabled} onclick={numbers}><ListOrdered size={17}/></button>
 <button class="icon-btn" title="Indent (nest list items)" aria-label="Indent" disabled={disabled} onclick={()=>indent(false)}><IndentIncrease size={17}/></button>
 <button class="icon-btn" title="Outdent" aria-label="Outdent" disabled={disabled} onclick={()=>indent(true)}><IndentDecrease size={17}/></button>
 <span class="toolbar-sep"></span>
 <button class="icon-btn" title="Align left" aria-label="Align left" disabled={disabled} onclick={()=>align('left')}><AlignLeft size={17}/></button>
 <button class="icon-btn" title="Center" aria-label="Align center" disabled={disabled} onclick={()=>align('center')}><AlignCenter size={17}/></button>
 <button class="icon-btn" title="Align right" aria-label="Align right" disabled={disabled} onclick={()=>align('right')}><AlignRight size={17}/></button>
 <button class="icon-btn" title="Justify" aria-label="Justify" disabled={disabled} onclick={()=>align('justify')}><AlignJustify size={17}/></button>
 {:else if ribbonTab==='insert'}
 <button title="Choose artwork from the Artwork Library and insert it at the cursor" aria-label="Insert artwork" disabled={disabled||!onartwork} onclick={()=>onartwork?.()}><ImageIcon size={16}/> Artwork…</button>
 <button title="Insert table…" aria-label="Insert table" disabled={disabled} onclick={openTable}><Table2 size={16}/> Table…</button>
 <button title="Insert hyperlink…" aria-label="Insert link" disabled={disabled} onclick={openLink}><LinkIcon size={16}/> Link…</button>
 <button title="Horizontal separator" aria-label="Insert separator" disabled={disabled} onclick={separator}><Minus size={16}/> Separator</button>
 <div class="snippet-menu"><button title="Callouts, sidebars, reference boxes, stat blocks, quotes, read-aloud, GM-only, rules examples and styled blocks and spans" aria-label="Insert block" aria-expanded={snippetsOpen} disabled={disabled} onclick={()=>snippetsOpen=!snippetsOpen}><Plus size={16}/> Block ▾</button>
  {#if snippetsOpen}<div class="snippet-list" role="menu">{#each MARKDOWN_SNIPPETS as sn (sn.label)}<button role="menuitem" title={sn.hint} onclick={()=>insertSnippet(sn)}><strong>{sn.label}</strong><small>{sn.hint}</small></button>{/each}</div>{/if}
 </div>
 {:else if ribbonTab==='layout'}
 <button title="Start a new page here" aria-label="Insert page break" disabled={disabled} onclick={()=>breakAt('page')}>Page break</button>
 <button title="Continue in the next column" aria-label="Insert column break" disabled={disabled} onclick={()=>breakAt('column')}>Column break</button>
 <button title="Make the paragraph, selection or block span the full page width" aria-label="Full width" disabled={disabled} onclick={fullWidth}>Full width</button>
 <span class="toolbar-sep"></span>
 {#if layout}
 <label>Publication <select aria-label="Publication columns" value={String(layout.columns)} onchange={(e)=>onlayout?.({columns:Number(e.currentTarget.value)===2?2:1})}><option value="1">One column</option><option value="2">Two columns</option></select></label>
 <label>This document <select aria-label="This document columns" value={sectionColumns?String(sectionColumns):''} onchange={(e)=>onsection?.(e.currentTarget.value===''?null:Number(e.currentTarget.value)===2?2:1)}><option value="">Publication default</option><option value="1">One column</option><option value="2">Two columns</option></select></label>
 <label>Gap <input type="text" aria-label="Column spacing" size="5" value={layout.columnGap} onchange={(e)=>{const v=e.currentTarget.value.trim();if(/^\d+(\.\d+)?(in|pt|mm|cm|px|em)$/.test(v))onlayout?.({columnGap:v});else e.currentTarget.value=layout.columnGap;}}></label>
 <label class="check"><input type="checkbox" checked={layout.columnRule} onchange={(e)=>onlayout?.({columnRule:e.currentTarget.checked})}> Rule</label>
 <span class="toolbar-sep"></span>
 <label>Page <select aria-label="Page size" value={layout.pageSize} onchange={(e)=>onlayout?.({pageSize:e.currentTarget.value as PageSize})}><option value="">Stylesheet default</option>{#each Object.entries(PAGE_SIZES) as [id,sz]}<option value={id}>{sz.label}</option>{/each}</select></label>
 <label>Margin <input type="number" aria-label="Page margin in inches" min="0.25" max="2" step="0.05" style="width:64px" value={layout.margin??''} placeholder="auto" onchange={(e)=>{const v=e.currentTarget.value;onlayout?.({margin:v===''?null:Math.max(0.25,Math.min(2,Number(v)||0.75))});}}> in</label>
 {:else}<span class="muted">Layout settings need an open publication.</span>{/if}
 {:else if ribbonTab==='table'}
 <button class="icon-btn" title="Add a row below" aria-label="Add row" onclick={tAddRow}><Rows3 size={16}/>+</button>
 <button class="icon-btn" title="Delete this row" aria-label="Delete row" onclick={tDelRow}><Rows3 size={16}/>−</button>
 <button class="icon-btn" title="Add a column to the right" aria-label="Add column" onclick={tAddCol}><Columns3 size={16}/>+</button>
 <button class="icon-btn" title="Delete this column" aria-label="Delete column" onclick={tDelCol}><Columns3 size={16}/>−</button>
 <span class="toolbar-sep"></span>
 <button class="icon-btn" title="Align this column left" aria-label="Column align left" onclick={()=>tAlign('left')}><AlignLeft size={16}/></button>
 <button class="icon-btn" title="Center this column" aria-label="Column align center" onclick={()=>tAlign('center')}><AlignCenter size={16}/></button>
 <button class="icon-btn" title="Align this column right" aria-label="Column align right" onclick={()=>tAlign('right')}><AlignRight size={16}/></button>
 <label>Width % <input type="number" aria-label="Column width percent" min="5" max="95" style="width:56px" bind:value={colWidth}></label>
 <button title="Set this column's width" aria-label="Set column width" onclick={()=>tWidth(colWidth)}>Set</button><button title="Automatic width" aria-label="Automatic column width" onclick={()=>tWidth(null)}>Auto</button>
 <span class="toolbar-sep"></span>
 <button title="Merge this cell with the one on its right (colspan)" aria-label="Merge cell right" onclick={tMergeR}><Merge size={16}/> Right</button>
 <button title="Merge this cell with the one below (rowspan)" aria-label="Merge cell down" onclick={tMergeD}><Merge size={16}/> Down</button>
 <button title="Split a merged cell" aria-label="Split cell" onclick={tSplit}><Split size={16}/> Split</button>
 <span class="toolbar-sep"></span>
 <button title="Span the full page width instead of one column" aria-label="Full-width table" onclick={()=>tableStyle((b,x)=>B.toggleBlockFlag(x,b,'full'))}>Full width</button>
 <button title="Show or hide cell borders" aria-label="Table borders" onclick={()=>tFlag('table-noborder')}>Borders</button>
 <button title="Turn alternating row shading on or off" aria-label="Alternating rows" onclick={()=>tFlag('table-nostripe')}>Row shading</button>
 <button title="Coloured or plain header row" aria-label="Header style" onclick={()=>tFlag('table-head-plain')}>Header style</button>
 <button title="Repeat the header row on every page the table continues onto (on by default)" aria-label="Repeat header" onclick={()=>tFlag('table-norepeat')}>Repeat header</button>
 <label>Vertical <select aria-label="Vertical alignment" onchange={(e)=>{tValign(e.currentTarget.value);e.currentTarget.value='';}}><option value="" disabled selected>…</option><option value="">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option></select></label>
 <label>Padding <select aria-label="Cell padding" onchange={(e)=>{tPad(e.currentTarget.value);e.currentTarget.value='';}}><option value="" disabled selected>…</option><option value="tight">Tight</option><option value="">Normal</option><option value="roomy">Roomy</option></select></label>
 <label>Cell colour <input type="color" aria-label="Cell background colour" bind:value={cellColor}></label>
 <button title="Shade this cell" aria-label="Shade cell" onclick={()=>cellShade(true)}>Shade</button><button title="Remove this cell's shading" aria-label="Unshade cell" onclick={()=>cellShade(false)}>Clear</button>
 {:else if ribbonTab==='block'}
 <label>Type <select aria-label="Block type" value={ctx.block??''} onchange={(e)=>bType(e.currentTarget.value)}>{#each B.BLOCK_TYPES as bt}<option value={bt}>{bt}</option>{/each}{#if ctx.block&&!(B.BLOCK_TYPES as readonly string[]).includes(ctx.block)}<option value={ctx.block}>{ctx.block}</option>{/if}</select></label>
 <label>Background <input type="color" aria-label="Block background" bind:value={blockBg}></label>
 <button aria-label="Apply block background" onclick={()=>bStyle('background',blockBg)}>Set</button><button aria-label="Remove block background" onclick={()=>bStyle('background','')}>None</button>
 <label>Border <select aria-label="Block border" onchange={(e)=>{bStyle('border',e.currentTarget.value);e.currentTarget.value='-';}}><option value="-" disabled selected>…</option><option value="">Stylesheet</option><option value="0.5pt solid #5b6570">Thin</option><option value="2pt solid #3d5f80">Thick</option><option value="none">None</option></select></label>
 <label>Padding <select aria-label="Block padding" onchange={(e)=>{bStyle('padding',e.currentTarget.value);e.currentTarget.value='-';}}><option value="-" disabled selected>…</option><option value="">Stylesheet</option><option value="2pt">Tight</option><option value="8pt">Normal</option><option value="14pt">Roomy</option></select></label>
 <label>Spacing <select aria-label="Block spacing" onchange={(e)=>{bStyle('margin',e.currentTarget.value);e.currentTarget.value='-';}}><option value="-" disabled selected>…</option><option value="">Stylesheet</option><option value="4pt 0">Tight</option><option value="12pt 0">Normal</option><option value="22pt 0">Roomy</option></select></label>
 <span class="toolbar-sep"></span>
 <button title="Span the full page width" aria-label="Block full width" onclick={()=>bFlag('full',true)}>Full width</button>
 <button title="Keep inside one column" aria-label="Block in column" onclick={()=>bFlag('full',false)}>In column</button>
 <button title="Keep the block together on one page or column" aria-label="Keep together" onclick={()=>bFlag('keep')}>Keep together</button>
 <button class="danger" title="Remove the block wrapper and keep its content" aria-label="Remove block wrapper" onclick={bUnwrap}>Unwrap</button>
 {/if}
 <span class="toolbar-sep"></span>
 {:else}
 <div class="snippet-menu"><button class="icon-btn" title="Insert a style snippet" aria-label="Insert snippet" aria-expanded={snippetsOpen} disabled={disabled} onclick={()=>snippetsOpen=!snippetsOpen}><Plus size={17}/></button>
  {#if snippetsOpen}<div class="snippet-list" role="menu">{#each CSS_SNIPPETS as sn (sn.label)}<button role="menuitem" title={sn.hint} onclick={()=>insertSnippet(sn)}><strong>{sn.label}</strong><small>{sn.hint}</small></button>{/each}</div>{/if}
 </div>
 <span class="toolbar-sep"></span>
 {/if}
 <button class="icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={disabled} onclick={()=>{if(view)undo(view);}}><Undo2 size={17}/></button>
 <button class="icon-btn" title="Redo (Ctrl+Y or Ctrl+Shift+Z)" aria-label="Redo" disabled={disabled} onclick={()=>{if(view)redo(view);}}><Redo2 size={17}/></button>
 <button class="icon-btn" title="Find and replace (Ctrl+F)" aria-label="Find and replace" onclick={()=>{if(view)openSearchPanel(view);}}><Search size={17}/></button>
</div>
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
{#if linkOpen}
 <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
 <div class="modal-backdrop" role="presentation" onkeydown={(e)=>{if(e.key==='Escape'){e.stopPropagation();linkOpen=false;}}}>
  <form class="modal" role="dialog" aria-modal="true" aria-labelledby="link-title" onsubmit={(e)=>{e.preventDefault();insertLink();}}>
   <h2 id="link-title">Insert link</h2>
   <label>Text<input type="text" bind:value={linkText} placeholder="Link text"></label>
   <label>Address<input type="text" bind:value={linkUrl} aria-label="Link address"></label>
   <p class="muted">Use https://, mailto: or #heading-name.</p>
   <div class="toolbar"><button type="button" onclick={()=>linkOpen=false}>Cancel</button><button type="submit" class="primary">Insert Link</button></div>
  </form>
 </div>
{/if}
