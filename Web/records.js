'use strict';
let savedGroups=[],libraryQuery='',libraryKind='All',librarySort='name',recordQuery='';
const pendingShelf=new Set();
const rowsOf=(d,k)=>d[k]||[];
const extraKeys=['history','references','lanes','rows','sections','primers'];
const countExtras=d=>extraKeys.reduce((n,k)=>n+rowsOf(d,k).length,0);
const directoryText=p=>p.archivedText??p.sequence??'';
function matchingRecords(d,query){
  const q=query.trim().toLowerCase();
  const match=value=>String(value??'').toLowerCase().includes(q);
  // Keep source indices for navigation. Export uses the matching rows' new indices.
  const history=rowsOf(d,'history'),indices=new Map();
  history.forEach((node,i)=>{
    const key=String(node.key??'');
    if(!q||match((node.title||'Untitled record')+' '+key)||(key&&match('#'+key)))indices.set(i,indices.size);
  });
  const filter=(key,test)=>q?rowsOf(d,key).filter(test):rowsOf(d,key);
  return {
    filtered:!!q,history,indices,
    members:pageList(d).filter(p=>match(p.title)),
    lanes:filter('lanes',v=>match([v.number,v.role,v.label,v.source].join(' '))),
    rows:filter('rows',r=>match(r.title)),
    sections:filter('sections',s=>match(s[0])),
    references:filter('references',r=>match(Object.values(r).join(' '))),
    primers:filter('primers',p=>match([p.name,directoryText(p),p.link,
      p.segments.map(s=>s.start+'-'+s.end).join(' '),p.fields.map(f=>f.join(': ')).join('; ')].join(' ')))
  };
}
function archiveData(d,query=''){
  const data=matchingRecords(d,query);
  const history=data.filtered?Array.from(data.indices.keys(),i=>{
    const {parent,...node}=data.history[i];
    if(parent<i&&data.indices.has(parent))node.parent=data.indices.get(parent);
    return node;
  }):data.history;
  return {name:d.name,sha256:d===sample?null:d.id,members:data.members,history,references:data.references,
    lanes:data.lanes,alignmentRows:data.rows.map(r=>({group:r.group,key:r.key,title:r.title,storedWidth:r.letters.length})),
    sections:data.sections,primers:data.primers.map(p=>({name:p.name,sequence:directoryText(p),link:p.link,
      fields:p.fields,bindings:p.segments.map(s=>[s.start,s.end])})),warnings:d.warnings};
}
function plainTable(names,rows){
  return '<div class="reportBox"><table><thead><tr>'+names.map(k=>'<th>'+esc(k)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function recordHeading(heading,n,explain){
  return '<div class="row"><h2>'+esc(heading)+'</h2><span class="badge">'+fmt(n)+'</span></div><p class="muted">'+esc(explain)+'</p>';
}
function recordsView(){
  $('tools').innerHTML='<h2>Saved records</h2><div class="grow"></div><input id="recordQuery" type="search" aria-label="Find a saved label" placeholder="Find a label or title"><button id="recordExport">Export index</button>';
  if(doc.references?.length)$('tools').insertAdjacentHTML('beforeend','<button id="exportCitations">Citations · RIS</button>');
  recordQuery='';renderRecords();
}
function renderRecords(){
  const d=doc,data=matchingRecords(d,recordQuery);
  let body=pageIndexHtml(data.members);
  const lineage=historyPanel(data.history,data.indices);
  if(lineage)body+=lineage.html;
  const lanes=data.lanes;
  if(lanes.length)body+=recordHeading('Lane directory',lanes.length,'Use the saved labels to plot band sizes you supply.')+
    '<button data-goto="gel">View gel lanes</button>'+
    plainTable(['Stored lane ID','Role','Saved document label','Embedded ID'],lanes.map(x=>[x.number,x.role,x.label||'—',x.source||'—']));
  const rows=data.rows;
  if(rows.length)body+=recordHeading('Saved alignment rows',rows.length,'Rows are displayed as stored. A triangle marks a stored difference from the corresponding source.')+
    '<button data-goto="compare">Compare rows</button><div class="stored">'+rows.map(r=>`<div><b title="${esc(r.title)}">#${r.group} · ${esc(short(r.title,20))} ${r.same===false?'△':''}</b><code>${esc(r.letters)}</code></div>`).join('')+'</div>';
  const secs=data.sections;
  if(secs.length)body+=recordHeading('Trace file directory',secs.length,'Stored section offsets and lengths in bytes.')+
    (d.trace?'<button data-goto="trace">View chromatogram</button>':'')+
    plainTable(['Section','Start byte','Length'],secs.map(r=>[r[0],fmt(r[1]),fmt(r[2])]));
  const refs=data.references;
  if(refs.length)body+=recordHeading('References',refs.length,'Citations from this document. Identifiers are displayed as stored.')+
    '<div class="citations">'+refs.map(r=>{
      const pub=[r.journalName,r.volume,r.issue,r.pages,r.date].filter(Boolean).join(' · ');
      const ids=[r.doi?'DOI '+r.doi:'',r.pubMedID?'PMID '+r.pubMedID:''].filter(Boolean).join('   ');
      return `<article><h3>${esc(r.title||'Untitled reference')}</h3><p>${esc(r.authors||'')}</p><p class="muted">${esc(pub)}</p><small>${esc(ids)}</small></article>`
    }).join('')+'</div>';
  const primers=data.primers;
  if(primers.length)body+=recordHeading('Primer directory',primers.length,'The index includes saved text, links and fields for the rows shown. Binding ranges are one-based inclusive.')+
    plainTable(['Primer','Sequence','Binding','Link','Saved fields'],primers.map(p=>[
      p.name,directoryText(p),p.segments.map(s=>s.start+'–'+s.end+(s.kind!=='primer_bind'?' · '+s.kind:'')).join('; ')||'—',
      p.link||'—',p.fields.map(f=>f.join(': ')).join('; ')||'—']));
  $('recordExport').textContent=data.filtered?'Export matches':'Export index';
  $('recordExport').disabled=data.filtered&&!body;
  if($('exportCitations')){
    $('exportCitations').disabled=!refs.length;
    $('exportCitations').title=data.filtered?'Export matching citations':'Export all stored citations';
  }
  if(!body&&data.filtered)body='<div class="blank">No matching records.</div>';
  if(!body){
    const dates=d.metadata.filter(([k])=>['Created','CreatedBy','LastModified','AccessionNumber','UUID'].includes(k));
    body='<h2>Document record</h2><p class="muted">This file has no supported saved history, references, primers, lanes, alignment rows or trace sections.</p>'+fields([['Name',d.name],['Type',d.kind],...dates])+'<button data-goto="file">View full file details</button>';
  }
  $('surface').innerHTML=d.warnings.map(w=>'<div class="warning">'+esc(w)+'</div>').join('')+body;
  lineage?.mount();
}
function libraryView(){
  const types=[...new Set(docs.map(d=>d.kind))].sort();
  if(!types.includes(libraryKind))libraryKind='All';
  $('tools').innerHTML=`<h2>Library</h2><input id="libraryQuery" type="search" aria-label="Search open files" placeholder="Files, notes, annotations, titles"><select aria-label="Filter file types" id="libraryKind"><option value="All">All types</option>${types.map(x=>'<option>'+esc(x)+'</option>').join('')}</select><select id="librarySort" aria-label="Sort documents"><option value="name">Name</option><option value="kind">Type</option><option value="size">Size</option></select><button id="libraryExport">Export list</button>`;
  $('libraryQuery').value=libraryQuery;$('libraryKind').value=libraryKind;$('librarySort').value=librarySort;
  renderLibrary();
}
function filteredDocs(){
  const q=libraryQuery.trim().toLowerCase();
  const match=x=>String(x??'').toLowerCase().includes(q);
  const matchesMember=(d,v,i)=>match(v.title)||match(currentLabel(d,i))||
      match(AnnotationEdits.info(d,i)?.description??v.recordDescription)||
      rowsOf(v,'features').some(a=>match(a.name)||match(a.kind)||match(a.comment))||
    rowsOf(v,'metadata').some(pair=>match(pair[1]));
  return docs.filter(d=>!d.virtual&&(libraryKind==='All'||d.kind===libraryKind)&&(!q||match(d.name)||match(d.note)||
    (d.members?.length?d.members.some((v,i)=>matchesMember(d,v,i)):matchesMember(d,d,0))||
    rowsOf(d,'references').some(x=>match(x.title)||match(x.authors))||rowsOf(d,'history').some(x=>match(x.title))||rowsOf(d,'lanes').some(x=>match(x.label))||
    rowsOf(d,'primers').some(p=>match(p.name)||match(directoryText(p)))))
    .sort((a,b)=>librarySort==='size'?b.size-a.size:a[librarySort].localeCompare(b[librarySort]));
}
function renderLibrary(){
  const title=$('groupTitle')?.value||'';
  const files=filteredDocs();
  $('surface').innerHTML='<div class="row"><h2>Open documents</h2><span class="badge">'+files.length+'</span><div class="grow"></div><button id="allVisible" class="bare">Select visible</button><button id="noneVisible" class="bare">Clear</button></div>'+
    '<div class="reportBox"><table><thead><tr><th></th><th>Name</th><th>Type</th><th>Features</th><th>Saved records</th><th>Bytes</th></tr></thead><tbody>'+
    files.map(d=>`<tr><td><input type="checkbox" aria-label="Select ${esc(d.name)}" data-shelf-id="${esc(d.id)}" ${d===sample?'disabled':''} ${pendingShelf.has(d.id)?'checked':''}></td><td><button class="docName" data-show="${docs.indexOf(d)}">${esc(d.name)}</button>${d.dirty?' <small>Unsaved note</small>':''}</td><td>${esc(d.kind)}</td><td>${d.sequence?fmt(d.features.length):'—'}</td><td>${fmt(countExtras(d))}</td><td>${d===sample?'Example':fmt(d.size)}</td></tr>`).join('')+
    '</tbody></table>'+(files.length?'':'<div class="blank">No matching files.</div>')+'</div>'+
    '<section class="newGroup"><h3>Save a collection</h3><p class="muted">Select files above. soongGDE saves their locations and checksums on this device. Moved or changed files are skipped when reopening.</p><div class="row"><input type="text" id="groupTitle" maxlength="90" aria-label="Collection name" placeholder="Collection name"><button class="primary" id="storeGroup">Save</button></div></section>'+
    '<h2>My collections</h2><div id="savedGroups">'+(savedGroups.map((g,i)=>`<div class="groupRow"><strong>${esc(g.name)}</strong><span class="badge">${g.count} files</span><div class="grow"></div><button data-load="${i}">Open</button><button data-forget="${i}" class="bare">Remove</button></div>`).join('')||'<p class="muted">Saved collections will appear here.</p>')+'</div>';
  $('groupTitle').value=title;updateSaveButton();
}
function updateSaveButton(){
  const b=$('storeGroup');if(!b)return;
  b.textContent='Save collection ('+pendingShelf.size+')';
  b.disabled=!pendingShelf.size||!$('groupTitle').value.trim();
}
function handleRecordsClick(el){
  const {load,forget,show}=el.dataset;
  if(show!=null){const f=docs[+show];activate(f);showTab(f.sequence?'map':'records');return true}
  if(load!=null){native('collectionLoad',{id:savedGroups[+load].id});return true}
  if(forget!=null){native('collectionRemove',{id:savedGroups[+forget].id});return true}
  switch(el.id){
    case 'allVisible':for(const d of filteredDocs())if(d!==sample)pendingShelf.add(d.id);renderLibrary();return true;
    case 'noneVisible':pendingShelf.clear();renderLibrary();return true;
    case 'storeGroup':native('collectionSave',{title:$('groupTitle').value,ids:[...pendingShelf]});return true;
    case 'recordExport':
      if(!el.disabled)native('save',{name:baseName(doc)+' records',ext:'json',content:JSON.stringify(archiveData(doc,recordQuery),null,2)});
      return true;
    case 'exportCitations':{
      const references=matchingRecords(doc,recordQuery).references;
      if(references.length)native('save',{name:baseName(doc)+' references',ext:'ris',content:referenceExport({references})});
      return true;
    }
    case 'libraryExport':{
      const list=filteredDocs().map(f=>({name:f.name,kind:f.kind,bytes:f.size,sha256:f===sample?null:f.id,features:f.features.length,records:countExtras(f)}));
      native('save',{name:'soongGDE document list',ext:'json',content:JSON.stringify(list,null,2)});return true;
    }
  }
  return false;
}
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='recordQuery'){recordQuery=el.value;renderRecords()}
  if(el.id==='libraryQuery'){libraryQuery=el.value;renderLibrary()}
  if(el.id==='groupTitle')updateSaveButton();
});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.id==='libraryKind'){libraryKind=el.value;renderLibrary()}
  if(el.id==='librarySort'){librarySort=el.value;renderLibrary()}
  if(el.dataset.shelfId){if(el.checked)pendingShelf.add(el.dataset.shelfId);else pendingShelf.delete(el.dataset.shelfId);updateSaveButton()}
});
