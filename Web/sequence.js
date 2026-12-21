'use strict';
let perLine=50,matchStart=-1,matchText='',sequenceFrame=0;
const trackHeight=23,trackLimit=4;
let matches=[];
function clearSequenceMatch(){
  matchStart=-1;matchText='';matches=[];
  if($('seqMatchCount'))$('seqMatchCount').textContent='';
}
function nextMatch(){sequenceFind(1)}
function findAllMatches(word){
  const hits=[];
  if(!word)return hits;
  const text=doc.sequence.toUpperCase();
  let idx=text.indexOf(word,0);
  while(idx>=0&&hits.length<5000){hits.push(idx);idx=text.indexOf(word,idx+1)}
  return hits;
}

function sequenceFind(dir=1){
  const input=$('findText');
  if(!input)return;
  const word=input.value.trim().toUpperCase();
  if(!word){input.focus();return}
  if(word!==matchText){
    matchText=word;
    matches=findAllMatches(word);
    matchStart=-1;
  }
  if(!matches.length){
    matchStart=-1;
    if($('seqMatchCount'))$('seqMatchCount').textContent='0';
    renderRows();
    toast('Text not found in the stored sequence.');
    return;
  }
  let nextIdx=0;
  if(dir>0){
    const after=matches.findIndex(p=>p>matchStart);
    nextIdx=after>=0?after:0;
  }else{
    let before=-1;
    for(let k=matches.length-1;k>=0;k--)if(matches[k]<matchStart){before=k;break}
    nextIdx=before>=0?before:matches.length-1;
  }
  matchStart=matches[nextIdx];
  if($('seqMatchCount'))$('seqMatchCount').textContent=(nextIdx+1)+'/'+fmt(matches.length);
  jumpTo(matchStart+1,true);
}

// Track labels live in a separate layer. Group spacing is CSS-only, so a
// text offset within .letters is always an offset in the stored record.
function selectedRange(){
  const s=window.getSelection(),text=$('sequenceText');
  if(!text||!s||s.rangeCount!==1||s.isCollapsed)return null;
  function offset(node,index){
    if(!text.contains(node))return null;
    const element=node.nodeType===Node.TEXT_NODE?node.parentElement:node;
    const letters=element.closest('.letters');
    if(!letters)return null;
    const prefix=document.createRange();
    prefix.selectNodeContents(letters);prefix.setEnd(node,index);
    return +letters.dataset.start+prefix.toString().length;
  }
  const r=s.getRangeAt(0);
  const left=offset(r.startContainer,r.startOffset),right=offset(r.endContainer,r.endOffset);
  return left!==null&&right!==null&&left<right&&right<=doc.sequence.length?{start:left+1,end:right}:null;
}

// Clicking a menu can collapse the native selection. Use the same explicit
// range as the selection bar until a click in the text or Escape clears it.
function annotationRange(){
  const {selStart,selEnd}=SnapGene.layers;
  return selectedRange()||(selStart&&selEnd?{start:Math.min(selStart,selEnd),end:Math.max(selStart,selEnd)}:null);
}
document.addEventListener('selectionchange',()=>{
  const text=$('sequenceText');
  if(!text||$('annotationDialog').open)return;
  const range=selectedRange(),selection=window.getSelection();
  if(!range&&!(selection?.isCollapsed&&text.contains(selection.anchorNode)))return;
  SnapGene.layers.selStart=range?.start||0;
  SnapGene.layers.selEnd=range?.end||0;
  SnapGene.updateSelectionBar();
});
// Shift-click extends from the focused position, including across virtual rows.
document.addEventListener('mousedown',event=>{
  const line=event.target.closest?.('#sequenceText .letters');
  if(!line||event.button!==0||!event.shiftKey||!focusPos)return;
  event.preventDefault();
  const column=Math.floor((event.clientX-line.getBoundingClientRect().left)/$('sequenceRows').layout.cell);
  const index=column-Math.floor((column+1)/(prefs.group+1));
  window.getSelection()?.removeAllRanges();
  SnapGene.layers.selStart=focusPos;
  SnapGene.layers.selEnd=+line.dataset.start+Math.min(line.textContent.length,Math.max(1,index+1));
  SnapGene.updateSelectionBar();
});
function highlightSequenceRange(){
  const {selStart,selEnd}=SnapGene.layers;
  const left=Math.min(selStart,selEnd)-1,right=Math.max(selStart,selEnd);
  for(const line of document.querySelectorAll('#sequenceText .letters')){
    const start=+line.dataset.start;
    const l=Math.max(0,left-start),r=Math.min(perLine,right-start);
    if(l>=r){line.style.removeProperty('background');continue}
    // The browser selection disappears on a tab switch or menu click.
    const x=sequenceColumn(l),w=sequenceColumn(r-1)+1-x;
    line.style.background=`linear-gradient(var(--pale),var(--pale)) ${x}ch 0 / ${w}ch 100% no-repeat`;
  }
}
function updateAnnotationButton(){
  const button=$('addAnnotation');
  if(!button)return;
  highlightSequenceRange();
  const range=annotationRange();
  const label=range?'Annotate '+posLabel(range):'Add annotation';
  button.querySelector('span').textContent=label;
  button.setAttribute('aria-label',label);
  button.title=range?label:'Add annotation to the selected letters';
}

function sequenceView(){SnapGene.sequenceView()}

// Sweep sorted half-open intervals. Each segment is visited twice regardless
// of how many lines it spans. Prefix heights give an exact scroll target.
function sequenceLayout(n){
  const layers=SnapGene.sequenceLayers();
  const intervals=[];
  for(const i of SnapGene.layers.showFeatures?visible:[]){
    for(const seg of doc.features[i].segments){
      if(seg.kind==='gap')continue;
      for(const [l,r] of bounds(seg,n))intervals.push({l,r,i,seg});
    }
  }
  intervals.sort((a,b)=>a.l-b.l||b.r-a.r);
  const ends=intervals.map(v=>v.r).sort((a,b)=>a-b);
  const rows=Math.ceil(n/perLine),ys=new Uint32Array(rows+1);
  let start=0,finish=0;
  for(let row=0;row<rows;row++){
    const end=(row+1)*perLine;
    let peak=start-finish;
    while(start<intervals.length&&intervals[start].l<end){
      while(ends[finish]<=intervals[start].l)finish++;
      peak=Math.max(peak,++start-finish);
    }
    while(ends[finish]<=end)finish++;
    ys[row+1]=ys[row]+layers.base+trackHeight*Math.min(peak,trackLimit+1);
  }
  const height=ys[rows];
  // Keep scroll geometry below the browser's maximum CSS element height.
  const physical=Math.min(height,12000000);
  function rowAt(y){
    let lo=0,hi=rows;
    while(lo+1<hi){
      const mid=(lo+hi)>>1;
      if(ys[mid]<=y)lo=mid;else hi=mid;
    }
    return lo;
  }
  return {ys,layers,intervals,rows,height,physical,rowAt,scale:1};
}
function resizeSequence(){
  const box=$('surface'),el=$('sequenceRows');
  if(!el||tab!=='sequence')return;
  const old=el.layout;
  let anchor=0,offset=0;
  if(old){
    const y=box.scrollTop*old.scale;
    const oldRow=Math.min(old.rows-1,Math.max(0,Math.floor((focusPos-1)/perLine)));
    const spot=old.ys[oldRow]-y;
    if(focusPos&&spot>=0&&spot<old.viewport){
      anchor=Math.min(doc.sequence.length-1,Math.max(0,focusPos-1));
      offset=spot*box.clientHeight/old.viewport;
    }else{
      anchor=Math.min(doc.sequence.length-1,old.rowAt(y)*perLine);
      offset=old.ys[Math.min(old.rows-1,Math.floor(anchor/perLine))]-y;
    }
  }
  const ruler=document.createElement('div');
  ruler.style.cssText='position:absolute;width:100ch;visibility:hidden';
  el.append(ruler);
  const cell=ruler.getBoundingClientRect().width/100||prefs.letters*.61;
  ruler.remove();
  const gutter=Math.max(50,fmt(doc.sequence.length).length*7+18);
  el.style.setProperty('--gutter',gutter+'px');
  const columns=Math.max(1,Math.floor((box.clientWidth-gutter-20)/cell));
  perLine=columns<prefs.group?columns:Math.min(120,Math.floor((columns+1)/(prefs.group+1))*prefs.group);
  const layout=el.layout=sequenceLayout(doc.sequence.length);
  layout.cell=cell;
  layout.viewport=Math.max(1,box.clientHeight-($('seqMinimapWrap')?.offsetHeight||0));
  el.style.setProperty('--text-top',layout.layers.top+'px');
  el.style.setProperty('--lanes-top',(layout.layers.base-5)+'px');
  el.style.height=layout.physical+'px';
  if(layout.height>layout.physical)layout.scale=(layout.height-layout.viewport)/(layout.physical-layout.viewport);
  box.scrollTop=(layout.ys[Math.floor(anchor/perLine)]-offset)/layout.scale;
  renderRows();
}
function jumpTo(p,keepMatch=false){
  if(!Number.isInteger(p)||p<1||p>doc.sequence.length){toast('Enter a position from 1 to '+fmt(doc.sequence.length)+'.',true);return}
  if(!keepMatch)clearSequenceMatch();
  focusPos=p;$('position').value=p;
  const box=$('surface'),{ys,scale,viewport,layers}=$('sequenceRows').layout;
  box.scrollTop=Math.max(0,ys[Math.floor((p-1)/perLine)]-viewport/2+layers.top+12)/scale;
  renderRows();
}
function sequenceColumn(i){return i+Math.floor(i/prefs.group)}
function trackButton(v,begin,end,lane,next,cell,first){
  const a=doc.features[v.i],s=v.seg;
  const l=Math.max(v.l,begin),r=Math.min(v.r,end);
  const x=sequenceColumn(l-begin),w=sequenceColumn(r-begin-1)+1-x;
  const after=(sequenceColumn(next-begin)-x-w)*cell;
  const before=first&&after<=60&&x*cell>60;
  const free=before?x*cell:after;
  const outside=w*cell<56&&free>60;
  const left=l===s.start-1&&(a.direction===2||a.direction===3);
  const right=r===s.end&&(a.direction===1||a.direction===3);
  const color=segmentTint(v.i,s);
  const label=short(a.name.slice(0,150),120);
  const title=[label,arrow(a),posLabel(s),short((s.label||'').slice(0,150),120)].filter(Boolean).join(' ');
  return `<button class="seqTrack seqFeatBar${outside?' external':''}${outside&&before?' before':''}${left?' leftTip':''}${right?' rightTip':''}" data-feature="${v.i}" data-start="${l+1}" data-end="${r}"
    aria-label="${esc(title)}" title="${esc(title)}" aria-pressed="${v.i===selected}"
    style="left:${x}ch;width:${w}ch;top:${lane*trackHeight}px;--c:${color};--free:${Math.floor(free-10)}px"><span>${esc(label)}${arrow(a)?' '+arrow(a):''}</span></button>`;
}
function sequenceLine(row,active,layout){
  const begin=row*perLine,end=Math.min(doc.sequence.length,begin+perLine);
  const dense=layout.ys[row+1]-layout.ys[row]>layout.layers.base+trackLimit*trackHeight;
  const lanes=Array.from({length:trackLimit},()=>[]),coverage=Array(end-begin);
  let tracks='',hidden=0;
  const hits=active.filter(v=>v.l<end&&v.r>begin);
  // Keep a selected track visible even when the row has thousands of overlaps.
  if(dense&&selected!==null)hits.sort((a,b)=>Number(b.i===selected)-Number(a.i===selected));
  for(const v of hits){
    const l=Math.max(begin,v.l),r=Math.min(end,v.r);
    const lane=lanes.find(list=>!list.length||list.at(-1).r<=l);
    if(!lane){hidden++;continue}
    lane.push(v);
    for(let j=l;j<r;j++)if(!coverage[j-begin]||v.i===selected)coverage[j-begin]=v;
  }
  lanes.forEach((list,k)=>list.forEach((v,j)=>{
    tracks+=trackButton(v,begin,end,k,list[j+1]?.l??begin+perLine,layout.cell,j===0);
  }));
  if(hidden)tracks+=`<button class="seqMore" title="Search all annotations on this line" data-track-row="${row}" style="top:${trackLimit*trackHeight}px">+${fmt(hidden)} more · View all on this line</button>`;
  const {before,after,cuts}=layout.layers.line(begin,end,layout.cell);
  let letters='',previous='',close='';
  for(let j=begin;j<end;j++){
    const v=coverage[j-begin],chosen=v&&v.i===selected;
    const found=matchStart>=0&&j>=matchStart&&j<matchStart+matchText.length;
    const style=(j+1===focusPos?'spot ':'')+(found?'match ':'')+(cuts.has(j)?'seqEnzCut ':'')+(v?'under':'');
    const space=j>begin&&(j-begin)%prefs.group===0;
    if(j===begin||space||previous!==style||v!==coverage[j-begin-1]){
      const tag=chosen?'mark':'span';
      letters+=close+`<${tag} class="${style}${space?' groupStart':''}"${v?' data-feature="'+v.i+'" style="--c:'+segmentTint(v.i,v.seg)+'"':''}>`;
      close='</'+tag+'>';previous=style;
    }
    letters+=esc(doc.sequence[j]);
  }
  return {letters:letters+close,tracks,before,after};
}
function renderRows(){
  const el=$('sequenceRows');
  if(tab!=='sequence'||!el?.layout)return;
  const layout=el.layout,box=$('surface'),text=$('sequenceText'),tracks=$('sequenceTracks');
  SnapGene.updateMinimapViewport();
  const y=box.scrollTop*layout.scale;
  const from=Math.max(0,layout.rowAt(y)-3),to=Math.min(layout.rows,layout.rowAt(y+layout.viewport)+4);
  const state=[selected,focusPos,matchStart,matchText].join('/');
  if(state!==layout.state){
    text.replaceChildren();tracks.replaceChildren();layout.state=state;
  }
  // Reuse existing lines while scrolling. Pin both selection endpoints so
  // extending a selection outside the viewport does not lose its anchor.
  const selection=window.getSelection();
  const retained=new Map();
  for(const line of [...text.children]){
    const row=+line.dataset.row;
    if(row>=from&&row<to)retained.set(row,line);
    else if(!selection.isCollapsed&&(line.contains(selection.anchorNode)||line.contains(selection.focusNode))){
      line.style.top=line.tracks.style.top=(row<from?-200:layout.physical)+'px';
    }else{line.tracks.remove();line.remove()}
  }
  let active;
  let before=text.firstElementChild;
  while(before&&+before.dataset.row<from)before=before.nextElementSibling;
  for(let row=from;row<to;row++){
    let line=retained.get(row);
    if(!line){
      active??=layout.intervals.filter(v=>v.l<to*perLine&&v.r>from*perLine);
      const html=sequenceLine(row,active,layout),begin=row*perLine;
      line=document.createElement('div');
      line.className='seqRow';line.dataset.row=row;
      line.toggleAttribute('data-alt',row%2===1);
      line.innerHTML=`<span class="letters" data-start="${begin}">${html.letters}</span>`;
      line.style.height=layout.ys[row+1]-layout.ys[row]+'px';
      const labels=line.tracks=document.createElement('div');
      labels.className='seqLabels';
      labels.innerHTML=`<div class="seqBefore">${html.before}</div>
        <span class="seqPos">${fmt(begin+1)}</span><div class="seqAfter">${html.after}</div>
        <div class="seqLanes">${html.tracks}</div>`;
      text.insertBefore(line,before);tracks.insertBefore(labels,before?.tracks||null);
    }else before=line.nextElementSibling;
    const at=Math.round(layout.ys[row]-y+box.scrollTop);
    line.style.top=line.tracks.style.top=at+'px';
  }
  highlightSequenceRange();
}
function chooseTrack(row){
  const begin=row*perLine,end=Math.min(doc.sequence.length,begin+perLine);
  const starts=new Map();
  for(const v of $('sequenceRows').layout.intervals){
    if(v.l<end&&v.r>begin&&!starts.has(v.i))starts.set(v.i,Math.max(v.l,begin)+1);
  }
  const ids=[...starts.keys()];
  const menu=document.createElement('dialog');
  menu.id='trackPicker';menu.setAttribute('aria-label','Annotations on this line');
  menu.innerHTML=`<div class="row"><h2>Positions ${fmt(begin+1)}–${fmt(end)}</h2><div class="grow"></div><button class="bare" aria-label="Close" id="closeTrackPicker"><i>${icon('x')}</i></button></div>
    <input type="search" placeholder="Find an annotation" aria-label="Find an annotation on this line">
    <div class="trackResults"></div><div class="row"><button id="trackPrevious">Previous</button><small class="grow"></small><button id="trackNext">Next</button></div>`;
  $('surface').append(menu);
  const search=menu.querySelector('input'),results=menu.querySelector('.trackResults');
  let offset=0;
  function update(){
    const q=search.value.trim().toLowerCase();
    const matches=ids.filter(i=>doc.features[i].name.toLowerCase().includes(q));
    results.innerHTML=matches.slice(offset,offset+50).map(i=>`<button data-track-choice data-feature="${i}" data-start="${starts.get(i)}">${dot(i)}<span class="ellipsis">${esc(doc.features[i].name)}</span></button>`).join('');
    results.scrollTop=0;
    menu.querySelector('small').textContent=matches.length?`${fmt(offset+1)}–${fmt(Math.min(offset+50,matches.length))} of ${fmt(matches.length)}`:'No matches';
    $('trackPrevious').disabled=!offset;$('trackNext').disabled=offset+50>=matches.length;
  }
  search.oninput=()=>{offset=0;update()};
  $('trackPrevious').onclick=()=>{offset-=50;update()};
  $('trackNext').onclick=()=>{offset+=50;update()};
  menu.onclick=e=>{if(e.target.closest('[data-feature],#closeTrackPicker'))menu.close()};
  menu.onkeydown=e=>e.stopPropagation();
  menu.onclose=()=>menu.remove();
  update();menu.showModal();
}
