'use strict';

// SnapGene-style sequence writing, editing, coordinate adjustment, undo/redo,
// and standard sequence exporters (FASTA / GenBank).
// Source files on disk remain protected; edited records export as .gb, .fa, or .gde.
const SequenceEdits=(()=>{
  const states=new WeakMap();
  const maxLen=8388608;
  const maxUndo=40;
  let overwrite=false;
  let caretEnd=false;
  let dialogMode='splice';
  let seqEventTime=0;

  const members=d=>d.members?.length?d.members:[d];
  const cloneSeg=s=>({...s});
  const cloneFeat=a=>({...a,segments:(a.segments||[]).map(cloneSeg),fields:(a.fields||[]).map(p=>[...p])});
  const clonePrimer=p=>({...p,segments:(p.segments||[]).map(cloneSeg),fields:(p.fields||[]).map(x=>[...x])});
  const snapshot=(d,idx)=>{
    const r=members(d)[idx]||d;
    return {
      sequence:r.sequence,
      circular:!!r.circular,
      features:(r.features||[]).map(cloneFeat),
      primers:(d.primers||[]).map(clonePrimer),
      focusPos,
      selStart:SnapGene.layers.selStart,
      selEnd:SnapGene.layers.selEnd
    };
  };

  function ensure(d){
    if(!d||!d.sequence)return null;
    let s=states.get(d);
    if(!s){
      s={pages:members(d).map((_,i)=>({original:snapshot(d,i),undo:[],redo:[],dirty:false,lastEditAt:0}))};
      states.set(d,s);
    }
    return s;
  }
  function pageState(d=doc){
    const s=ensure(d);
    return s?s.pages[d.page||0]:null;
  }

  function alphabetKind(d=doc){
    if(!d)return 'letters';
    if(d.units==='aa'||d.kind==='Protein'||d.kind==='GenPept')return 'protein';
    if(d.kind==='RNA')return 'rna';
    if(d.kind==='DNA'||d.units==='bp'||d.units==='nt')return 'dna';
    const guessed=typeof SequenceStats!=='undefined'?SequenceStats.type(d):'letters';
    return guessed==='protein'?'protein':guessed==='nucleotide'?'dna':'letters';
  }

  function stripInput(raw){
    let text=String(raw||'');
    if(text.trimStart().startsWith('>')){
      const lines=text.trimStart().split(/\r?\n/);
      lines.shift();
      text=lines.join('');
    }
    return text.replace(/[\s0-9]/g,'');
  }

  function validateText(raw,d=doc,allowEmpty=false){
    const text=stripInput(raw);
    if(!text){
      if(allowEmpty)return '';
      throw Error('Enter sequence letters to insert or apply.');
    }
    const kind=alphabetKind(d);
    if(kind==='protein'){
      if(/[^A-Za-z*]/.test(text))throw Error('Protein sequences accept amino acid letters (A–Z) and *.');
    }else if(kind==='dna'||kind==='rna'){
      if(/[^ACGTURYSWKMBDHVNacgturyswkmbdhvn]/.test(text))
        throw Error((kind==='rna'?'RNA':'DNA')+' sequences accept IUPAC nucleotide letters (A, C, G, T/U, N…).');
    }else{
      if(/[^A-Za-z*.-]/.test(text))throw Error('Use sequence letters (A–Z), *, - or . only.');
    }
    return text;
  }

  function isValidSingleKey(key,d=doc){
    if(!key||key.length!==1)return false;
    const kind=alphabetKind(d);
    if(kind==='protein')return /^[A-Za-z*]$/.test(key);
    if(kind==='dna'||kind==='rna')return /^[ACGTURYSWKMBDHVNacgturyswkmbdhvn]$/.test(key);
    return /^[A-Za-z*]$/.test(key);
  }

  // Shift a single 0-based half-open interval [a, b) after replacing [delStart0, delStart0+delCount) with insLen bases.
  function shiftInterval(a,b,delStart0,delCount,insLen){
    const delEnd0=delStart0+delCount,delta=insLen-delCount;
    if(delCount===0){
      // Pure insertion at delStart0: shift intervals starting at or after delStart0;
      // expand intervals strictly enclosing delStart0.
      if(b<=delStart0)return [a,b];
      if(a>=delStart0)return [a+insLen,b+insLen];
      return [a,b+insLen];
    }
    if(b<=delStart0)return [a,b];
    if(a>=delEnd0)return [a+delta,b+delta];
    if(a>=delStart0&&b<=delEnd0)return null; // completely deleted
    if(a<delStart0&&b>delEnd0)return [a,b+delta]; // edit strictly inside interval
    if(a<delStart0&&b<=delEnd0)return [a,delStart0]; // right tail trimmed
    // left head trimmed: a >= delStart0 && a < delEnd0 && b > delEnd0
    return [delStart0+insLen,b+delta];
  }

  function adjustSegments(segments,oldN,delStart0,delCount,insLen,circular){
    const newN=oldN-delCount+insLen;
    const out=[];
    for(const seg of segments||[]){
      if(seg.kind==='gap'){out.push(cloneSeg(seg));continue}
      if(!seg.start||!seg.end)continue;
      if(seg.start<=seg.end){
        const next=shiftInterval(seg.start-1,seg.end,delStart0,delCount,insLen);
        if(next&&next[1]>next[0]){
          out.push({...seg,start:Math.max(1,Math.min(newN,next[0]+1)),end:Math.max(1,Math.min(newN,next[1]))});
        }
      }else{
        // Origin-wrapping segment on circular sequence: [start-1, oldN) + [0, end)
        const tail=shiftInterval(seg.start-1,oldN,delStart0,delCount,insLen);
        const head=shiftInterval(0,seg.end,delStart0,delCount,insLen);
        if(tail&&head&&circular&&tail[1]>tail[0]&&head[1]>head[0]){
          out.push({...seg,start:Math.max(1,Math.min(newN,tail[0]+1)),end:Math.max(1,Math.min(newN,head[1]))});
        }else{
          if(tail&&tail[1]>tail[0])out.push({...seg,start:Math.max(1,Math.min(newN,tail[0]+1)),end:Math.max(1,Math.min(newN,tail[1]))});
          if(head&&head[1]>head[0])out.push({...seg,start:Math.max(1,Math.min(newN,head[0]+1)),end:Math.max(1,Math.min(newN,head[1]))});
        }
      }
    }
    return out;
  }

  function adjustFeatures(features,oldN,delStart0,delCount,insLen,circular){
    const out=[];
    for(const feat of features||[]){
      if(!feat.segments?.length){out.push(cloneFeat(feat));continue}
      const nextSegs=adjustSegments(feat.segments,oldN,delStart0,delCount,insLen,circular);
      if(nextSegs.length)out.push({...cloneFeat(feat),segments:nextSegs});
    }
    return out;
  }

  function adjustPrimers(primers,oldN,delStart0,delCount,insLen,circular){
    return (primers||[]).map(p=>{
      if(!p.segments?.length)return clonePrimer(p);
      return {...clonePrimer(p),segments:adjustSegments(p.segments,oldN,delStart0,delCount,insLen,circular)};
    });
  }

  function commitState(nextSeq,nextCircular,nextFeatures,nextPrimers,nextFocus,nextSelStart=0,nextSelEnd=0,pushUndo=true,label=''){
    const p=pageState(doc);
    if(!p)return;
    if(!nextSeq.length)throw Error('Sequence cannot be empty (at least 1 letter is required).');
    if(nextSeq.length>maxLen)throw Error('Sequence exceeds the '+fmt(maxLen)+'-letter limit.');
    const idx=doc.page||0;
    if(pushUndo){
      p.undo.push(snapshot(doc,idx));
      if(p.undo.length>maxUndo)p.undo.shift();
      p.redo=[];
    }
    const rec=members(doc)[idx]||doc;
    rec.sequence=nextSeq;
    rec.circular=!!nextCircular;
    rec.features=nextFeatures;
    doc.sequence=nextSeq;
    doc.circular=!!nextCircular;
    doc.features=nextFeatures;
    if(nextPrimers)doc.primers=nextPrimers;
    p.dirty=nextSeq!==p.original.sequence||!!nextCircular!==p.original.circular;
    p.lastEditAt=++seqEventTime;
    focusPos=Math.max(1,Math.min(nextSeq.length,nextFocus||1));
    SnapGene.layers.selStart=nextSelStart;
    SnapGene.layers.selEnd=nextSelEnd;
    SnapGene.layers.selectedEnzyme=null;
    SnapGene.layers.selectedPrimer=null;
    selected=null;
    // Keep AnnotationEdits base synchronized with the edited sequence & features
    if(typeof AnnotationEdits!=='undefined'&&AnnotationEdits.rebaseSequence){
      AnnotationEdits.rebaseSequence(doc,idx);
    }
    refreshTypes();
    refreshList();
    detail();
    SnapGene.renderTabBar();
    renderHeading(doc);
    status();
    if(tab==='sequence'){
      buildAndRefreshSequence();
    }else if(tab==='map'){
      renderMap();
    }else if(tab==='features'){
      featureTable();
    }else if(tab==='enzymes'){
      SnapGene.enzymesView();
    }else if(tab==='primers'){
      SnapGene.primersView();
    }else if(tab==='analyze'){
      analyzeView();
    }else if(tab==='file'){
      fileView();
    }
    syncEditToolbar();
    if(label)toast(label);
  }

  function buildAndRefreshSequence(){
    const el=$('sequenceRows');
    if(!el){sequenceView();return}
    if(el.layout)el.layout.state='';
    SnapGene.sequenceView();
    if($('position'))$('position').value=focusPos;
    SnapGene.updateSelectionBar();
    highlightSequenceRange();
  }

  function splice(delStart0,delCount,insertText,toastMsg=''){
    const clean=insertText?validateText(insertText,doc,true):'';
    const oldSeq=doc.sequence,oldN=oldSeq.length;
    const start0=Math.max(0,Math.min(oldN,delStart0));
    const count=Math.max(0,Math.min(oldN-start0,delCount));
    const nextSeq=oldSeq.slice(0,start0)+clean+oldSeq.slice(start0+count);
    if(!nextSeq.length)throw Error('Cannot delete the entire sequence (at least 1 letter must remain).');
    if(nextSeq.length>maxLen)throw Error('Sequence exceeds the '+fmt(maxLen)+'-letter limit.');
    const nextFeats=adjustFeatures(doc.features,oldN,start0,count,clean.length,doc.circular);
    const nextPrimers=adjustPrimers(doc.primers,oldN,start0,count,clean.length,doc.circular);
    const after0=start0+clean.length;
    caretEnd=after0>=nextSeq.length;
    const nextFocus=Math.max(1,Math.min(nextSeq.length,after0+1));
    commitState(nextSeq,doc.circular,nextFeats,nextPrimers,nextFocus,0,0,true,toastMsg);
  }

  function replaceEntireSequence(rawText){
    const clean=validateText(rawText,doc,false);
    if(clean===doc.sequence){toast('No sequence changes to apply.');return}
    // Find common prefix/suffix so local edits made in the full-sequence box still shift feature coordinates cleanly!
    const oldSeq=doc.sequence;
    let pre=0,oldEnd=oldSeq.length,newEnd=clean.length;
    while(pre<oldEnd&&pre<newEnd&&oldSeq[pre]===clean[pre])pre++;
    while(oldEnd>pre&&newEnd>pre&&oldSeq[oldEnd-1]===clean[newEnd-1]){oldEnd--;newEnd--}
    splice(pre,oldEnd-pre,clean.slice(pre,newEnd),'Updated sequence ('+fmt(clean.length)+' '+unit(doc)+').');
  }

  function reverseComplement(start1=null,end1=null){
    const kind=alphabetKind(doc);
    if(kind==='protein')throw Error('Reverse complement applies to nucleotide sequences only.');
    const n=doc.sequence.length;
    const full=(!start1||!end1||(start1===1&&end1===n));
    const rcStr=s=>{
      const map={A:'T',T:'A',U:'A',G:'C',C:'G',R:'Y',Y:'R',S:'S',W:'W',K:'M',M:'K',B:'V',V:'B',D:'H',H:'D',N:'N',
        a:'t',t:'a',u:'a',g:'c',c:'g',r:'y',y:'r',s:'s',w:'w',k:'m',m:'k',b:'v',v:'b',d:'h',h:'d',n:'n'};
      let out='';
      for(let i=s.length-1;i>=0;i--)out+=map[s[i]]??s[i];
      return kind==='rna'?out.replaceAll('T','U').replaceAll('t','u'):out;
    };
    const flipDir=d=>d===1?2:d===2?1:d;
    if(full){
      const nextSeq=rcStr(doc.sequence);
      const flipSegs=segs=>(segs||[]).map(s=>s.kind==='gap'?cloneSeg(s):{...s,start:n-s.end+1,end:n-s.start+1});
      const nextFeats=doc.features.map(f=>({...cloneFeat(f),direction:flipDir(f.direction),segments:flipSegs(f.segments)}));
      const nextPrimers=(doc.primers||[]).map(p=>({...clonePrimer(p),direction:flipDir(p.direction||1),segments:flipSegs(p.segments)}));
      commitState(nextSeq,doc.circular,nextFeats,nextPrimers,1,0,0,true,'Reverse-complemented entire sequence.');
      return;
    }
    const lo=Math.min(start1,end1),hi=Math.max(start1,end1);
    const slice=doc.sequence.slice(lo-1,hi);
    const nextSeq=doc.sequence.slice(0,lo-1)+rcStr(slice)+doc.sequence.slice(hi);
    const nextFeats=doc.features.map(f=>{
      const allInside=f.segments.length&&f.segments.every(s=>s.kind==='gap'||(s.start<=s.end&&s.start>=lo&&s.end<=hi));
      if(!allInside)return cloneFeat(f);
      return {...cloneFeat(f),direction:flipDir(f.direction),
        segments:f.segments.map(s=>s.kind==='gap'?cloneSeg(s):{...s,start:lo+(hi-s.end),end:lo+(hi-s.start)})};
    });
    commitState(nextSeq,doc.circular,nextFeats,(doc.primers||[]).map(clonePrimer),lo,lo,hi,true,
      'Reverse-complemented '+fmt(lo)+'..'+fmt(hi)+' ('+fmt(hi-lo+1)+' '+unit(doc)+').');
  }

  function rotateOrigin(newOrigin1){
    if(!doc.circular)throw Error('Setting a new origin requires a circular sequence.');
    const n=doc.sequence.length;
    if(!Number.isInteger(newOrigin1)||newOrigin1<1||newOrigin1>n)throw Error('Enter an origin position from 1 to '+fmt(n)+'.');
    const shift=newOrigin1-1;
    if(shift===0){toast('Position 1 is already the origin.');return}
    const rot=pos=>((pos-1-shift+n)%n)+1;
    const nextSeq=doc.sequence.slice(shift)+doc.sequence.slice(0,shift);
    const rotSegs=segs=>(segs||[]).map(s=>s.kind==='gap'?cloneSeg(s):{...s,start:rot(s.start),end:rot(s.end)});
    const nextFeats=doc.features.map(f=>({...cloneFeat(f),segments:rotSegs(f.segments)}));
    const nextPrimers=(doc.primers||[]).map(p=>({...clonePrimer(p),segments:rotSegs(p.segments)}));
    commitState(nextSeq,true,nextFeats,nextPrimers,1,0,0,true,'Set origin to former position '+fmt(newOrigin1)+'.');
  }

  function toggleTopology(){
    const nextCirc=!doc.circular;
    const n=doc.sequence.length;
    let nextFeats=doc.features.map(cloneFeat);
    if(!nextCirc){
      // Split any origin-wrapping segments into two valid linear segments
      nextFeats=nextFeats.map(f=>({
        ...f,
        segments:f.segments.flatMap(s=>s.kind==='gap'||s.start<=s.end?[s]:[
          {...s,start:s.start,end:n},{...s,start:1,end:s.end}
        ])
      }));
    }
    commitState(doc.sequence,nextCirc,nextFeats,(doc.primers||[]).map(clonePrimer),focusPos||1,0,0,true,
      'Changed topology to '+(nextCirc?'Circular':'Linear')+'.');
  }

  function changeCase(upper,start1=null,end1=null){
    const n=doc.sequence.length;
    const lo=start1&&end1?Math.min(start1,end1):1;
    const hi=start1&&end1?Math.max(start1,end1):n;
    const mid=doc.sequence.slice(lo-1,hi);
    const conv=upper?mid.toUpperCase():mid.toLowerCase();
    if(conv===mid){toast('Sequence is already '+(upper?'uppercase':'lowercase')+'.');return}
    const nextSeq=doc.sequence.slice(0,lo-1)+conv+doc.sequence.slice(hi);
    commitState(nextSeq,doc.circular,doc.features.map(cloneFeat),(doc.primers||[]).map(clonePrimer),lo,
      start1&&end1?lo:0,start1&&end1?hi:0,true,'Converted '+(start1&&end1?fmt(lo)+'..'+fmt(hi):'sequence')+' to '+(upper?'UPPERCASE':'lowercase')+'.');
  }

  function undo(){
    const p=pageState(doc);
    if(!p||!p.undo.length)return false;
    const idx=doc.page||0;
    p.redo.push(snapshot(doc,idx));
    const prev=p.undo.pop();
    caretEnd=false;
    commitState(prev.sequence,prev.circular,prev.features,prev.primers,prev.focusPos,prev.selStart,prev.selEnd,false,'Undid sequence edit.');
    return true;
  }

  function redo(){
    const p=pageState(doc);
    if(!p||!p.redo.length)return false;
    const idx=doc.page||0;
    p.undo.push(snapshot(doc,idx));
    const next=p.redo.pop();
    caretEnd=false;
    commitState(next.sequence,next.circular,next.features,next.primers,next.focusPos,next.selStart,next.selEnd,false,'Redid sequence edit.');
    return true;
  }

  function revertToOriginal(){
    const p=pageState(doc);
    if(!p||!p.dirty)return;
    const orig=p.original;
    caretEnd=false;
    commitState(orig.sequence,orig.circular,orig.features.map(cloneFeat),orig.primers.map(clonePrimer),1,0,0,true,'Restored original sequence.');
    p.dirty=false;
    SnapGene.renderTabBar();
    syncEditToolbar();
  }

  function isDirty(d=doc){
    const s=states.get(d);
    return !!s?.pages.some(p=>p.dirty);
  }
  function canUndo(d=doc){return !!pageState(d)?.undo.length}
  function canRedo(d=doc){return !!pageState(d)?.redo.length}
  function lastEditTime(d=doc){return pageState(d)?.lastEditAt||0}
  function markExported(d=doc){
    const s=states.get(d);
    if(!s)return;
    s.pages.forEach((p,i)=>{p.dirty=false;p.original=snapshot(d,i)});
    SnapGene.renderTabBar();
    syncEditToolbar();
  }

  // ---------------------------------------------------------------------------
  // STANDARD SEQUENCE EXPORTERS: FASTA (.fa) & GENBANK (.gb)
  // ---------------------------------------------------------------------------
  function exportFasta(d=doc){
    if(!d?.sequence)throw Error('No sequence available to export.');
    const title=currentLabel(d).replace(/[\r\n]+/g,' ').trim()||'sequence';
    const seq=d.sequence,lines=['>'+title];
    for(let i=0;i<seq.length;i+=70)lines.push(seq.slice(i,i+70));
    return lines.join('\n')+'\n';
  }

  function exportGenBank(d=doc){
    if(!d?.sequence)throw Error('No sequence available to export.');
    const seq=d.sequence,n=seq.length;
    const isProt=alphabetKind(d)==='protein';
    const isRna=alphabetKind(d)==='rna';
    const mol=isProt?'aa':isRna?'RNA':'DNA';
    const unitWord=isProt?'aa':'bp';
    const topo=d.circular&&!isProt?'circular':'linear';
    const rawName=currentLabel(d).replace(/[^A-Za-z0-9_.-]+/g,'_').replace(/^_+|_+$/g,'').slice(0,16)||'EXPORTED';
    const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
    const now=new Date();
    const dateStr=String(now.getDate()).padStart(2,'0')+'-'+months[now.getMonth()]+'-'+now.getFullYear();
    const locus=`LOCUS       ${rawName.padEnd(16,' ')} ${String(n).padStart(11,' ')} ${unitWord}    ${mol.padEnd(7,' ')} ${topo.padEnd(8,' ')} SYN ${dateStr}`;
    const desc=(typeof AnnotationEdits!=='undefined'&&AnnotationEdits.info(d)?.description)||d.recordDescription||currentLabel(d);
    const cleanLine=s=>String(s||'').replace(/[\r\n\t]+/g,' ').trim();
    const quote=s=>'"'+cleanLine(s).replaceAll('"','""')+'"';
    const lines=[locus,'DEFINITION  '+cleanLine(desc),'ACCESSION   '+rawName,'VERSION     '+rawName,'KEYWORDS    .','SOURCE      .','  ORGANISM  .','FEATURES             Location/Qualifiers'];
    for(const a of d.features||[]){
      const segs=(a.segments||[]).filter(s=>s.kind!=='gap'&&s.start&&s.end);
      if(!segs.length)continue;
      const parts=[];
      for(const s of segs){
        if(s.start<=s.end)parts.push(s.start===s.end?String(s.start):`${s.start}..${s.end}`);
        else{parts.push(`${s.start}..${n}`);parts.push(`1..${s.end}`)}
      }
      let loc=parts.length>1?`join(${parts.join(',')})`:parts[0];
      if(a.direction===2)loc=`complement(${loc})`;
      const key=(a.kind||'misc_feature').replace(/[^A-Za-z0-9_-]/g,'_').slice(0,15)||'misc_feature';
      lines.push(`     ${key.padEnd(16,' ')}${loc}`);
      if(a.name)lines.push(`                     /label=${quote(a.name)}`);
      if(a.comment)lines.push(`                     /note=${quote(a.comment)}`);
      const color=segs.find(s=>/^#[a-f0-9]{6}$/i.test(s.color||''))?.color;
      if(color)lines.push(`                     /ApEinfo_fwdcolor=${quote(color)}`);
      for(const [k,v] of a.fields||[]){
        if(['Location','Source location','label'].includes(k))continue;
        const qk=String(k||'note').replace(/[^A-Za-z0-9_-]/g,'_').slice(0,30);
        if(qk&&v!=null)lines.push(`                     /${qk}=${quote(v)}`);
      }
    }
    lines.push('ORIGIN');
    const lower=seq.toLowerCase();
    for(let i=0;i<n;i+=60){
      const chunk=lower.slice(i,i+60);
      const groups=[];
      for(let j=0;j<chunk.length;j+=10)groups.push(chunk.slice(j,j+10));
      lines.push(String(i+1).padStart(9,' ')+' '+groups.join(' '));
    }
    lines.push('//');
    return lines.join('\n')+'\n';
  }

  // ---------------------------------------------------------------------------
  // EDIT SEQUENCE DIALOG (#seqEditDialog)
  // ---------------------------------------------------------------------------
  function syncEditToolbar(){
    const modeBtn=$('seqWriteMode');
    if(modeBtn){
      modeBtn.textContent=overwrite?'OVR':'INS';
      modeBtn.classList.toggle('on',overwrite);
      modeBtn.title=overwrite?'Overwrite mode: typing replaces base at cursor (click for Insert)':'Insert mode: typing inserts bases at cursor (click for Overwrite)';
    }
    const seqUndo=$('seqUndoBtn'),seqRedo=$('seqRedoBtn');
    if(seqUndo)seqUndo.disabled=!canUndo(doc);
    if(seqRedo)seqRedo.disabled=!canRedo(doc);
  }

  function openEditDialog(initialMode='splice'){
    if(!doc?.sequence)return;
    const dlg=$('seqEditDialog');
    if(!dlg)return;
    dialogMode=initialMode;
    renderEditDialog();
    if(!dlg.open)dlg.showModal();
    ($('seqEditInput')||$('seqFullText')||$('seqOriginPos'))?.focus();
  }

  function renderEditDialog(){
    const range=annotationRange();
    const pos=Math.max(1,Math.min(doc.sequence.length,focusPos||1));
    const kind=alphabetKind(doc),n=doc.sequence.length;
    const isNuc=kind!=='protein';
    $('seqEditError').hidden=true;
    $('seqEditContext').textContent=`${short(currentLabel(doc),56)} · ${fmt(n)} ${unit(doc)} · ${doc.circular?'Circular':'Linear'}`;
    for(const btn of document.querySelectorAll('#seqEditTabs button')){
      btn.classList.toggle('on',btn.dataset.editTab===dialogMode);
    }
    const body=$('seqEditBody');
    const applyBtn=$('applySeqEdit');
    if(dialogMode==='splice'){
      const isReplace=!!range;
      const delStart=range?range.start:pos;
      const delEnd=range?range.end:pos;
      applyBtn.hidden=false;
      applyBtn.textContent=isReplace?'Replace Bases':'Insert Bases';
      body.innerHTML=`<div class="dialogGrid">
          <label>Action<select id="seqSpliceAction">
            <option value="insertBefore">Insert before position</option>
            <option value="insertAfter">Insert after position</option>
            <option value="replace">Replace range</option>
            <option value="delete">Delete range</option>
          </select></label>
          <label id="seqStartWrap">Position / Start<input type="number" id="seqSpliceStart" min="1" max="${n}" value="${delStart}"></label>
        </div>
        <label id="seqEndWrap" ${isReplace?'':'hidden'}>End position (inclusive)<input type="number" id="seqSpliceEnd" min="1" max="${n}" value="${delEnd}"></label>
        <label class="stackLabel" id="seqInputWrap">Bases / residues to insert (raw or FASTA)
          <textarea id="seqEditInput" rows="4" spellcheck="false" placeholder="${isNuc?'e.g. GAATTC or ATG...':'e.g. MVSKGEELFT...'}"></textarea>
        </label>
        ${isNuc?'<label><input type="checkbox" id="seqInputRc">Insert reverse complement of entered sequence</label>':''}
        <p class="muted" id="seqSplicePreview"></p>`;
      $('seqSpliceAction').value=isReplace?'replace':'insertBefore';
      if(isReplace&&range.end-range.start+1<=4000)$('seqEditInput').value=doc.sequence.slice(range.start-1,range.end);
      const updatePreview=()=>{
        const act=$('seqSpliceAction').value;
        const isRange=act==='replace'||act==='delete';
        $('seqEndWrap').hidden=!isRange;
        $('seqInputWrap').hidden=act==='delete';
        if($('seqInputRc'))$('seqInputRc').closest('label').hidden=act==='delete';
        applyBtn.textContent=act==='delete'?'Delete Range':act==='replace'?'Replace Range':'Insert Sequence';
        const s=+$('seqSpliceStart').value,e=+$('seqSpliceEnd').value;
        const typed=stripInput($('seqEditInput').value);
        if(act==='delete')$('seqSplicePreview').textContent=s>=1&&e>=s&&e<=n?`Will delete ${fmt(e-s+1)} ${unit(doc)} (${fmt(s)}..${fmt(e)}) and adjust feature coordinates.`:'Enter a valid start..end range.';
        else if(act==='replace')$('seqSplicePreview').textContent=s>=1&&e>=s&&e<=n?`Will replace ${fmt(e-s+1)} ${unit(doc)} (${fmt(s)}..${fmt(e)}) with ${fmt(typed.length)} ${unit(doc)} (net ${typed.length-(e-s+1)>=0?'+':''}${fmt(typed.length-(e-s+1))}).`:'Enter a valid start..end range.';
        else $('seqSplicePreview').textContent=`Will insert ${fmt(typed.length)} ${unit(doc)} ${act==='insertBefore'?'before':'after'} position ${fmt(s)}.`;
      };
      $('seqSpliceAction').onchange=updatePreview;
      $('seqSpliceStart').oninput=updatePreview;
      $('seqSpliceEnd').oninput=updatePreview;
      $('seqEditInput').oninput=updatePreview;
      updatePreview();
    }else if(dialogMode==='full'){
      if(n>200000){
        applyBtn.hidden=true;
        body.innerHTML=`<p class="warning">This sequence has ${fmt(n)} ${unit(doc)}. Use the Insert / Replace tab or type directly in Sequence view to edit large records smoothly.</p>`;
      }else{
        applyBtn.hidden=false;
        applyBtn.textContent='Apply Full Sequence';
        body.innerHTML=`<label class="stackLabel">Edit full sequence directly (whitespace &amp; numbers ignored)
          <textarea id="seqFullText" rows="10" spellcheck="false"></textarea>
        </label>
        <p class="muted" id="seqFullCount"></p>`;
        $('seqFullText').value=doc.sequence;
        const updateCount=()=>{$('seqFullCount').textContent=fmt(stripInput($('seqFullText').value).length)+' '+unit(doc)+' · Feature coordinates shift automatically around your edits.'};
        $('seqFullText').oninput=updateCount;
        updateCount();
      }
    }else if(dialogMode==='transform'){
      applyBtn.hidden=true;
      const selTxt=range?`${fmt(range.start)}..${fmt(range.end)} (${fmt(range.end-range.start+1)} ${unit(doc)})`:'None selected';
      body.innerHTML=`<div class="seqTransformList">
        <div class="transformRow"><div><b>Reverse Complement</b><small>Selected range: ${esc(selTxt)}</small></div>
          <div class="row" style="gap:6px">
            <button type="button" id="trRcSel" ${!isNuc||!range?'disabled':''}>Selection</button>
            <button type="button" id="trRcAll" ${!isNuc?'disabled':''}>Entire Sequence</button>
          </div></div>
        <div class="transformRow"><div><b>Topology</b><small>Current: ${doc.circular?'Circular':'Linear'}</small></div>
          <button type="button" id="trTopo">Switch to ${doc.circular?'Linear':'Circular'}</button></div>
        <div class="transformRow"><div><b>Set Origin (Circular)</b><small>Rotate plasmid so chosen position becomes 1</small></div>
          <div class="row" style="gap:6px">
            <input type="number" id="seqOriginPos" min="1" max="${n}" value="${pos}" style="width:84px" ${!doc.circular?'disabled':''}>
            <button type="button" id="trOrigin" ${!doc.circular?'disabled':''}>Set Origin</button>
          </div></div>
        <div class="transformRow"><div><b>Letter Case</b><small>${range?'Applies to selection':'Applies to entire sequence'}</small></div>
          <div class="row" style="gap:6px">
            <button type="button" id="trUpper">UPPERCASE</button>
            <button type="button" id="trLower">lowercase</button>
          </div></div>
        <div class="transformRow"><div><b>Original Sequence</b><small>${isDirty(doc)?'Sequence has unsaved edits':'Unmodified'}</small></div>
          <button type="button" id="trRevert" ${!isDirty(doc)?'disabled':''}>Revert to Original</button></div>
      </div>`;
      const runTr=fn=>{try{fn();$('seqEditDialog').close()}catch(err){$('seqEditError').textContent=err.message;$('seqEditError').hidden=false}};
      $('trRcSel').onclick=()=>runTr(()=>reverseComplement(range.start,range.end));
      $('trRcAll').onclick=()=>runTr(()=>reverseComplement());
      $('trTopo').onclick=()=>runTr(()=>toggleTopology());
      $('trOrigin').onclick=()=>runTr(()=>rotateOrigin(+$('seqOriginPos').value));
      $('trUpper').onclick=()=>runTr(()=>changeCase(true,range?.start,range?.end));
      $('trLower').onclick=()=>runTr(()=>changeCase(false,range?.start,range?.end));
      $('trRevert').onclick=()=>runTr(()=>revertToOriginal());
    }
  }

  function submitEditDialog(){
    const err=$('seqEditError');
    err.hidden=true;
    try{
      if(dialogMode==='splice'){
        const act=$('seqSpliceAction').value;
        const n=doc.sequence.length;
        const start=+$('seqSpliceStart').value,end=+$('seqSpliceEnd').value;
        if(!Number.isInteger(start)||start<1||start>n)throw Error('Enter a position from 1 to '+fmt(n)+'.');
        let text=act==='delete'?'':validateText($('seqEditInput').value,doc,false);
        if(text&&$('seqInputRc')?.checked)text=Lab.rc(text);
        if(act==='insertBefore')splice(start-1,0,text,'Inserted '+fmt(text.length)+' '+unit(doc)+' before '+fmt(start)+'.');
        else if(act==='insertAfter')splice(start,0,text,'Inserted '+fmt(text.length)+' '+unit(doc)+' after '+fmt(start)+'.');
        else if(act==='replace'){
          if(!Number.isInteger(end)||end<start||end>n)throw Error('Enter an end position from '+fmt(start)+' to '+fmt(n)+'.');
          splice(start-1,end-start+1,text,'Replaced '+fmt(start)+'..'+fmt(end)+' with '+fmt(text.length)+' '+unit(doc)+'.');
        }else if(act==='delete'){
          if(!Number.isInteger(end)||end<start||end>n)throw Error('Enter an end position from '+fmt(start)+' to '+fmt(n)+'.');
          splice(start-1,end-start+1,'','Deleted '+fmt(end-start+1)+' '+unit(doc)+' ('+fmt(start)+'..'+fmt(end)+').');
        }
      }else if(dialogMode==='full'){
        replaceEntireSequence($('seqFullText').value);
      }
      $('seqEditDialog').close();
    }catch(e){
      err.textContent=e.message;
      err.hidden=false;
    }
  }

  // ---------------------------------------------------------------------------
  // DIRECT SEQUENCE VIEW INTERACTION (Click caret, Typing, Backspace/Delete,
  // Arrow / Shift+Arrow navigation, Paste & Cut, Unified Undo/Redo)
  // ---------------------------------------------------------------------------
  function bindEvents(){
    // Dialog tab switching & buttons
    $('seqEditTabs')?.addEventListener('click',e=>{
      const b=e.target.closest('[data-edit-tab]');
      if(!b)return;
      dialogMode=b.dataset.editTab;
      renderEditDialog();
    });
    $('cancelSeqEdit')?.addEventListener('click',()=>$('seqEditDialog').close());
    $('applySeqEdit')?.addEventListener('click',submitEditDialog);

    // Click inside sequence letters to place insertion cursor at clicked base
    document.addEventListener('click',e=>{
      if(tab!=='sequence'||!doc?.sequence)return;
      const line=e.target.closest?.('#sequenceText .letters');
      if(!line||e.shiftKey)return;
      const sel=window.getSelection();
      if(sel&&!sel.isCollapsed)return;
      const layout=$('sequenceRows')?.layout;
      if(!layout)return;
      const rect=line.getBoundingClientRect();
      const column=Math.floor((e.clientX-rect.left)/layout.cell);
      const rawIdx=column-Math.floor((column+1)/(prefs.group+1));
      const lineStart=+line.dataset.start,lineLen=line.textContent.length;
      if(rawIdx>=lineLen&&lineStart+lineLen===doc.sequence.length){
        focusPos=doc.sequence.length;
        caretEnd=true;
      }else{
        focusPos=Math.max(1,Math.min(doc.sequence.length,lineStart+Math.max(0,Math.min(lineLen-1,rawIdx))+1));
        caretEnd=false;
      }
      SnapGene.layers.selStart=0;SnapGene.layers.selEnd=0;
      if($('position'))$('position').value=focusPos;
      renderRows();
      SnapGene.updateSelectionBar();
    });

    // Direct keyboard editing & arrow navigation in Sequence view
    document.addEventListener('keydown',e=>{
      if(tab!=='sequence'||!doc?.sequence)return;
      if(document.querySelector('dialog[open]'))return;
      if(e.target.closest?.('input,textarea,select,[contenteditable]'))return;
      const mod=e.ctrlKey||e.metaKey;

      // Chronological Undo / Redo (when most recent change is a sequence edit)
      if(mod&&!e.altKey&&(e.key.toLowerCase()==='z'||e.key.toLowerCase()==='y')){
        const isUndo=e.key.toLowerCase()==='z'&&!e.shiftKey;
        if(isUndo&&canUndo(doc)){
          e.preventDefault();undo();return;
        }
        if(!isUndo&&canRedo(doc)){
          e.preventDefault();redo();return;
        }
        return; // fall through to AnnotationEdits undo/redo
      }
      if(mod||e.altKey)return;

      const n=doc.sequence.length;
      const range=annotationRange();

      // Arrow keys & Home/End cursor navigation (+ Shift range selection)
      if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)){
        e.preventDefault();
        const cur=focusPos||1;
        let next=cur;
        if(e.key==='ArrowLeft'){
          if(caretEnd){caretEnd=false;next=n}
          else next=Math.max(1,cur-1);
        }else if(e.key==='ArrowRight'){
          if(!e.shiftKey&&cur===n){caretEnd=true;next=n}
          else{caretEnd=false;next=Math.min(n,cur+1)}
        }else if(e.key==='ArrowUp'){caretEnd=false;next=Math.max(1,cur-perLine)}
        else if(e.key==='ArrowDown'){caretEnd=false;next=Math.min(n,cur+perLine)}
        else if(e.key==='Home'){caretEnd=false;next=1}
        else if(e.key==='End'){next=n;if(!e.shiftKey)caretEnd=true}

        if(e.shiftKey){
          const anchor=SnapGene.layers.selStart||cur;
          SnapGene.layers.selStart=anchor;
          SnapGene.layers.selEnd=next;
          focusPos=next;
        }else{
          SnapGene.layers.selStart=0;SnapGene.layers.selEnd=0;
          focusPos=next;
        }
        window.getSelection()?.removeAllRanges();
        jumpTo(focusPos);
        SnapGene.updateSelectionBar();
        return;
      }

      // Backspace / Delete
      if(e.key==='Backspace'||e.key==='Delete'){
        e.preventDefault();
        try{
          if(range){
            splice(range.start-1,range.end-range.start+1,'');
            window.getSelection()?.removeAllRanges();
          }else if(e.key==='Backspace'){
            if(caretEnd)splice(n-1,1,'');
            else if(focusPos>1)splice(focusPos-2,1,'');
            else if(n>1)splice(0,1,'');
          }else{
            if(!caretEnd&&n>1)splice((focusPos||1)-1,1,'');
          }
        }catch(err){toast(err.message,true)}
        return;
      }

      // Insert / Overwrite single valid base or amino acid letter
      if(e.key.length===1&&e.key!==' '){
        if(isValidSingleKey(e.key,doc)){
          e.preventDefault();
          try{
            const ch=e.key;
            if(range){
              splice(range.start-1,range.end-range.start+1,ch);
              window.getSelection()?.removeAllRanges();
            }else if(overwrite&&!caretEnd){
              splice((focusPos||1)-1,1,ch);
            }else{
              const pos0=caretEnd?n:Math.max(0,(focusPos||1)-1);
              splice(pos0,0,ch);
            }
          }catch(err){toast(err.message,true)}
        }else if(/^[A-Za-z]$/.test(e.key)){
          e.preventDefault();
          const kind=alphabetKind(doc);
          toast(kind==='protein'?'Use amino acid letters (A–Z) or *.':'DNA/RNA sequences accept IUPAC letters (A, C, G, T/U, N…).',true);
        }
      }
    });

    // Direct Paste (Ctrl+V / Cmd+V) in Sequence view
    document.addEventListener('paste',e=>{
      if(tab!=='sequence'||!doc?.sequence)return;
      if(document.querySelector('dialog[open]'))return;
      if(e.target.closest?.('input,textarea,select,[contenteditable]'))return;
      const text=e.clipboardData?.getData('text/plain');
      if(!text)return;
      e.preventDefault();
      try{
        const clean=validateText(text,doc,false);
        const range=annotationRange();
        if(range){
          splice(range.start-1,range.end-range.start+1,clean,'Pasted '+fmt(clean.length)+' '+unit(doc)+' replacing '+fmt(range.start)+'..'+fmt(range.end)+'.');
          window.getSelection()?.removeAllRanges();
        }else{
          const pos0=caretEnd?doc.sequence.length:Math.max(0,(focusPos||1)-1);
          splice(pos0,0,clean,'Pasted '+fmt(clean.length)+' '+unit(doc)+' at position '+fmt(pos0+1)+'.');
        }
      }catch(err){toast(err.message,true)}
    });

    // Direct Cut (Ctrl+X / Cmd+X) in Sequence view
    document.addEventListener('cut',e=>{
      if(tab!=='sequence'||!doc?.sequence)return;
      if(document.querySelector('dialog[open]'))return;
      if(e.target.closest?.('input,textarea,select,[contenteditable]'))return;
      const range=annotationRange();
      if(!range)return;
      e.preventDefault();
      const seq=doc.sequence.slice(range.start-1,range.end);
      if(e.clipboardData)e.clipboardData.setData('text/plain',seq);
      try{
        splice(range.start-1,range.end-range.start+1,'','Cut '+fmt(seq.length)+' '+unit(doc)+' ('+fmt(range.start)+'..'+fmt(range.end)+').');
        window.getSelection()?.removeAllRanges();
      }catch(err){toast(err.message,true)}
    });
  }

  return {
    bindEvents,
    splice,
    replaceEntireSequence,
    reverseComplement,
    rotateOrigin,
    toggleTopology,
    changeCase,
    undo,
    redo,
    revertToOriginal,
    isDirty,
    canUndo,
    canRedo,
    lastEditTime,
    markExported,
    openEditDialog,
    syncEditToolbar,
    exportFasta,
    exportGenBank,
    get overwrite(){return overwrite},
    set overwrite(v){overwrite=!!v;syncEditToolbar()},
    get caretEnd(){return caretEnd},
    set caretEnd(v){caretEnd=!!v}
  };
})();
