function check(ok,msg){if(!ok)throw Error('Failed '+msg)}
function click(q){const el=document.querySelector(q);check(el,q);el.dispatchEvent(new MouseEvent('click',{bubbles:true}))}
if(files.length){
  const deadline=Date.now()+7000;
  while(doc.id!==files[0].id && Date.now()<deadline)await new Promise(r=>setTimeout(r,40));
  check(doc.id===files[0].id,'native document load and WebKit delivery');
  if(doc.members?.length)check(doc.page===0&&doc.sequence===doc.members[0].sequence&&
    doc.features.length===doc.members[0].features.length,'first member restored');
  async function until(condition,msg){
    const stop=Date.now()+3500;
    while(!condition()&&Date.now()<stop)await new Promise(r=>setTimeout(r,30));
    check(condition(),msg);
  }
  click('[data-tab="file"]');
  const note='\nTemporary note <draft> & details';
  $('note').value=note;$('note').dispatchEvent(new Event('input',{bubbles:true}));
  check(doc.dirty,'unsaved note');
  closeDoc(doc);check(doc.id===files[0].id,'dirty close guard');
  click('#saveNote');await until(()=>!doc.dirty,'note storage');
  click('[data-tab="library"]');click('#allVisible');
  $('groupTitle').value='Temporary collection';$('groupTitle').dispatchEvent(new Event('input',{bubbles:true}));
  click('#storeGroup');await until(()=>savedGroups.length===1,'native save collection');
  check(savedGroups[0].count===1,'collection size');
  closeDoc(doc);check(doc===sample,'closed first document');
  click('[data-tab="library"]');click('[data-load]');
  await until(()=>doc.id===files[0].id,'native reopen collection');
  showTab('file');
  check(doc.note===note&&$('note').value===note,'reopened personal note including first line');
  docs=[];store.clear();doc=null;openDoc(sample);
}
const noteHTML=storedText('<html><body><b style="color:red" onclick="void(0)">Stored</b><br/><a href="https://example.invalid">link</a><script>bad()</script></body></html>');
const isolated=document.createElement('div');isolated.innerHTML=noteHTML;
check(isolated.querySelector('b')?.textContent==='Stored'&&!isolated.querySelector('a,script,[onclick],[style]'),'inert rich notes');
const count=document.querySelectorAll('#list .item').length;
check(count===10,'demo');
click('#drawing [data-feature="2"]');check(selected===2,'map click');
click('[data-goto="sequence"]');check(document.querySelector('mark'),'highlight');
$('findText').value='NNNN';click('#findNext');check(document.querySelector('.match'),'find text');
click('#findNext');check(focusPos===2,'next match');
click('[data-tab="features"]');check(document.querySelector('.activeRow'),'table');
click('[data-tab="file"]');check(document.querySelector('.file dd'),'details');
click('[data-tab="map"]');click('#layout');check(linear,'linear mode');click('#layout');
click('#more');check(zoom===1.25,'zoom');click('#fit');
$('filter').value='marker';$('filter').dispatchEvent(new Event('input',{bubbles:true}));check(visible.length===2,'filter');
$('filter').value='';$('filter').dispatchEvent(new Event('input',{bubbles:true}));
check(!new DOMParser().parseFromString(exportText('svg'),'image/svg+xml').querySelector('parsererror'),'SVG');
check(exportText('tsv').split('\n').length===12,'TSV');check(JSON.parse(exportText('json')).sequenceLength===6000,'JSON');
for(const n of [1,4,10,23,57]){
  for(const asLinear of [true,false]){
    const map=drawMap({...sample,sequence:'N'.repeat(n)},[],null,true,asLinear);
    const labels=Array.from(new DOMParser().parseFromString(map,'image/svg+xml').querySelectorAll('text'))
      .map(t=>t.textContent).filter(t=>/^[0-9.]+$/.test(t));
    check(labels.every(t=>Number.isInteger(+t)&&+t>=1&&+t<=n)&&new Set(labels).size===labels.length,'integer coordinates');
    if(n<=10)check(labels.length===n,'one label per position');
  }
}
const imageData=await rasterMap(exportText('svg'));
check(imageData.startsWith('iVBORw0KGgo'),'PNG generated');
click('#optionsButton');check($('options').open,'settings dialog');
$('letterSize').value='18';$('groupSize').value='5';click('#savePrefs');
check(prefs.letters===18&&prefs.group===5,'display preferences');
click('#optionsButton');click('#resetPrefs');click('#savePrefs');
check(prefs.letters===14&&prefs.group===10,'defaults');
$('typeChoice').value='marker';$('typeChoice').dispatchEvent(new Event('change',{bubbles:true}));
check(visible.length===2,'filter by feature type');
$('typeChoice').value='';$('typeChoice').dispatchEvent(new Event('change',{bubbles:true}));
click('[data-tab="records"]');check(document.querySelectorAll('.recordNode').length===4,'example history');
click('[data-tab="library"]');check($('storeGroup').disabled,'demo cannot be saved');
for(const f of files){
  receive('document',f);
  check(doc.id===f.id,'document switch');
  if(f.members?.length){
    const k=f.members.length-1;
    $('pageChoice').value=k;$('pageChoice').dispatchEvent(new Event('change',{bubbles:true}));
    check(doc.page===k&&doc.sequence===f.members[k].sequence&&selected===null,'record picker');
    showTab('records');check(document.querySelectorAll('.memberLine').length===f.members.length,'record directory');
    click('[data-page="0"]');
    check(tab==='sequence'&&doc.page===0&&doc.sequence===f.members[0].sequence,'record navigation');
  }
  showTab('file');check(document.querySelectorAll('#surface tbody tr').length===f.packets.length,'packet count');
  if(f.rows.length)check(document.querySelectorAll('.stored code').length===f.rows.length,'stored rows');
  showTab('records');
  check(document.querySelectorAll('.recordNode').length===f.history.length,'history rendering');
  check(document.querySelectorAll('.citations article').length===f.references.length,'citations');
  if(f.references.length){
    const ris=referenceExport(f);
    check(ris.split('ER  - \r\n').length===f.references.length+1 && $('exportCitations'),'RIS export');
  }
  check(document.querySelectorAll('.records tbody tr').length===f.sections.length+f.lanes.length+(f.primers?.length||0),'trace, lane and primer directories');
  if(f.primers?.length)check(document.querySelector('#surface').textContent.includes('Primer directory'),'primer directory');
  check(document.querySelectorAll('.records .stored code').length===f.rows.length,'alignment archive');
  check(archiveData(f).history.length===f.history.length,'record index');
  if(f.history.length) {
    $('recordQuery').value='no-such-name-98acb';$('recordQuery').dispatchEvent(new Event('input',{bubbles:true}));
    check(!document.querySelector('.recordNode'),'filter history');
  }
  if(!f.sequence)continue;
  showTab('map');
  check($('drawing'),'map exists');
  if(f.features.some(a=>a.segments.length)){
    const ix=f.features.findIndex(a=>a.segments.length);
    if(!$('list').querySelector('[data-feature="'+ix+'"]'))changeAnnotationPage(Math.floor(visible.indexOf(ix)/annotationsPerPage));
    click('#list [data-feature="'+ix+'"]');
    check(selected!==null,'feature select');
    showTab('sequence');
    check(document.querySelector('mark'),'real sequence highlight');
    jumpTo(f.sequence.length);check(document.querySelector('.spot'),'go to end');
    showTab('features');check(visible.length===f.features.length&&document.querySelectorAll('tbody tr').length===pageAnnotations().length,'real annotations');
  }
  check(!new DOMParser().parseFromString(exportText('svg'),'image/svg+xml').querySelector('parsererror'),'real SVG');
}
if(files.length){
  click('[data-tab="library"]');
  check(filteredDocs().length===new Set(files.map(f=>f.id)).size,'all loaded');
  click('#allVisible');
  $('groupTitle').value='Test';$('groupTitle').dispatchEvent(new Event('input',{bubbles:true}));
  check(!$('storeGroup').disabled&&pendingShelf.size===docs.length,'collection selection');
  $('libraryQuery').value='57aaeb-not-present';$('libraryQuery').dispatchEvent(new Event('input',{bubbles:true}));
  check(!filteredDocs().length,'filter library');
  $('libraryQuery').value='';$('libraryQuery').dispatchEvent(new Event('input',{bubbles:true}));
  click('#noneVisible');check(pendingShelf.size===0,'clear collection selection');
  click('[data-show]');check(tab==='map'||tab==='records','open from library');
}
docs=[];store.clear();doc=null;openDoc(sample);
await new Promise(r=>setTimeout(r,300));
check(!uiErrors.length,uiErrors.join(' • '));
return 'UI checks passed on example + '+files.length+' bundled documents';
