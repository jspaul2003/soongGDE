'use strict';

// Parse only the supplied positional notation. Partners use one-based indexes
// and zero marks an unpaired position. An unmatched opener temporarily links
// to the previous opener, so even deeply nested records need no recursion.
const structureLimit=250000;
function parseStructure(value,length){
  if(!Number.isSafeInteger(length)||length<1||length>structureLimit)
    throw Error('Structures support records of 1 to 250,000 positions.');
  if(typeof value!=='string'||value.length!==length)
    throw Error('Expected exactly '+length.toLocaleString('en-US')+' symbols for this record.');
  const partner=new Uint32Array(length+1);
  let open=0,pairs=0;
  for(let i=1;i<=length;i++){
    const symbol=value[i-1];
    if(symbol==='('){partner[i]=open;open=i}
    else if(symbol===')'){
      if(!open)throw Error('Closing parenthesis at position '+i+' has no matching opening parenthesis.');
      const left=open;
      open=partner[left];partner[left]=i;partner[i]=left;pairs++;
    }else if(symbol!=='.')throw Error('Unexpected symbol at position '+i+'. Only dots and parentheses are supported.');
  }
  if(open)throw Error('Opening parenthesis at position '+open+' has no matching closing parenthesis.');
  return {partner,pairs};
}

const structureView=(()=>{
  const views=new WeakMap();
  const metric=(value,label)=>`<div><b>${value}</b><span>${label}</span></div>`;

  function plotStructure(value,{partner,pairs},state){
    const length=value.length,minSpan=Math.min(12,length),maxSpan=Math.min(192,length);
    const plot=$('structurePlot'),slider=$('structureSlider'),field=$('structurePosition');
    slider.max=length;
    function centered(at){return Math.max(1,Math.min(length-state.span+1,at-Math.floor(state.span/2)))}
    function select(at,center=false){
      state.at=at;
      if(center||at<state.start||at>=state.start+state.span)state.start=centered(at);
      draw();
    }
    function zoom(span){
      state.span=Math.max(minSpan,Math.min(maxSpan,span));
      select(state.at,true);
    }
    function draw(){
      const {at,start,span}=state,end=start+span-1,match=partner[at];
      const w=plot.clientWidth,h=plot.clientHeight,base=h-49,margin=34;
      const dx=(w-2*margin)/Math.max(1,span-1);
      const x=i=>span===1?w/2:+(margin+dx*(i-start)).toFixed(2);
      const radius=Math.max(.45,Math.min(4,dx*.32));
      const tick=Math.max(1,Math.ceil(niceStep(span,Math.max(1,(w-2*margin)/78))));
      const labels=[at];
      if(match>=start&&match<=end&&Math.abs(x(at)-x(match))>60)labels.push(match);
      let arcs='',points='',active='',clipped=0;
      for(let i=start;i<=end;i++){
        const j=partner[i],chosen=at===i||match===i;
        if(j&&(i<j||j<start)){
          // A dashed curve ends at the boundary whenever only one endpoint
          // is visible. The precise partner remains available in the readout.
          const outside=j<start||j>end;
          const left=j<start?3:x(i),right=j<start?x(i):j>end?w-3:x(j);
          const rise=8+(base-30)*Math.sqrt((right-left)/w);
          const path=outside?
            `M${x(i)} ${base}Q${x(i)} ${base-rise} ${j<start?left:right} ${base-rise}`:
            `M${left} ${base}A${(right-left)/2} ${rise} 0 0 1 ${right} ${base}`;
          const curve=`<path data-pair-at="${i}" class="structureArc${chosen?' chosen':''}${outside?' partial':''}" d="${path}">
            <title>Positions ${fmt(Math.min(i,j))} and ${fmt(Math.max(i,j))}</title></path>`;
          if(chosen)active=curve;else arcs+=curve;
          if(outside)clipped++;
        }
        points+=`<g class="structurePoint${j?' paired':''}${chosen?' chosen':''}" data-structure-at="${i}">
          <title>${fmt(i)}${j?' paired with '+fmt(j):' unpaired'}</title>
          <circle cx="${x(i)}" cy="${base}" r="${chosen?Math.max(4,radius+1):radius}"/>`;
        if(dx>=14)points+=`<text x="${x(i)}" y="${base+18}">${value[i-1]}</text>`;
        if(labels.includes(i)||(i%tick===0&&labels.every(n=>Math.abs(x(n)-x(i))>=60)))
          points+=`<text x="${x(i)}" y="${base+37}">${fmt(i)}</text>`;
        points+='</g>';
      }
      plot.classList.toggle('dense',clipped>36||dx<3);
      plot.innerHTML=`<path class="structureAxis" d="M${margin} ${base}H${w-margin}"/>
        <path class="structureCursor" d="M${x(at)} ${arcs||active?16:base*.72}V${base}"/>`+arcs+active+points+
        (!arcs&&!active?`<text x="${w/2}" y="${base/2}">${pairs?'No pairs in this window':'All positions are unpaired'}</text>`:'');
      plot.onclick=e=>{
        const hit=e.target.closest('[data-structure-at],[data-pair-at]');
        const near=start+Math.round((e.clientX-plot.getBoundingClientRect().left-margin)/dx);
        select(hit?+(hit.dataset.structureAt||hit.dataset.pairAt):Math.max(start,Math.min(end,near)));
      };
      const windowLabel=fmt(start)+'–'+fmt(end)+' of '+fmt(length);
      const detail=fmt(at)+(match?' paired with '+fmt(match):' unpaired');
      plot.setAttribute('aria-label','Pairs at positions '+windowLabel+'. Position '+detail);
      slider.setAttribute('aria-valuetext','Position '+detail);
      slider.value=field.value=at;
      $('structureRange').textContent=windowLabel;
      $('structureDetail').textContent='Position '+detail;
      $('structurePartner').hidden=!match;
      $('structurePartner').textContent=match?'Go to '+fmt(match):'';
      $('structurePartner').onclick=()=>select(match);
      $('structureIn').disabled=span===minSpan;
      $('structureOut').disabled=span===maxSpan;
      $('structureClipped').hidden=!clipped;
      // Browse pairs in order of their smaller endpoint, from either end.
      const anchor=match?Math.min(at,match):at;
      const previous=anchor>1?value.lastIndexOf('(',anchor-2)+1:0;
      const next=value.indexOf('(',anchor)+1;
      $('structurePrev').disabled=!previous;
      $('structureNext').disabled=!next;
      $('structurePrev').onclick=()=>select(previous);
      $('structureNext').onclick=()=>select(next);
    }
    $('structureIn').onclick=()=>zoom(Math.floor(state.span/2));
    $('structureOut').onclick=()=>zoom(state.span*2);
    slider.oninput=()=>select(+slider.value);
    field.onchange=()=>{
      const n=Number(field.value);
      if(/^\d{1,6}$/.test(field.value)&&n>=1&&n<=length)select(n,true);
      else{field.value=state.at;toast('Enter a position from 1 to '+fmt(length)+'.',true)}
    };
    field.onkeydown=e=>{if(e.key==='Enter')field.blur()};
    const observer=new ResizeObserver(()=>{
      if(plot.isConnected)draw();else observer.disconnect();
    });
    observer.observe(plot);
    select(state.at);
  }

  return function structureView(){
    const body=$('analysisBody'),length=doc.sequence.length,record=doc.members?.[doc.page||0]||doc;
    if(!length||length>structureLimit){
      body.innerHTML='<p class="blank">Structures support records of 1 to 250,000 positions. This record has '+fmt(length)+'.</p>';
      return;
    }
    const value=annotationStructure();
    let parsed,problem='';
    if(value){
      try{parsed=parseStructure(value,length)}
      catch(error){problem=error.message}
    }
    body.innerHTML=`<section id="structurePanel">
      <div class="row"><h2>Dot-bracket structure</h2><span class="grow"></span>
        ${parsed?'<button id="structureEdit" aria-controls="structureEditor" aria-expanded="false">View or replace text</button>':''}
      </div>
      <div id="structureEditor" ${parsed?'hidden':''}>
        <p id="structureHelp" class="muted">Paste an existing result with one symbol per position, including gaps.
          A dot marks an unpaired position. Matching parentheses mark a pair. Spaces and line breaks are ignored.</p>
        <textarea id="structureText" aria-label="Dot-bracket text" aria-describedby="structureHelp structureError"
          rows="4" maxlength="500001" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
        <p id="structureError" role="alert" class="warning" ${problem?'':'hidden'}>${esc(problem)}</p>
        <div class="row"><small id="structureCount"></small><span class="grow"></span>
          ${value?'<button id="structureClear" class="bare">Remove structure</button>':''}
          <button id="structureSave" class="primary">Save structure</button></div>
      </div>
      ${parsed?`<div class="compareMetrics">
        ${metric(fmt(length),'Positions')}${metric(fmt(parsed.pairs),'Pairs')}
        ${metric(fmt(length-2*parsed.pairs),'Unpaired positions')}${metric((200*parsed.pairs/length).toFixed(1)+'%','Paired positions')}
      </div>
      <div class="structureBox">
        <div class="row structureControls">
          <span id="structureRange"></span>
          <div class="group"><button id="structureOut" title="Zoom out" aria-label="Zoom out"><i>${icon('minus')}</i></button>
            <button id="structureIn" title="Zoom in" aria-label="Zoom in"><i>${icon('plus')}</i></button></div>
          <span class="grow"></span>
          <div class="group"><button id="structurePrev">Previous pair</button><button id="structureNext">Next pair</button></div>
        </div>
        <svg id="structurePlot" role="img"></svg>
        <div class="row structureControls">
          <label>Position <input id="structurePosition" inputmode="numeric" maxlength="7"></label>
          <input id="structureSlider" type="range" min="1" aria-label="Selected position">
          <strong id="structureDetail" role="status"></strong><button id="structurePartner"></button>
        </div>
      </div>
      <p class="muted">${parsed.pairs?'Select a position or arc to inspect the supplied pairing.':'Every supplied symbol is a dot.'}
        <span id="structureClipped">Dashed arcs continue outside the visible range.</span></p>`:''}
    </section>`;
    const text=$('structureText'),save=$('structureSave'),error=$('structureError');
    text.value=parsed?value:'';
    text.setSelectionRange(0,0);
    const normalized=()=>text.value.replace(/\s+/g,'');
    function count(){
      const raw=normalized();
      $('structureCount').textContent=fmt(raw.length)+' / '+fmt(length)+' symbols';
      save.disabled=!raw||raw===value;
    }
    count();
    text.oninput=()=>{error.hidden=true;text.removeAttribute('aria-invalid');count()};
    save.onclick=()=>{
      const data=normalized();
      try{
        if(text.value.length>500000)throw Error('Paste up to 500,000 characters including whitespace.');
        parseStructure(data,length);
      }catch(err){
        error.textContent=err.message;error.hidden=false;text.setAttribute('aria-invalid','true');text.focus();return;
      }
      if(saveAnnotationStructure(data)){
        views.delete(record);structureView();$('structureEdit')?.focus();
      }
    };
    if(value)$('structureClear').onclick=()=>{
      if(saveAnnotationStructure('')){views.delete(record);structureView();$('structureText').focus()}
    };
    if(!parsed)return;
    $('structureEdit').onclick=()=>{
      const editor=$('structureEditor');
      editor.hidden=!editor.hidden;
      $('structureEdit').setAttribute('aria-expanded',String(!editor.hidden));
      $('structureEdit').textContent=editor.hidden?'View or replace text':'Hide text';
      if(!editor.hidden)text.focus();
    };
    const state=views.get(record)||{at:Math.max(1,value.indexOf('(')+1),start:1,span:Math.min(48,length)};
    views.set(record,state);
    plotStructure(value,parsed,state);
  };
})();
