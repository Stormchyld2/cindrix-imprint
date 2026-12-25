<script lang="ts">
 import {getDocument,GlobalWorkerOptions,type PDFDocumentProxy,type RenderTask} from 'pdfjs-dist';
 import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
 GlobalWorkerOptions.workerSrc=worker;
 let {data}:{data:Uint8Array}=$props();
 let doc=$state.raw<PDFDocumentProxy|null>(null);
 let page=$state(1),zoom=$state(100),spread=$state(false),fit=$state<'width'|'page'|'manual'>('width'),width=$state(600),height=$state(600),thumbs=$state(false),error=$state(''),loading=$state(false);
 let first=$state<HTMLCanvasElement>(),second=$state<HTMLCanvasElement>();
 let thumbnails=$state<Record<number,string>>({});
 let thumbStart=$state(1);
 $effect(()=>{
   const source=data.slice();let active=true;doc=null;page=1;thumbStart=1;thumbnails={};error='';loading=true;
   const task=getDocument({data:source,isEvalSupported:false}) /* mitigation for the npm-audit pdfjs-dist advisory: never evaluate font programs from a PDF; the library upgrade to 6.x is an owner decision */;
   task.promise.then(d=>{if(active){doc=d;loading=false;}}).catch(e=>{if(active){error=String(e);loading=false;}});
   return ()=>{active=false;void task.destroy().catch(()=>{});};
 });
 $effect(()=>{
   const d=doc,n=page,z=zoom,w=width,h=height,f=fit,s=spread,a=first,b=second;
   if(!d||!a)return;
   let active=true;const tasks:RenderTask[]=[];
   async function draw(canvas:HTMLCanvasElement,index:number){
     if(!d||index>d.numPages)return;
     const p=await d.getPage(index);if(!active)return;
     const base=p.getViewport({scale:1});
     const fitWidth=Math.max(.1,(w-44)/(s?2:1)/base.width);
     const scale=f==='manual'?z/100:f==='page'?Math.min(fitWidth,Math.max(.1,(h-36)/base.height)):fitWidth;
     const vp=p.getViewport({scale});canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
     const context=canvas.getContext('2d');if(!context)return;
     const task=p.render({canvas,canvasContext:context,viewport:vp});tasks.push(task);await task.promise;
   }
   void Promise.all([draw(a,n),...(s&&b?[draw(b,n+1)]:[])]).catch(e=>{if(active)error=String(e);});
   return ()=>{active=false;tasks.forEach(t=>t.cancel());};
 });
 $effect(()=>{
   const d=doc,start=thumbStart,show=thumbs;
   if(!d||!show)return;
   let active=true;let task:RenderTask|undefined;
   void (async()=>{
     for(let i=start;i<=Math.min(start+11,d.numPages);i++){
       const p=await d.getPage(i);if(!active)return;
       const base=p.getViewport({scale:1}),vp=p.getViewport({scale:90/base.width});
       const canvas=document.createElement('canvas');canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
       const context=canvas.getContext('2d');if(!context)continue;
       task=p.render({canvas,canvasContext:context,viewport:vp});await task.promise;
       if(!active)return;thumbnails[i]=canvas.toDataURL('image/png');
     }
   })().catch(e=>{if(active)error=String(e);});
   return ()=>{active=false;task?.cancel();};
 });
</script>
<div class="pdf-tools">
 <button disabled={!doc||page<=1} onclick={()=>page=Math.max(1,page-(spread?2:1))}>Previous</button>
 <input aria-label="Page number" type="number" min="1" max={doc?.numPages||1} value={page} onchange={e=>page=Math.max(1,Math.min(doc?.numPages||1,Number(e.currentTarget.value)||1))}/>
 <span>/ {doc?.numPages||0}</span>
 <button disabled={!doc||page>=doc.numPages} onclick={()=>page=Math.min(doc?.numPages||1,page+(spread?2:1))}>Next</button>
 <button onclick={()=>{fit='manual';zoom=Math.max(25,zoom-25);}}>−</button><span>{fit==='manual'?zoom+'%':fit==='page'?'Fit page':'Fit width'}</span><button onclick={()=>{fit='manual';zoom=Math.min(250,zoom+25);}}>+</button>
 <button aria-pressed={fit==='width'} onclick={()=>fit='width'}>Fit width</button><button aria-pressed={fit==='page'} onclick={()=>fit='page'}>Fit page</button><button aria-pressed={thumbs} onclick={()=>thumbs=!thumbs}>Thumbnails</button><button aria-pressed={spread} onclick={()=>spread=!spread}>Spread</button>
</div>
{#if thumbs&&doc}
 <div class="thumbnail-strip">
 <button disabled={thumbStart===1} onclick={()=>thumbStart=Math.max(1,thumbStart-12)}>‹</button>
 {#each Array.from({length:Math.min(12,doc.numPages-thumbStart+1)},(_,i)=>thumbStart+i) as n (n)}
 <button class:active={page===n} onclick={()=>page=n}>{#if thumbnails[n]}<img src={thumbnails[n]} alt={'Page '+n}/>{/if}<span>{n}</span></button>
 {/each}
 <button disabled={thumbStart+12>doc.numPages} onclick={()=>thumbStart+=12}>›</button>
 </div>
{/if}
<div class="pdf-canvas-area" bind:clientWidth={width} bind:clientHeight={height}>
 {#if loading}<p>Loading PDF…</p>{/if}{#if error}<p role="alert">{error}</p>{/if}
 {#if doc}<div class="pdf-pages"><canvas bind:this={first} aria-label={'Page '+page}></canvas>{#if spread&&page<doc.numPages}<canvas bind:this={second} aria-label={'Page '+(page+1)}></canvas>{/if}</div>{/if}
</div>
