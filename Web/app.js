'use strict';
const glyphs={
  undo:'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3',
  redo:'M15 4l6 6-6 6m6-6H10a6 6 0 0 0-6 6v3',
  edit:'M4 15 16 3l5 5L9 20l-6 1ZM13 6l5 5',
  moon:'M20.7 13.5A9 9 0 0 1 10.5 3.3 9 9 0 1 0 20.7 13.5Z',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1.5V4m0 16v2.5M1.5 12H4m16 0h2.5M4.6 4.6l1.8 1.8m11.2 11.2 1.8 1.8M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8',
  analyze:'M4 3v17h17M8 16v-5m5 5V5m5 11V9',
  compare:'M3 5h7m4 0h7M3 10h4m4 0h10M3 15h7m4 0h7M3 20h18M12 2v5M9 8v4m3 1v4',
  gel:'M3 4h18v16H3ZM7 8h3M7 11h3M7 14h3M7 17h3M14 9h3M14 15h3',
  trace:'M2 18h20M2 14h2l2-6 2 6h3l2-11 3 11h2l2-5 2 5',
  options:'M3 6h4m4 0h10M3 12h11m4 0h3M3 18h3m4 0h11M7 4h4v4H7ZM14 10h4v4h-4ZM6 16h4v4H6Z',
  records:'M4 4v5h5M4 9a9 9 0 1 1 0 6M12 7v5l3 2',
  library:'M3 4h4v16H3ZM10 4h4v16h-4ZM16 5l3-1 3 15-3 1Z',
  lab:'M9 3h6v5l5 10a3 3 0 0 1-3 4H7a3 3 0 0 1-3-4l5-10V3ZM8 3h8M7 14h10',
  open:'M3 18V5h7l2 3h8v2M3 19l2.5-8H22l-2.5 8Z',
  export:'M5 11v9h14v-9M12 15V3M7 8l5-5 5 5',
  down:'M5 9l7 7 7-7',
  map:'M12 2a10 10 0 1 0 10 10M12 2v5m5 5h5M7 12a5 5 0 1 0 5-5M16 3a10 10 0 0 1 5 5',
  sequence:'M3 6h18M3 10h18M3 15h10m4 0h4M3 19h7m4 0h7',
  features:'M3 4h12l5 4-5 4H3ZM21 15H9l-4 3 4 3h12Z',
  file:'M5 3h10l4 4v14H5ZM14 3v5h5M9 12h6M9 16h5',
  demo:'M3 6h6l3 2 3-2h6v13h-6l-3 2-3-2H3ZM12 8v13',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
  sort:'M3 6h12M3 11h8M3 16h5M17 9v11m-4-4 4 4 4-4',
  lock:'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3',
  minus:'M5 12h14',plus:'M5 12h14M12 5v14',x:'M6 6l12 12M6 18 18 6',
  label:'M3 4h9l9 9-8 8-10-10ZM8 8l.01.01',next:'M5 12h14m-5-5 5 5-5 5',
  sidebar:'M3 4h18v16H3ZM9 4v16',
  inspector:'M3 4h18v16H3ZM15 4v16',
  enzymes:'M6 6a2.5 2.5 0 1 0 0 .01M6 18a2.5 2.5 0 1 0 0 .01M8.2 7.4L20 17M8.2 16.6L20 7',
  primers:'M4 9h14l-4-4M20 15H6l4 4',
  plasmid:'M12 3a9 9 0 1 0 9 9a9 9 0 0 0-9-9ZM12 6.5a5.5 5.5 0 1 1-5.5 5.5',
  linearDna:'M3 9h18M3 15h18M7 9v6M12 9v6M17 9v6',
  rna:'M3 12c3-5 6 5 9 0s6 5 9 0',
  protein:'M4 16c2-6 5-6 7 0s5 6 9-6',
  orf:'M3 8h13l4 4-4 4H3Z',
  minimap:'M3 7h18v10H3ZM7 7v10M15 7v10'
};
const icon=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[k]||glyphs.file}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const isLinux=navigator.platform.startsWith('Linux');
const shortcut=key=>(isLinux?'Ctrl+':'⌘')+key;
if(isLinux){
  for(const el of document.querySelectorAll('[title]'))el.title=el.title.replaceAll('⌘','Ctrl+');
  document.querySelector('kbd').textContent=shortcut('F');
}
const native=(cmd,args={})=>window.webkit.messageHandlers.native.postMessage({cmd,...args});
const dot=i=>`<span class="dot" style="background:${tint(i)}"></span>`;
const fields=pairs=>'<dl>'+pairs.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')+'</dl>';
const sample={name:'Atlas 01.dna',id:'sample',kind:'DNA',sequence:'N'.repeat(6000),circular:true,flags:3,size:0,note:'',versions:[],packets:[],warnings:[],metadata:[['Description','Illustrative map with invented intervals. Every letter is N. Open a file to view your own data.']],
  history:[{key:'1',title:'Atlas draft'},{key:'2',title:'Northern regions',parent:0},
    {key:'3',title:'Atlas 01',parent:1},{key:'4',title:'Eastern regions',parent:0}],
  features:[['North arc',120,860,1],['Marker A',965,1240,0],['Region 01',1350,2040,2],['Junction',2180,2390,0],['East arc',2500,2830,1],['Region 02',3050,3690,2],['Marker B',3830,4070,0],['West arc',4160,4810,1],['Index',4900,5100,0],['Region 03',5260,5820,2]].map(([name,start,end,direction])=>({name,direction,kind:name.split(' ')[0]==='Marker'?'marker':'region',segments:[{start,end,kind:'standard',label:'',color:''}],fields:[]}))
};
let typeFilter='',docs=[],doc,tab='map',selected=null,filter='',alpha=false,visible=[],labels=true,linear=false,zoom=1,focusPos=0,toastTimer;
const store=new Map();
function toast(text,error=false){
  clearTimeout(toastTimer);$('toast').textContent=text;$('toast').className=error?'error':'';$('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,error?8500:3000);
}
function openDoc(d){
  if($('annotationDialog').open){
    $('annotationDialog').addEventListener('close',()=>openDoc(d),{once:true});
    return;
  }
  if(d.members?.length&&d.page==null)Object.assign(d,d.members[0],{page:0});
  if(d!==sample&&docs.length===1&&docs[0]===sample)docs=[];
  const already=docs.find(x=>x.id===d.id);
  if(!already){AnnotationEdits.load(d);docs.push(d)}
  else AnnotationEdits.recover(already,d);
  activate(already||d);
}
function activate(d){
  $('toast').hidden=true;
  if(doc){
    const bag={tab,selected,filter,typeFilter,linear,zoom,focusPos,labels,annotationPage};
    SnapGene.saveTabLayers(bag);
    store.set(doc.id,bag);
  }
  doc=d;
  const s=store.get(d.id)||{};
  tab=s.tab||(d.sequence?'map':d.trace?'trace':countExtras(d)?'records':'file');
  selected=s.selected??null;filter=s.filter||'';linear=s.linear||false;zoom=s.zoom||1;labels=s.labels??true;focusPos=s.focusPos||0;
  typeFilter=s.typeFilter||'';
  SnapGene.restoreTabLayers(s);
  refreshTypes();
  renderHeading(d);
  SnapGene.renderTabBar();
  refreshList(s.annotationPage);detail();showTab(tab);
  if(AnnotationEdits.blocked(d))toast(AnnotationEdits.blocked(d),true);
  else if(d.warnings.length)toast(d.warnings[0],true);
}
function renderHeading(d){
  const label=d.members?.length?d.name:AnnotationEdits.info(d)?.title||d.recordTitle||d.name;
  const seqMod=typeof SequenceEdits!=='undefined'&&SequenceEdits.isDirty(d);
  $('heading').innerHTML=`<span class="ellipsis" title="${esc(d.name)}">${esc(label)}</span><span class="badge">${esc(d.kind)}</span>`+pageSelector(d)+(seqMod?'<span class="badge demo">Edited</span>':'')+(d.virtual?'<span class="badge">Session</span>':'')+(d===sample?'<span class="badge demo">Example</span>':'');
}
function refreshTypes(){
  const types=[...new Set(doc.features.map(a=>a.kind))].sort();
  if(!types.includes(typeFilter))typeFilter='';
  $('typeChoice').hidden=types.length<2;
  $('typeChoice').innerHTML='<option value="">All feature types</option>'+types.map(t=>'<option value="'+esc(t)+'">'+esc(t)+'</option>').join('');
  $('typeChoice').value=typeFilter;
  $('filter').value=filter;
}
function closeDoc(d){
  if(AnnotationEdits.pending(d)){activate(d);toast('Save your annotation changes before closing. Use the status button to retry.',true);return}
  if(d.dirty){activate(d);showTab('file');toast('Save your note before closing this document.',true);return}
  pendingShelf.delete(d.id);
  docs=docs.filter(x=>x!==d);
  if(d!==sample&&!d.virtual)native('close',{id:d.id});
  if(!docs.length)docs=[sample];
  activate(d===doc?docs[docs.length-1]:doc);
  if(d!==sample)store.delete(d.id);
}
// Bound the live DOM for large files. Searches, map rendering, sequence
// highlights and exports always use the complete filtered index.
const annotationsPerPage=200;
let annotationPage=0;
function pageAnnotations(){
  const start=annotationPage*annotationsPerPage;
  return visible.slice(start,start+annotationsPerPage);
}
function refreshList(page){
  const needle=filter.trim().toLowerCase();
  visible=doc.features.map((_,i)=>i).filter(i=>{
    const a=doc.features[i];
    if((a.hidden&&!prefs.showHidden)||(typeFilter&&a.kind!==typeFilter))return false;
    return !needle||(a.name+' '+a.kind+' '+coordinates(a)+' '+(a.comment||'')).toLowerCase().includes(needle)||a.fields.some(pair=>pair.join(' ').toLowerCase().includes(needle))
  });
  visible.sort((i,j)=>{
    const a=doc.features[i],b=doc.features[j];
    return alpha?a.name.localeCompare(b.name):((a.segments[0]?.start||0)-(b.segments[0]?.start||0));
  });
  if(selected!==null&&!visible.includes(selected)){selected=null;focusPos=0}
  $('total').textContent=visible.length!==doc.features.length?visible.length+' / '+doc.features.length:fmt(visible.length);
  const pages=Math.ceil(visible.length/annotationsPerPage);
  $('annotationPages').hidden=pages<=1;
  $('annotationPage').innerHTML=Array.from({length:pages},(_,i)=>{
    const start=i*annotationsPerPage;
    return `<option value="${i}">${fmt(start+1)}–${fmt(Math.min(start+annotationsPerPage,visible.length))}</option>`;
  }).join('');
  renderAnnotationPage(page??Math.floor(visible.indexOf(selected)/annotationsPerPage));
}
function renderAnnotationPage(page){
  const last=Math.ceil(visible.length/annotationsPerPage)-1;
  annotationPage=Math.max(0,Math.min(page,last));
  $('annotationPage').value=annotationPage;
  $('previousAnnotations').disabled=annotationPage===0;
  $('nextAnnotations').disabled=annotationPage>=last;
  $('list').scrollTop=0;
  $('list').innerHTML=pageAnnotations().map(i=>{
    const a=doc.features[i],p=a.segments[0];
    return `<button class="item ${i===selected?'active':''}" data-feature="${i}" title="${esc(a.name+' · '+coordinates(a))}">${dot(i)}<span class="copy"><b>${esc(a.name)}</b><small>${esc(a.kind)} ${arrow(a)}</small></span><span class="pos">${p?posLabel(p):'—'}${a.segments.length>1?' +'+(a.segments.length-1):''}</span></button>`;
  }).join('')||`<div class="blank">${filter?'No matching annotations.':'No feature records in this document.'}</div>`;
  $('list').querySelector('.active')?.scrollIntoView({block:'nearest'});
}
function changeAnnotationPage(page){
  renderAnnotationPage(page);
  if(tab==='features')featureTable();
}
$('previousAnnotations').onclick=()=>changeAnnotationPage(annotationPage-1);
$('nextAnnotations').onclick=()=>changeAnnotationPage(annotationPage+1);
$('annotationPage').onchange=e=>changeAnnotationPage(+e.target.value);
function detail(){
  const a=doc.features[selected];
  if(!a){
    $('detail').innerHTML=doc===sample?'<h3>Explore the example</h3><p>Choose a feature on the map, open your own .dna/.gb/.fa files with '+shortcut('O')+', or try the built-in plasmid with real restriction sites and primers.</p><div class="links"><button id="detailOpenPlasmid"><i>'+icon('plasmid')+'</i>Open pSG-GFP.dna</button></div>':
      '<h3>Annotation details</h3><p>Select a feature, enzyme site, or primer to inspect its properties.</p>'+(doc.warnings.length?'<button class="bare notice" data-goto="file">View file notices</button>':'');
    if($('detailOpenPlasmid'))$('detailOpenPlasmid').onclick=()=>SnapGene.openDemoPlasmid();
    SnapGene.updateSelectionBar();
    return;
  }
  const extra=a.segments.map((s,i)=>['Segment '+(i+1),posLabel(s)+(s.label?' · '+s.label:'')+(s.kind!=='standard'?' · '+s.kind:'')+(s.color?' · '+s.color:'')]);
  if(!a.segments.length)extra.unshift(['Map','This location is available as text only.']);
  if(a.hidden)extra.push(['Visibility','Hidden in source']);
  $('detail').innerHTML=`<div class="row">${dot(selected)}<h2>${esc(a.name)}</h2><button class="bare" id="clear" title="Clear selection"><i>${icon('x')}</i></button></div>
    <p>${esc(a.kind)} ${arrow(a)} · ${a.segments.length?fmt(a.segments.filter(s=>s.kind!=='gap').reduce((t,s)=>t+span(s,doc.sequence.length),0))+' '+unit(doc):'Stored location only'}</p>
    <div class="links"><button data-goto="map"><i>${icon('map')}</i>Map</button><button data-goto="sequence"><i>${icon('sequence')}</i>Sequence</button><button data-annotate="edit" title="Edit annotation"><i>${icon('edit')}</i>Edit</button></div>${fields([...(a.comment?[['Note',a.comment]]:[]),...extra,...a.fields])}`;
  $('detail').scrollTop=0;
  SnapGene.updateSelectionBar();
}
function status(){
  AnnotationEdits.status();
  const values=[doc.kind];
  if(!doc.sequence)values.push(fmt(countExtras(doc))+' saved records');
  if(doc.sequence)values.push(doc.circular?'Circular':'Linear view',fmt(doc.sequence.length)+' '+unit(doc),fmt(doc.features.length)+' features');
  if(doc.virtual)values.push('Session only');
  else if(doc!==sample)values.push(fmt(doc.size)+' bytes');
  if(selected!==null)values.push(short(doc.features[selected].name,22));
  $('status').innerHTML=values.map(v=>'<span>'+esc(v)+'</span>').join('');
  SnapGene.updateSelectionBar();
}
function choose(i,trackStart){
  selected=i;focusPos=trackStart||doc.features[i]?.segments.find(s=>s.kind!=='gap')?.start||0;
  SnapGene.layers.selectedEnzyme=null;SnapGene.layers.selectedPrimer=null;
  SnapGene.layers.selStart=SnapGene.layers.selEnd=0;
  if(i!==null&&!pageAnnotations().includes(i)){
    changeAnnotationPage(Math.floor(visible.indexOf(i)/annotationsPerPage));
  }
  $('list').querySelector('.active')?.classList.remove('active');
  const row=$('list').querySelector('[data-feature="'+i+'"]');
  row?.classList.add('active');row?.scrollIntoView({block:'nearest'});
  detail();status();
  if(tab==='map')renderMap();
  if(tab==='sequence'){
    if(trackStart||i===null){
      if(trackStart)$('position').value=trackStart;
      clearSequenceMatch();renderRows();
    }else jumpTo(focusPos||1);
  }
  if(tab==='features'){
    $('surface').querySelector('.activeRow')?.classList.remove('activeRow');
    const line=$('surface').querySelector('[data-feature="'+i+'"]');
    line?.classList.add('activeRow');line?.scrollIntoView({block:'center'});
  }
}
function showTab(key){
  if(!Array.from(document.querySelectorAll('[data-tab]')).some(b=>b.dataset.tab===key))return;
  const needsSequence=k=>['map','sequence','enzymes','features','analyze'].includes(k);
  if(!doc.sequence&&needsSequence(key))return;
  document.querySelector('main').classList.toggle('full',['records','library','trace','gel','compare','analyze','lab','enzymes','primers'].includes(key)||!doc.sequence);
  tab=key;
  for(const b of document.querySelectorAll('[data-tab]')){
    b.classList.toggle('active',b.dataset.tab===key);
    if(b.dataset.tab===key)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
    b.disabled=!doc.sequence&&needsSequence(b.dataset.tab);
  }
  document.querySelector('#viewTabs .active')?.scrollIntoView({block:'nearest',inline:'nearest'});
  const box=$('surface');box.className=tab;box.onscroll=null;box.onclick=null;box.innerHTML='';box.scrollTop=box.scrollLeft=0;
  status();
  SnapGene.renderSideToolbar();
  if(tab==='map'){
    const hasDna=doc.sequence&&doc.kind!=='Protein'&&doc.kind!=='GenPept'&&doc.units!=='aa'&&doc.kind!=='RNA';
    $('tools').innerHTML=`<h2>${linear||!doc.circular?'Linear':'Circular'} map</h2>
      ${hasDna?`<select id="enzymeSetSelect" aria-label="Restriction enzyme set" title="Displayed restriction enzymes">
        <option value="unique">Unique cutters</option>
        <option value="unique6">Unique 6+ cutters</option>
        <option value="common">1–2 cutters</option>
        <option value="all">All built-in enzymes</option>
        <option value="none">No enzymes</option>
      </select>`:''}
      <div class="grow"></div>
      ${doc.circular?`<button id="layout" title="Switch layout">${linear?'Circular':'Linear'} view</button>`:''}
      <button id="labels" class="${labels?'on':''}" title="Toggle labels"><i>${icon('label')}</i><span class="hideCompact">Labels</span></button>
      <div class="group"><button id="less" title="Zoom out"><i>${icon('minus')}</i></button><button id="fit" class="zoom" title="Fit map">${zoom*100}%</button><button id="more" title="Zoom in"><i>${icon('plus')}</i></button></div>`;
    if($('enzymeSetSelect')){
      $('enzymeSetSelect').value=SnapGene.layers.enzymeSet;
      $('enzymeSetSelect').onchange=e=>{SnapGene.layers.enzymeSet=e.target.value;SnapGene.layers.showEnzymes=e.target.value!=='none';SnapGene.renderSideToolbar();renderMap()};
    }
    renderMap();
  }else if(tab==='sequence'){sequenceView()}
  else if(tab==='enzymes'){SnapGene.enzymesView()}
  else if(tab==='features'){featureTable()}
  else if(tab==='primers'){SnapGene.primersView()}
  else if(tab==='file'){fileView()}
  else if(tab==='records'){recordsView()}
  else if(tab==='analyze'){analyzeView()}
  else if(tab==='compare'){compareView()}
  else if(tab==='gel'){gelView()}
  else if(tab==='trace'){traceView()}
  else if(tab==='lab'){labView()}
  else if(tab==='library'){libraryView()}
}
function renderMap(){
  const box=$('surface');
  box.innerHTML=drawMap(doc,visible,selected,labels,linear,SnapGene.mapOptions());
  $('drawing').style.width=$('drawing').style.height=zoom*100+'%';
  $('drawing').style.margin=zoom<1?'auto':'0';
  if($('fit'))$('fit').textContent=zoom*100+'%';
  if($('less'))$('less').disabled=zoom<=.5;
  if($('more'))$('more').disabled=zoom>=5;
}
function setZoom(next){
  const b=$('surface'),x=(b.scrollLeft+b.clientWidth/2)/Math.max(1,b.scrollWidth),y=(b.scrollTop+b.clientHeight/2)/Math.max(1,b.scrollHeight);
  zoom=Math.min(5,Math.max(.5,next));renderMap();
  b.scrollLeft=x*b.scrollWidth-b.clientWidth/2;b.scrollTop=y*b.scrollHeight-b.clientHeight/2;
}
function featureTable(){
  const range=visible.length>annotationsPerPage?$('annotationPage').selectedOptions[0].textContent+' of ':'';
  $('tools').innerHTML='<h2>Features</h2><span class="badge">'+range+fmt(visible.length)+'</span><div class="grow"></div><button data-annotate="new" class="primary">Add annotation</button><button data-save="tsv" title="Export all matching annotations">Export table</button>';
  $('surface').scrollTop=0;
  $('surface').innerHTML='<table><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Range</th><th>Direction</th></tr></thead><tbody>'+pageAnnotations().map(i=>{
    const a=doc.features[i];
    const sz=a.segments.filter(s=>s.kind!=='gap').reduce((t,s)=>t+span(s,doc.sequence.length),0);
    return `<tr data-feature="${i}" class="${selected===i?'activeRow':''}"><td>${dot(i)}${esc(a.name)}</td><td class="type">${esc(a.kind)}</td><td>${sz?fmt(sz)+' '+unit(doc):'—'}</td><td>${esc(coordinates(a))}</td><td>${arrow(a)||'—'}</td></tr>`
  }).join('')+'</tbody></table>'+(!visible.length?'<div class="blank">No matching features.</div>':'');
  $('surface').querySelector('.activeRow')?.scrollIntoView({block:'center'});
}
function fileFields(){
  return [['File',doc.name],['Content',doc.kind],...(AnnotationEdits.temporary(doc)?[]:[['Bytes',fmt(doc.size)],['SHA-256',doc.id]]),
    ...(doc.versions.length?[['Header words',doc.versions.join(' · ')]]:[]),...(doc.flags!=null&&doc!==sample?[['Sequence flags','0x'+doc.flags.toString(16).padStart(2,'0')]]:[]),...doc.metadata];
}
function fileView(){
  $('tools').innerHTML='<h2>Description & File Details</h2><div class="grow"></div><button data-save="json">Export structure</button>';
  $('surface').innerHTML=doc.warnings.map(w=>'<div class="warning">'+esc(w)+'</div>').join('')+
    (doc.sequence?AnnotationEdits.filePanel():'')+
    (doc.rows?.length?'<h2>Saved alignment rows</h2><p class="muted">Displayed as stored. Scroll horizontally to read each row.</p><div class="stored">'+doc.rows.map(r=>`<div><b title="${esc(r.title)}">#${r.group} · ${esc(short(r.title,20))} ${r.same===false?'△':''}</b><code>${esc(r.letters)}</code></div>`).join('')+'</div>':'')+
    (doc!==sample&&!doc.virtual?`<h2>Personal note</h2><textarea id="note" maxlength="65000" rows="3" placeholder="Stored separately on this device"></textarea><div class="row"><span class="muted" id="saved">${doc.dirty?'Unsaved changes':'Saved separately by file content'}</span><div class="grow"></div><button id="saveNote">Save note</button></div>`:doc.virtual?'<p class="muted">Session-only virtual tabs keep no personal note on disk.</p>':'')+
    '<h2>Document metadata</h2>'+fileDetails()+
    (doc.packets.length?`<h2>Packet directory</h2><p class="muted">Offsets start at zero. Sizes exclude the five-byte packet header.</p><br><table><thead><tr><th>Offset</th><th>Type</th><th>Contents</th><th>Bytes</th></tr></thead><tbody>`+
    doc.packets.map(p=>`<tr><td>${fmt(p.offset)}</td><td>${p.code}</td><td>${esc(p.label)}</td><td>${fmt(p.size)}</td></tr>`).join('')+'</tbody></table>':'');
  // HTML parsing strips a leading line break inside a textarea.
  const editor=$('note');
  if(editor)editor.value=doc.note??'';
}
function exportText(ext){
  if(ext==='fa')return SequenceEdits.exportFasta(doc);
  if(ext==='gb')return SequenceEdits.exportGenBank(doc);
  if(ext==='gde'||ext==='gff3')return AnnotationEdits.exportText(ext);
  if(ext==='svg')return '<?xml version="1.0" encoding="UTF-8"?>\n'+drawMap(doc,visible,selected,labels,linear,SnapGene.mapOptions());
  if(ext==='tsv'){
    const clean=s=>String(s).replace(/[\r\n\t]/g,' ').replace(/^(\s*[+=@-])/,"'$1");
    const lines=[['Feature','Type','Direction','Segment','Start','End','Segment kind','Color','Segment name','Annotation note'].join('\t')];
    // A single long note can repeat for every segment of a feature.
    let total=lines[0].length+1;
    for(const i of visible){
      const a=doc.features[i],prefix=[a.name,a.kind,arrow(a)].map(clean).join('\t'),note=clean(a.comment||'');
      for(const [k,s] of (a.segments.length?a.segments:[{}]).entries()){
        const row=[prefix,k+1,s.start??'',s.end??'',clean(s.kind??''),clean(s.color??''),clean(s.label??''),note].join('\t');
        total+=row.length+1;
        if(total>32*1024*1024)throw Error('The table is too large. Filter the annotations before exporting.');
        lines.push(row);
      }
    }
    return lines.join('\n')+'\n';
  }
  if(ext==='txt')return ['soongGDE document report','',...fileFields().map(([k,v])=>k+'\t'+v),'',...doc.warnings,'','Personal note',doc.note,'','Features',...doc.features.map(a=>[a.name,a.kind,coordinates(a),arrow(a)].join('\t'))].join('\n');
  if(ext==='json')return JSON.stringify({name:doc.name,sha256:AnnotationEdits.temporary(doc)?null:doc.id,bytes:doc.size,kind:doc.kind,recordIndex:doc.members?.length?(doc.page||0)+1:null,records:pageList(doc),headerWords:doc.versions,flags:doc.flags,sequenceLength:doc.sequence.length,featureCount:doc.features.length,packets:doc.packets,warnings:doc.warnings},null,2);
}
function exportRecord(ext){
  if(ext==='png'){graphic('save');return}
  try{
    const suffix={txt:'report',svg:'map',tsv:'features',json:'structure',gde:'annotated',gff3:'annotations',fa:'sequence',gb:'sequence'}[ext];
    native('save',{ext,content:exportText(ext),name:pageFile(doc)+' '+suffix});
  }catch(error){toast(error.message,true)}
}
function menu(){
  const m=$('menu');
  m.innerHTML=[...(doc.sequence?[['gb','GenBank sequence'],['fa','FASTA sequence']]:[]),...(AnnotationEdits.canCopy(doc)?[['gde','Annotated copy']]:[]),...(doc.sequence?[['gff3','Annotation tracks'],['svg','Vector map'],['png','Map image'],['tsv','Visible annotations']]:[]),['txt','Report with note'],['json','File structure']].map(([ext,text])=>`<button data-save="${ext}">${text} <small>${ext.toUpperCase()}</small></button>`).join('');
  m.hidden=!m.hidden;
}
function receive(action,data){
  if($('annotationDialog').open){
    if(action==='saveNote')$('saveAnnotation').click();
    if(['saveNote','moveTab','tab','display','print','export','close','find','example'].includes(action))return;
  }
  switch(action){
    case 'annotationsSaved':case 'annotationsError':AnnotationEdits.result(data,action==='annotationsSaved');break;
    case 'saveNote':if(AnnotationEdits.pending(doc))AnnotationEdits.retry();else savePersonalNote();break;
    case 'moveTab':if(docs.length>1)activate(docs[(docs.indexOf(doc)+data+docs.length)%docs.length]);break;
    case 'display':optionsPanel();break;
    case 'settings':applyOptions(data);break;
    case 'print':graphic('print');break;
    case 'document':openDoc(data);break;
    case 'collections':
      savedGroups=data;pendingShelf.clear();
      if(tab==='library'){if($('groupTitle'))$('groupTitle').value='';renderLibrary()}
      SnapGene.renderProjectSidebar();
      break;
    case 'tab':showTab(data);break;
    case 'example':openDoc(sample);break;
    case 'export':menu();break;
    case 'close':closeDoc(doc);break;
    case 'loading':$('hint').textContent='Opening '+data+'…';break;
    case 'loaded':$('hint').textContent='Drop files here to open';break;
    case 'success':toast(data);break;
    case 'error':toast(data,true);break;
    case 'saved':{
      const savedDoc=docs.find(f=>f.id===data.id);
      if(!savedDoc||savedDoc.sending!==data.request)break;
      savedDoc.dirty=false;
      savedDoc.sending=null;
      SnapGene.renderTabBar();
      if(savedDoc===doc&&$('saved'))$('saved').textContent='Saved on this device';
      break;
    }
    case 'find':{
      if(tab==='analyze')showTab('features');
      if(tab==='compare'&&$('compareSearch')){$('compareSearch').focus();$('compareSearch').select();break}
      if(tab==='enzymes'&&$('enzSearch')){$('enzSearch').focus();$('enzSearch').select();break}
      if(tab==='primers'&&$('primerSearch')){$('primerSearch').focus();$('primerSearch').select();break}
      if(['gel','trace','compare','lab'].includes(tab))showTab('records');
      if(!doc.sequence&&tab==='file')showTab('records');
      if(['map','sequence','features'].includes(tab))SnapGene.setInspectorOpen(true);
      const field=$('libraryQuery')||$('recordQuery')||$('filter');field.focus();field.select();break;
    }
  }
}
$('filter').oninput=()=>{
  filter=$('filter').value;refreshList();detail();status();
  if(tab==='map')renderMap();else if(tab==='features')featureTable();else if(tab==='sequence')sequenceView();
};
document.addEventListener('input',e=>{
  if(e.target.id!=='note')return;
  // A save in flight may have cleared the native guard for the previous edit.
  if(!doc.dirty||doc.sending)native('dirty',{id:doc.id});
  doc.sending=null;
  doc.note=e.target.value;
  doc.dirty=true;
  SnapGene.renderTabBar();
  $('saved').textContent='Unsaved changes';
});
document.addEventListener('keydown',e=>{
  if($('options').open||$('newSeqDialog').open||$('annotationDialog').open||$('seqEditDialog')?.open||e.defaultPrevented)return;
  if(e.key==='Escape'){
    if(!$('menu').hidden)$('menu').hidden=true;
    else if(e.target.id!=='filter'&&e.target.id!=='note'){choose(null);SnapGene.clearRangeSelection()}
  }
  if(e.key==='Enter'&&e.target.id==='findText')nextMatch();
  if(e.key==='Enter'&&e.target.id==='position')jumpTo(Number(e.target.value.replaceAll(',','')));
  if(e.key==='Enter'&&e.target.id==='filter'&&visible.length)choose(visible[0]);
});
document.addEventListener('click',e=>{
  const el=e.target.closest('button,[data-feature],[data-doc]');
  if(el?.id!=='export')$('menu').hidden=true;
  if(!el||handleRecordsClick(el))return;
  if(el.dataset.annotate){annotationAction(el.dataset.annotate);return}
  const {feature,tab:key,goto,save,close,doc:idx}=el.dataset;
  if(feature!=null){
    if(e.shiftKey&&focusPos&&el.closest('#sequenceText .letters'))return;
    if(tab==='sequence'&&!window.getSelection().isCollapsed){
      if(el.closest('.letters'))return;
      window.getSelection().removeAllRanges();
    }
    const clickPos=el.matches('.seqTrack,[data-track-choice]')?+el.dataset.start:(el.closest('#sequenceText .letters')&&focusPos?focusPos:null);
    choose(+feature,clickPos);return;
  }
  if(key||goto){showTab(key||goto);return}
  if(el.dataset.page!=null){adjustPage(doc,+el.dataset.page);showTab('sequence');return}
  if(save){exportRecord(save);return}
  if(close!=null){closeDoc(docs[+close]);return}
  if(idx!=null){activate(docs[+idx]);return}
  switch(el.id){
    case 'open':native('open');break;
    case 'export':menu();break;
    case 'example':openDoc(sample);break;
    case 'clear':choose(null);break;
    case 'sort':alpha=!alpha;el.title=alpha?'Sort by position':'Sort by name';refreshList();if(tab==='features')featureTable();break;
    case 'layout':linear=!linear;showTab('map');break;
    case 'labels':labels=!labels;el.classList.toggle('on',labels);SnapGene.renderSideToolbar();renderMap();break;
    case 'more':setZoom(zoom+.25);break;
    case 'less':setZoom(zoom-.25);break;
    case 'fit':setZoom(1);break;
    case 'findNext':nextMatch();break;
    case 'go':jumpTo(Number($('position').value.replaceAll(',','')));break;
    case 'saveNote':savePersonalNote();break;
  }
});
let resizeTimer;
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{
  document.querySelector('#viewTabs .active')?.scrollIntoView({block:'nearest',inline:'nearest'});
  if(tab==='sequence')resizeSequence();
},100)});
SnapGene.bindEvents();
SequenceEdits.bindEvents();
openDoc(sample);native('ready');
