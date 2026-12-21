'use strict';

const annotationAction=(()=>{
  const dialog=$('annotationDialog'),form=$('annotationForm'),body=$('annotationFormBody');
  const save=$('saveAnnotation'),remove=$('deleteAnnotation'),revert=$('revertAnnotation');
  let mode='',index=null,draft=false;
  const positionInput=(id,label,value)=>`<label>${label}
    <input type="number" step="1" min="1" max="${doc.sequence.length}" id="${id}" inputmode="numeric" value="${value}"></label>`;
  function editor(a,range){
    const pos=focusPos||1,first=range||a?.segments[0]||{start:pos,end:pos};
    const fixed=!!a&&(!a.segments.length||a.segments.length>64||a.segments.some(s=>s.kind!=='standard'));
    const types=Array.from(new Set(['region','marker',...doc.features.map(item=>item.kind)])).slice(0,128);
    let color=a?.segments.find(s=>s.custom)?.color||'';
    if(!/^#[a-f0-9]{6}$/i.test(color))color='';
    body.innerHTML=`<div class="annotationGrid">
      <label class="wide">Name<input id="annotationName" autocomplete="off" maxlength="512" placeholder="Annotation name"></label>
      <label>Type<input id="annotationKind" list="annotationKinds" maxlength="96" autocomplete="off"></label>
      <datalist id="annotationKinds">${types.map(t=>`<option value="${esc(t)}"></option>`).join('')}</datalist>
      <label>Direction<select id="annotationDirection">
        <option value="0">None</option><option value="1">→ Forward</option>
        <option value="2">← Reverse</option><option value="3">↔ Both</option>
      </select></label>
      ${fixed?'':positionInput('annotationStart','Start',first.start)+positionInput('annotationEnd','End',first.end)}
    </div>
    ${fixed?`<p class="muted">Stored location preserved · ${esc(short(coordinates(a),120))}</p>`:`
      <p class="muted" id="rangeSummary"></p>
      <details id="moreRanges" ${a?.segments.length>1?'open':''}>
        <summary>Additional ranges</summary>
        <label>One inclusive range per line<textarea id="annotationRanges" rows="2" maxlength="1800" placeholder="25–40"></textarea></label>
      </details>`}
    <fieldset id="annotationColors"><legend>Color</legend>
      ${['',...palette.slice(0,8),...(color&&!palette.slice(0,8).includes(color)?[color]:[])].map((hex,i)=>
        `<label title="${hex||'Use the display palette'}"><input type="radio" name="color" value="${hex}" ${hex===color?'checked':''}
        aria-label="${hex||'Automatic'}"><span style="--swatch:${hex||'transparent'}">${i?'':'Auto'}</span></label>`).join('')}
    </fieldset>
    <label>Annotation note <span class="muted">Included in GDE, GFF3 and TSV exports</span>
      <textarea id="annotationComment" rows="3" maxlength="4096" placeholder="Optional description"></textarea>
    </label>`;
    $('annotationName').value=a?.name||'';
    $('annotationKind').value=a?.kind||'region';
    $('annotationComment').value=a?.comment||'';
    $('annotationDirection').value=String([1,2,3].includes(a?.direction)?a.direction:0);
    if(!fixed){
      $('annotationRanges').value=(a?.segments||[]).slice(1).map(s=>s.start+'–'+s.end).join('\n');
      summary();
    }
  }
  function summary(){
    if(!$('rangeSummary'))return;
    const start=$('annotationStart').valueAsNumber,end=$('annotationEnd').valueAsNumber,n=doc.sequence.length;
    const valid=[start,end].every(v=>Number.isInteger(v)&&v>=1&&v<=n)&&(start<=end||doc.circular);
    $('rangeSummary').textContent=valid?`${fmt(span({start,end},n))} ${unit(doc)} · ${start>end?'Crosses the origin':'Both endpoints included'}`:
      'Use whole positions from 1 to '+fmt(n)+(doc.circular?'.':' in ascending order.');
  }
  function readEditor(){
    let ranges=null;
    if($('annotationStart')){
      ranges=[[$('annotationStart').valueAsNumber,$('annotationEnd').valueAsNumber]];
      for(const line of $('annotationRanges').value.split(/\n/)){
        if(!line.trim())continue;
        const match=/^\s*(\d+)\s*(?:[-–]|\.\.)\s*(\d+)\s*$/.exec(line);
        if(!match)throw Error('Use start–end on each line for additional ranges.');
        ranges.push([+match[1],+match[2]]);
      }
      const source=index===null?null:AnnotationEdits.originalAt(index);
      if(source&&source.segments.length===ranges.length&&source.segments.every((s,i)=>
        s.start===ranges[i][0]&&s.end===ranges[i][1]))ranges=null;
    }
    return {name:$('annotationName').value.trim(),kind:$('annotationKind').value.trim(),
      comment:$('annotationComment').value.trim(),color:form.elements.color.value,
      direction:+$('annotationDirection').value,ranges};
  }
  function close(){
    AnnotationEdits.draft(false);
    draft=false;dialog.close();body.replaceChildren();
  }
  function error(message){
    $('annotationError').textContent=message;
    $('annotationError').hidden=false;
    $('annotationError').scrollIntoView({block:'nearest'});
  }
  form.addEventListener('input',()=>{
    if(!draft){draft=true;AnnotationEdits.draft(true)}
    $('annotationError').hidden=true;
    summary();
    if(mode==='import')preview();
  });
  function preview(){
    let message='';
    try{
      const {label,items}=AnnotationFiles.parse($('gffText').value,doc);
      message=fmt(items.length)+' annotations from '+label+' will be added to this record.';
    }catch(e){message=e.message}
    $('importSummary').textContent=message;
  }
  form.onsubmit=e=>{
    e.preventDefault();
    try{
      if(mode==='record')AnnotationEdits.describe({title:$('recordName').value.trim(),description:$('recordDescription').value.trim()});
      else if(mode==='reset')AnnotationEdits.reset();
      else if(mode==='delete')AnnotationEdits.edit(index,null);
      else if(mode==='revert')AnnotationEdits.edit(index,undefined);
      else if(mode==='import')AnnotationEdits.add(AnnotationFiles.parse($('gffText').value,doc).items);
      else if(mode==='new')AnnotationEdits.add([readEditor()]);
      else AnnotationEdits.edit(index,readEditor());
      const changed=mode;
      close();
      if(changed==='delete'||changed==='revert'||changed==='reset')toast('Annotations updated. Use Undo to restore the previous view.');
      else if(AnnotationEdits.temporary(doc))toast(AnnotationEdits.canCopy(doc)?'Export an annotated copy to keep these edits.':'Edits last for this session.');
    }catch(err){error(err.message)}
  };
  $('cancelAnnotation').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close()};
  function confirm(action){
    mode=action;
    const restoring=action!=='delete';
    $('annotationTitle').textContent=action==='reset'?'Restore original record?':restoring?'Revert annotation?':'Delete annotation?';
    save.textContent=action==='reset'?'Restore':restoring?'Revert':'Delete';
    body.textContent=action==='reset'?'This removes local title, description, annotation and structure edits for this record. Other records and personal notes stay unchanged.':
      `${doc.features[index].name} will be ${restoring?'restored to its original state':'removed from this record'}. You can undo this change.`;
    remove.hidden=revert.hidden=$('annotationError').hidden=true;
    $('cancelAnnotation').focus();
  }
  remove.onclick=()=>confirm('delete');
  revert.onclick=()=>confirm('revert');
  // Keep a drag selection alive when the toolbar button takes the click.
  document.addEventListener('mousedown',e=>{
    if(e.target.closest('[data-annotate="new"]'))e.preventDefault();
  });
  document.addEventListener('keydown',e=>{
    if(dialog.open||$('options').open||$('newSeqDialog').open||$('seqEditDialog')?.open||$('trackPicker')?.open||!doc?.sequence||e.altKey||!(e.ctrlKey||e.metaKey)||
       e.target.closest?.('input,textarea,select,[contenteditable]'))return;
    const key=e.key.toLowerCase();
    if(!['map','features','sequence'].includes(tab))return;
    if(key==='z'||key==='y'){
      e.preventDefault();annotationAction(key==='z'&&!e.shiftKey?'undo':'redo');
    }
  });
  return function annotationAction(action){
    if(!doc.sequence||dialog.open)return;
    if(AnnotationEdits.blocked(doc)){toast(AnnotationEdits.blocked(doc),true);return}
    if(['undo','redo'].includes(action)){
      try{AnnotationEdits.history(action)}catch(err){toast(err.message,true)}
      return;
    }
    mode=action;
    index=mode==='edit'?selected:null;
    const a=doc.features[index];
    if(mode==='edit'&&!a)return;
    $('annotationError').hidden=true;
    $('annotationTitle').textContent=mode==='import'?'Import annotations':a?'Edit annotation':'Add annotation';
    $('annotationContext').textContent=short(currentLabel(doc),65)+' · '+fmt(doc.sequence.length)+' '+unit(doc)+
      (doc.circular?' · Circular':'')+(AnnotationEdits.temporary(doc)?' · Session only':'');
    remove.hidden=!a;
    revert.hidden=!a||!AnnotationEdits.edited(index)||!AnnotationEdits.originalAt(index);
    save.textContent=mode==='import'?'Import':a?'Save changes':'Add annotation';
    if(mode==='record'){
      $('annotationTitle').textContent='Edit record details';
      body.innerHTML='<label>Record title<input id="recordName" maxlength="512"></label>'+
        '<label>Description<textarea id="recordDescription" rows="5" maxlength="4096"></textarea></label>'+
        '<p class="muted">Included in annotated copies. The original filename stays the same.</p>';
      $('recordName').value=currentLabel(doc);
      $('recordDescription').value=AnnotationEdits.info(doc)?.description??doc.recordDescription??'';
      save.textContent='Save details';
    }else if(mode==='import'){
      body.innerHTML=`<label>GFF3 annotations for this record
        <textarea id="gffText" rows="8" spellcheck="false" maxlength="4194304" placeholder="Paste a GFF3 header and annotation rows"></textarea></label>
        <p class="muted" id="importSummary">Paste a single record. Check its name and coordinates before importing. Only labels, types, ranges, directions, colors and notes are added.</p>`;
    }else if(mode==='reset')confirm(mode);
    else editor(a,tab==='sequence'&&mode==='new'?annotationRange():null);
    dialog.showModal();
    dialog.scrollTop=0;
    ($('annotationName')||$('recordName')||$('gffText')||$('cancelAnnotation')).focus();
  };
})();
