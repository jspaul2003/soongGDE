'use strict';
let perLine=50,matchStart=-1,matchText='',sequenceFrame=0;
const sequenceBase=38,trackHeight=23,trackLimit=4;
function nextMatch(){
  const word=$('findText').value.trim().toUpperCase();
  if(!word){$('findText').focus();return}
  const text=doc.sequence.toUpperCase();
  let start=text.indexOf(word,word===matchText?matchStart+1:0);
  if(start<0&&word===matchText)start=text.indexOf(word);
  if(start<0){matchStart=-1;matchText='';renderRows();toast('Text not found in the stored sequence.');return}
  matchStart=start;matchText=word;jumpTo(start+1,true);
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

document.addEventListener('selectionchange',()=>{
  const button=$('addAnnotation');
  if(!button)return;
  const range=selectedRange();
  const label=range?'Annotate '+posLabel(range):'Add annotation';
  button.querySelector('span').textContent=label;
  button.setAttribute('aria-label',label);
  button.title=range?label:'Add annotation to the selected letters';
});

function sequenceView(){
  if($('sequenceRows')){resizeSequence();return}
  matchStart=-1;matchText='';
  $('tools').innerHTML=`<h2 class="hideCompact">Sequence</h2>
    <button id="addAnnotation" data-annotate="new" aria-label="Add annotation" title="Add annotation to the selected letters"><i>${icon('plus')}</i><span>Add annotation</span></button>
    <div class="grow"></div><input id="findText" type="search" maxlength="500" placeholder="Find text" aria-label="Find text in stored sequence">
    <button id="findNext" title="Find next">Next</button><label for="position">Position</label><input id="position" aria-label="Position" value="${focusPos||1}" inputmode="numeric"><button id="go" class="primary">Go</button>`;
  const box=$('surface');
  box.innerHTML='<div id="sequenceRows"><div id="sequenceText"></div><div id="sequenceTracks"></div></div>';
  $('sequenceTracks').onclick=e=>{
    const more=e.target.closest('[data-track-row]');
    if(more)chooseTrack(+more.dataset.trackRow);
  };
  box.onscroll=()=>{
    if(!sequenceFrame)sequenceFrame=requestAnimationFrame(()=>{sequenceFrame=0;renderRows()});
  };
  resizeSequence();
  if(focusPos)jumpTo(focusPos);
}

// Sweep sorted half-open intervals. Each segment is visited twice regardless
// of how many lines it spans. Prefix heights give an exact scroll target.
function sequenceLayout(n){
  const intervals=[];
  for(const i of visible){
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
    ys[row+1]=ys[row]+sequenceBase+trackHeight*Math.min(peak,trackLimit+1);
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
  return {ys,intervals,rows,height,physical,rowAt,scale:1};
}
function resizeSequence(){
  const box=$('surface'),el=$('sequenceRows');
  if(!el)return;
  const old=el.layout;
  let anchor=0,offset=0;
  if(old){
    const y=box.scrollTop*old.scale;
    const spot=old.ys[Math.floor((focusPos-1)/perLine)]-y;
    if(focusPos&&spot>=0&&spot<old.viewport){
      anchor=focusPos-1;
      offset=spot*box.clientHeight/old.viewport;
    }else{
      anchor=old.rowAt(y)*perLine;
      offset=old.ys[anchor/perLine]-y;
    }
  }
  const ruler=document.createElement('div');
  ruler.style.cssText='position:absolute;width:100ch;visibility:hidden';
  el.append(ruler);
  const cell=ruler.getBoundingClientRect().width/100||prefs.letters*.61;
  ruler.remove();
  const gutter=Math.max(50,fmt(doc.sequence.length).length*7+18);
  el.style.setProperty('--gutter',gutter+'px');
  const columns=Math.max(1,Math.floor((box.clientWidth-gutter-12)/cell));
  perLine=columns<prefs.group?columns:Math.min(120,Math.floor((columns+1)/(prefs.group+1))*prefs.group);
  const layout=el.layout=sequenceLayout(doc.sequence.length);
  layout.cell=cell;layout.viewport=box.clientHeight;
  el.style.height=layout.physical+'px';
  if(layout.height>layout.physical)layout.scale=(layout.height-box.clientHeight)/(layout.physical-box.clientHeight);
  box.scrollTop=(layout.ys[Math.floor(anchor/perLine)]-offset)/layout.scale;
  renderRows();
}
function jumpTo(p,keepMatch=false){
  if(!Number.isInteger(p)||p<1||p>doc.sequence.length){toast('Enter a position from 1 to '+fmt(doc.sequence.length)+'.',true);return}
  if(!keepMatch){matchStart=-1;matchText=''}
  focusPos=p;$('position').value=p;
  const box=$('surface'),{ys,scale}=$('sequenceRows').layout;
  box.scrollTop=Math.max(0,ys[Math.floor((p-1)/perLine)]-box.clientHeight/2+sequenceBase/2)/scale;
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
  return `<button class="seqTrack${outside?' external':''}${outside&&before?' before':''}${left?' leftTip':''}${right?' rightTip':''}" data-feature="${v.i}" data-start="${l+1}" data-end="${r}"
    aria-label="${esc(title)}" title="${esc(title)}" aria-pressed="${v.i===selected}"
    style="left:${x}ch;width:${w}ch;top:${lane*trackHeight}px;--c:${color};--free:${Math.floor(free-10)}px"><span>${esc(label)}${arrow(a)?' '+arrow(a):''}</span></button>`;
}
function sequenceLine(row,active,layout){
  const begin=row*perLine,end=Math.min(doc.sequence.length,begin+perLine);
  const dense=layout.ys[row+1]-layout.ys[row]>sequenceBase+trackLimit*trackHeight;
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
  let letters='',previous='',close='';
  for(let j=begin;j<end;j++){
    const v=coverage[j-begin],chosen=v&&v.i===selected;
    const found=matchStart>=0&&j>=matchStart&&j<matchStart+matchText.length;
    const style=(j+1===focusPos?'spot ':'')+(found?'match ':'')+(v?'under':'');
    const space=j>begin&&(j-begin)%prefs.group===0;
    if(j===begin||space||previous!==style||v!==coverage[j-begin-1]){
      const tag=chosen?'mark':'span';
      letters+=close+`<${tag} class="${style}${space?' groupStart':''}"${v?' data-feature="'+v.i+'" style="--c:'+segmentTint(v.i,v.seg)+'"':''}>`;
      close='</'+tag+'>';previous=style;
    }
    letters+=esc(doc.sequence[j]);
  }
  return {letters:letters+close,tracks};
}
function renderRows(){
  const el=$('sequenceRows');
  if(tab!=='sequence'||!el?.layout)return;
  const layout=el.layout,box=$('surface'),text=$('sequenceText'),tracks=$('sequenceTracks');
  const y=box.scrollTop*layout.scale;
  const from=Math.max(0,layout.rowAt(y)-3),to=Math.min(layout.rows,layout.rowAt(y+box.clientHeight)+4);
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
      labels.innerHTML=`<span class="seqPos">${fmt(begin+1)}</span>${html.tracks}`;
      text.insertBefore(line,before);tracks.insertBefore(labels,before?.tracks||null);
    }else before=line.nextElementSibling;
    const at=Math.round(layout.ys[row]-y+box.scrollTop);
    line.style.top=at+'px';line.tracks.style.top=at+sequenceBase-6+'px';
  }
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
