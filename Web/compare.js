'use strict';

const compareView=(()=>{
  const preferences=new WeakMap();
  const perPage=15;
  const demo=['North','South','East','West'].map((title,i)=>{
    const letters=Array(114).fill('N');
    for(const gap of [[24,79],[12,79,80],[12,13,48,91],[12,48,49,73,91]][i])letters[gap]='-';
    return {title,letters:letters.join(''),key:i,group:'Example'};
  });

  function records(){
    const list=[];
    for(const d of docs){
      if(d===sample||!d.sequence)continue;
      for(const [i,r] of (d.members?.length?d.members:[d]).entries()){
        const title=d.members?.length?d.name+' · '+(i+1)+' · '+short(currentLabel(d,i).slice(0,180),130):
          AnnotationEdits.info(d)?.title||d.name;
        list.push({key:d.id+'@'+i,title,letters:r.sequence});
      }
    }
    return list;
  }

  function selector(state,available,run){
    const panel=$('compareContent');
    const count=available.length;
    panel.innerHTML=`<div class="comparePick">
      <h2>Choose records</h2><p class="muted">Select a reference and up to ${Alignment.maxRows-1} other open records.
      Comparisons use the stored order and ignore letter case.</p>
      <div class="row"><input id="compareSearch" type="search" placeholder="Find a file or record" aria-label="Find a file or record">
      <button id="compareOpen">Open files</button></div>
      <div id="compareChoices"></div>
      <div class="row"><button id="compareMore" hidden>Show more</button><span id="compareCount" class="muted"></span>
      <div class="grow"></div><button id="compareClear" class="bare">Clear</button></div>
      <div class="compareActions">
        <label>Method <select id="compareMethod"><option value="align">Global alignment</option><option value="stored">Use existing columns</option></select></label>
        <button id="compareRun" class="primary">Compare</button>
      </div><p id="compareHelp" class="muted"></p><p id="compareIssue" role="alert" hidden class="warning"></p>
    </div>`;
    const selected=new Set(state.keys);
    let reference=state.reference,limit=60,matching=available;
    const method=$('compareMethod'),choices=$('compareChoices');
    method.value=state.method;
    function update(){
      $('compareRun').disabled=selected.size<2;
      $('compareCount').textContent=fmt(selected.size)+' selected · '+fmt(count)+' available';
      $('compareHelp').textContent=method.value==='align'?
        'Pairwise global edit distance against one reference. Existing gaps are removed. Up to 250,000 letters per row, with a combined calculation limit.':
        'Keep the supplied column positions. All selected rows must have equal width. Dots and hyphens are gaps.';
      $('compareIssue').hidden=true;
      for(const row of choices.querySelectorAll('[data-choice]')){
        const key=matching[+row.dataset.choice].key;
        row.querySelector('[type=checkbox]').checked=selected.has(key);
        row.querySelector('[type=radio]').checked=key===reference;
      }
      state.keys=Array.from(selected);
      state.reference=reference;
      state.method=method.value;
    }
    function show(){
      const needle=$('compareSearch').value.trim().toLowerCase();
      matching=needle?available.filter(r=>r.title.toLowerCase().includes(needle)):available;
      choices.innerHTML=matching.length?`<table>
        <thead><tr><th>Include</th><th>Record</th><th>Length</th><th>Reference</th></tr></thead>
        <tbody>${matching.slice(0,limit).map((r,i)=>`<tr data-choice="${i}">
        <td><input type="checkbox" id="pick${i}" aria-label="Include ${esc(r.title)}"></td>
        <td><label for="pick${i}">${esc(r.title)}</label></td>
        <td>${fmt(r.letters.length)}</td>
        <td><input type="radio" name="reference" aria-label="Use ${esc(r.title)} as reference"></td></tr>`).join('')}</tbody></table>`:
        '<p class="blank">'+(count?'No matching records.':'Open a file with two records, or two separate files. You can also open a saved alignment.')+'</p>';
      $('compareMore').hidden=limit>=matching.length;
      update();
    }
    function problem(message){
      $('compareIssue').textContent=message;
      $('compareIssue').hidden=false;
    }
    choices.onchange=e=>{
      const key=matching[+e.target.closest('[data-choice]').dataset.choice].key;
      if(e.target.checked){
        if(!selected.has(key)&&selected.size>=Alignment.maxRows){
          update();problem('Select at most '+Alignment.maxRows+' records.');return;
        }
        selected.add(key);
        if(e.target.type==='radio'||!reference)reference=key;
      }else{
        selected.delete(key);
        if(reference===key)reference=selected.values().next().value;
      }
      update();
    };
    $('compareSearch').oninput=()=>{limit=60;show()};
    $('compareClear').onclick=()=>{selected.clear();reference=null;update()};
    $('compareMore').onclick=()=>{limit+=60;show()};
    $('compareOpen').onclick=()=>native('open');
    method.onchange=update;
    $('compareRun').onclick=()=>{
      state.column=null;state.page=0;
      try{run()}catch(error){problem(error.message)}
    };
    show();
  }

  function result(state,summary,method,changeRows){
    const {rows,width,differences,counts,changed,called}=summary;
    const ref=rows[0],panel=$('compareContent');
    state.column=Math.min(width-1,Math.max(0,state.column??differences.indexOf(1)));
    const pages=Math.ceil((rows.length-1)/perPage);
    state.page=Math.min(pages-1,state.page||0);
    panel.innerHTML=`<div class="compareHead">
      <div><h2>${rows.length===2?'Pairwise':'Multiple'} alignment</h2>
      <p class="muted">${esc(method)}</p></div>
      ${changeRows?'<button id="changeRows">Change rows</button>':''}
      <button id="compareExport">Export summary</button>
    </div>
    <div class="compareMetrics">${[[rows.length,'Rows'],[width,'Columns'],[changed,'Differing columns'],[called,'Majority calls']].map(([n,label])=>
      `<div><b>${fmt(n)}</b><span>${label}</span></div>`).join('')}</div>
    <div class="compareBox">
      <div class="compareBar">
        <label>Column <input id="compareColumn" inputmode="numeric" aria-label="Alignment column"></label>
        <span class="muted" id="comparePosition"></span><div class="grow"></div>
        <div class="group">
          <button id="previousChange" title="Previous difference" aria-label="Previous difference"><i>${icon('next')}</i></button>
          <button id="nextChange">Next difference <i>${icon('next')}</i></button>
        </div>
      </div>
      <div class="diffOverview"><svg viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true"></svg>
        <input aria-label="Move through alignment columns" type="range" id="compareSlider" min="1" max="${width}">
      </div>
      <div id="compareGrid" class="selectable"></div>
      <div class="compareLegend"><span><b>A</b> Difference</span><span>– Gap</span>
        <span>· No majority</span><div class="grow"></div><span id="compareSpan"></span></div>
    </div>
    <p class="muted compareExplain">The consensus uses a strict majority of all rows, including gaps. Matching is case-insensitive and treats other symbols literally.
      Both-gap columns are excluded from pair identity.</p>
    <div class="compareHead"><h2>Compared with ${esc(short(ref.title,50))}</h2>
      <div class="row" ${pages>1?'':'hidden'}><button id="comparePrevPage">Previous</button>
      <span id="comparePage"></span><button id="compareNextPage">Next</button></div>
    </div><div id="compareStats"></div>`;
    if(changeRows)$('changeRows').onclick=changeRows;
    $('compareExport').onclick=()=>{
      const content={method,columns:width,differingColumns:changed,majorityColumns:called,
        reference:ref.title,rows:rows.map((r,i)=>({title:r.title,...counts[i]}))};
      native('save',{ext:'json',name:pageFile(doc)+' comparison',content:JSON.stringify(content,null,2)});
    };
    const svg=panel.querySelector('.diffOverview svg');
    const bins=Math.min(300,width),bars=new Uint32Array(bins);
    for(let j=0;j<width;j++)if(differences[j])bars[Math.floor(j*bins/width)]++;
    const highest=Math.max(1,...bars);
    svg.innerHTML=Array.from(bars,(n,i)=>n?`<rect x="${300*i/bins}" y="${24-22*n/highest}" width="${300/bins}" height="${22*n/highest}"/>`:'').join('');
    const grid=$('compareGrid'),slider=$('compareSlider'),column=$('compareColumn');
    let from,shown;
    function draw(){
      const c=state.column;
      const amount=Math.max(1,Math.min(width,120,Math.floor((grid.clientWidth-grid.clientWidth*.25-16)/13)));
      from=Math.max(0,Math.min(width-amount,c-Math.floor(amount/2)));
      const to=from+amount;
      const letters=(text,reference=false)=>Array.from(text,(v,i)=>{
        const changed=v!==ref.letters[from+i];
        return `<span data-col="${i}" class="${reference?'':changed?'diff':''} ${from+i===c?'cursor':''}">${esc(v)}</span>`;
      }).join('');
      const row=(r,reference)=>`<div class="alignedRow ${reference?'reference':''}"><b class="ellipsis" title="${esc(r.title)}">
        ${reference?'<small>Ref</small> ':''}${esc(r.title)}</b><code>${letters(r.letters.slice(from,to),reference)}</code></div>`;
      grid.innerHTML=row(ref,true)+shown.map(r=>row(r,false)).join('')+
        '<div class="alignedRow consensus"><b>Consensus</b><code>'+letters(summary.consensus(from,to),true)+'</code></div>';
      column.value=slider.value=c+1;
      const pos=summary.refPosition(c);
      $('comparePosition').textContent=ref.letters[c]==='-'?(pos?'Gap after '+fmt(pos):'Leading gap'):'Reference '+fmt(pos);
      $('compareSpan').textContent=fmt(from+1)+'–'+fmt(to)+' of '+fmt(width);
      $('previousChange').disabled=$('nextChange').disabled=changed===0||changed===1&&differences[c]===1;
    }
    function page(i){
      state.page=i;
      const start=1+i*perPage;
      shown=rows.slice(start,start+perPage);
      $('comparePage').textContent=fmt(i+1)+' / '+fmt(pages);
      $('comparePrevPage').disabled=!i;
      $('compareNextPage').disabled=i+1===pages;
      $('compareStats').innerHTML=plainTable(['Row','Identity','Matches','Substitutions','Insertions','Deletions'],shown.map((r,j)=>{
        const s=counts[start+j],total=s.matches+s.substitutions+s.insertions+s.deletions;
        return [r.title,total?(100*s.matches/total).toFixed(1)+'%':'—',...Object.values(s).map(fmt)];
      }));
      draw();
    }
    function go(value){
      if(!Number.isInteger(value)||value<0||value>=width){
        column.value=state.column+1;toast('Enter a column from 1 to '+fmt(width)+'.',true);return;
      }
      state.column=value;draw();
    }
    function move(direction){
      const c=state.column;
      const next=direction>0?differences.indexOf(1,c+1):c>0?differences.lastIndexOf(1,c-1):-1;
      go(next!==-1?next:direction>0?differences.indexOf(1):differences.lastIndexOf(1));
    }
    grid.onclick=e=>{if(e.target.dataset.col&&window.getSelection().isCollapsed)go(from+Number(e.target.dataset.col))};
    column.onchange=()=>go(Number(column.value.replaceAll(',',''))-1);
    column.onkeydown=e=>{if(e.key==='Enter')column.blur()};
    slider.oninput=()=>go(+slider.value-1);
    $('previousChange').onclick=()=>move(-1);
    $('nextChange').onclick=()=>move(1);
    $('comparePrevPage').onclick=()=>page(state.page-1);
    $('compareNextPage').onclick=()=>page(state.page+1);
    page(state.page);
    const observer=new ResizeObserver(()=>{if(grid.isConnected)draw();else observer.disconnect()});
    observer.observe(grid);
  }

  return function compareView(){
    const groups=new Map();
    for(const r of doc===sample?demo:rowsOf(doc,'rows')){
      if(!groups.has(r.group))groups.set(r.group,[]);
      groups.get(r.group).push(r);
    }
    const sources=Array.from(groups),available=records();
    const current=doc.id+'@'+(doc.page||0);
    if(available.length){
      const index=available.findIndex(r=>r.key===current);
      if(index>0)available.unshift(...available.splice(index,1));
    }
    const keys=available.slice(0,2).map(r=>r.key);
    const state=preferences.get(doc)||{source:sources.length?0:-1,refIndex:0,method:'align',
      keys,reference:keys[0],page:0,column:null,ran:false,record:current};
    if(state.record!==current||state.keys.some(k=>!available.some(r=>r.key===k))||!state.keys.length){
      Object.assign(state,{keys,reference:keys[0],ran:false,record:current});
    }
    preferences.set(doc,state);
    $('tools').innerHTML=`<h2>Compare</h2>
      <select id="compareSource" aria-label="Comparison source">
        ${sources.map(([id],i)=>`<option value="${i}">${doc===sample?'Example alignment':'Saved group '+esc(id)}</option>`).join('')}
        <option value="-1">Open records</option>
      </select><div class="grow"></div><label id="refLabel">Reference <select id="compareRef"></select></label>`;
    $('surface').innerHTML='<div id="compareContent"></div>';
    const source=$('compareSource'),ref=$('compareRef');
    source.value=state.source;
    function pick(){
      state.ran=false;
      selector(state,available,run);
    }
    function run(){
      const rows=available.filter(r=>state.keys.includes(r.key));
      rows.sort((a,b)=>Number(b.key===state.reference)-Number(a.key===state.reference));
      const align=state.method==='align';
      const summary=Alignment.profile(align?Alignment.align(rows):rows);
      const method=align?'Global edit distance · unit costs'+(rows.length>2?' · aligned to one reference, insertions left-aligned':''):'Existing columns of open records';
      state.ran=true;
      result(state,summary,method,pick);
    }
    function render(){
      $('refLabel').hidden=state.source===-1;
      if(state.source===-1){
        if(state.ran)run();else pick();
        return;
      }
      const [,rows]=sources[state.source];
      ref.innerHTML=rows.map((r,i)=>`<option value="${i}">${i+1} · ${esc(short(r.title.slice(0,150),100))}</option>`).join('');
      ref.value=state.refIndex;
      const first=rows[state.refIndex];
      const method=doc===sample?'Illustrative rows with placeholder letters and gaps':'Saved columns · '+doc.kind;
      if(rows.length<2){
        $('compareContent').innerHTML='<p class="blank">This group has only one row. Select another group or compare open records.</p>';
        return;
      }
      result(state,Alignment.profile([first,...rows.filter(r=>r!==first)]),method);
    }
    source.onchange=()=>{
      Object.assign(state,{source:+source.value,refIndex:0,column:null,page:0});
      render();
    };
    ref.onchange=()=>{Object.assign(state,{refIndex:+ref.value,column:null,page:0});render()};
    render();
  };
})();
