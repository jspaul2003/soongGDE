'use strict';

// A local chart of supplied sizes. Only lane names, identifiers and reference
// flags come from the file. The document and its record index stay untouched.
const gelView=(()=>{
  const sessions=new WeakMap(),maxLanes=24,maxBands=128,axisWidth=86;
  const roles=['Sample','Ladder','Digest','PCR'];
  const clean=text=>String(text).replace(/[^\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,' ');
  const xml=text=>esc(clean(text));
  const label=(lane,i)=>lane.name.trim()||'Lane '+(i+1);

  function newChart(d){
    let lanes=(d.lanes||[]).slice(0,maxLanes).map(v=>({
      name:short(clean((v.label||'Lane '+v.number).slice(0,512)),256),
      source:short(clean(String(v.number).slice(0,128)),64),
      role:v.role==='Reference'?'Ladder':'Sample',text:''
    }));
    if(d===sample){
      lanes=[
        {name:'Reference',role:'Ladder',text:'2000 1500 1000 750 500 250 100'},
        {name:'Sample A',role:'Sample',text:'1500 500'},
        {name:'Sample B',role:'Sample',text:'1250 750 250'},
        {name:'Sample C',role:'Sample',text:'1000 400'}
      ];
    }else if(!lanes.length)lanes=[{name:'Reference',role:'Ladder',text:''},{name:'Sample A',role:'Sample',text:''}];
    return {lanes,index:0,size:null,removed:null};
  }

  function parseSizes(text){
    const sizes=new Map(),words=text.trim()?text.trim().split(/\s+/):[];
    if(text.length>2048||words.length>maxBands)return {sizes,error:'Use at most '+maxBands+' sizes and 2,048 characters per lane.'};
    for(const word of words){
      if(!/^\d{1,8}$/.test(word)||+word===0)
        return {sizes:new Map(),error:'Enter whole numbers from 1 to 99,999,999 without commas.'};
      sizes.set(+word,(sizes.get(+word)||0)+1);
    }
    return {sizes};
  }

  // Use the same log scale and tick placement for the on-screen chart and
  // standalone export. Every tick is a supplied size, even in a single-size plot.
  function chart(s,width,height,exporting=false){
    const parsed=s.lanes.map(lane=>parseSizes(lane.text));
    const all=[...new Set(parsed.flatMap(l=>[...l.sizes.keys()]))].sort((a,b)=>b-a);
    const selected=exporting?null:s.size;
    const top=78,bottom=height-30,high=all[0],low=all[all.length-1];
    const y=size=>high===low?(top+bottom)/2:
      +(top+(bottom-top)*Math.log(high/size)/Math.log(high/low)).toFixed(2);
    const ticks=selected?[selected]:[];
    for(const n of all)if(ticks.every(t=>Math.abs(y(t)-y(n))>=23))ticks.push(n);
    const text=(x,cy,str,fill,size=12,anchor='middle')=>
      `<text x="${x}" y="${cy}" fill="${fill}" font-size="${size}" text-anchor="${anchor}">${xml(str)}</text>`;
    const bg='#101f2c',muted='#abc0ce',accent='#90efd9',reference='#ffd394';
    const step=Math.max(96,Math.floor(width/s.lanes.length));
    const w=step*s.lanes.length,center=step/2,bandWidth=Math.min(105,step*.65);
    let axis=text(axisWidth-14,24,'Size (bp)',muted,12,'end');
    let plot='';
    parsed.forEach(({sizes,error},i)=>{
      const lane=s.lanes[i],name=label(lane,i),color=lane.role==='Ladder'?reference:accent;
      const active=!exporting&&i===s.index;
      plot+=`<g data-gel-lane="${i}" transform="translate(${step*i} 0)">
        <title>${xml(name)}</title>
        <rect width="${step}" height="${height}" fill="${active?'#1a3947':i%2?'#142836':bg}"/>
        <path d="M0 0V${height}M0 55H${step}" stroke="#2d4656"/>
        ${active?`<rect width="${step}" height="3" fill="${color}"/>`:''}
        ${text(center,23,(i+1)+' · '+lane.role,color,11)}
        <svg y="27" width="${step}" height="25" overflow="hidden">${text(center,15,short(name,Math.floor((step-16)/9)),'#f0f5f8',13)}</svg>`;
      if(!sizes.size)plot+=text(center,height/2+15,error?'Check sizes':'No sizes',error?reference:muted);
      // Draw the selected marker last so closely spaced bands cannot hide it.
      let highlight='';
      for(const [size,count] of sizes){
        const n=selected===size,description=fmt(size)+' bp'+(count>1?' × '+count:'');
        const band=`<g data-gel-band="${size}" transform="translate(${center-bandWidth/2} ${y(size)})">
          <title>${xml(name+' · '+description)}</title>
          <rect y="-6" width="${bandWidth}" height="12" rx="4" fill="${color}" opacity=".13"/>
          <rect y="-2" width="${bandWidth}" height="4" rx="2" fill="${n?'#ffffff':color}"/>
          ${n?`<rect x="-4" y="-6" width="${bandWidth+8}" height="12" rx="3" fill="none" stroke="#ffffff"/>`:''}
        </g>`;
        if(n)highlight=band;else plot+=band;
      }
      plot+=highlight+'</g>';
    });
    for(const n of ticks){
      const color=n===selected?'#fff':muted;
      axis+=text(axisWidth-14,y(n)+4,fmt(n),color,12,'end')+
        `<path d="M${axisWidth-8} ${y(n)}h8" stroke="${color}"/>`;
      plot+=`<path d="M0 ${y(n)}H${w}" stroke="${color}" stroke-opacity="${n===selected ? .75 : .22}" stroke-dasharray="3 5" pointer-events="none"/>`;
    }
    const svg=(width,height,body)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="-apple-system, Helvetica, sans-serif">
      <rect width="100%" height="100%" fill="${bg}"/>${body}</svg>`;
    if(exporting){
      // Ticks can be crowded. Include every supplied number in the SVG key.
      const columns=Math.floor((w+axisWidth-40)/8);
      const note=doc===sample?'Example with invented sizes':'Supplied sizes';
      let legend=text(18,height+24,note+' in bp · Log scale · Schematic only',muted,13,'start'),cy=height+36;
      s.lanes.forEach((lane,i)=>{
        const name=(i+1)+' · '+lane.role+' · '+label(lane,i);
        legend+=text(18,cy+=20,short(name,Math.floor(columns*.64)),lane.role==='Ladder'?reference:accent,12,'start');
        let line='';
        for(const word of lane.text.trim().split(/\s+/)){
          if(line.length+word.length>=columns){legend+=text(18,cy+=18,line,'#e1ebf3',12,'start');line=''}
          line+=(line?' ':'')+word;
        }
        legend+=text(18,cy+=18,line||'No sizes','#e1ebf3',12,'start');
        cy+=6;
      });
      return svg(axisWidth+w,cy+18,`<title>Gel bands</title>${axis}<g transform="translate(${axisWidth} 0)">${plot}</g>`+legend);
    }
    $('gelAxis').innerHTML=svg(axisWidth,height,axis);
    $('gelPlot').innerHTML=svg(w,height,plot);
    const invalid=parsed.findIndex(p=>p.error);
    $('gelExport').disabled=!all.length||invalid>=0;
    $('gelInspect').textContent=invalid>=0?'Check the sizes in lane '+(invalid+1)+' before exporting.':
      selected?fmt(selected)+' bp  ·  '+parsed.filter(l=>l.sizes.has(selected)).length+' of '+s.lanes.length+' lanes':
      all.length?'Select a band or size to highlight it across all lanes.':'Enter band sizes to fill the chart.';
    return parsed[s.index];
  }

  function renderPlot(s,scroll){
    const area=$('gelPlot');
    const current=chart(s,area.clientWidth,Math.max(294,Math.min(550,Math.round(innerHeight*.53))));
    if(scroll){
      // Reveal the active lane without moving the editor off screen.
      const step=area.firstElementChild.width.baseVal.value/s.lanes.length;
      area.scrollLeft=Math.min(s.index*step,Math.max(area.scrollLeft,(s.index+1)*step-area.clientWidth));
    }
    return current;
  }

  let frame;
  window.addEventListener('resize',()=>{
    if(!$('gelPlot'))return;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{if($('gelPlot'))renderPlot(sessions.get(doc),true)});
  });

  function draw(s,scroll=false){
    const {sizes,error}=renderPlot(s,scroll);
    $('gelSizes').setAttribute('aria-invalid',String(!!error));
    $('gelError').textContent=error||'';
    $('gelError').hidden=!error;
    $('gelValues').innerHTML=[...sizes.keys()].sort((a,b)=>b-a).map(n=>
      `<button data-gel-size="${n}" aria-pressed="${n===s.size}">${fmt(n)}${sizes.get(n)>1?' × '+sizes.get(n):''}</button>`).join('');
  }

  function selectLane(s,i,size=null){
    s.index=i;s.size=size;
    const lane=s.lanes[i];
    $('gelLane').innerHTML=s.lanes.map((l,k)=>
      `<option value="${k}">${k+1} · ${esc(short(label(l,k),42))}</option>`).join('');
    $('gelLane').value=i;
    $('gelName').value=lane.name;
    $('gelRole').value=lane.role;
    $('gelSizes').value=lane.text;
    $('gelStored').textContent=lane.source!=null?'Stored lane ID '+lane.source:'';
    $('gelCount').textContent=s.lanes.length+' / '+maxLanes+' lanes';
    $('gelAdd').disabled=s.lanes.length>=maxLanes;
    $('gelRemove').disabled=s.lanes.length===1;
    $('gelUndo').hidden=!s.removed;
    draw(s,true);
  }

  return function gelView(){
    if(!sessions.has(doc))sessions.set(doc,newChart(doc));
    const s=sessions.get(doc);
    const intro=doc===sample?'The example starts with invented sizes. ':
      doc.lanes?.length?'Only lane labels and roles come from this file. ':'';
    $('tools').innerHTML=`<h2>Gel bands</h2><span class="badge" id="gelCount"></span><div class="grow"></div>
      <button id="gelAdd"><i>${icon('plus')}</i>Add lane</button><button id="gelExport">Export SVG</button>`;
    $('surface').innerHTML=`<div id="gelWork">
      ${doc.lanes?.length>maxLanes?`<p class="warning">Using the first ${maxLanes} of ${fmt(doc.lanes.length)} stored lane labels. See Records for the full list.</p>`:''}
      <div class="gelColumns">
        <div class="gelFigure">
          <div class="row"><h3>Relative band sizes</h3><span class="grow"></span><small>bp · log scale</small></div>
          <div id="gelChart"><div id="gelAxis" aria-hidden="true"></div><div id="gelPlot" role="region" aria-label="Band chart" tabindex="0"></div></div>
          <p id="gelInspect" role="status"></p>
          <p class="muted">${intro}This schematic plots supplied sizes only. Lane edits stay in this session.</p>
        </div>
        <section class="gelEditor" aria-label="Lane editor">
          <div class="row"><h3>Lane</h3><select aria-label="Select lane" id="gelLane"></select></div>
          <small id="gelStored"></small>
          <label>Label<input id="gelName" maxlength="256" autocomplete="off" placeholder="Lane label"></label>
          <label>Type<select id="gelRole">${roles.map(r=>'<option>'+r+'</option>').join('')}</select></label>
          <label>Sizes (bp)<textarea id="gelSizes" rows="3" maxlength="4096" spellcheck="false" aria-describedby="gelHelp gelError"></textarea></label>
          <p id="gelHelp" class="muted">Separate whole numbers with spaces or new lines. Omit commas.</p>
          <p id="gelError" class="warning" role="alert" hidden></p>
          <div id="gelValues" aria-label="Inspect sizes in bp"></div>
          <div class="row"><button id="gelRemove" class="bare">Remove lane</button><span class="grow"></span><button id="gelUndo" hidden>Undo</button></div>
        </section>
      </div>
    </div>`;
    $('gelLane').onchange=e=>selectLane(s,+e.target.value);
    $('gelName').oninput=e=>{
      const lane=s.lanes[s.index];lane.name=e.target.value;
      $('gelLane').selectedOptions[0].textContent=(s.index+1)+' · '+short(label(lane,s.index),42);
      draw(s);
    };
    $('gelRole').onchange=e=>{s.lanes[s.index].role=e.target.value;draw(s)};
    $('gelSizes').oninput=e=>{s.lanes[s.index].text=e.target.value;s.size=null;draw(s)};
    $('gelPlot').onclick=e=>{
      const i=e.target.closest('[data-gel-lane]')?.dataset.gelLane;
      const n=+e.target.closest('[data-gel-band]')?.dataset.gelBand;
      if(i!=null)selectLane(s,+i,n&&!(+i===s.index&&n===s.size)?n:null);
    };
    $('gelValues').onclick=e=>{
      const n=+e.target.dataset.gelSize;if(!n)return;
      s.size=n===s.size?null:n;
      draw(s);$('gelValues').querySelector(`[data-gel-size="${n}"]`).focus();
    };
    $('gelAdd').onclick=()=>{
      if(s.lanes.length>=maxLanes)return;
      s.removed=null;s.lanes.push({name:'',role:'Sample',text:''});
      selectLane(s,s.lanes.length-1);$('gelName').focus();
    };
    $('gelRemove').onclick=()=>{
      if(s.lanes.length===1)return;
      s.removed={lane:s.lanes.splice(s.index,1)[0],index:s.index};
      selectLane(s,Math.min(s.index,s.lanes.length-1));
    };
    $('gelUndo').onclick=()=>{
      if(!s.removed)return;
      const {lane,index}=s.removed;s.lanes.splice(index,0,lane);s.removed=null;
      selectLane(s,index);
    };
    $('gelExport').onclick=()=>{
      if(!$('gelExport').disabled)native('save',{name:baseName(doc)+' gel bands',ext:'svg',
        content:chart(s,Math.max(480,s.lanes.length*140),450,true)});
    };
    selectLane(s,s.index,s.size);
  };
})();
