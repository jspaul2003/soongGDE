'use strict';

// SCF 3.00 stores second differences in channel order. Both sums wrap at
// the stored precision, even for 8-bit signals. See the Staden specification.
// https://staden.sourceforge.net/manual/formats_unix_4.html
function readTraceSignals({width,samples,abif}){
  const block=atob(samples),count=block.length/(4*width);
  const mask=width===1?255:65535;
  let offset=0,minimum=0,maximum=0;
  const channels=Array.from({length:4},()=>{
    // ABIF channels are already in display order, stored as signed shorts.
    const values=abif?new Int16Array(count):new Uint16Array(count);
    let delta=0,value=0;
    for(let i=0;i<count;i++){
      const high=block.charCodeAt(offset++);
      const raw=width===1?high:high*256+block.charCodeAt(offset++);
      if(abif)values[i]=raw;
      else{
        delta=(delta+raw)&mask;
        value=(value+delta)&mask;
        values[i]=value;
      }
      minimum=Math.min(minimum,values[i]);
      maximum=Math.max(maximum,values[i]);
    }
    return values;
  });
  return {channels,count,minimum,maximum};
}

// A separate illustration for the built-in Example. Never use a generated
// signal or label as a substitute for missing data in a real document.
function exampleTrace(){
  const count=960,peaks=Array.from({length:60},(_,i)=>i*16+8);
  let maximum=0;
  const channels=Array.from({length:4},(_,k)=>Uint16Array.from({length:count},(_,i)=>{
    const distance=(i+88-k*16)%64-32;
    const amplitude=160+50*Math.cos(i/57);
    const value=Math.round(6+4*Math.sin(i/3+k)+amplitude*Math.exp(-(distance**2)/17));
    maximum=Math.max(maximum,value);
    return value;
  }));
  return {channels,count,maximum,peaks,calls:'N'.repeat(peaks.length)};
}

// Retain both extrema in time order when several samples share a pixel.
// This keeps a short spike visible even in a full-width overview.
function tracePath(values,start,end,step,x,y){
  let path='';
  const point=i=>{path+=(path?'L':'M')+x(i)+' '+y(values[i])};
  for(let i=start;i<end;i+=step){
    let lo=i,hi=i;
    const limit=Math.min(i+step,end);
    for(let j=i+1;j<limit;j++){
      if(values[j]<values[lo])lo=j;
      if(values[j]>values[hi])hi=j;
    }
    point(Math.min(lo,hi));
    if(lo!==hi)point(Math.max(lo,hi));
  }
  if(step>1)point(end-1);
  return path;
}

const tracePositions=new WeakMap();
function traceView(){
  const tools=$('tools'),surface=$('surface');
  tools.innerHTML='<h2>Chromatogram</h2><div class="grow"></div><button data-goto="records">Records</button>';
  const example=doc===sample,data=example?exampleTrace():doc.trace;
  if(!data){
    const message=['SCF archive','ABIF archive'].includes(doc.kind)?
      'No displayable signal. Check Records for file details.':
      'Open an SCF 3.00 or ABIF (.ab1, .abi) file to inspect its stored signals and labels.';
    surface.innerHTML='<div class="blank"><p>'+message+'</p><br><button id="openTrace">Open files</button></div>';
    $('openTrace').onclick=()=>native('open');
    return;
  }
  const {peaks,calls}=data,{channels,count,minimum=0,maximum}=example?data:readTraceSignals(data);
  const title=data.abif==='raw'?'Raw signal':data.abif==='analyzed'?'Analyzed signal':'Stored signal';
  const ordered=peaks.map((_,i)=>i).sort((i,j)=>peaks[i]-peaks[j]);
  const letters=['A','C','G','T'];
  const state=tracePositions.get(doc)||{
    sample:peaks[0]??0,call:calls.length?0:-1,start:0,span:Math.min(240,count),visible:[true,true,true,true]
  };
  tracePositions.set(doc,state);
  tools.insertAdjacentHTML('beforeend',`<div class="group">
    <button id="traceOut" aria-label="Zoom out" title="Zoom out"><i>${icon('minus')}</i></button>
    <button id="traceFit" title="Show all samples">Fit</button>
    <button id="traceIn" aria-label="Zoom in" title="Zoom in"><i>${icon('plus')}</i></button>
  </div>`);
  surface.innerHTML=`<div class="traceInfo">
    ${example?'<h2>Artificial signals</h2><span class="badge demo">Example</span>':
      '<h2>'+title+'</h2><span class="badge">'+data.width*8+'-bit</span>'}
    <div class="grow"></div><span id="traceWindow" class="muted"></span>
  </div>
  <div class="tracePanel">
    <div class="traceReadout">
      <div class="traceChannels" role="group" aria-label="Show or hide a channel">${letters.map((c,i)=>
        `<button class="trace${c}" data-channel="${i}" title="Toggle the ${c} signal">
          <b>${c}</b><span></span>
        </button>`).join('')}</div>
      ${calls.length?`<div class="traceCallNav">
        <button id="tracePrev" aria-label="Previous call">‹</button>
        <label>Call <input id="traceCall" inputmode="numeric" maxlength="5" placeholder="—"></label>
        <span>of ${fmt(calls.length)}</span><b id="traceLabel"></b>
        <button id="traceNext" aria-label="Next call">›</button>
      </div>`:'<span class="muted">No call labels available</span>'}
    </div>
    <svg id="tracePlot" role="img" aria-label="Stored chromatogram"></svg>
    <div class="traceScrub">
      <label>Sample <input id="traceSample" inputmode="numeric" maxlength="6"></label>
      <span>of ${fmt(count)}</span>
      <input type="range" id="traceSlider" aria-label="Selected sample" min="1" max="${count}">
    </div>
  </div>
  <p class="muted">${example?'These illustrative curves use only N labels.':
    data.abif==='raw'?'Raw ABIF scans are shown without call labels.':'The file supplies all signals and labels.'}
    Select a point to read the values. Toggle a channel to hide its line.
    ${calls.length?'Samples and calls start at 1. Zoom in to see overlapping labels.':'Samples start at 1.'}</p>`;
  const plot=$('tracePlot'),slider=$('traceSlider');
  const buttons=Array.from(surface.querySelectorAll('[data-channel]'));
  const minSpan=Math.min(count,16);
  let selectX;
  function draw(){
    const {start,span,sample,call,visible}=state,end=start+span;
    const w=plot.clientWidth,h=plot.clientHeight,left=57,right=Math.max(left+1,w-28),top=44,bottom=h-33;
    const dx=(right-left)/Math.max(1,span-1);
    const x=i=>span===1?(left+right)/2:Math.round((left+(i-start)*dx)*10)/10;
    const y=v=>Math.round((bottom-(v-minimum)*(bottom-top)/Math.max(maximum-minimum,1))*10)/10;
    selectX=offset=>Math.max(start,Math.min(end-1,start+Math.round((offset-left)/dx)));
    const step=Math.max(1,Math.ceil(1/dx));
    let svg='';
    const ticks=new Set(Array.from({length:5},(_,i)=>Math.round(minimum+(maximum-minimum)*i/4)));
    for(const v of ticks){
      svg+=`<path class="traceGrid" d="M${left} ${y(v)}H${right}"/><text x="${left-9}" y="${y(v)+4}" text-anchor="end">${fmt(v)}</text>`;
    }
    const tick=Math.max(1,Math.ceil(niceStep(span,Math.max(1,(right-left)/90))));
    for(let i=Math.ceil((start+1)/tick)*tick-1;i<end;i+=tick){
      svg+=`<text x="${x(i)}" y="${bottom+21}" text-anchor="middle">${fmt(i+1)}</text>`;
    }
    svg+=`<path class="traceCursor" d="M${x(sample)} 29V${bottom}"/>`;
    channels.forEach((values,i)=>{
      if(!visible[i])return;
      svg+=`<path class="traceLine trace${letters[i]}" d="${tracePath(values,start,end,step,x,y)}"/>
        <circle class="tracePoint trace${letters[i]}" cx="${x(sample)}" cy="${y(values[sample])}" r="3.7"/>`;
    });
    let last=-Infinity;
    for(const i of ordered){
      const p=peaks[i];
      if(p<start)continue;
      if(p>=end)break;
      const cx=x(p),label=calls[i];
      if(i!==call&&(cx-last<18||call>=0&&Math.abs(cx-x(sample))<20))continue;
      const channel=letters.includes(label.toUpperCase())?' trace'+label.toUpperCase():'';
      if(i===call)svg+=`<rect class="traceFocus" x="${cx-9}" y="6" width="18" height="23" rx="4"/>`;
      svg+=`<text class="traceCall${channel}" data-trace-call="${i}" x="${cx}" y="23" text-anchor="middle">${esc(label)}</text>`;
      last=cx;
    }
    plot.innerHTML=svg;
    plot.setAttribute('aria-label',`Samples ${start+1} to ${end}. Selected sample ${sample+1}`+(call>=0?`, call ${call+1} ${calls[call]}`:''));
    $('traceWindow').textContent='Samples '+fmt(start+1)+'–'+fmt(end);
    $('traceOut').disabled=$('traceFit').disabled=span===count;
    $('traceIn').disabled=span===minSpan;
    $('traceSample').value=slider.value=sample+1;
    buttons.forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(visible[i]));
      b.querySelector('span').textContent=fmt(channels[i][sample]);
      b.disabled=visible[i]&&visible.filter(Boolean).length===1;
    });
    if(calls.length){
      $('traceLabel').textContent=calls[call]||'—';
      $('traceCall').value=call<0?'':call+1;
      $('tracePrev').disabled=adjacent(-1)<0;
      $('traceNext').disabled=adjacent(1)>=peaks.length;
    }
  }
  function adjacent(direction){
    if(state.call>=0)return state.call+direction;
    let index=direction<0? -1:peaks.length,distance=Infinity;
    peaks.forEach((p,i)=>{
      const d=(p-state.sample)*direction;
      if(d>0&&d<distance){distance=d;index=i}
    });
    return index;
  }
  function center(){
    state.start=Math.max(0,Math.min(count-state.span,state.sample-Math.floor(state.span/2)));
  }
  function select(sample,call=peaks.indexOf(sample)){
    state.sample=sample;state.call=call;
    if(sample<state.start||sample>=state.start+state.span)center();
    draw();
  }
  function zoom(span){
    state.span=Math.min(count,Math.max(minSpan,span));center();draw();
  }
  function positionInput(input,max,move){
    input.onchange=()=>{
      const n=Number(input.value);
      if(Number.isInteger(n)&&n>=1&&n<=max)move(n-1);
      else{toast('Enter a number from 1 to '+fmt(max)+'.',true);draw()}
    };
    input.onkeydown=e=>{if(e.key==='Enter')input.blur()};
  }
  $('traceIn').onclick=()=>zoom(Math.floor(state.span/2));
  $('traceOut').onclick=()=>zoom(state.span*2);
  $('traceFit').onclick=()=>zoom(count);
  slider.oninput=()=>select(+slider.value-1);
  positionInput($('traceSample'),count,i=>select(i));
  if(calls.length){
    const go=i=>select(peaks[i],i);
    positionInput($('traceCall'),peaks.length,go);
    $('tracePrev').onclick=()=>go(adjacent(-1));
    $('traceNext').onclick=()=>go(adjacent(1));
  }
  buttons.forEach((b,i)=>b.onclick=()=>{state.visible[i]=!state.visible[i];draw()});
  plot.onclick=e=>{
    const label=e.target.getAttribute('data-trace-call');
    if(label!==null)select(peaks[+label],+label);
    else select(selectX(e.clientX-plot.getBoundingClientRect().left));
  };
  const observer=new ResizeObserver(()=>{
    if(plot.isConnected)draw();else observer.disconnect();
  });
  observer.observe(plot);
  if(state.sample>=state.start+state.span)center();
  draw();
}
