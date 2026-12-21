'use strict';

// Local edits are keyed by the source digest, member number and original
// feature index. A filtered row number must never be used as a storage key.
const AnnotationEdits=(()=>{
  const states=new WeakMap();
  const limit=4*1024*1024;
  let request=0;
  const isIndex=n=>Number.isSafeInteger(n)&&n>=0;
  const members=d=>d.members?.length?d.members:[d];
  const state=()=>states.get(doc);
  const current=()=>state().pages[doc.page||0];
  const blocked=d=>states.get(d)?.blocked||'';
  const pending=d=>!!states.get(d)?.pending;
  const temporary=d=>d===sample||!!d.virtual||(typeof SequenceEdits!=='undefined'&&SequenceEdits.isDirty(d));
  const canCopy=d=>!!d?.sequence&&!d.lab;
  const hasHistory=action=>!!state()?.pages[doc.page||0]?.[action].length;
  function recover(d,fresh){
    // A clean reopen can unlock damaged edits. Keep the tab's own note and selected record.
    if(!blocked(d)||fresh.annotationEditsError)return;
    d.annotationEditsError=false;
    d.annotationEdits=fresh.annotationEdits;
    states.delete(d);
    load(d);
  }
  const empty=()=>({edits:new Map(),structure:null,info:null});
  const present=v=>v.edits.size||v.structure!==null||v.info!==null;
  const bytes=s=>new TextEncoder().encode(s).length;
  const text=(s,max)=>typeof s==='string'&&s.length<=max&&!s.includes('\0');
  function info(d,index=d.page||0){
    return states.get(d)?.pages[index]?.value.info;
  }
  function validateInfo(value){
    if(!text(value?.title,512)||!value.title.trim()||!text(value?.description,4096))
      throw Error('Enter a record title up to 512 characters and a description up to 4,096 characters.');
  }
  function describe(value){
    validateInfo(value);
    change({...current().value,info:value},null);
  }
  function validate(edit,record,original){
    if(!edit||!text(edit.name,512)||!edit.name.trim()||!text(edit.kind,96)||!edit.kind.trim())
      throw Error('Enter a name and a type for the annotation.');
    if(!text(edit.comment,4096)||!text(edit.color,7)||edit.color&&!/^#[a-f0-9]{6}$/i.test(edit.color)||
       ![0,1,2,3].includes(edit.direction))throw Error('Check the annotation note, color and direction.');
    if(edit.ranges===null&&original)return;
    if(!Array.isArray(edit.ranges)||!edit.ranges.length||edit.ranges.length>64)
      throw Error('Enter between 1 and 64 ranges.');
    const max=record.sequence.length;
    for(const pair of edit.ranges){
      if(!Array.isArray(pair)||pair.length!==2||!pair.every(n=>isIndex(n)&&n>=1&&n<=max))
        throw Error('Use whole positions from 1 to '+fmt(max)+'.');
      if(pair[0]>pair[1]&&!record.circular)throw Error('Start must be at or before end on a linear record.');
    }
  }

  function materialize(original,edit){
    const {name,kind,direction,comment,color,ranges}=edit;
    const parts=ranges?ranges.map(([start,end],i)=>{
      const stored=original?.segments[i];
      return {start,end,kind:'standard',label:stored?.label||'',color:stored?.custom?'':stored?.color||''};
    }):original.segments;
    const segments=color?parts.map(s=>({...s,color,custom:true})):
      parts.map(s=>s.custom?{...s,color:'',custom:false}:s);
    const fields=original?.fields||[];
    return {name,kind,direction,comment,segments,hidden:!!original?.hidden,
      fields:ranges?fields.map(pair=>pair[0]==='Location'?['Source location',pair[1]]:pair):fields};
  }
  function apply(d,index){
    const page=states.get(d).pages[index],{base,value}=page,record=members(d)[index];
    const keys=[],features=[];
    const add=(key,a)=>{keys.push(key);features.push(a)};
    base.forEach((a,key)=>{
      if(!value.edits.has(key))add(key,a);
      else if(value.edits.get(key))add(key,materialize(a,value.edits.get(key)));
    });
    for(const [key,a] of value.edits)if(key>=base.length)add(key,materialize(null,a));
    page.keys=keys;
    record.features=features;
    if((d.page||0)===index)d.features=features;
  }
  function load(d){
    if(states.has(d)||!d.sequence)return;
    const pages=members(d).map(r=>({base:r.features,value:empty(),undo:[],redo:[],keys:null}));
    const s={pages,blocked:'',pending:0,failed:'',draft:false};
    states.set(d,s);
    if(!d.annotationEditsError&&d.annotationEdits==null)return;
    try{
      if(d.annotationEditsError)throw Error();
      const saved=JSON.parse(d.annotationEdits);
      if(saved.version!==1||saved.source!==d.id||!Array.isArray(saved.pages))throw Error();
      const seen=new Set();
      for(const {index,length,edits,structure,info} of saved.pages){
        const record=members(d)[index],page=pages[index];
        if(!isIndex(index)||!page||seen.has(index)||length!==record.sequence.length||!Array.isArray(edits))throw Error();
        seen.add(index);
        if(info!=null){
          validateInfo(info);
          page.value.info=info;
        }
        if(structure!==null){
          if(typeof structure!=='string')throw Error();
          if(structure)parseStructure(structure,length);
          page.value.structure=structure;
        }
        for(const item of edits){
          if(!Array.isArray(item)||item.length!==2)throw Error();
          const [key,edit]=item,original=page.base[key];
          if(!isIndex(key)||key>=Number.MAX_SAFE_INTEGER||page.value.edits.has(key))throw Error();
          if(edit!==null||!original)validate(edit,record,original);
          page.value.edits.set(key,edit);
        }
        checkSize(page);
      }
      // Commit the layer only after checking every member.
      for(const index of seen)apply(d,index);
    }catch{
      for(const page of pages)page.value=empty();
      s.blocked='Saved annotations could not be read. Edits are locked to protect that file. Export an annotated copy to work separately.';
    }
  }
  function checkSize(page){
    let count=page.base.length;
    for(const [key,value] of page.value.edits){
      if(key>=page.base.length)count++;
      else if(value===null)count--;
    }
    if(count>40000)throw Error('One record can contain up to 40,000 annotations.');
  }
  function serialize(){
    const pages=[];
    state().pages.forEach(({value},index)=>{
      if(present(value))pages.push({index,length:members(doc)[index].sequence.length,edits:[...value.edits],structure:value.structure,info:value.info});
    });
    const text=JSON.stringify({version:1,source:doc.id,pages});
    if(bytes(text)>limit)throw Error('This change would exceed the 4 MiB local edit limit. Export an annotated copy and continue there.');
    return text;
  }
  function guard(d){
    if(!temporary(d))native('annotationsDirty',{id:d.id,dirty:pending(d)||states.get(d).draft});
  }
  function draft(value){
    const s=state();
    if(s.draft===value)return;
    s.draft=value;
    guard(doc);
  }
  function send(text){
    const s=state();
    s.failed='';
    if(!temporary(doc)){
      s.pending=++request;
      native('annotationsSave',{id:doc.id,request:s.pending,text});
    }
    syncStatus();
  }
  function retry(){
    if(state()?.failed)send(serialize());
  }
  function result(data,ok){
    const d=docs.find(v=>v.id===data.id),s=states.get(d);
    if(!s||!s.pending||s.pending!==data.request)return;
    if(ok){
      s.pending=0;s.failed='';
      guard(d);
    }else{
      s.failed=data.message||'Could not save annotations.';
      toast(s.failed+' Your edits are still open. Choose Retry to save.',true);
    }
    if(d===doc)syncStatus();
  }
  function syncStatus(){
    const s=state(),el=$('annotationStatus');
    el.hidden=!s;
    if(!s)return;
    const page=current();
    for(const action of ['undo','redo']){
      const btn=$('annotationActions').querySelector('[data-annotate="'+action+'"]');
      btn.disabled=!page[action].length;
    }
    const changed=s.pages.some(p=>present(p.value));
    el.textContent=s.blocked?'Edits locked':s.failed?'Retry save':s.pending?'Saving…':
      temporary(doc)?'Session only':changed?'Edits saved':'';
    el.hidden=!el.textContent;
    el.title=s.blocked||s.failed||(temporary(doc)?
      (canCopy(doc)?'Export an annotated copy to keep your edits':'Edits are temporary in this tab'):'Annotations saved on this device');
    el.classList.toggle('notice',!!(s.blocked||s.failed));
    el.onclick=s.failed?retry:()=>toast(el.title,!!s.blocked);
  }
  function refresh(key){
    const page=current();
    apply(doc,doc.page||0);
    SnapGene.layers.selStart=SnapGene.layers.selEnd=0;
    selected=page.keys.indexOf(key);
    if(selected<0)selected=null;
    if(selected!==null){
      filter=typeFilter='';
      focusPos=doc.features[selected].segments.find(s=>s.kind!=='gap')?.start||0;
    }
    refreshTypes();refreshList();detail();
    if(tab==='file')$('annotationPanel')?.replaceWith(panelElement());
    else if(tab!=='analyze')showTab(tab);
    window.getSelection()?.removeAllRanges();
    status();
  }
  function change(next,key,action='edit'){
    const page=current(),old=page.value;
    if(blocked(doc))throw Error(blocked(doc));
    page.value=next;
    let text;
    try{checkSize(page);text=serialize()}
    catch(error){page.value=old;throw error}
    if(action==='edit')page.redo=[];
    else page[action].pop();
    const stack=action==='undo'?page.redo:page.undo;
    stack.push({value:old,key});
    if(stack.length>30)stack.shift();
    send(text);
    if(old.info!==next.info){
      renderHeading(doc);
      if(tab==='map')renderMap();
    }
    if(old.edits!==next.edits)refresh(key);
    else if(tab==='file')$('annotationPanel')?.replaceWith(panelElement());
  }
  function history(action){
    const entry=current()[action].at(-1);
    if(!entry)return;
    change(entry.value,entry.key,action);
    if(tab==='analyze')analyzeView();
  }
  function keyAt(index){
    const {keys}=current();
    return keys?keys[index]:index;
  }
  function originalAt(index){return current().base[keyAt(index)]}
  function edited(index){return current().value.edits.has(keyAt(index))}
  function edit(index,data){
    const {base,value}=current(),edits=new Map(value.edits);
    const key=keyAt(index),original=base[key];
    if(data===undefined||(!original&&data===null))edits.delete(key);
    else{
      if(data!==null)validate(data,doc,original);
      edits.set(key,data);
    }
    change({...value,edits},key);
  }
  function add(items){
    const {base,value}=current(),edits=new Map(value.edits);
    let first=base.length;
    for(const id of edits.keys())first=Math.max(first,id+1);
    if(!Number.isSafeInteger(first+items.length))throw Error('Export an annotated copy to add more annotations.');
    items.forEach((item,i)=>{validate(item,doc,null);edits.set(first+i,item)});
    change({...value,edits},first);
  }
  function structure(){return current().value.structure??doc.structure??''}
  function saveStructure(value){
    try{
      if(value)parseStructure(value,doc.sequence.length);
      if(value!==structure())change({...current().value,structure:value===(doc.structure||'')?null:value},null);
      return true;
    }catch(error){toast(error.message,true);return false}
  }
  function filePanel(){
    const {value,undo,redo}=current();
    const description=value.info?.description??doc.recordDescription;
    const storage=blocked(doc)||(temporary(doc)?'Edits to this tab last for this session.':'Your edits are saved separately on this device.');
    return `<div id="annotationPanel">
      <div class="row"><h2>${esc(short(currentLabel(doc),120))}</h2>
        <button data-annotate="record" class="bare"><i>${icon('edit')}</i>Edit record details</button></div>
      ${description?'<p class="recordDescription">'+esc(description)+'</p>':''}
      <h2>Annotations</h2>
      <p class="muted">${esc(storage)}
      ${canCopy(doc)?'An annotated copy includes this record, its annotations and any supplied structure. Personal notes and file history stay separate.':''}</p>
      <div class="row">${canCopy(doc)?'<button data-save="gde">Save annotated copy</button>':''}
        <button data-annotate="import">Import GFF3</button>
        <button data-annotate="undo" ${undo.length?'':'disabled'}>Undo</button>
        <button data-annotate="redo" ${redo.length?'':'disabled'}>Redo</button>
        <button data-annotate="reset" ${present(value)?'':'disabled'}>Restore original</button>
      </div></div>`;
  }
  function panelElement(){
    const fragment=document.createElement('template');
    fragment.innerHTML=filePanel();
    return fragment.content.firstElementChild;
  }
  function exportText(ext){
    if(ext==='gff3')return AnnotationFiles.gff3(doc);
    if(!canCopy(doc))throw Error('This tab is available only in the current session.');
    if(doc.sequence.length>8388608)throw Error('An annotated copy can contain up to 8,388,608 letters.');
    const parts=doc.features.reduce((count,a)=>count+a.fields.length+a.segments.length,0);
    if(parts>300000)throw Error('An annotated copy can contain up to 300,000 qualifiers and segments combined.');
    const text=JSON.stringify({
      format:'soongGDE annotations',version:1,source:doc.virtual?'session':doc.id,title:currentLabel(doc),units:unit(doc),
      description:info(doc)?.description??doc.recordDescription??'',alphabet:SequenceStats.type(doc),
      sequence:doc.sequence,circular:doc.circular,structure:structure(),
      features:doc.features.map(a=>({...a,hidden:!!a.hidden}))
    });
    if(bytes(text)>32*1024*1024)throw Error('This annotated copy exceeds 32 MiB. Export annotation tracks separately.');
    return text;
  }
  function rebaseSequence(d,index){
    const s=states.get(d);
    if(!s||!s.pages[index])return;
    const record=members(d)[index]||d;
    const page=s.pages[index];
    page.base=record.features.slice();
    page.value={edits:new Map(),structure:page.value.structure,info:page.value.info};
    page.keys=page.base.map((_,i)=>i);
    page.undo=[];page.redo=[];
  }
  return {load,recover,rebaseSequence,temporary,canCopy,hasHistory,status:syncStatus,pending,blocked,draft,result,retry,add,edit,edited,originalAt,info,describe,structure,saveStructure,
    history,reset:()=>change(empty(),null),filePanel,exportText};
})();
function annotationStructure(){return AnnotationEdits.structure()}
function saveAnnotationStructure(value){return AnnotationEdits.saveStructure(value)}
