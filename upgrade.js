// v6 stage 1: shared page workspace and output preview.
const byName = n => TOOLS.find(t => t.name === n);
TOOLS.splice(TOOLS.findIndex(t => t.name === 'Crop PDF'),1);
const visualNames = ['Merge PDF','Split PDF','Extract / Reorder','Delete Pages','Rotate PDF'];
let removedPages = [];
async function buildPages(items) {
  if (!items.length) throw Error('Select at least one page');
  const out = await PDFDocument.create(), sources = new Map();
  for (const o of items) {
    if (!sources.has(o.f)) sources.set(o.f, await load(o.f));
    const [p] = await out.copyPages(sources.get(o.f), [o.i]);
    p.setRotation(degrees((p.getRotation().angle + o.rot + 360) % 360)); out.addPage(p);
  }
  return out.save();
}
for (const n of visualNames) {
  const t = byName(n); t.multi = true; t.organise = true;
  t.help = 'Add PDFs, arrange pages visually, rotate or remove pages. Preview before exporting.';
  t.opts = n === 'Split PDF' ? '<label>Output <select id="splitmode"><option value="single">Separate pages (ZIP)</option><option value="combined">One PDF</option></select></label>' : '';
  t.run = async () => {
    if (!order.length) throw Error('No pages selected');
    if (n === 'Split PDF' && $('splitmode').value === 'single') {
      const zip = new JSZip(); for (const [i,o] of order.entries()) zip.file(`page-${i+1}.pdf`,await buildPages([o]));
      save(await zip.generateAsync({type:'blob'}),'split.zip','application/zip');
    } else save(await buildPages(order),n.toLowerCase().replace(/[^a-z]+/g,'-')+'.pdf');
  };
}
const originalOpen = open;
open = function(t) { removedPages=[]; originalOpen(t); $('resultPreview').replaceChildren(); };
const originalGrid = grid;
grid = function() {
  originalGrid();
  if (!tool || tool.editor || !order.length && !removedPages.length) return;
  const figures = [...$('thumbs').querySelectorAll('figure')];
  figures.forEach((fig,k)=>{
    const o=order[k]; const controls=document.createElement('div'); controls.className='page-actions';
    const btn=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;controls.append(b);return b;};
    btn('Preview',()=>guard(async()=>{const d=await view(o.f);try{const {c}=await render(d,o.i+1,1.5);showCanvas(c,o.rot);}finally{await d.destroy();}}));
    if(tool.organise){
      fig.querySelectorAll('button').forEach(b=>{if(b.textContent==='✕') b.onclick=()=>{removedPages.push({o,k});order.splice(k,1);grid();};});
      btn('↶ Left',()=>{o.rot=(o.rot+270)%360;grid();});
    }
    fig.append(controls);
  });
  if(tool.organise){const bar=document.createElement('div');bar.className='page-toolbar';
    for(const [label,fn] of [['Add PDF',()=>$('file').click()],['Undo removal',()=>{const r=removedPages.pop();if(r){order.splice(Math.min(r.k,order.length),0,r.o);grid();}}],['Rotate all left',()=>{order.forEach(o=>o.rot=(o.rot+270)%360);grid();}],['Rotate all right',()=>{order.forEach(o=>o.rot=(o.rot+90)%360);grid();}],['Preview output',()=>guard(async()=>{const data=await buildPages(order);await showPDF(data);})]]){const b=document.createElement('button');b.textContent=label;b.onclick=fn;bar.append(b);} $('thumbs').prepend(bar);}
};
const originalAdd=add;
add=function(chosen){if(!tool?.organise)return originalAdd(chosen);if(!chosen.length)return;const t=tool;guard(async()=>{const next=[];for(const f of chosen){const d=await view(f);try{for(let i=1;i<=d.numPages;i++){const w=(await d.getPage(i)).getViewport({scale:1}).width;next.push({f,i:i-1,rot:0,c:(await render(d,i,160/w)).c});}}finally{await d.destroy();}}if(tool!==t)return;files.push(...chosen);order.push(...next);list();grid();});};
function showCanvas(c,rot=0){const d=$('previewDialog');$('previewContent').replaceChildren(c);c.style.transform=`rotate(${rot}deg)`;if(!d.open)d.showModal();}
async function showPDF(data){const d=await pdfjsLib.getDocument({data:new Uint8Array(data),isEvalSupported:false}).promise;try{const host=$('previewContent');host.replaceChildren();let i=1;const bar=document.createElement('div'), body=document.createElement('div');host.append(bar,body);const paint=async()=>{const {c}=await render(d,i,1.4);body.replaceChildren(c);label.textContent=`Page ${i} / ${d.numPages}`;};const label=document.createElement('span');for(const [s,delta] of [['Previous',-1],['Next',1]]){const b=document.createElement('button');b.textContent=s;b.onclick=()=>{i=Math.max(1,Math.min(d.numPages,i+delta));paint().catch(e=>{label.textContent=e.message;});};bar.append(b);}bar.append(label);await paint();const dialog=$('previewDialog');dialog.addEventListener('close',()=>d.destroy(),{once:true});if(!dialog.open)dialog.showModal();}catch(e){await d.destroy();throw e;}}
const pn=byName('Page Numbers');pn.help='Choose the position and format of page numbers.';pn.opts='<label>Position <select id="pnpos"><option value="bc">Bottom centre</option><option value="bl">Bottom left</option><option value="br">Bottom right</option><option value="tl">Top left</option><option value="tc">Top centre</option><option value="tr">Top right</option></select></label><label>Format <select id="pnformat"><option value="n">1</option><option value="page">Page 1</option><option value="total">Page 1 of 10</option></select></label><label>Start <input id="pnstart" type="number" min="1" value="1"></label><label>Size <input id="pnsize" type="number" min="6" max="48" value="12"></label><label>Colour <input id="pncolor" type="color" value="#000000"></label><label>Margin <input id="pnmargin" type="number" min="0" max="100" value="12"></label>';
async function numbered(f){const d=await load(f),v=await view(f);try{for(let i=0;i<d.getPageCount();i++){const vp=(await v.getPage(i+1)).getViewport({scale:1}),n=i+Math.max(1,+$('pnstart').value||1),fmt=$('pnformat').value,pos=$('pnpos').value,m=Math.max(0,+$('pnmargin').value||0),t=textImage(fmt==='total'?`Page ${n} of ${d.getPageCount()}`:fmt==='page'?`Page ${n}`:String(n),Math.max(6,Math.min(48,+$('pnsize').value||12)),$('pncolor').value);await stamp(d,d.getPage(i),vp,t.c,pos[1]==='l'?m:pos[1]==='r'?vp.width-t.w-m:(vp.width-t.w)/2,pos[0]==='t'?m:vp.height-t.h-m,t.w,t.h);}return d.save();}finally{await v.destroy();}}
pn.run=async([f])=>save(await numbered(f),base(f)+'-numbered.pdf');
const comp=byName('Compress PDF');comp.help='Text-preserving optimization by default. Scanned-image mode is optional and removes selectable text.';comp.opts='<label>Mode <select id="cmode"><option value="safe">Preserve text</option><option value="scan">Scanned images (rasterizes pages)</option></select></label><label>Compression strength <input id="strength" type="range" min="0" max="90" value="40"><output id="strengthval">40%</output></label><p>Strength applies to scanned-image mode; actual savings depend on the document.</p>';
async function compressed(f){if($('cmode').value==='safe')return (await load(f)).save({useObjectStreams:true});const v=await view(f),out=await PDFDocument.create(),s=+$('strength').value,k=2.5-s/60,q=.95-s/125;try{for(let i=1;i<=v.numPages;i++){const {c,vp}=await render(v,i,k),img=await out.embedJpg(await blobBytes(c,'image/jpeg',q)),w=vp.width/k,h=vp.height/k;out.addPage([w,h]).drawImage(img,{x:0,y:0,width:w,height:h});}return out.save();}finally{await v.destroy();}}
comp.run=async([f])=>{const data=await compressed(f);if(data.length>=f.size)throw Error('No size reduction achieved. Original retained.');save(data,base(f)+'-small.pdf');return `${f.size} → ${data.length} bytes (${(100-data.length*100/f.size).toFixed(1)}% saved)`;};
const prevOpen=open;open=function(t){prevOpen(t);if(!t)return;if(t===pn||t===comp){const b=document.createElement('button');b.textContent='Preview actual output';b.onclick=()=>guard(async()=>{if(!files.length)throw Error('Choose a PDF first');const data=await (t===pn?numbered(files[0]):compressed(files[0]));await showPDF(data);return `Original: ${files[0].size} bytes; output: ${data.length} bytes`;});$('opts').append(b);}if(t===comp)$('strength').oninput=()=>{$('strengthval').value=$('strength').value+'%';};};
go('');
