<script lang="ts">
 import {onMount} from 'svelte';
 import {basicSetup} from 'codemirror';
 import {EditorState,Compartment} from '@codemirror/state';
 import {EditorView} from '@codemirror/view';
 import {markdown} from '@codemirror/lang-markdown';
 import {css} from '@codemirror/lang-css';
 import {oneDark} from '@codemirror/theme-one-dark';
 import {undo,redo} from '@codemirror/commands';
 import {openSearchPanel} from '@codemirror/search';
 let {value,mode,disabled,onchange}:{value:string;mode:'Markdown'|'CSS';disabled:boolean;onchange:(v:string)=>void}=$props();
 let host:HTMLDivElement;
 let view:EditorView|undefined;
 const readOnly=new Compartment();
 onMount(()=>{
   view=new EditorView({parent:host,state:EditorState.create({doc:value,extensions:[basicSetup,oneDark,mode==='CSS'?css():markdown(),EditorView.lineWrapping,readOnly.of([EditorState.readOnly.of(disabled),EditorView.editable.of(!disabled)]),EditorView.updateListener.of(u=>{if(u.docChanged && u.state.doc.toString()!==value) onchange(u.state.doc.toString());})]})});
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
</script>
<div class="format-toolbar">
 {#if mode==='Markdown'}
 <button disabled={disabled} onclick={()=>wrap('## ','','Heading')}>H2</button>
 <button disabled={disabled} onclick={()=>wrap('**','**')}>Bold</button>
 <button disabled={disabled} onclick={()=>wrap('*','*')}>Italic</button>
 <button disabled={disabled} onclick={()=>wrap('- ','','Item')}>List</button>
 <button disabled={disabled} onclick={()=>wrap('![',' ](../../artwork/illustrations/image.png)','Description')}>Image</button>
 <button disabled={disabled} onclick={()=>wrap('\n| Column | Column |\n| --- | --- |\n| ',' | Value |\n','Value')}>Table</button>
 {/if}
 <button disabled={disabled} onclick={()=>{if(view)undo(view);}}>Undo</button><button disabled={disabled} onclick={()=>{if(view)redo(view);}}>Redo</button><button onclick={()=>{if(view)openSearchPanel(view);}}>Find / replace</button>
</div>
<div class="code-host" bind:this={host}></div>
