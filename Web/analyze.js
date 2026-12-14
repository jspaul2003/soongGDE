'use strict';

const analyzeView=(()=>{
  const states=new WeakMap();
  const percent=value=>value===null?'—':(100*value).toFixed(1)+'%';
  const metric=(value,text)=>`<div><b>${esc(value)}</b><span>${esc(text)}</span></div>`;
  const track=value=>`<span class="fraction"><span style="width:${100*value}%"></span></span>`;

  function overview(stats,features,kind){
    const {rows,size,gaps,gc,other}=stats;
    const what=kind==='protein'?'Residues':'Letters';
    const types=features.types.slice(0,100);
    $('analysisBody').innerHTML=`
      <div class="compareMetrics">
        ${metric(fmt(size),what+' incl. gaps')}${metric(fmt(gaps),'Gaps')}
        ${kind==='nucleotide'?metric(percent(gc),'GC among resolved bases'):metric(fmt(rows.length),'Distinct symbols')}
        ${metric(percent(features.covered/size),'Annotated positions')}
      </div>
      <div class="analysisGrid">
        <section><h2>Composition</h2><p class="muted">Letter case is ignored. Frequencies include gaps.</p>
          ${rows.map(({letter,count})=>`<div class="letterCount"><b>${esc(letter)}</b>${track(count/size)}
            <span>${fmt(count)}</span><span>${percent(count/size)}</span></div>`).join('')}
          ${kind==='nucleotide'?`<p class="muted">${fmt(other)} ambiguous or other letters. GC excludes those letters and gaps.</p>`:''}
          ${kind==='letters'?'<p class="muted">The file does not specify an alphabet. Select Nucleotide above to see translation and codon usage.</p>':''}
        </section>
        <section><h2>Saved features</h2>
          <p class="muted">${fmt(features.total)} annotations cover ${fmt(features.covered)} positions.
          Overlapping segments count once. ${prefs.showHidden?'Hidden annotations are included.':'Hidden annotations are excluded.'}</p>
          ${types.map(([name,count],i)=>`<button data-category="${i}"><span class="ellipsis">${esc(name)}</span><span class="grow"></span>
            <span class="badge">${fmt(count)}</span><i>${icon('next')}</i></button>`).join('')}
          ${features.types.length>types.length?'<p class="muted">Showing the first 100 types.</p>':''}
          <p class="muted">${fmt(features.translations)} annotations include a saved translation.</p>
        </section>
      </div>`;
    for(const button of $('analysisBody').querySelectorAll('[data-category]')){
      button.onclick=()=>{
        typeFilter=types[+button.dataset.category][0];
        filter=$('filter').value='';
        $('typeChoice').value=typeFilter;
        refreshList();detail();showTab('features');
      };
    }
  }

  function tripletPage(state,letters,computed){
    const {length,offset,unknown,stops,tail,usage,symbol}=computed;
    const valid=length-unknown;
    const pageSize=120;
    const cursor=Math.min(Math.max(0,length-1),state.index);
    const page=Math.floor(cursor/pageSize),start=page*pageSize,end=Math.min(length,start+pageSize);
    const intro=`<div class="compareMetrics">
      ${metric(fmt(length),'Complete triplets')}${metric(fmt(unknown),'Unknown')}
      ${metric(fmt(stops),'Stop symbols')}${metric(fmt(tail),'Trailing letters')}
    </div>`;
    if(state.mode==='usage'){
      const entries=usage.filter(x=>state.all||x.count);
      $('analysisBody').innerHTML=intro+`<div class="row"><h2>Codon usage</h2><div class="grow"></div>
        <label><input type="checkbox" id="includeZero" ${state.all?'checked':''}> Show zero counts</label></div>
        <p class="muted">Shares use only the ${fmt(valid)} resolved triplets. T and U share one count.</p>
        ${entries.length?plainTable(['Codon','Symbol','Count','Share'],entries.map(x=>
          [x.triplet,x.label,fmt(x.count),percent(valid?x.count/valid:null)])):'<p class="blank">No resolved triplets in this frame.</p>'}`;
      $('includeZero').onchange=e=>{state.all=e.target.checked;tripletPage(state,letters,computed)};
    }else{
      let cells='';
      for(let i=start;i<end;i++){
        const pos=offset+i*3,label=symbol(i);
        cells+=`<button data-position="${pos+1}" class="${label==='*'?'stop':label==='X'?'unknown':''}"
          title="Open position ${fmt(pos+1)} in Sequence"><small>${fmt(pos+1)}</small>
          <code>${esc(letters.slice(pos,pos+3))}</code><b>${label}</b></button>`;
      }
      $('analysisBody').innerHTML=intro+`<div class="row"><h2>Forward translation</h2><div class="grow"></div>
        ${length?`<span class="muted">${fmt(start+1)}–${fmt(end)} of ${fmt(length)}</span>`:''}
        <div class="group"><button id="prevCodons" ${start===0?'disabled':''}>Previous</button>
        <button id="nextCodons" ${end===length?'disabled':''}>Next</button></div></div>
        <p class="muted">Select a triplet to inspect its original position. X means unknown. An asterisk marks a stop.</p>
        ${length?`<div id="translationGrid">${cells}</div>`:'<p class="blank">No complete triplets in this frame.</p>'}`;
      const advance=index=>{state.index=index;tripletPage(state,letters,computed);$('surface').scrollTop=0};
      $('prevCodons').onclick=()=>advance(start-pageSize);
      $('nextCodons').onclick=()=>advance(end);
      if(length)$('translationGrid').onclick=e=>{
        const cell=e.target.closest('[data-position]');
        if(cell){focusPos=+cell.dataset.position;showTab('sequence')}
      };
    }
    $('analysisBody').insertAdjacentHTML('beforeend',`<p class="muted">
      Standard code (NCBI table 1), starting at position ${offset+1} in file order. Gaps keep their positions.
      This view ends at the last stored letter, even on circular maps. It ignores alternative codes and feature boundaries.</p>`);
  }

  return function analyzeView(){
    const record=doc.members?.[doc.page||0]||doc;
    const state=states.get(record)||{kind:SequenceStats.type(doc),mode:'overview',offset:0,index:0,all:false};
    states.set(record,state);
    const letters=doc.sequence.toUpperCase();
    const features=SequenceStats.coverage(doc.features,letters.length,prefs.showHidden);
    $('tools').innerHTML=`<h2>Analyze</h2><select id="analysisKind" aria-label="Interpret record as">
        <option value="letters">Unspecified alphabet</option><option value="nucleotide">Nucleotide</option>
        <option value="protein">Protein</option></select>
      <div class="grow"></div><button id="analysisExport">Export counts</button>`;
    $('analysisKind').value=state.kind;
    $('surface').innerHTML=`<div id="analysisContent">
      <div id="analysisViews" class="row">
        <div class="group">
          <button data-analysis="overview">Overview</button>
          <button data-analysis="translation">Translation</button>
          <button data-analysis="usage">Codon usage</button>
          <button data-analysis="structure">Structure</button>
        </div>
        <div class="grow"></div>
        <label id="frameLabel">Frame <select id="analysisFrame"><option value="0">+1</option>
          <option value="1">+2</option><option value="2">+3</option></select></label>
      </div>
      <div id="analysisBody"></div></div>`;
    let stats,computed;
    function render(){
      const nucleotide=state.kind==='nucleotide';
      const structure=state.mode==='structure';
      const showTriplets=['translation','usage'].includes(state.mode);
      for(const b of document.querySelectorAll('[data-analysis]')){
        b.hidden=!nucleotide&&['translation','usage'].includes(b.dataset.analysis);
        b.classList.toggle('on',b.dataset.analysis===state.mode);
        b.setAttribute('aria-pressed',String(b.dataset.analysis===state.mode));
      }
      $('analysisViews').hidden=state.kind==='protein';
      $('analysisExport').hidden=structure;
      $('frameLabel').hidden=!showTriplets;
      $('analysisFrame').value=state.offset;
      if(structure){
        structureView();
      }else if(showTriplets){
        if(computed?.offset!==state.offset)computed=SequenceStats.triplets(letters,state.offset);
        tripletPage(state,letters,computed);
      }else{
        stats=SequenceStats.composition(letters,state.kind);
        overview(stats,features,state.kind);
      }
    }
    $('analysisKind').onchange=e=>{state.kind=e.target.value;state.mode='overview';render()};
    $('analysisViews').onclick=e=>{
      const mode=e.target.dataset.analysis;
      if(mode){state.mode=mode;render()}
    };
    $('analysisFrame').onchange=e=>{state.offset=+e.target.value;state.index=0;render()};
    $('analysisExport').onclick=()=>{
      const counts=state.mode==='overview'?{...stats,features}:
        {code:1,frame:state.offset+1,complete:computed.length,unknown:computed.unknown,tail:computed.tail,usage:computed.usage};
      const content={file:doc.name,record:currentLabel(doc),alphabet:state.kind,counts};
      native('save',{ext:'json',name:pageFile(doc)+' counts',content:JSON.stringify(content,null,2)});
    };
    render();
  };
})();
