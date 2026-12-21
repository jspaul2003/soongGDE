function check(ok,label){if(!ok)throw Error('Annotation edit check failed: '+label)}
const click=selector=>{const el=document.querySelector(selector);check(el&&!el.disabled,selector);el.click()};
const input=(id,text)=>{$(id).value=text;$(id).dispatchEvent(new Event('input',{bubbles:true}))};
const docID='b'.repeat(64);
const first=()=>({title:'part 1',circular:false,units:'letters',sequence:'NnNnNN'.repeat(44),metadata:[],warnings:[],
  features:[{name:'Original',kind:'marker',direction:1,hidden:true,
    segments:[{start:15,end:21,kind:'standard',color:'#334455',label:'Source'}],
    fields:[['Location','15..21'],['label','Read me']]}]});
const file=()=>({...sample,id:docID,name:'Two.fa',kind:'FASTA',note:'Private note',members:[
  first(),{...first(),title:'part 2',circular:true,features:[]}]});
const latest=()=>window.sent.filter(m=>m.cmd==='annotationsSave').at(-1);
const ack=(m=latest())=>receive('annotationsSaved',m);
const name='Review <b>x</b> & #1; β=2';
const note='A,\tB\nC;5% & done.';
const openEditor=()=>click('#detail [data-annotate="edit"]');
const save=()=>click('#saveAnnotation');
const undo=()=>click('#annotationActions [data-annotate="undo"]');
const redo=()=>click('#annotationActions [data-annotate="redo"]');
const add=()=>click('#finder [data-annotate="new"]');
const sequence=first().sequence;
openDoc(file());showTab('sequence');
add();
check($('annotationDialog').open,'new dialog');
input('annotationName',name);
input('annotationStart','0');input('annotationEnd','3');save();
check(!$('annotationError').hidden&&$('annotationDialog').open,'reject zero');
input('annotationStart','8');save();
check(!$('annotationError').hidden&&doc.features.length===1,'reject reverse linear');
input('annotationEnd','999');save();
check(!$('annotationError').hidden&&doc.features.length===1,'reject past end');
input('annotationEnd','13');input('annotationRanges','25–26\n31..35');
input('annotationKind','review');
input('annotationDirection','2');
input('annotationComment',note);
click('#annotationColors label:nth-of-type(3) input');save();
check(!$('annotationDialog').open&&selected===1&&doc.features.length===2,'applied');
check(doc.features[1].segments.length===3&&doc.features[1].direction===2,'multipart direction');
check(tint(1)===palette[1]&&$('detail').querySelector('h2').textContent===name&&!$('detail').querySelector('b'),'label escaped');
check(document.querySelector('mark')&&doc.sequence===sequence,'sequence display');
const one=latest();
check(one.id===docID&&!one.text.includes(sequence)&&!one.text.includes(doc.note),'local edits only');
openEditor();input('annotationName','Pending');save();
const two=latest();
ack(one);check(AnnotationEdits.pending(doc),'stale acknowledgment');
receive('annotationsError',{...two,message:'Save failed.'});
check($('annotationStatus').textContent==='Retry save','show save failure');
closeDoc(doc);
check(doc.id===docID&&doc.features[1].name==='Pending','close guard and retain unsaved edits');
click('#annotationStatus');check(latest().request!==two.request&&latest().text===two.text,'retry');
ack();check(!AnnotationEdits.pending(doc),'saved');
undo();check(doc.features[1].name===name,'undo');
redo();check(doc.features[1].name==='Pending','redo');
undo();ack();
showTab('features');choose(0);
openEditor();input('annotationName','Changed');save();
check(doc.features[0].segments[0].label==='Source'&&doc.features[0].fields[0][0]==='Location','keep source metadata');
openEditor();input('annotationEnd','38');save();
check(doc.features[0].fields[0][0]==='Source location','original location distinguished');
check(doc.features[0].hidden&&doc.features[0].segments[0].label==='Source'&&
  doc.features[0].segments[0].color==='#334455','keep source visibility, labels and colors');
openEditor();click('#revertAnnotation');save();
check(JSON.stringify(doc.features[0])===JSON.stringify(first().features[0]),'restore imported feature');
openEditor();click('#deleteAnnotation');save();
check(doc.features.length===1&&doc.features[0].name===name,'delete original');
choose(0);openEditor();input('annotationName','Canceled');click('#cancelAnnotation');
check(doc.features[0].name===name,'cancel');
const gff=exportText('gff3'),snapshot=JSON.parse(exportText('gde'));
const sheet=exportText('tsv').trimEnd().split('\n');
check(sheet.length===4&&sheet.every(row=>row.split('\t').length===10)&&
  sheet[1].endsWith('A, B C;5% & done.')&&!sheet.join('').includes(doc.note),'table notes stay in one column');
check(gff.split('\n').length===6&&!gff.includes(sequence)&&gff.includes('%3B')&&gff.includes('%09'),'GFF encoding');
check(snapshot.features.length===1&&snapshot.features[0].comment===note&&snapshot.sequence===sequence&&
  !snapshot.note&&!snapshot.members&&!snapshot.history,'annotated copy');
const parsed=AnnotationFiles.parse(gff,doc);
check(parsed.items.length===1&&parsed.items[0].name===name&&parsed.items[0].comment===note&&
  parsed.items[0].ranges[2].join('-')==='31-35','GFF round trip');
ack();adjustPage(doc,1);showTab('features');
check(doc.features.length===0,'member isolation');
add();input('annotationName','Over origin');input('annotationStart','255');input('annotationEnd','4');save();
check(doc.features.length===1&&AnnotationFiles.parse(exportText('gff3'),doc).items[0].ranges[0].join('-')==='255-4','circular export');
click('#annotationActions [data-annotate=import]');
for(const bad of ['no header',gff+'##FASTA\n',gff+'other\tapp\tregion\t1\t5\t.\t+\t.\tID=x\n',gff.replace('\t8\t13\t','\t8\t9000\t')]){
  input('gffText',bad);save();
  check(!$('annotationError').hidden&&doc.features.length===1,'reject entire bad import');
}
input('gffText',gff);save();check(doc.features.length===2&&doc.features[1].name===name,'paste');
showTab('file');
click('[data-annotate="record"]');
input('recordName','West <arc>');input('recordDescription','Temporary description');save();
check(currentLabel(doc)==='West <arc>'&&$('pageChoice').selectedOptions[0].textContent.includes('West <arc>'),'edited title');
check(JSON.parse(exportText('gde')).description==='Temporary description','description exported');
showTab('library');input('libraryQuery','Temporary description');
check(filteredDocs().includes(doc),'search record details');
input('libraryQuery','');
const saved=latest();ack();closeDoc(doc);
openDoc({...file(),annotationEdits:saved.text});
check(doc.page===0&&doc.features.length===1&&doc.features[0].name===name&&doc.sequence===sequence,'reopen member one');
showTab('map');check($('drawing').querySelector('[data-feature="0"]'),'map renders local annotations');
adjustPage(doc,1);
check(doc.features[0].name==='Over origin'&&doc.features[1].comment===note,'reopen member two');
check(currentLabel(doc)==='West <arc>'&&AnnotationEdits.info(doc).description==='Temporary description','reopen details');
showTab('file');
input('note','Draft note');
click('#annotationPanel [data-annotate=reset]');save();ack();
check(doc.features.length===0&&currentLabel(doc)==='part 2'&&doc.dirty&&$('note').value==='Draft note','reset member preserves note');
undo();ack();check(doc.features.length===2,'undo reset');
savePersonalNote();receive('saved',{id:doc.id,request:doc.sending});
closeDoc(doc);
for(const damaged of ['{',saved.text.replace(docID,'other'),saved.text.replace('"length":264','"length":432'),
  saved.text.replace('"255"','"invalid"').replace('[255,4]','[-1,4]')]){
  openDoc({...file(),annotationEdits:damaged});
  check(AnnotationEdits.blocked(doc)&&doc.features[0].name==='Original','damaged edits protected');
  add();check(!$('annotationDialog').open,'cannot overwrite damaged edits');
  closeDoc(doc);
}
// A repaired sidecar must unlock an existing tab without replacing its note.
openDoc({...file(),annotationEditsError:true});
showTab('file');input('note','Unsaved note');
openDoc({...file(),annotationEdits:saved.text});
check(!AnnotationEdits.blocked(doc)&&doc.features[0].name===name&&doc.note==='Unsaved note'&&doc.dirty,'recover edits in place');
savePersonalNote();receive('saved',{id:doc.id,request:doc.sending});
const menuItem=(menu,label)=>{
  click('.menuTrigger[data-menu="'+menu+'"]');
  const item=Array.from(document.querySelectorAll('.menuPopup[data-popup="'+menu+'"] button')).find(b=>b.textContent.includes(label));
  check(item&&!item.disabled,label);item.click();
};
const source=doc;
menuItem('edit','Edit Record Details');
input('recordName','Pending title');save();
receive('annotationsError',{...latest(),message:'Save failed.'});
const scratch={...file(),id:'new-tab',name:'Scratch',virtual:true,note:''};
openDoc(scratch);
menuItem('file','Close Other Tabs');
check(docs.includes(scratch)&&docs.includes(source)&&AnnotationEdits.pending(source),'keep active tab when another tab cannot close');
activate(source);click('#annotationStatus');ack();closeDoc(source);
check(doc===scratch,'scratch tab kept');
const start=window.sent.length;
menuItem('edit','Edit Record Details');
input('recordName','Temporary title');save();
check(!AnnotationEdits.pending(doc)&&!window.sent.slice(start).some(m=>m.cmd.startsWith('annotations')),'temporary edits stay in memory');
check(!fileFields().some(([key])=>key==='SHA-256')&&JSON.parse(exportText('json')).sha256===null,'no fabricated file digest');
menuItem('edit','Undo Annotation Change');check(currentLabel(doc)==='part 1','menu undo');
menuItem('edit','Redo Annotation Change');check(currentLabel(doc)==='Temporary title','menu redo');
menuItem('file','Save Annotated Copy');
const copy=JSON.parse(window.sent.filter(m=>m.cmd==='save'&&m.ext==='gde').at(-1).content);
check(copy.source==='session'&&copy.title==='Temporary title'&&!copy.note,'portable draft');
closeDoc(scratch);check(!docs.includes(scratch),'temporary tab can close');
openDoc(sample);
return 'Annotation editor and export checks passed';
