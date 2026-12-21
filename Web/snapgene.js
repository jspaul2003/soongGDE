'use strict';

// SnapGene-style desktop UI components: enzyme/ORF caching, double-stranded
// annotated sequence view with minimap & selection, Enzymes & Primers views,
// desktop menus, context menus, tab management, project sidebar, and sample/new dialogs.
const SnapGene=(()=>{
  const compMap={A:'T',T:'A',U:'A',G:'C',C:'G',R:'Y',Y:'R',S:'S',W:'W',K:'M',M:'K',B:'V',V:'B',D:'H',H:'D',N:'N',
    a:'t',t:'a',u:'a',g:'c',c:'g',r:'y',y:'r',s:'s',w:'w',k:'m',m:'k',b:'v',v:'b',d:'h',h:'d',n:'n'};
  const aa3={A:'Ala',R:'Arg',N:'Asn',D:'Asp',C:'Cys',Q:'Gln',E:'Glu',G:'Gly',H:'His',
    I:'Ile',L:'Leu',K:'Lys',M:'Met',F:'Phe',P:'Pro',S:'Ser',T:'Thr',W:'Trp',Y:'Tyr',V:'Val','*':'***',X:'???'};
  const codonCode='FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG';
  const codonMap={T:0,U:0,C:1,A:2,G:3};
  const enzymeCache=new WeakMap();
  const orfCache=new WeakMap();

  const defaultLayers=()=>({
    showEnzymes:true,
    enzymeSet:'unique',
    showFeatures:true,
    showPrimers:true,
    showTranslations:true,
    showOrfs:false,
    doubleStrand:true,
    showMinimap:true,
    translationStyle:'3letter',
    selStart:0,
    selEnd:0,
    selectedEnzyme:null,
    selectedPrimer:null
  });

  let layers=defaultLayers();
  let filesSidebarOpen=false;
  let inspectorOpen=true;
  let openMenuName=null;
  let dragTabIndex=-1;
  let seqDragging=false;
  let seqAnchor=0;
  let enzQuery='',enzFreq='cutters',enzOverhang='all';
  let primerQuery='';

  function isDNA(d){
    if(!d||!d.sequence)return false;
    if(d.units==='aa'||d.kind==='Protein'||d.kind==='GenPept')return false;
    return ['DNA','RNA','FASTA','FASTQ','GenBank','EMBL'].includes(d.kind)||d.units==='bp'||d.units==='nt';
  }
  function isDoubleStrandedDNA(d){
    if(!isDNA(d)||d.kind==='RNA')return false;
    if(d.units==='aa')return false;
    return true;
  }
  function complementBase(ch){return compMap[ch]??ch}
  function complementSeq(seq){
    let out='';
    for(let i=0;i<seq.length;i++)out+=compMap[seq[i]]??seq[i];
    return out;
  }
  function translateTriplet(c){
    if(c.length<3)return '';
    const u=c.toUpperCase();
    const a=codonMap[u[0]],b=codonMap[u[1]],g=codonMap[u[2]];
    return a==null||b==null||g==null?'X':codonCode[a*16+b*4+g];
  }

  function docIconKey(d){
    if(d.virtual&&d.lab)return 'lab';
    if(d.trace||['SCF archive','ABIF archive'].includes(d.kind))return 'trace';
    if(d.kind==='Gel'||(!d.sequence&&d.lanes?.length))return 'gel';
    if(!d.sequence&&d.rows?.length)return 'compare';
    if(d.kind==='Protein'||d.kind==='GenPept'||d.units==='aa')return 'protein';
    if(d.kind==='RNA')return 'rna';
    if(d.circular)return 'plasmid';
    return 'linearDna';
  }

  // Compute and cache restriction enzyme cuts for a document (bounded for speed).
  function allEnzymeSites(d){
    if(!isDoubleStrandedDNA(d)||!d.sequence||d.sequence.length<6||d.sequence.length>500000)return {sites:[],counts:new Map()};
    const key=d.members?.[d.page||0]||d;
    const cached=enzymeCache.get(key);
    if(cached&&cached.len===d.sequence.length&&cached.circ===!!d.circular)return cached;
    const seq=d.sequence.toUpperCase().replaceAll('U','T');
    // Skip quickly if sequence contains non-IUPAC letters (gaps) or is purely N.
    if(/[^ACGTURYSWKMBDHVN]/.test(seq)||!/[ACGT]/.test(seq)){
      const empty={sites:[],counts:new Map(),len:d.sequence.length,circ:!!d.circular};
      enzymeCache.set(key,empty);
      return empty;
    }
    let raw=[];
    try{raw=Lab.sites(seq,!!d.circular)}catch(_){raw=[]}
    const counts=new Map();
    const n=seq.length;
    const dedup=new Set();
    const sites=[];
    for(const hit of raw){
      const spec=Lab.enzymes[hit.enzyme];
      if(!spec)continue;
      const cutOffset=hit.strand===1?spec.top:(spec.site.length-spec.bottom);
      const rawCut=hit.start+cutOffset;
      const cutPos=d.circular?(((rawCut%n)+n)%n)+1:Math.max(1,Math.min(n,rawCut+1));
      const dk=hit.enzyme+':'+cutPos;
      if(dedup.has(dk))continue;
      dedup.add(dk);
      counts.set(hit.enzyme,(counts.get(hit.enzyme)||0)+1);
      sites.push({
        enzyme:hit.enzyme,
        start:hit.start,
        start1:hit.start+1,
        end1:((hit.start+spec.site.length-1)%n)+1,
        siteLen:spec.site.length,
        site:spec.site,
        cutPos,
        topCut:spec.top,
        bottomCut:spec.bottom,
        strand:hit.strand,
        overhang:hit.overhang,
        blocked:!!hit.blocked
      });
    }
    for(const s of sites)s.count=counts.get(s.enzyme)||1;
    sites.sort((a,b)=>a.cutPos-b.cutPos||a.enzyme.localeCompare(b.enzyme));
    const entry={sites,counts,len:d.sequence.length,circ:!!d.circular};
    enzymeCache.set(key,entry);
    return entry;
  }

  function filteredEnzymes(d,mode=layers.enzymeSet){
    if(mode==='none')return [];
    const {sites}=allEnzymeSites(d);
    if(!sites.length)return [];
    if(mode==='unique')return sites.filter(s=>s.count===1);
    if(mode==='unique6')return sites.filter(s=>s.count===1&&s.siteLen>=6);
    if(mode==='common')return sites.filter(s=>s.count<=2);
    return sites;
  }

  function docOrfs(d){
    if(!isDoubleStrandedDNA(d)||!d.sequence||d.sequence.length<90||d.sequence.length>250000)return [];
    const key=d.members?.[d.page||0]||d;
    const cached=orfCache.get(key);
    if(cached&&cached.len===d.sequence.length)return cached.rows;
    const seq=d.sequence.toUpperCase();
    if(/[^ACGTURYSWKMBDHVN]/.test(seq)||!seq.includes('ATG')){
      orfCache.set(key,{rows:[],len:d.sequence.length});
      return [];
    }
    try{
      const res=Lab.orfs([{key:'d',letters:seq,title:d.name,circular:!!d.circular}],['d'],{minAA:50});
      const rows=(res.data||[]).slice(0,40);
      orfCache.set(key,{rows,len:d.sequence.length});
      return rows;
    }catch(_){
      orfCache.set(key,{rows:[],len:d.sequence.length});
      return [];
    }
  }

  // Format recognition site with red cut caret for display
  function formatCutSite(spec){
    const s=spec.site,t=spec.top;
    if(t>=0&&t<=s.length)return esc(s.slice(0,t))+'<span class="cutMark">▼</span>'+esc(s.slice(t));
    return esc(s)+' ('+spec.top+'/'+spec.bottom+')';
  }
  function cutDiagramHtml(enzymeName){
    const spec=Lab.enzymes[enzymeName];
    if(!spec)return '';
    const top=spec.site,bot=complementSeq(top);
    const t=spec.top,b=spec.bottom;
    if(t>=0&&t<=top.length&&b>=0&&b<=bot.length){
      const topStr=esc(top.slice(0,t))+'<span class="cut">▼</span>'+esc(top.slice(t));
      const botStr=esc(bot.slice(0,b))+'<span class="cut">▲</span>'+esc(bot.slice(b));
      return `<div class="cutDiagram">5′ ${topStr} 3′\n3′ ${botStr} 5′</div>`;
    }
    return `<div class="cutDiagram">5′ ${esc(top)} (cuts +${t}/+${b}) 3′\n3′ ${esc(bot)} 5′</div>`;
  }

  // Selection statistics (length, GC%, approximate Tm)
  function selectionRange(){
    if(layers.selStart&&layers.selEnd)return {start:Math.min(layers.selStart,layers.selEnd),end:Math.max(layers.selStart,layers.selEnd)};
    if(selected!=null&&doc.features[selected]){
      const seg=doc.features[selected].segments.find(s=>s.kind!=='gap');
      if(seg&&seg.start&&seg.end)return {start:seg.start,end:seg.end};
    }
    return null;
  }
  function extractSequence(d,start,end){
    if(!d.sequence||!start||!end)return '';
    if(start<=end)return d.sequence.slice(start-1,end);
    return d.sequence.slice(start-1)+d.sequence.slice(0,end);
  }
  function updateSelectionBar(){
    const bar=$('selectionBar');
    if(!bar)return;
    const range=selectionRange();
    if(!range||!doc.sequence){bar.hidden=true;bar.innerHTML='';return}
    const seq=extractSequence(doc,range.start,range.end);
    if(!seq){bar.hidden=true;bar.innerHTML='';return}
    const len=seq.length;
    const isNuc=isDNA(doc);
    const parts=[`<span class="selStat">${fmt(range.start)}..${fmt(range.end)}</span>`,
      `<span>(${fmt(len)} ${esc(unit(doc))})</span>`];
    if(isNuc){
      const up=seq.toUpperCase();
      let gc=0,resolved=0;
      for(let i=0;i<up.length;i++){
        const c=up[i];
        if(c==='G'||c==='C'){gc++;resolved++}
        else if(c==='A'||c==='T'||c==='U')resolved++;
      }
      if(resolved>0)parts.push(`<span>${(100*gc/resolved).toFixed(1)}% GC</span>`);
      if(len>=8&&len<=60&&resolved===len&&/^[ACGT]+$/.test(up.replaceAll('U','T'))){
        try{parts.push(`<span>Tm ${Lab.melting(up.replaceAll('U','T')).tm.toFixed(1)} °C</span>`)}catch(_){}
      }
    }
    parts.push(`<button id="copySelBtn" title="Copy selected sequence">Copy</button>`);
    if(isNuc)parts.push(`<button id="copyRcBtn" title="Copy reverse complement">RevComp</button>`);
    if(layers.selStart&&layers.selEnd)parts.push(`<button id="clearSelBtn" class="bare" title="Clear range selection">×</button>`);
    bar.innerHTML=parts.join('');
    bar.hidden=false;
    $('copySelBtn').onclick=()=>copyText(seq,'Copied '+fmt(len)+' '+unit(doc)+' sequence.');
    if($('copyRcBtn'))$('copyRcBtn').onclick=()=>copyText(Lab.rc(seq),'Copied reverse complement ('+fmt(len)+' '+unit(doc)+').');
    if($('clearSelBtn'))$('clearSelBtn').onclick=()=>{clearRangeSelection()};
  }

  function copyText(text,msg){
    if(navigator.clipboard?.writeText){
      navigator.clipboard.writeText(text).then(()=>toast(msg)).catch(()=>fallbackCopy(text,msg));
    }else fallbackCopy(text,msg);
  }
  function fallbackCopy(text,msg){
    const ta=document.createElement('textarea');
    ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);ta.select();
    try{document.execCommand('copy');toast(msg)}catch(_){toast('Copy unavailable in this browser.',true)}
    ta.remove();
  }

  function clearRangeSelection(){
    layers.selStart=0;layers.selEnd=0;
    updateSelectionBar();
    if(tab==='map')renderMap();
    if(tab==='sequence')renderSequenceRows();
  }

  // SnapGene Left Side Layer Toolbar (for Map & Sequence)
  function renderSideToolbar(){
    const bar=$('sideToolbar');
    if(!bar)return;
    const show=(tab==='map'||tab==='sequence')&&!!doc?.sequence;
    bar.hidden=!show;
    if(!show){bar.innerHTML='';return}
    const isNuc=isDoubleStrandedDNA(doc);
    const items=[];
    if(isNuc){
      items.push(`<button id="sideEnzymes" class="${layers.showEnzymes?'on':''}" aria-pressed="${layers.showEnzymes}" title="Show/hide restriction enzymes"><i data-icon="enzymes">${icon('enzymes')}</i></button>`);
    }
    items.push(`<button id="sideFeatures" class="${layers.showFeatures?'on':''}" aria-pressed="${layers.showFeatures}" title="Show/hide features"><i data-icon="features">${icon('features')}</i></button>`);
    if(isNuc){
      items.push(`<button id="sidePrimers" class="${layers.showPrimers?'on':''}" aria-pressed="${layers.showPrimers}" title="Show/hide saved primers"><i data-icon="primers">${icon('primers')}</i></button>`);
      items.push(`<button id="sideOrfs" class="${layers.showOrfs?'on':''}" aria-pressed="${layers.showOrfs}" title="Show/hide detected ORFs (≥50 aa)"><i data-icon="orf">${icon('orf')}</i></button>`);
    }
    if(tab==='sequence'&&isNuc){
      items.push('<span class="toolSep"></span>');
      items.push(`<button id="sideComp" class="${layers.doubleStrand?'on':''}" aria-pressed="${layers.doubleStrand}" title="Toggle double-stranded DNA (5′→3′ / 3′→5′)"><span class="miniText">ds</span></button>`);
      items.push(`<button id="sideTrans" class="${layers.showTranslations?'on':''}" aria-pressed="${layers.showTranslations}" title="Toggle amino acid translations (CDS / Frame +1)"><span class="miniText">Aa</span></button>`);
      items.push(`<button id="sideMinimap" class="${layers.showMinimap?'on':''}" aria-pressed="${layers.showMinimap}" title="Toggle sequence minimap"><i data-icon="minimap">${icon('minimap')}</i></button>`);
    }
    if(tab==='map'){
      items.push('<span class="toolSep"></span>');
      items.push(`<button id="sideLabels" class="${labels?'on':''}" aria-pressed="${labels}" title="Toggle feature labels"><i data-icon="label">${icon('label')}</i></button>`);
      if(doc.circular){
        items.push(`<button id="sideTopo" class="${linear?'on':''}" aria-pressed="${linear}" title="Switch circular / linear layout"><i data-icon="${linear?'plasmid':'linearDna'}">${icon(linear?'plasmid':'linearDna')}</i></button>`);
      }
      items.push('<span class="toolSep"></span>');
      items.push(`<button id="sideZoomIn" title="Zoom in (+)"><i>${icon('plus')}</i></button>`);
      items.push(`<button id="sideZoomFit" title="Reset zoom (100%)"><span class="miniText">1:1</span></button>`);
      items.push(`<button id="sideZoomOut" title="Zoom out (−)"><i>${icon('minus')}</i></button>`);
    }
    bar.innerHTML=items.join('');
    if($('sideEnzymes'))$('sideEnzymes').onclick=()=>{layers.showEnzymes=!layers.showEnzymes;refreshActiveView()};
    if($('sideFeatures'))$('sideFeatures').onclick=()=>{layers.showFeatures=!layers.showFeatures;refreshActiveView()};
    if($('sidePrimers'))$('sidePrimers').onclick=()=>{layers.showPrimers=!layers.showPrimers;refreshActiveView()};
    if($('sideOrfs'))$('sideOrfs').onclick=()=>{layers.showOrfs=!layers.showOrfs;refreshActiveView()};
    if($('sideComp'))$('sideComp').onclick=()=>{layers.doubleStrand=!layers.doubleStrand;sequenceView()};
    if($('sideTrans'))$('sideTrans').onclick=()=>{layers.showTranslations=!layers.showTranslations;sequenceView()};
    if($('sideMinimap'))$('sideMinimap').onclick=()=>{layers.showMinimap=!layers.showMinimap;sequenceView()};
    if($('sideLabels'))$('sideLabels').onclick=()=>{labels=!labels;if($('labels'))$('labels').classList.toggle('on',labels);renderSideToolbar();renderMap()};
    if($('sideTopo'))$('sideTopo').onclick=()=>{linear=!linear;showTab('map')};
    if($('sideZoomIn'))$('sideZoomIn').onclick=()=>setZoom(zoom+.25);
    if($('sideZoomFit'))$('sideZoomFit').onclick=()=>setZoom(1);
    if($('sideZoomOut'))$('sideZoomOut').onclick=()=>setZoom(zoom-.25);
  }

  function refreshActiveView(){
    renderSideToolbar();
    if(tab==='map')renderMap();
    else if(tab==='sequence')sequenceView();
  }

  function mapOptions(){
    return {
      showFeatures:layers.showFeatures,
      showEnzymes:layers.showEnzymes,
      enzymes:layers.showEnzymes?filteredEnzymes(doc,layers.enzymeSet):[],
      showPrimers:layers.showPrimers,
      showOrfs:layers.showOrfs,
      orfs:layers.showOrfs?docOrfs(doc):[],
      selection:layers.selStart&&layers.selEnd?{start:Math.min(layers.selStart,layers.selEnd),end:Math.max(layers.selStart,layers.selEnd)}:null,
      selectedEnzyme:layers.selectedEnzyme
    };
  }

  // SnapGene Inspector Cards for clicked Enzymes, Primers, or ORFs
  function inspectEnzyme(enzymeName,cutPos){
    const spec=Lab.enzymes[enzymeName];
    if(!spec)return;
    const {sites}=allEnzymeSites(doc);
    const matching=sites.filter(s=>s.enzyme===enzymeName);
    layers.selectedEnzyme={enzyme:enzymeName,cutPos};
    layers.selectedPrimer=null;
    if(!inspectorOpen)setInspectorOpen(true);
    const hit=matching.find(s=>s.cutPos===cutPos)||matching[0];
    const oh=hit?.overhang||{type:'blunt',letters:''};
    $('detail').innerHTML=`<div class="row"><span class="dot" style="background:var(--enzyme)"></span><h2>${esc(enzymeName)}</h2>
      <span class="badge">${matching.length===1?'Unique cutter':matching.length+' cuts'}</span>
      <button class="bare" id="clearInspect" title="Clear"><i>${icon('x')}</i></button></div>
      <p>Cut position: <b>${fmt(cutPos)}</b> · ${esc(oh.type==='blunt'?'Blunt end':oh.type+" overhang ("+oh.letters+")")}${hit?.blocked?' · Possible Dam methylation block':''}</p>
      ${cutDiagramHtml(enzymeName)}
      <div class="links">
        <button id="enzJumpSeq"><i>${icon('sequence')}</i>Sequence</button>
        <button id="enzDigestLab"><i>${icon('lab')}</i>Digest in Lab</button>
      </div>
      ${fields([['Recognition site',spec.site],['All cut sites',matching.slice(0,12).map(s=>fmt(s.cutPos)).join(', ')+(matching.length>12?'…':'')]])}`;
    $('clearInspect').onclick=()=>{layers.selectedEnzyme=null;detail();if(tab==='map')renderMap()};
    $('enzJumpSeq').onclick=()=>{focusPos=cutPos;showTab('sequence')};
    $('enzDigestLab').onclick=()=>openLabOperation('digest',{enzymeSet:enzymeName});
    if(tab==='map')renderMap();
  }

  function inspectPrimer(idx){
    const p=doc.primers?.[idx];
    if(!p)return;
    layers.selectedPrimer=idx;
    layers.selectedEnzyme=null;
    if(!inspectorOpen)setInspectorOpen(true);
    const seq=directoryText(p);
    let tm='—',gc='—';
    if(seq&&/^[ACGT]+$/i.test(seq)){
      try{const m=Lab.melting(seq);tm=m.tm.toFixed(1)+' °C';gc=(100*m.gc).toFixed(1)+'%'}catch(_){}
    }
    const firstPos=p.segments?.[0]?.start||1;
    $('detail').innerHTML=`<div class="row"><span class="dot" style="background:var(--primer)"></span><h2>${esc(p.name)}</h2>
      <span class="badge">Primer</span>
      <button class="bare" id="clearInspect" title="Clear"><i>${icon('x')}</i></button></div>
      <p>${fmt(seq.length)} nt · Tm ${esc(tm)} · GC ${esc(gc)}</p>
      <div class="links">
        <button id="priJumpSeq"><i>${icon('sequence')}</i>Sequence</button>
        <button id="priCopySeq">Copy 5′→3′</button>
      </div>
      ${fields([['Sequence',seq||'—'],['Binding',(p.segments||[]).map(posLabel).join(', ')||'—'],...(p.link?[['Link',p.link]]:[]),...(p.fields||[])])}`;
    $('clearInspect').onclick=()=>{layers.selectedPrimer=null;detail()};
    $('priJumpSeq').onclick=()=>{focusPos=firstPos;showTab('sequence')};
    $('priCopySeq').onclick=()=>copyText(seq,'Copied primer '+p.name+'.');
  }

  function inspectOrf(idx){
    const list=docOrfs(doc);
    const orf=list[idx];
    if(!orf)return;
    layers.selStart=orf.start+1;layers.selEnd=orf.end+1;
    updateSelectionBar();
    if(!inspectorOpen)setInspectorOpen(true);
    $('detail').innerHTML=`<div class="row"><span class="dot" style="background:var(--orf)"></span><h2>ORF ${idx+1}</h2>
      <span class="badge">${fmt(orf.length)} aa</span>
      <button class="bare" id="clearInspect" title="Clear"><i>${icon('x')}</i></button></div>
      <p>${fmt(orf.start+1)}–${fmt(orf.end+1)} (${orf.strand===1?'+':'−'} strand, frame ${orf.frame+1})</p>
      <div class="links">
        <button id="orfJumpSeq"><i>${icon('sequence')}</i>Sequence</button>
        <button id="orfCopyPep">Copy Peptide</button>
      </div>
      ${fields([['Peptide',orf.protein.slice(0,180)+(orf.protein.length>180?'…':'')]])}`;
    $('clearInspect').onclick=()=>{clearRangeSelection();detail()};
    $('orfJumpSeq').onclick=()=>{focusPos=orf.start+1;showTab('sequence')};
    $('orfCopyPep').onclick=()=>copyText(orf.protein,'Copied ORF peptide ('+orf.length+' aa).');
    if(tab==='map')renderMap();
  }

  // ---------------------------------------------------------------------------
  // SNAPGENE SEQUENCE VIEW (Double-Stranded + Enzymes + Translations + Features + Minimap)
  // ---------------------------------------------------------------------------
  let seqPerLine=60,seqRowHeight=54,seqScale=1,seqChPx=8.4,seqIntervals=[],seqEnzymes=[],seqPrimers=[],seqOrfs=[],seqFrameReq=0;
  let seqMatchStart=-1,seqMatchText='',seqMatches=[];

  function charCol(col){return col+Math.floor(col/prefs.group)}
  function measureCharPx(container){
    const probe=document.createElement('span');
    probe.className='letters';
    probe.style.cssText='position:absolute;visibility:hidden;white-space:pre;font-family:var(--mono);font-size:var(--letter-size,14px);letter-spacing:0';
    probe.textContent='G'.repeat(100);
    container.appendChild(probe);
    const w=probe.getBoundingClientRect().width/100;
    probe.remove();
    return w>3?w:prefs.letters*0.605;
  }

  function buildSeqMinimap(){
    const wrap=$('seqMinimapWrap');
    if(!wrap)return;
    const n=doc.sequence.length;
    if(!layers.showMinimap||!n){wrap.hidden=true;return}
    wrap.hidden=false;
    let rects='';
    const cap=visible.slice(0,250);
    for(const i of cap){
      const a=doc.features[i];
      for(const s of a.segments){
        if(s.kind==='gap')continue;
        for(const [l,r] of bounds(s,n)){
          const x=(l/n*100).toFixed(3),w=Math.max(0.4,(r-l)/n*100).toFixed(3);
          rects+=`<rect x="${x}%" y="3" width="${w}%" height="14" rx="1.5" fill="${segmentTint(i,s)}" opacity="${i===selected?1:.78}"/>`;
        }
      }
    }
    $('seqMinimap').innerHTML=`<svg preserveAspectRatio="none" viewBox="0 0 1000 20">${rects}</svg><div id="seqViewportBox"></div>`;
    updateMinimapViewport();
  }

  function updateMinimapViewport(){
    const box=$('surface'),vp=$('seqViewportBox'),info=$('seqMinimapInfo');
    if(!box||!vp||!doc?.sequence)return;
    const n=doc.sequence.length,totalRows=Math.ceil(n/seqPerLine);
    const topOffset=$('seqMinimapWrap')&&!$('seqMinimapWrap').hidden?$('seqMinimapWrap').offsetHeight:0;
    const scrollTop=Math.max(0,box.scrollTop);
    const firstRow=Math.min(totalRows-1,Math.floor(scrollTop/(seqRowHeight/seqScale)));
    const visRows=Math.max(1,Math.ceil((box.clientHeight-topOffset)/(seqRowHeight/seqScale)));
    const startBp=Math.min(n,firstRow*seqPerLine+1);
    const endBp=Math.min(n,(firstRow+visRows)*seqPerLine);
    const leftPct=Math.max(0,Math.min(99,(startBp-1)/n*100));
    const widthPct=Math.max(1.2,Math.min(100-leftPct,(endBp-startBp+1)/n*100));
    vp.style.left=leftPct+'%';
    vp.style.width=widthPct+'%';
    if(info)info.textContent=fmt(startBp)+'–'+fmt(endBp)+' / '+fmt(n)+' '+unit(doc);
  }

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
    if(word!==seqMatchText){
      seqMatchText=word;
      seqMatches=findAllMatches(word);
      seqMatchStart=-1;
    }
    if(!seqMatches.length){
      seqMatchStart=-1;
      if($('seqMatchCount'))$('seqMatchCount').textContent='0';
      renderSequenceRows();
      toast('Text not found in the stored sequence.');
      return;
    }
    let nextIdx=0;
    if(dir>0){
      const after=seqMatches.findIndex(p=>p>seqMatchStart);
      nextIdx=after>=0?after:0;
    }else{
      let before=-1;
      for(let k=seqMatches.length-1;k>=0;k--)if(seqMatches[k]<seqMatchStart){before=k;break}
      nextIdx=before>=0?before:seqMatches.length-1;
    }
    seqMatchStart=seqMatches[nextIdx];
    if($('seqMatchCount'))$('seqMatchCount').textContent=(nextIdx+1)+'/'+fmt(seqMatches.length);
    jumpToPosition(seqMatchStart+1,true);
  }

  function jumpToPosition(p,keepMatch=false){
    if(!keepMatch){seqMatchStart=-1;seqMatchText='';seqMatches=[];if($('seqMatchCount'))$('seqMatchCount').textContent=''}
    if(!Number.isInteger(p)||p<1||p>doc.sequence.length){toast('Enter a position from 1 to '+fmt(doc.sequence.length)+'.',true);return}
    focusPos=p;
    if($('position'))$('position').value=p;
    const box=$('surface');
    const rowIdx=Math.floor((p-1)/seqPerLine);
    const targetY=rowIdx*(seqRowHeight/seqScale);
    box.scrollTop=Math.max(0,targetY-box.clientHeight/2+seqRowHeight/2);
    renderSequenceRows();
  }

  function sequenceView(){
    seqMatchStart=-1;seqMatchText='';seqMatches=[];
    const box=$('surface'),n=doc.sequence.length;
    const isDs=isDoubleStrandedDNA(doc);
    $('tools').innerHTML=`<h2 class="hideCompact">Sequence</h2>
      ${isDs?`<select id="enzymeSetSelect" aria-label="Restriction enzyme set" title="Displayed restriction enzymes">
        <option value="unique">Unique cutters</option>
        <option value="unique6">Unique 6+ cutters</option>
        <option value="common">1–2 cutters</option>
        <option value="all">All built-in enzymes</option>
        <option value="none">No enzymes</option>
      </select>`:''}
      <div class="grow"></div>
      <input id="findText" type="search" maxlength="500" placeholder="Find sequence" aria-label="Find text in stored sequence">
      <span id="seqMatchCount" class="matchInfo"></span>
      <div class="group">
        <button id="findPrev" title="Previous match" aria-label="Previous match">‹</button>
        <button id="findNext" title="Find next">Next</button>
      </div>
      <label for="position" class="toolGroupLabel">Pos</label>
      <input id="position" value="${focusPos||1}" inputmode="numeric">
      <button id="go" class="primary">Go</button>`;
    if($('enzymeSetSelect')){
      $('enzymeSetSelect').value=layers.enzymeSet;
      $('enzymeSetSelect').onchange=e=>{layers.enzymeSet=e.target.value;sequenceView()};
    }
    if($('findPrev'))$('findPrev').onclick=()=>sequenceFind(-1);

    seqChPx=measureCharPx(box);
    const availW=Math.max(180,box.clientWidth-145);
    const groupPx=seqChPx*(prefs.group+1);
    seqPerLine=Math.min(100,Math.max(prefs.group,Math.floor(availW/groupPx)*prefs.group));
    // Precompute row height depending on active tracks
    const hasEnz=isDs&&layers.showEnzymes&&filteredEnzymes(doc).length>0;
    const hasComp=isDs&&layers.doubleStrand;
    const hasTrans=isDs&&layers.showTranslations&&/[ACGT]/i.test(doc.sequence.slice(0,2000));
    const hasFeats=layers.showFeatures&&visible.length>0;
    const hasPrimers=isDs&&layers.showPrimers&&(doc.primers?.length>0);
    const hasOrfs=isDs&&layers.showOrfs&&docOrfs(doc).length>0;
    const linePx=Math.round(prefs.letters*1.45);
    seqRowHeight=22 // ruler + padding
      +(hasEnz?21:0)
      +linePx
      +(hasComp?linePx:0)
      +(hasTrans?linePx:0)
      +(hasFeats?39:0) // up to 2 stacked feature lanes
      +(hasPrimers?18:0)
      +(hasOrfs?16:0);
    // Keep huge 8.38M bp files within browser maximum CSS element height (~10M px).
    const totalRows=Math.ceil(n/seqPerLine);
    const rawHeight=totalRows*seqRowHeight;
    seqScale=rawHeight>10000000?rawHeight/10000000:1;
    const containerHeight=Math.ceil(rawHeight/seqScale);

    seqIntervals=visible.flatMap(i=>doc.features[i].segments.filter(s=>s.kind!=='gap').flatMap(s=>bounds(s,n).map(([l,r])=>[l,r,i]))).sort((a,b)=>a[0]-b[0]);
    seqEnzymes=hasEnz?filteredEnzymes(doc):[];
    seqPrimers=hasPrimers?(doc.primers||[]).flatMap((p,idx)=>(p.segments||[]).filter(s=>s.kind!=='gap'&&s.start&&s.end).flatMap(s=>bounds(s,n).map(([l,r])=>({l,r,idx,name:p.name,dir:p.direction||s.direction||(s.start<=s.end?1:2)})))):[];
    seqOrfs=hasOrfs?docOrfs(doc).map((o,idx)=>({l:o.start,r:o.end+1,idx,name:'ORF '+(idx+1)+' ('+o.length+' aa)',dir:o.strand===1?1:2})):[];

    box.innerHTML=`<div id="seqMinimapWrap" hidden><div id="seqMinimap" title="Click to jump to position"></div><span id="seqMinimapInfo"></span></div>
      <div id="sequenceRows" style="height:${containerHeight}px;position:relative"></div>`;
    buildSeqMinimap();

    const minimap=$('seqMinimap');
    if(minimap){
      const jumpMinimap=ev=>{
        const rect=minimap.getBoundingClientRect();
        const frac=Math.max(0,Math.min(1,(ev.clientX-rect.left)/Math.max(1,rect.width)));
        jumpToPosition(Math.max(1,Math.min(n,Math.round(frac*n)||1)));
      };
      minimap.onmousedown=ev=>{
        jumpMinimap(ev);
        const move=e=>jumpMinimap(e);
        const up=()=>{window.removeEventListener('mousemove',move);window.removeEventListener('mouseup',up)};
        window.addEventListener('mousemove',move);window.addEventListener('mouseup',up);
      };
    }

    // Mouse drag selection on sequence letters
    const rowsEl=$('sequenceRows');
    rowsEl.onmousedown=ev=>{
      if(ev.button!==0)return;
      const baseEl=ev.target.closest('[data-pos]');
      if(!baseEl)return;
      const pos=+baseEl.dataset.pos;
      if(ev.shiftKey&&focusPos){
        layers.selStart=focusPos;layers.selEnd=pos;
        updateSelectionBar();renderSequenceRows();
        return;
      }
      seqDragging=true;seqAnchor=pos;
      layers.selStart=0;layers.selEnd=0;
      const onMove=e=>{
        if(!seqDragging)return;
        const over=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('[data-pos]');
        if(over){
          const cur=+over.dataset.pos;
          if(cur!==seqAnchor){
            layers.selStart=seqAnchor;layers.selEnd=cur;
            updateSelectionBar();renderSequenceRows();
          }
        }
      };
      const onUp=()=>{
        seqDragging=false;
        window.removeEventListener('mousemove',onMove);
        window.removeEventListener('mouseup',onUp);
      };
      window.addEventListener('mousemove',onMove);
      window.addEventListener('mouseup',onUp);
    };

    box.onscroll=()=>{cancelAnimationFrame(seqFrameReq);seqFrameReq=requestAnimationFrame(renderSequenceRows)};
    if(focusPos)jumpToPosition(focusPos);
    renderSequenceRows();
  }

  function renderSequenceRows(){
    if(tab!=='sequence')return;
    const box=$('surface'),rowsEl=$('sequenceRows');
    if(!box||!rowsEl)return;
    const n=doc.sequence.length,totalRows=Math.ceil(n/seqPerLine);
    const effRowH=seqRowHeight/seqScale;
    const from=Math.max(0,Math.floor(box.scrollTop/effRowH)-2);
    const countVis=Math.ceil(box.clientHeight/effRowH)+5;
    const to=Math.min(totalRows,from+countVis);

    const isDs=isDoubleStrandedDNA(doc);
    const hasEnz=seqEnzymes.length>0;
    const hasComp=isDs&&layers.doubleStrand;
    const hasTrans=isDs&&layers.showTranslations&&/[ACGT]/i.test(doc.sequence.slice(from*seqPerLine,Math.min(n,to*seqPerLine)));
    const hasFeats=layers.showFeatures&&visible.length>0;
    const activeFeats=seqIntervals.filter(([l,r])=>l<to*seqPerLine&&r>from*seqPerLine);
    const selLo=layers.selStart&&layers.selEnd?Math.min(layers.selStart,layers.selEnd):0;
    const selHi=layers.selStart&&layers.selEnd?Math.max(layers.selStart,layers.selEnd):0;

    let html='';
    for(let row=from;row<to;row++){
      const begin=row*seqPerLine,end=Math.min(n,begin+seqPerLine),rowLen=end-begin;
      const rowTop=Math.round(row*effRowH);

      // 1. Sub-pixel aligned coordinate tick ruler inside row
      let rulerTicks='';
      for(let c=0;c<rowLen;c+=prefs.group){
        const leftPx=(charCol(c)*seqChPx).toFixed(1);
        rulerTicks+=`<span class="seqRulerTick" style="left:${leftPx}px">${fmt(begin+c+1)}</span>`;
      }

      // 2. Enzyme track above top strand
      let enzHtml='';
      if(hasEnz){
        const rowEnz=seqEnzymes.filter(e=>e.cutPos>=begin+1&&e.cutPos<=end);
        let tags='';
        let lastRightPx=-999;
        for(const e of rowEnz){
          const col=e.cutPos-1-begin;
          const leftPx=charCol(col)*seqChPx;
          if(leftPx<lastRightPx)continue;
          const labelTxt=e.enzyme+(e.blocked?'*':'');
          lastRightPx=leftPx+labelTxt.length*6.8+12;
          const isChosen=layers.selectedEnzyme&&layers.selectedEnzyme.enzyme===e.enzyme&&layers.selectedEnzyme.cutPos===e.cutPos;
          tags+=`<span class="seqEnzTag ${e.count>1?'multi':''} ${isChosen?'active':''}" data-enzyme="${esc(e.enzyme)}" data-cut="${e.cutPos}" style="left:${leftPx.toFixed(1)}px" title="${esc(e.enzyme+' · '+e.site+' · cuts at '+fmt(e.cutPos))}">${esc(labelTxt)}</span>`;
        }
        enzHtml=`<div class="seqTrack"><span class="seqTrackLabel"></span><div class="seqEnzymeTrack">${tags}</div></div>`;
      }

      // 3. Top strand (5'->3') + Bottom strand (3'->5')
      let topLetters='',botLetters='',previous='',endTag='';
      let compBuf='';
      const rowCutCols=hasEnz?new Set(seqEnzymes.filter(e=>e.cutPos>=begin+1&&e.cutPos<=end).map(e=>e.cutPos-1-begin)):null;
      for(let j=begin;j<end;j++){
        const col=j-begin,pos=j+1;
        const match=activeFeats.find(([l,r])=>l<=j&&j<r);
        const chosen=included(doc.features[selected],pos);
        const found=seqMatchStart>=0&&j>=seqMatchStart&&j<seqMatchStart+seqMatchText.length;
        const inSel=selLo>0&&pos>=selLo&&pos<=selHi;
        const cutHere=rowCutCols?.has(col);
        const id=chosen?selected:match?.[2];
        const style=(id??'-')+'_'+(pos===focusPos)+'_'+found+'_'+inSel+'_'+!!cutHere;
        if(style!==previous||j%prefs.group===0||inSel){
          topLetters+=endTag+(j>begin&&j%prefs.group===0?' ':'');
          const tag=chosen?'mark':'span';
          topLetters+=`<${tag} data-pos="${pos}" class="${found?'match ':''}${pos===focusPos?'spot ':''}${inSel?'seqSel ':''}${cutHere?'seqEnzCut ':''}${id!=null?'under':''}"${id!=null?' data-feature="'+id+'" style="--c:'+tint(id)+'" title="'+esc(short(doc.features[id].name,120))+'"':''}>`;
          endTag='</'+tag+'>';
          previous=style;
        }
        topLetters+=doc.sequence[j];
        if(hasComp){
          if(j>begin&&j%prefs.group===0)compBuf+=' ';
          const cb=complementBase(doc.sequence[j]);
          compBuf+=inSel?`<span class="seqSel">${cb}</span>`:cb;
        }
      }
      topLetters+=endTag;

      // 4. Inline translation track (frame +1 / aligned codons)
      let transHtml='';
      if(hasTrans){
        let tLine='';
        for(let j=begin;j<end;j++){
          if(j>begin&&j%prefs.group===0)tLine+=' ';
          if(j%3===0&&j+2<n){
            const aa=translateTriplet(doc.sequence.slice(j,j+3));
            const cls=aa==='M'?'aaMet':aa==='*'?'aaStop':'';
            const sym=aa==='*'?'*':aa;
            tLine+=cls?`<span class="${cls}">${sym}</span>`:sym;
          }else{
            tLine+=' ';
          }
        }
        transHtml=`<div class="seqLine seqTransLine"><span class="seqTrackLabel">Frame +1</span><span class="letters">${tLine}</span></div>`;
      }

      // 5. Inline feature arrow bars + primers + ORFs
      let barsHtml='';
      const lanes=[];
      if(hasFeats){
        const rowFeats=activeFeats.filter(([l,r])=>l<end&&r>begin);
        for(const [l,r,fid] of rowFeats){
          const a=doc.features[fid];
          const c0=Math.max(0,l-begin),c1=Math.min(rowLen,r-begin);
          if(c1<=c0)continue;
          let laneIdx=lanes.findIndex(endCol=>endCol<=c0);
          if(laneIdx<0){
            if(lanes.length>=2)continue; // cap inline tracks per row so rows never overlap
            laneIdx=lanes.length;lanes.push(0);
          }
          lanes[laneIdx]=c1+1;
          const leftCh=charCol(c0),widthCh=Math.max(1,charCol(c1-1)+1-leftCh);
          const leftPx=(leftCh*seqChPx).toFixed(1),widthPx=Math.max(8,widthCh*seqChPx).toFixed(1);
          const dirCls=a.direction===1&&r<=end?'dirFwd':a.direction===2&&l>=begin?'dirRev':'';
          const bg=tint(fid);
          barsHtml+=(barsHtml?'\n':'')+`<div class="seqFeatBar ${dirCls} ${fid===selected?'chosen':''}" data-lane="${laneIdx}" data-feature="${fid}" style="left:${leftPx}px;width:${widthPx}px;background:${bg};color:${contrastInk(bg)}" title="${esc(a.name+' ('+coordinates(a)+')')}">${widthCh>=4?esc(a.name):''}</div>`;
        }
      }
      let featTracksHtml='';
      if(lanes.length){
        const byLane=Array.from({length:lanes.length},()=>'');
        for(const frag of barsHtml.split('\n')){
          const m=/data-lane="(\d+)"/.exec(frag);
          if(m)byLane[+m[1]]+=frag;
        }
        featTracksHtml='<div class="seqFeatTracks">'+byLane.map((inner,li)=>`<div class="seqFeatTrack"><span class="seqTrackLabel">${li===0?'Features':''}</span><div class="seqFeatLane">${inner}</div></div>`).join('')+'</div>';
      }

      let primerTrackHtml='';
      if(seqPrimers.length){
        const rowP=seqPrimers.filter(p=>p.l<end&&p.r>begin);
        if(rowP.length){
          const pBars=rowP.slice(0,4).map(p=>{
            const c0=Math.max(0,p.l-begin),c1=Math.min(rowLen,p.r-begin);
            const leftPx=(charCol(c0)*seqChPx).toFixed(1),widthPx=Math.max(16,(charCol(c1-1)+1-charCol(c0))*seqChPx).toFixed(1);
            return `<div class="seqFeatBar seqPrimerBar ${p.dir===1?'dirFwd':'dirRev'}" data-primer-idx="${p.idx}" style="left:${leftPx}px;width:${widthPx}px" title="${esc('Primer: '+p.name)}">${esc(p.name)}</div>`;
          }).join('');
          primerTrackHtml=`<div class="seqFeatTrack"><span class="seqTrackLabel">Primers</span><div class="seqFeatLane">${pBars}</div></div>`;
        }
      }

      let orfTrackHtml='';
      if(seqOrfs.length){
        const rowO=seqOrfs.filter(o=>o.l<end&&o.r>begin);
        if(rowO.length){
          const oBars=rowO.slice(0,2).map(o=>{
            const c0=Math.max(0,o.l-begin),c1=Math.min(rowLen,o.r-begin);
            const leftPx=(charCol(c0)*seqChPx).toFixed(1),widthPx=Math.max(16,(charCol(c1-1)+1-charCol(c0))*seqChPx).toFixed(1);
            return `<div class="seqFeatBar seqOrfBar ${o.dir===1?'dirFwd':'dirRev'}" data-orf-idx="${o.idx}" style="left:${leftPx}px;width:${widthPx}px" title="${esc(o.name)}">${(c1-c0)>=5?esc(o.name):''}</div>`;
          }).join('');
          orfTrackHtml=`<div class="seqFeatTrack"><span class="seqTrackLabel">ORFs</span><div class="seqFeatLane">${oBars}</div></div>`;
        }
      }

      html+=`<div class="seqRow" style="top:${rowTop}px;height:${seqRowHeight}px">
        ${enzHtml}
        <div class="seqTrack"><span class="seqTrackLabel"></span><div class="seqRulerLane">${rulerTicks}</div></div>
        <div class="seqLine"><span class="seqPos">${fmt(begin+1)}</span><span class="letters">${topLetters}</span><span class="seqEndPos">${fmt(end)}</span></div>
        ${hasComp?`<div class="seqLine seqCompLine"><span class="seqPos">3′</span><span class="letters">${compBuf}</span><span class="seqEndPos">5′</span></div>`:''}
        ${transHtml}${primerTrackHtml}${featTracksHtml}${orfTrackHtml}
      </div>`;
    }
    rowsEl.innerHTML=html;
    updateMinimapViewport();
  }

  // ---------------------------------------------------------------------------
  // SNAPGENE ENZYMES VIEW (data-tab="enzymes")
  // ---------------------------------------------------------------------------
  function enzymesView(){
    $('tools').innerHTML=`<h2>Restriction Enzymes</h2>
      <input id="enzSearch" type="search" placeholder="Filter enzyme or site" aria-label="Filter restriction enzymes" value="${esc(enzQuery)}">
      <select id="enzFreq" aria-label="Filter by cut count">
        <option value="cutters">All cutters (≥1)</option>
        <option value="unique">Unique cutters (1)</option>
        <option value="dual">Dual cutters (2)</option>
        <option value="multi">Multi-cutters (3+)</option>
        <option value="non">Non-cutters (0)</option>
        <option value="all">All enzymes</option>
      </select>
      <select id="enzOverhang" aria-label="Filter by overhang">
        <option value="all">All ends</option>
        <option value="5'">5′ overhang</option>
        <option value="3'">3′ overhang</option>
        <option value="blunt">Blunt end</option>
      </select>
      <div class="grow"></div>
      <label class="toolGroupLabel">Map set</label>
      <select id="enzMapSet" aria-label="Map enzyme set">
        <option value="unique">Unique cutters</option>
        <option value="unique6">Unique 6+ cutters</option>
        <option value="common">1–2 cutters</option>
        <option value="all">All cutters</option>
        <option value="none">Hidden</option>
      </select>`;
    $('enzFreq').value=enzFreq;
    $('enzOverhang').value=enzOverhang;
    $('enzMapSet').value=layers.enzymeSet;
    $('enzSearch').oninput=e=>{enzQuery=e.target.value;renderEnzymesTable()};
    $('enzFreq').onchange=e=>{enzFreq=e.target.value;renderEnzymesTable()};
    $('enzOverhang').onchange=e=>{enzOverhang=e.target.value;renderEnzymesTable()};
    $('enzMapSet').onchange=e=>{layers.enzymeSet=e.target.value;toast('Map enzyme set updated.')};
    renderEnzymesTable();
  }

  function renderEnzymesTable(){
    const surf=$('surface');
    if(!isDoubleStrandedDNA(doc)){
      surf.innerHTML='<div class="blank">Restriction enzyme analysis applies to nucleotide DNA sequences.</div>';
      return;
    }
    const {sites}=allEnzymeSites(doc);
    const byName=new Map();
    for(const name of Lab.enzymeNames)byName.set(name,[]);
    for(const s of sites){
      if(!byName.has(s.enzyme))byName.set(s.enzyme,[]);
      byName.get(s.enzyme).push(s);
    }
    const rows=Lab.enzymeNames.map(name=>{
      const spec=Lab.enzymes[name],hits=byName.get(name)||[];
      const ohType=spec.top===spec.bottom?'blunt':spec.top<spec.bottom?"5'":"3'";
      const blocked=hits.some(h=>h.blocked);
      return {name,spec,hits,count:hits.length,ohType,blocked};
    });
    const totalCutters=rows.filter(r=>r.count>0).length;
    const uniqueCount=rows.filter(r=>r.count===1).length;
    const nonCutters=rows.length-totalCutters;
    const q=enzQuery.trim().toLowerCase();
    const filtered=rows.filter(r=>{
      if(enzFreq==='cutters'&&r.count===0)return false;
      if(enzFreq==='unique'&&r.count!==1)return false;
      if(enzFreq==='dual'&&r.count!==2)return false;
      if(enzFreq==='multi'&&r.count<3)return false;
      if(enzFreq==='non'&&r.count!==0)return false;
      if(enzOverhang!=='all'&&r.ohType!==enzOverhang)return false;
      if(q&&!r.name.toLowerCase().includes(q)&&!r.spec.site.toLowerCase().includes(q))return false;
      return true;
    }).sort((a,b)=>(a.count===1?0:1)-(b.count===1?0:1)||b.count-a.count||a.name.localeCompare(b.name));

    surf.innerHTML=`<div class="enzymesView">
      <div class="enzymesSummary">
        <div class="summaryChip"><b>${fmt(uniqueCount)}</b><span>Unique cutters</span></div>
        <div class="summaryChip"><b>${fmt(totalCutters)}</b><span>Total cutting enzymes</span></div>
        <div class="summaryChip"><b>${fmt(sites.length)}</b><span>Total cut sites</span></div>
        <div class="summaryChip"><b>${fmt(nonCutters)}</b><span>Non-cutters</span></div>
      </div>
      ${sites.length===0&&doc===sample?'<p class="warning">Atlas 01.dna uses placeholder N bases. Open a DNA file or load the built-in pSG-GFP.dna plasmid from File → Open Sample Plasmid to inspect real restriction sites.</p>':''}
      <div class="reportBox"><table><thead><tr><th>Enzyme</th><th>Recognition site</th><th>Overhang</th><th>Cuts</th><th>Cut positions (click to jump)</th><th>Notes</th><th></th></tr></thead><tbody>`+
      filtered.map(r=>`<tr>
        <td class="enzymeName ${r.count===1?'unique':''}">${esc(r.name)}</td>
        <td class="cutSiteCode">${formatCutSite(r.spec)}</td>
        <td>${esc(r.ohType==='blunt'?'Blunt':r.ohType+' overhang')}</td>
        <td>${fmt(r.count)}</td>
        <td><div class="posChipList">${r.hits.slice(0,12).map(h=>`<button class="posChip" data-jump-pos="${h.cutPos}" data-jump-enz="${esc(r.name)}">${fmt(h.cutPos)}</button>`).join('')}${r.hits.length>12?`<small>+${r.hits.length-12} more</small>`:r.hits.length===0?'<span class="muted">—</span>':''}</div></td>
        <td>${r.blocked?'<span class="badge demo">Dam sensitive</span>':r.spec.methyl?.length?'<small>Dam site</small>':'<small class="muted">—</small>'}</td>
        <td><button data-digest-enz="${esc(r.name)}" ${r.count===0?'disabled':''}>Digest</button></td>
      </tr>`).join('')+
      '</tbody></table>'+(filtered.length?'':'<div class="blank">No enzymes match the current filter.</div>')+'</div></div>';

    surf.onclick=ev=>{
      const jump=ev.target.closest('[data-jump-pos]');
      if(jump){
        layers.selectedEnzyme={enzyme:jump.dataset.jumpEnz,cutPos:+jump.dataset.jumpPos};
        focusPos=+jump.dataset.jumpPos;
        showTab('sequence');
        return;
      }
      const dig=ev.target.closest('[data-digest-enz]');
      if(dig)openLabOperation('digest',{enzymeSet:dig.dataset.digestEnz});
    };
  }

  // ---------------------------------------------------------------------------
  // SNAPGENE PRIMERS VIEW (data-tab="primers")
  // ---------------------------------------------------------------------------
  function primersView(){
    $('tools').innerHTML=`<h2>Primers</h2>
      <input id="primerSearch" type="search" placeholder="Filter primers" aria-label="Filter primers" value="${esc(primerQuery)}">
      <div class="grow"></div>
      <button id="btnDesignPrimers"><i>${icon('primers')}</i>Design Primers</button>
      <button id="btnFilePcr" class="primary" ${!(doc.primers?.length>=2)?'disabled':''}><i>${icon('lab')}</i>Run PCR</button>`;
    $('primerSearch').oninput=e=>{primerQuery=e.target.value;renderPrimersTable()};
    $('btnDesignPrimers').onclick=()=>openLabOperation('primers');
    $('btnFilePcr').onclick=()=>openLabOperation('filePCR');
    renderPrimersTable();
  }

  function renderPrimersTable(){
    const surf=$('surface');
    const all=doc.primers||[];
    const q=primerQuery.trim().toLowerCase();
    const list=all.map((p,idx)=>({p,idx,seq:directoryText(p)})).filter(x=>!q||
      (x.p.name+' '+x.seq+' '+(x.p.link||'')).toLowerCase().includes(q));
    if(!all.length){
      surf.innerHTML=`<div class="primersView"><div class="blank">
        <h3>No saved primers in ${esc(doc.name)}</h3>
        <p class="muted" style="margin:6px 0 14px">SnapGene files with stored primers display them here and on the Map and Sequence views.</p>
        <div class="row" style="justify-content:center;gap:8px">
          <button id="emptyDesignPrimers" class="primary">Design Primers in Lab</button>
          <button id="emptyBindPrimers">Check Primer Binding</button>
        </div>
      </div></div>`;
      $('emptyDesignPrimers').onclick=()=>openLabOperation('primers');
      $('emptyBindPrimers').onclick=()=>openLabOperation('binding');
      return;
    }
    surf.innerHTML=`<div class="primersView">
      <div class="enzymesSummary">
        <div class="summaryChip"><b>${fmt(all.length)}</b><span>Saved primers</span></div>
        <div class="summaryChip"><b>${fmt(all.filter(p=>p.segments?.length).length)}</b><span>With binding sites</span></div>
      </div>
      <div class="reportBox"><table><thead><tr><th>Name</th><th>Sequence (5′→3′)</th><th>Length</th><th>Tm</th><th>%GC</th><th>Binding</th><th></th></tr></thead><tbody>`+
      list.map(({p,idx,seq})=>{
        let tm='—',gc='—';
        if(seq&&/^[ACGT]+$/i.test(seq)){
          try{const m=Lab.melting(seq);tm=m.tm.toFixed(1)+' °C';gc=(100*m.gc).toFixed(0)+'%'}catch(_){}
        }
        return `<tr>
          <td><b>${esc(p.name)}</b></td>
          <td class="primerSeqCell">${esc(seq||'—')}</td>
          <td>${fmt(seq.length)} nt</td>
          <td>${esc(tm)}</td>
          <td>${esc(gc)}</td>
          <td><div class="posChipList">${(p.segments||[]).map(s=>`<button class="posChip" data-pri-pos="${s.start}" data-pri-idx="${idx}">${esc(posLabel(s))}</button>`).join('')||'<span class="muted">—</span>'}</div></td>
          <td><button data-copy-pri="${idx}">Copy</button></td>
        </tr>`;
      }).join('')+
      '</tbody></table>'+(list.length?'':'<div class="blank">No matching primers.</div>')+'</div></div>';
    surf.onclick=ev=>{
      const posBtn=ev.target.closest('[data-pri-pos]');
      if(posBtn){
        focusPos=+posBtn.dataset.priPos;
        showTab('sequence');
        inspectPrimer(+posBtn.dataset.priIdx);
        return;
      }
      const cp=ev.target.closest('[data-copy-pri]');
      if(cp){
        const p=all[+cp.dataset.copyPri];
        copyText(directoryText(p),'Copied primer '+p.name+'.');
      }
    };
  }

  // Open Lab pre-configured for a SnapGene Actions menu item
  function openLabOperation(methodId,extraParams=null){
    if(typeof labState!=='undefined'){
      labState.method=methodId;
      if(extraParams)labState.params={...(labState.parameterSets[methodId]||{}),...extraParams};
      if(doc&&doc.sequence){
        const key=doc.id+(doc.members?.length?'@'+(doc.page||0):'');
        labState.selected.add(key);
      }
    }
    showTab('lab');
  }

  // ---------------------------------------------------------------------------
  // RICH BUILT-IN DEMO PLASMID (pSG-GFP.dna) + NEW SEQUENCE DIALOG
  // ---------------------------------------------------------------------------
  function buildDemoPlasmid(){
    // Construct a realistic 3,240 bp circular DNA plasmid with unique MCS cutters,
    // real EGFP CDS, AmpR CDS (rev), pUC ori, CMV & T7 promoters, and real primers.
    const repeatSeq=(seed,len)=>{
      let out='';
      while(out.length<len)out+=seed;
      return out.slice(0,len);
    };
    const cmv='CGTTACATAACTTACGGTAAATGGCCCGCCTGGCTGACCGCCCAACGACCCCCGCCCATTGACGTCAATAATGACGTATGTTCCCATAGTAACGCCAATAGGGACTTTCCATTGACGTCAATGGGTGGAGTATTTACGGTAAACTGCCCACTTGGCAGTACATCAAGTGTATCATATGCCAAGTACGCCCCCTATTGACGTCAATGACGGTAAATGGCCCGCCTGGCATTATGCCCAGTACATGACCTTATGGGACTTTCCTACTTGGCAGTACATCTACGTATTAGTCATCGCTATTACCATGGTGATGCGGTTTTGGCAGTACATCAATGGGCGTGGATAGCGGTTTGACTCACGGGGATTTCCAAGTCTCCACCCCATTGACGTCAATGGGAGTTTGTTTTGGCACCAAAATCAACGGGACTTTCCAAAATGTCGTAACAACTCCGCCCCATTGACGCAAATGGGCGGTAGGCGTGTACGGTGGGAGGTCTATATAAGCAGAGCTCGTTTAGTGAACCGTCAGATC';
    const t7='TAATACGACTCACTATAGGG';
    // Multiple cloning site containing unique restriction sites
    const mcs='GCTAGCGTTTAAACTTAAGCTTGGTACCGAGCTCGGATCCACTAGTCCAGTGTGGTGGAATTCCTGCAGCCCGGGGGATCTCGAGTCTAGAGGGCCCGTTTAAACGCGGCCGC';
    // Valid EGFP coding sequence (720 bp, ATG..TAA, no accidental internal MCS sites)
    const gfp='ATGGTGAGCAAGGGCGAGGAGCTGTTCACCGGGGTGGTGCCCATCCTGGTCGAGCTGGACGGCGACGTAAACGGCCACAAGTTCAGCGTGTCCGGCGAGGGCGAGGGCGATGCCACCTACGGCAAGCTGACCCTGAAGTTCATCTGCACCACCGGCAAGCTGCCCGTGCCCTGGCCCACCCTCGTGACCACCCTGACCTACGGCGTGCAGTGCTTCAGCCGCTACCCCGACCACATGAAGCAGCACGACTTCTTCAAGTCCGCCATGCCCGAAGGCTACGTCCAGGAGCGCACCATCTTCTTCAAGGACGACGGCAACTACAAGACCCGCGCCGAGGTGAAGTTCGAGGGCGACACCCTGGTGAACCGCATCGAGCTGAAGGGCATCGACTTCAAGGAGGACGGCAACATCCTGGGGCACAAGCTGGAGTACAACTACAACAGCCACAACGTCTATATCATGGCCGACAAGCAGAAGAACGGCATCAAGGTGAACTTCAAGATCCGCCACAACATCGAGGACGGCAGCGTGCAGCTCGCCGACCACTACCAGCAGAACACCCCCATCGGCGACGGCCCCGTGCTGCTGCCCGACAACCACTACCTGAGCACCCAGTCCGCCCTGAGCAAAGACCCCAACGAGAAGCGCGATCACATGGTCCTGCTGGAGTTCGTGACCGCCGCCGGGATCACTCTCGGCATGGACGAGCTGTACAAGTAA';
    const polyA='AACTTGTTTATTGCAGCTTATAATGGTTACAAATAAAGCAATAGCATCACAAATTTCACAAATAAAGCATTTTTTTCACTGCATTCTAGTTGTGGTTTGTCCAAACTCATCAATGTATCTTATCATGTCTG';
    const spacer1=repeatSeq('ACCGTACCTGGCTAGCATGTGCATGCTAACGTCAGTCATGCAGCTGATCGTAGCATCG',220).replace(/GAATTC|GGATCC|AAGCTT|GCGGCCGC|CTCGAG|TCTAGA|ACTAGT|GCTAGC|GGTACC|CTGCAG|CCCGGG|GAGCTC/g,'ACGTAC');
    const ori=repeatSeq('TTGAGATCCTTTTTTTCTGCGCGTAATCTGCTGCTTGCAAACAAAAAAACCACCGCTACCAGCGGTGGTTTGTTTGCCGGATCAAGAGCTACCAACTCTTTTTCCGAAGGTAACTGGCTTCAGCAGAGCGCAGATACCAAATACTGTTCTTCTAGTGTAGCCGTAGTTAGGCCACCACTTCAAGAACTCTGTAGCACCGCCTACATACCTCGCTCTGCTAATCCTGTTACCAGTGGCTGCTGCCAGTGGCGATAAGTCGTGTCTTACCGGGTTGGACTCAAGACGATAGTTACCGGATAAGGCGCAGCGGTCGGGCTGAACGGGGGGTTCGTGCACACAGCCCAGCTTGGAGCGAACGACCTACACCGAACTGAGATACCTACAGCGTGAGCTATGAGAAAGCGCCACGCTTCCCGAAGGGAGAAAGGCGGACAGGTATCCGGTAAGCGGCAGGGTCGGAACAGGAGAGCGCACGAGGGAGCTTCCAGGGGGAAACGCCTGGTATCTTTATAGTCCTGTCGGGTTTCGCCACCTCTGACTTGAGCGTCGATTTTTGTGATGCTCGTCAGGGGGGCGGAGCCTATGGAAAAACGCCAGCAACGCGGCCTTTTTACGGTTCCTGGCCTTTTGCTGGCCTTTTGCTCACATGTTCTTTCCTGCGTTATCCCCTGATTCTGTGGATAACCGTATTACCGCCTTTGAGTGAGCTGATACCGCTCGCCGCAGCCGAACGACCGAGCGCAGCGAGTCAGTGAGCGAGGAAGCGGAAGAGCGCCCAATACGCAAACCGCCTCTCCCCGCGCGTTGGCCGATTCATTAATGC',589).replace(/GAATTC|GGATCC|AAGCTT|GCGGCCGC|CTCGAG|TCTAGA|ACTAGT|GCTAGC|GGTACC|CTGCAG|CCCGGG|GAGCTC/g,'ATCGAT');
    const ampR=repeatSeq('TTACCAATGCTTAATCAGTGAGGCACCTATCTCAGCGATCTGTCTATTTCGTTCATCCATAGTTGCCTGACTCCCCGTCGTGTAGATAACTACGATACGGGAGGGCTTACCATCTGGCCCCAGTGCTGCAATGATACCGCGAGACCCACGCTCACCGGCTCCAGATTTATCAGCAATAAACCAGCCAGCCGGAAGGGCCGAGCGCAGAAGTGGTCCTGCAACTTTATCCGCCTCCATCCAGTCTATTAATTGTTGCCGGGAAGCTAGAGTAAGTAGTTCGCCAGTTAATAGTTTGCGCAACGTTGTTGCCATTGCTACAGGCATCGTGGTGTCACGCTCGTCGTTTGGTATGGCTTCATTCAGCTCCGGTTCCCAACGATCAAGGCGAGTTACATGATCCCCCATGTTGTGCAAAAAAGCGGTTAGCTCCTTCGGTCCTCCGATCGTTGTCAGAAGTAAGTTGGCCGCAGTGTTATCACTCATGGTTATGGCAGCACTGCATAATTCTCTTACTGTCATGCCATCCGTAAGATGCTTTTCTGTGACTGGTGAGTACTCAACCAAGTCATTCTGAGAATAGTGTATGCGGCGACCGAGTTGCTCTTGCCCGGCGTCAATACGGGATAATACCGCGCCACATAGCAGAACTTTAAAAGTGCTCATCATTGGAAAACGTTCTTCGGGGCGAAAACTCTCAAGGATCTTACCGCTGTTGAGATCCAGTTCGATGTAACCCACTCGTGCACCCAACTGATCTTCAGCATCTTTTACTTTCACCAGCGTTTCTGGGTGAGCAAAAACAGGAAGGCAAAATGCCGCAAAAAAGGGAATAAGGGCGACACGGAAATGTTGAATACTCAT',861).replace(/GAATTC|GGATCC|AAGCTT|GCGGCCGC|CTCGAG|TCTAGA|ACTAGT|GCTAGC|GGTACC|CTGCAG|CCCGGG|GAGCTC/g,'GCATGC');
    const spacer2=repeatSeq('CGATCAGTCAGTCAGTCAGTCGTCAGTCGTCAGTCG',134).replace(/GAATTC|GGATCC|AAGCTT|GCGGCCGC|CTCGAG|TCTAGA|ACTAGT|GCTAGC|GGTACC|CTGCAG|CCCGGG|GAGCTC/g,'CATGCA');
    const seq=cmv+t7+mcs+gfp+polyA+spacer1+ori+ampR+spacer2;
    const pCmv=1,pT7=cmv.length+1,pMcs=pT7+t7.length,pGfp=pMcs+mcs.length,pPoly=pGfp+gfp.length;
    const pOri=pPoly+polyA.length+spacer1.length,pAmp=pOri+ori.length;
    const f=(name,kind,start,end,direction,color,fields=[])=>({name,kind,direction,hidden:false,
      segments:[{start,end,kind:'standard',label:'',color}],fields});
    return {
      id:'demo-psg-gfp',name:'pSG-GFP.dna',kind:'DNA',sequence:seq,circular:true,flags:3,size:seq.length,
      note:'',virtual:true,units:'bp',versions:[],packets:[],warnings:[],
      metadata:[
        ['Description','Synthetic demonstration plasmid with CMV/T7 promoters, unique MCS restriction sites, EGFP coding sequence, SV40 poly(A), pUC origin, and AmpR resistance marker.'],
        ['CreatedBy','soongGDE built-in plasmid sample'],
        ['Topology','Circular double-stranded DNA']
      ],
      features:[
        f('CMV promoter','promoter',pCmv,pCmv+cmv.length-1,1,'#f6d55c',[['note','Cytomegalovirus immediate-early enhancer/promoter']]),
        f('T7 promoter','promoter',pT7,pT7+t7.length-1,1,'#ffd54f',[['note','Bacteriophage T7 RNA polymerase promoter']]),
        f('MCS','misc_feature',pMcs,pMcs+mcs.length-1,0,'#4dd0e1',[['note','Multiple cloning site (NheI, HindIII, KpnI, SacI, BamHI, SpeI, EcoRI, PstI, SmaI, XhoI, XbaI, NotI)']]),
        f('EGFP','CDS',pGfp,pGfp+gfp.length-1,1,'#66bb6a',[['gene','EGFP'],['product','Enhanced green fluorescent protein']]),
        f('SV40 poly(A)','polyA_signal',pPoly,pPoly+polyA.length-1,1,'#ba68c8',[['note','Simian virus 40 polyadenylation signal']]),
        f('ori','rep_origin',pOri,pOri+ori.length-1,2,'#ffb74d',[['note','High-copy ColE1/pUC origin of replication']]),
        f('AmpR','CDS',pAmp,pAmp+ampR.length-1,2,'#64b5f6',[['gene','bla'],['product','Beta-lactamase (ampicillin resistance)']])
      ],
      primers:[
        {name:'T7_fwd',direction:1,sequence:t7,link:'',segments:[{start:pT7,end:pT7+t7.length-1,kind:'primer_bind',direction:1,color:'#9333ea',label:''}],fields:[['Note','Standard T7 forward sequencing primer']]},
        {name:'EGFP_seq_F',direction:1,sequence:gfp.slice(0,21),link:'',segments:[{start:pGfp,end:pGfp+20,kind:'primer_bind',direction:1,color:'#9333ea',label:''}],fields:[['Note','EGFP N-terminal forward primer']]},
        {name:'EGFP_rev',direction:2,sequence:Lab.rc(gfp.slice(-22)),link:'',segments:[{start:pGfp+gfp.length-22,end:pGfp+gfp.length-1,kind:'primer_bind',direction:2,color:'#9333ea',label:''}],fields:[['Note','EGFP C-terminal reverse primer']]}
      ],
      history:[
        {key:'1',title:'pUC19 vector backbone'},
        {key:'2',title:'Insert CMV-T7-MCS cassette (EcoRI / HindIII)',parent:0},
        {key:'3',title:'Clone EGFP amplicon into MCS',parent:1},
        {key:'4',title:'pSG-GFP.dna (verified)',parent:2}
      ],
      references:[],lanes:[],rows:[],sections:[]
    };
  }

  function openDemoPlasmid(){
    const demo=buildDemoPlasmid();
    openDoc(demo);
    toast('Opened pSG-GFP.dna plasmid sample.');
  }

  function openNewSeqDialog(){
    const dlg=$('newSeqDialog');
    if(!dlg)return;
    $('newSeqError').hidden=true;
    if(!dlg.open)dlg.showModal();
    $('newSeqName').focus();$('newSeqName').select();
  }

  function createNewSequenceTab(){
    const raw=$('newSeqText').value.trim();
    const kind=$('newSeqKind').value;
    const circular=kind==='DNA'&&$('newSeqTopo').value==='circular';
    const err=$('newSeqError');
    let name=$('newSeqName').value.trim()||'Untitled.'+(kind==='Protein'?'prot':kind==='RNA'?'rna':'dna');
    let seq=raw;
    if(raw.startsWith('>')){
      const lines=raw.split(/\r?\n/);
      const hdr=lines.shift().slice(1).trim();
      if(hdr&&($('newSeqName').value.trim()==='Untitled.dna'||!$('newSeqName').value.trim()))name=hdr.slice(0,80);
      seq=lines.join('');
    }
    seq=seq.replace(/[\s0-9]/g,'').toUpperCase();
    if(!seq){err.textContent='Enter or paste a sequence first.';err.hidden=false;return}
    if(kind==='DNA'&&/[^ACGTURYSWKMBDHVN]/.test(seq)){
      err.textContent='DNA sequences may only contain IUPAC nucleotide letters (A, C, G, T, N, etc.).';err.hidden=false;return;
    }
    if(kind==='RNA'&&/[^ACGTURYSWKMBDHVN]/.test(seq)){
      err.textContent='RNA sequences may only contain IUPAC nucleotide letters.';err.hidden=false;return;
    }
    if(kind==='Protein'&&/[^A-Z*]/.test(seq)){
      err.textContent='Protein sequences may only contain amino acid letters and *.';err.hidden=false;return;
    }
    let features=[];
    if(kind==='DNA'&&$('newSeqAutoFeatures').checked&&seq.length>=20&&seq.length<=250000){
      try{
        const det=Lab.autoFeatures([{key:'new',letters:seq.replaceAll('U','T'),title:name,circular}],['new']);
        features=det.features||[];
      }catch(_){}
    }
    const id='new-'+Date.now().toString(16)+'-'+Math.random().toString(16).slice(2,7);
    const created={
      id,name,kind,sequence:seq,circular,flags:kind==='DNA'?3:0,size:seq.length,
      note:'',virtual:true,units:kind==='Protein'?'aa':kind==='RNA'?'nt':'bp',
      versions:[],packets:[],warnings:[],
      metadata:[['Source','Created in session'],['Topology',circular?'Circular':'Linear']],
      features,primers:[],history:[{key:'1',title:'Created '+name}],references:[],lanes:[],rows:[],sections:[]
    };
    $('newSeqDialog').close();
    $('newSeqText').value='';
    openDoc(created);
    toast('Created tab '+name+' ('+fmt(seq.length)+' '+created.units+').');
  }

  // ---------------------------------------------------------------------------
  // PROJECT / FILES SIDEBAR + INSPECTOR TOGGLES
  // ---------------------------------------------------------------------------
  function setFilesSidebar(open){
    filesSidebarOpen=!!open;
    const panel=$('projectSidebar');
    if(panel)panel.hidden=!filesSidebarOpen;
    if($('toggleFiles'))$('toggleFiles').setAttribute('aria-pressed',String(filesSidebarOpen));
    if(filesSidebarOpen)renderProjectSidebar();
  }
  function setInspectorOpen(open){
    inspectorOpen=!!open;
    document.querySelector('main')?.classList.toggle('inspectorHidden',!inspectorOpen);
    if($('toggleInspector'))$('toggleInspector').setAttribute('aria-pressed',String(inspectorOpen));
    if(tab==='sequence')sequenceView();
  }
  function renderProjectSidebar(){
    if(!filesSidebarOpen)return;
    const listEl=$('projectList');
    if(!listEl)return;
    const q=($('projectFilter')?.value||'').trim().toLowerCase();
    const shown=docs.filter(d=>!q||d.name.toLowerCase().includes(q)||d.kind.toLowerCase().includes(q));
    listEl.innerHTML=shown.map(d=>{
      const idx=docs.indexOf(d);
      const sizeStr=d.sequence?fmt(d.sequence.length)+' '+unit(d):d.kind;
      return `<button class="projItem ${d===doc?'current':''}" data-doc="${idx}" title="${esc(d.name)}">
        <span class="tabIcon">${icon(docIconKey(d))}</span>
        <span class="ellipsis">${esc(d.name)}</span>
        ${d.dirty?'<span class="tabDirty" title="Unsaved note"></span>':''}
        <span class="projMeta">${esc(sizeStr)}</span>
      </button>`;
    }).join('')||'<div class="blank">No matching open files.</div>';
    const collEl=$('projectCollections');
    if(collEl){
      collEl.innerHTML=(typeof savedGroups!=='undefined'&&savedGroups.length)?savedGroups.map((g,i)=>
        `<button class="sideLink" data-load="${i}"><i data-icon="library">${icon('library')}</i><span class="ellipsis">${esc(g.name)}</span><span class="badge" style="margin-left:auto">${g.count}</span></button>`
      ).join(''):'<p class="muted" style="padding:3px 6px">No saved collections</p>';
    }
  }

  // ---------------------------------------------------------------------------
  // SNAPGENE MULTI-FILE TAB BAR: DRAG-REORDER, OVERFLOW LIST, CONTEXT MENU
  // ---------------------------------------------------------------------------
  function renderTabBar(){
    const bar=$('documents');
    if(!bar)return;
    bar.hidden=false; // Always visible like SnapGene!
    bar.innerHTML=docs.map((f,i)=>`<div class="docTab ${f===doc?'current':''}" role="tab" aria-selected="${f===doc}" draggable="true" data-doc="${i}" title="${esc(f.name+(f.sequence?' · '+fmt(f.sequence.length)+' '+unit(f):'')+' · '+f.kind)}">
      <span class="tabIcon">${icon(docIconKey(f))}</span>
      <span class="ellipsis">${esc(f.name)}</span>
      ${f.dirty?'<span class="tabDirty" title="Unsaved personal note"></span>':''}
      <button class="bare" data-close="${i}" aria-label="Close document" title="Close tab (${shortcut('W')})"><i>${icon('x')}</i></button>
    </div>`).join('');
    bar.querySelector('.current')?.scrollIntoView({block:'nearest',inline:'nearest'});
    renderProjectSidebar();
  }

  function openTabListMenu(){
    const pop=$('tabListMenu');
    if(!pop)return;
    const wasOpen=!pop.hidden;
    closeAllPopups();
    if(wasOpen)return;
    pop.innerHTML=`<div class="menuLabel">Open Tabs (${docs.length})</div>`+
      docs.map((f,i)=>`<div class="tabPickRow">
        <button class="tabPickBtn" data-pick-tab="${i}"><span class="menuCheck">${f===doc?'✓':''}</span><span class="tabIcon">${icon(docIconKey(f))}</span><span class="ellipsis">${esc(f.name)}</span></button>
        <button class="tabPickClose" data-close-tab="${i}" title="Close">×</button>
      </div>`).join('')+
      `<div class="menuSep"></div>
      <button data-tab-action="open"><i>${icon('open')}</i>Open Files…<span class="menuShortcut">${shortcut('O')}</span></button>
      <button data-tab-action="new"><i>${icon('plus')}</i>New Sequence Tab…<span class="menuShortcut">${shortcut('N')}</span></button>
      <button data-tab-action="plasmid"><i>${icon('plasmid')}</i>Open Sample Plasmid (pSG-GFP.dna)</button>
      <button data-tab-action="example"><i>${icon('demo')}</i>Open Atlas 01.dna Example</button>`;
    pop.hidden=false;
    $('tabListBtn')?.setAttribute('aria-expanded','true');
  }

  function showContextMenu(x,y,items){
    const cm=$('contextMenu');
    if(!cm)return;
    closeAllPopups();
    cm.innerHTML=items.map((it,idx)=>it==='-'?'<div class="menuSep"></div>':
      `<button data-ctx="${idx}" ${it.disabled?'disabled':''}>${it.checked?'<span class="menuCheck">✓</span>':''}${esc(it.label)}${it.shortcut?`<span class="menuShortcut">${esc(it.shortcut)}</span>`:''}</button>`
    ).join('');
    cm.hidden=false;
    const rect=cm.getBoundingClientRect();
    cm.style.left=Math.min(innerWidth-rect.width-8,Math.max(6,x))+'px';
    cm.style.top=Math.min(innerHeight-rect.height-8,Math.max(6,y))+'px';
    cm.onclick=ev=>{
      const b=ev.target.closest('[data-ctx]');
      if(!b)return;
      const item=items[+b.dataset.ctx];
      closeAllPopups();
      item?.run?.();
    };
  }

  // ---------------------------------------------------------------------------
  // SNAPGENE DESKTOP MENU BAR (File, Edit, View, Enzymes, Features, Primers, Actions, Tools)
  // ---------------------------------------------------------------------------
  function menuSpec(name){
    const hasSeq=!!doc?.sequence,isDs=isDoubleStrandedDNA(doc),range=selectionRange();
    switch(name){
      case 'file': return [
        {label:'Open Files…',shortcut:shortcut('O'),run:()=>native('open')},
        {label:'New Sequence Tab…',shortcut:shortcut('N'),run:openNewSeqDialog},
        '-',
        {label:'Open Sample Plasmid (pSG-GFP.dna)',run:openDemoPlasmid},
        {label:'Open Example (Atlas 01.dna)',run:()=>openDoc(sample)},
        '-',
        {label:'Save Personal Note',shortcut:shortcut('S'),disabled:doc===sample||doc.virtual,run:savePersonalNote},
        {label:'Export Map (SVG)',disabled:!hasSeq,run:()=>native('save',{ext:'svg',content:exportText('svg'),name:pageFile(doc)+' map'})},
        {label:'Export Map Image (PNG)',disabled:!hasSeq,run:()=>graphic('save')},
        {label:'Export Features (TSV)',disabled:!hasSeq,run:()=>native('save',{ext:'tsv',content:exportText('tsv'),name:pageFile(doc)+' features'})},
        {label:'Export Report (TXT)',run:()=>native('save',{ext:'txt',content:exportText('txt'),name:pageFile(doc)+' report'})},
        {label:'Print Map…',shortcut:shortcut('P'),disabled:!hasSeq,run:()=>graphic('print')},
        '-',
        {label:'Close Active Tab',shortcut:shortcut('W'),run:()=>closeDoc(doc)},
        {label:'Close Other Tabs',disabled:docs.length<2,run:()=>{for(const other of [...docs])if(other!==doc)closeDoc(other)}}
      ];
      case 'edit': return [
        {label:'Copy Selected Sequence',disabled:!range,run:()=>copyText(extractSequence(doc,range.start,range.end),'Copied selected sequence.')},
        {label:'Copy Reverse Complement',disabled:!range||!isDNA(doc),run:()=>copyText(Lab.rc(extractSequence(doc,range.start,range.end)),'Copied reverse complement.')},
        {label:'Copy Full Sequence',disabled:!hasSeq,run:()=>copyText(doc.sequence,'Copied full sequence ('+fmt(doc.sequence.length)+' '+unit(doc)+').')},
        '-',
        {label:'Find…',shortcut:shortcut('F'),run:()=>receive('find')},
        {label:'Clear Selection',shortcut:'Esc',run:()=>{choose(null);clearRangeSelection()}}
      ];
      case 'view': return [
        {label:'Map',shortcut:shortcut('1'),checked:tab==='map',disabled:!hasSeq,run:()=>showTab('map')},
        {label:'Sequence',shortcut:shortcut('2'),checked:tab==='sequence',disabled:!hasSeq,run:()=>showTab('sequence')},
        {label:'Enzymes',checked:tab==='enzymes',disabled:!hasSeq,run:()=>showTab('enzymes')},
        {label:'Features',shortcut:shortcut('3'),checked:tab==='features',disabled:!hasSeq,run:()=>showTab('features')},
        {label:'Primers',checked:tab==='primers',run:()=>showTab('primers')},
        {label:'History & Records',shortcut:shortcut('5'),checked:tab==='records',run:()=>showTab('records')},
        {label:'Description & File',shortcut:shortcut('4'),checked:tab==='file',run:()=>showTab('file')},
        '-',
        {label:'Circular Map',checked:!linear&&doc?.circular,disabled:!doc?.circular,run:()=>{linear=false;showTab('map')}},
        {label:'Linear Map',checked:linear||!doc?.circular,disabled:!hasSeq,run:()=>{linear=true;showTab('map')}},
        '-',
        {label:'Show Files Sidebar',checked:filesSidebarOpen,run:()=>setFilesSidebar(!filesSidebarOpen)},
        {label:'Show Annotations Inspector',checked:inspectorOpen,run:()=>setInspectorOpen(!inspectorOpen)},
        '-',
        {label:'Display Settings…',shortcut:shortcut(','),run:optionsPanel}
      ];
      case 'enzymes': return [
        {label:'Show Restriction Sites',checked:layers.showEnzymes,disabled:!isDs,run:()=>{layers.showEnzymes=!layers.showEnzymes;refreshActiveView()}},
        '-',
        {label:'Unique Cutters',checked:layers.enzymeSet==='unique',disabled:!isDs,run:()=>{layers.enzymeSet='unique';layers.showEnzymes=true;refreshActiveView()}},
        {label:'Unique 6+ Cutters',checked:layers.enzymeSet==='unique6',disabled:!isDs,run:()=>{layers.enzymeSet='unique6';layers.showEnzymes=true;refreshActiveView()}},
        {label:'1–2 Cutters',checked:layers.enzymeSet==='common',disabled:!isDs,run:()=>{layers.enzymeSet='common';layers.showEnzymes=true;refreshActiveView()}},
        {label:'All Built-in Enzymes',checked:layers.enzymeSet==='all',disabled:!isDs,run:()=>{layers.enzymeSet='all';layers.showEnzymes=true;refreshActiveView()}},
        '-',
        {label:'Enzymes Table…',disabled:!hasSeq,run:()=>showTab('enzymes')},
        {label:'Restriction Digest Simulation…',disabled:!isDs,run:()=>openLabOperation('digest')},
        {label:'Overhang Compatibility…',run:()=>openLabOperation('overhangs')},
        {label:'Modify Restriction Site…',disabled:!isDs,run:()=>openLabOperation('modifySite')}
      ];
      case 'features': return [
        {label:'Show Features',checked:layers.showFeatures,disabled:!hasSeq,run:()=>{layers.showFeatures=!layers.showFeatures;refreshActiveView()}},
        {label:'Show Feature Labels',checked:labels,disabled:!hasSeq,run:()=>{labels=!labels;refreshActiveView()}},
        {label:'Show Translations (Sequence)',checked:layers.showTranslations,disabled:!isDs,run:()=>{layers.showTranslations=!layers.showTranslations;if(tab==='sequence')sequenceView();renderSideToolbar()}},
        {label:'Show Open Reading Frames',checked:layers.showOrfs,disabled:!isDs,run:()=>{layers.showOrfs=!layers.showOrfs;refreshActiveView()}},
        '-',
        {label:'Features List',shortcut:shortcut('3'),disabled:!hasSeq,run:()=>showTab('features')},
        {label:'Detect Common Features & ORFs…',disabled:!isDs,run:()=>openLabOperation('features')},
        {label:'Find Open Reading Frames…',disabled:!isDs,run:()=>openLabOperation('orfs')}
      ];
      case 'primers': return [
        {label:'Show Primers on Map/Sequence',checked:layers.showPrimers,disabled:!isDs,run:()=>{layers.showPrimers=!layers.showPrimers;refreshActiveView()}},
        {label:'Primers Table',run:()=>showTab('primers')},
        '-',
        {label:'PCR Simulation…',disabled:!isDs,run:()=>openLabOperation('pcr')},
        {label:'PCR with Saved File Primers…',disabled:!isDs,run:()=>openLabOperation('filePCR')},
        {label:'Design Primers…',disabled:!isDs,run:()=>openLabOperation('primers')},
        {label:'Primer Binding Prediction…',disabled:!isDs,run:()=>openLabOperation('binding')},
        {label:'Amplification Specificity…',disabled:!isDs,run:()=>openLabOperation('specificity')}
      ];
      case 'actions': return [
        {label:'Restriction & Insertion Cloning…',run:()=>openLabOperation('restrict')},
        {label:'Gibson / In-Fusion / HiFi Assembly…',run:()=>openLabOperation('overlap')},
        {label:'Golden Gate Assembly…',run:()=>openLabOperation('typeII')},
        {label:'Gateway BP / LR Cloning…',run:()=>openLabOperation('gateway')},
        {label:'Ligate Fragments…',run:()=>openLabOperation('ligation')},
        {label:'TA / GC / TOPO Cloning…',run:()=>openLabOperation('topo')},
        '-',
        {label:'PCR…',run:()=>openLabOperation('pcr')},
        {label:'Site-Directed Mutagenesis…',run:()=>openLabOperation('mutagenesis')},
        {label:'Overlap Extension PCR…',run:()=>openLabOperation('overlapPCR')},
        '-',
        {label:'Codon Optimization…',run:()=>openLabOperation('codon')},
        {label:'CRISPR Guide RNAs…',run:()=>openLabOperation('crispr')},
        {label:'Simulate Agarose Gel…',run:()=>openLabOperation('gel')}
      ];
      case 'tools': return [
        {label:'Analyze Composition & Codons',shortcut:shortcut('7'),disabled:!hasSeq,run:()=>showTab('analyze')},
        {label:'Align / Compare Sequences',shortcut:shortcut('8'),run:()=>showTab('compare')},
        {label:'Agarose Gel Viewer',shortcut:shortcut('9'),run:()=>showTab('gel')},
        {label:'Chromatogram Trace Viewer',shortcut:shortcut('0'),run:()=>showTab('trace')},
        {label:'Molecular Lab Workbench',run:()=>showTab('lab')},
        '-',
        {label:'Library & Collections',shortcut:shortcut('6'),run:()=>showTab('library')}
      ];
      default: return [];
    }
  }

  function closeAllPopups(){
    openMenuName=null;
    for(const el of document.querySelectorAll('.menuPopup'))el.hidden=true;
    for(const el of document.querySelectorAll('.menuTrigger'))el.setAttribute('aria-expanded','false');
    $('tabListBtn')?.setAttribute('aria-expanded','false');
  }

  function openDesktopMenu(name){
    const pop=document.querySelector(`.menuPopup[data-popup="${name}"]`);
    const btn=document.querySelector(`.menuTrigger[data-menu="${name}"]`);
    if(!pop||!btn)return;
    const items=menuSpec(name);
    closeAllPopups();
    openMenuName=name;
    btn.setAttribute('aria-expanded','true');
    pop.innerHTML=items.map((it,idx)=>it==='-'?'<div class="menuSep"></div>':
      `<button data-mitem="${idx}" ${it.disabled?'disabled':''}><span class="menuCheck">${it.checked?'✓':''}</span><span>${esc(it.label)}</span>${it.shortcut?`<span class="menuShortcut">${esc(it.shortcut)}</span>`:''}</button>`
    ).join('');
    pop.hidden=false;
    pop.onclick=ev=>{
      const b=ev.target.closest('[data-mitem]');
      if(!b)return;
      const item=items[+b.dataset.mitem];
      closeAllPopups();
      item?.run?.();
    };
  }

  // ---------------------------------------------------------------------------
  // STATE PERSISTENCE PER TAB & EVENT BINDINGS
  // ---------------------------------------------------------------------------
  function saveTabLayers(bag){
    bag.layers={...layers};
  }
  function restoreTabLayers(bag){
    layers=bag?.layers?{...defaultLayers(),...bag.layers}:defaultLayers();
    updateSelectionBar();
  }

  function bindEvents(){
    // Menu bar click & hover switching
    const menubar=$('menubar');
    if(menubar){
      menubar.addEventListener('click',ev=>{
        const trig=ev.target.closest('.menuTrigger');
        if(!trig)return;
        ev.stopPropagation();
        const name=trig.dataset.menu;
        if(openMenuName===name)closeAllPopups();
        else openDesktopMenu(name);
      });
      menubar.addEventListener('mouseover',ev=>{
        if(!openMenuName)return;
        const trig=ev.target.closest('.menuTrigger');
        if(trig&&trig.dataset.menu!==openMenuName)openDesktopMenu(trig.dataset.menu);
      });
    }

    // Header quick actions & sidebar toggles
    if($('toggleFiles'))$('toggleFiles').onclick=()=>setFilesSidebar(!filesSidebarOpen);
    if($('projectClose'))$('projectClose').onclick=()=>setFilesSidebar(false);
    if($('projectOpen'))$('projectOpen').onclick=()=>native('open');
    if($('projectNew'))$('projectNew').onclick=openNewSeqDialog;
    if($('newSeqBtn'))$('newSeqBtn').onclick=openNewSeqDialog;
    if($('openPlasmidDemo'))$('openPlasmidDemo').onclick=openDemoPlasmid;
    if($('toggleInspector'))$('toggleInspector').onclick=()=>setInspectorOpen(!inspectorOpen);
    if($('projectFilter'))$('projectFilter').oninput=renderProjectSidebar;

    // Tab bar buttons (+ open, dropdown, mousewheel, middle-click close, drag-reorder, context menu)
    if($('tabAdd'))$('tabAdd').onclick=()=>native('open');
    if($('tabListBtn'))$('tabListBtn').onclick=ev=>{ev.stopPropagation();openTabListMenu()};
    if($('tabListMenu'))$('tabListMenu').onclick=ev=>{
      const pick=ev.target.closest('[data-pick-tab]');
      if(pick){closeAllPopups();activate(docs[+pick.dataset.pickTab]);return}
      const cls=ev.target.closest('[data-close-tab]');
      if(cls){ev.stopPropagation();closeDoc(docs[+cls.dataset.closeTab]);if(!$('tabListMenu').hidden)openTabListMenu();return}
      const act=ev.target.closest('[data-tab-action]');
      if(act){
        closeAllPopups();
        if(act.dataset.tabAction==='open')native('open');
        else if(act.dataset.tabAction==='new')openNewSeqDialog();
        else if(act.dataset.tabAction==='plasmid')openDemoPlasmid();
        else if(act.dataset.tabAction==='example')openDoc(sample);
      }
    };

    const docBar=$('documents');
    if(docBar){
      docBar.addEventListener('wheel',ev=>{
        if(Math.abs(ev.deltaY)>Math.abs(ev.deltaX)){docBar.scrollLeft+=ev.deltaY;ev.preventDefault()}
      },{passive:false});
      docBar.addEventListener('auxclick',ev=>{
        if(ev.button!==1)return;
        const tabEl=ev.target.closest('[data-doc]');
        if(tabEl){ev.preventDefault();closeDoc(docs[+tabEl.dataset.doc])}
      });
      docBar.addEventListener('dragstart',ev=>{
        const tabEl=ev.target.closest('[data-doc]');
        if(!tabEl)return;
        dragTabIndex=+tabEl.dataset.doc;
        ev.dataTransfer.effectAllowed='move';
        try{ev.dataTransfer.setData('text/plain',String(dragTabIndex))}catch(_){}
      });
      docBar.addEventListener('dragover',ev=>{
        if(dragTabIndex<0)return;
        const tabEl=ev.target.closest('[data-doc]');
        if(!tabEl)return;
        ev.preventDefault();
        for(const t of docBar.querySelectorAll('.docTab'))t.classList.remove('dragOverLeft','dragOverRight');
        const rect=tabEl.getBoundingClientRect();
        tabEl.classList.add(ev.clientX<rect.left+rect.width/2?'dragOverLeft':'dragOverRight');
      });
      docBar.addEventListener('dragleave',ev=>{
        const tabEl=ev.target.closest('[data-doc]');
        tabEl?.classList.remove('dragOverLeft','dragOverRight');
      });
      docBar.addEventListener('drop',ev=>{
        if(dragTabIndex<0)return;
        const tabEl=ev.target.closest('[data-doc]');
        for(const t of docBar.querySelectorAll('.docTab'))t.classList.remove('dragOverLeft','dragOverRight');
        if(!tabEl){dragTabIndex=-1;return}
        ev.preventDefault();
        const targetIdx=+tabEl.dataset.doc;
        const rect=tabEl.getBoundingClientRect();
        const after=ev.clientX>=rect.left+rect.width/2;
        if(dragTabIndex!==targetIdx&&dragTabIndex>=0&&dragTabIndex<docs.length){
          const [moved]=docs.splice(dragTabIndex,1);
          let dest=targetIdx-(dragTabIndex<targetIdx?1:0)+(after?1:0);
          dest=Math.max(0,Math.min(docs.length,dest));
          docs.splice(dest,0,moved);
          renderTabBar();
        }
        dragTabIndex=-1;
      });
      docBar.addEventListener('dragend',()=>{
        dragTabIndex=-1;
        for(const t of docBar.querySelectorAll('.docTab'))t.classList.remove('dragOverLeft','dragOverRight');
      });
      docBar.addEventListener('contextmenu',ev=>{
        const tabEl=ev.target.closest('[data-doc]');
        if(!tabEl)return;
        ev.preventDefault();
        const idx=+tabEl.dataset.doc,target=docs[idx];
        showContextMenu(ev.clientX,ev.clientY,[
          {label:'Switch to Tab',run:()=>activate(target)},
          {label:'Show Description & File Details',run:()=>{activate(target);showTab('file')}},
          '-',
          {label:'Close Tab',shortcut:shortcut('W'),run:()=>closeDoc(target)},
          {label:'Close Other Tabs',disabled:docs.length<2,run:()=>{for(const o of [...docs])if(o!==target)closeDoc(o)}},
          {label:'Close Tabs to the Right',disabled:idx>=docs.length-1,run:()=>{for(const o of docs.slice(idx+1))closeDoc(o)}}
        ]);
      });
    }

    // Canvas right-click context menu (Map & Sequence)
    $('surface')?.addEventListener('contextmenu',ev=>{
      if(tab!=='map'&&tab!=='sequence')return;
      const enz=ev.target.closest('[data-enzyme]');
      if(enz){
        ev.preventDefault();
        const name=enz.dataset.enzyme,cut=+enz.dataset.cut;
        showContextMenu(ev.clientX,ev.clientY,[
          {label:`Inspect ${name} (${fmt(cut)})`,run:()=>inspectEnzyme(name,cut)},
          {label:'Show Cut Site in Sequence',run:()=>{focusPos=cut;showTab('sequence')}},
          {label:`Simulate ${name} Digest in Lab…`,run:()=>openLabOperation('digest',{enzymeSet:name})}
        ]);
        return;
      }
      const range=selectionRange();
      ev.preventDefault();
      showContextMenu(ev.clientX,ev.clientY,[
        {label:'Copy Selected Sequence',disabled:!range,run:()=>copyText(extractSequence(doc,range.start,range.end),'Copied selected sequence.')},
        {label:'Copy Reverse Complement',disabled:!range||!isDNA(doc),run:()=>copyText(Lab.rc(extractSequence(doc,range.start,range.end)),'Copied reverse complement.')},
        '-',
        {label:tab==='map'?'Switch to Sequence View':'Switch to Map View',run:()=>showTab(tab==='map'?'sequence':'map')},
        {label:'Design Primers in Lab…',disabled:!isDoubleStrandedDNA(doc),run:()=>openLabOperation('primers',range?{targetStart:range.start,targetEnd:range.end}:null)},
        {label:'Export Map (SVG)',disabled:!doc.sequence,run:()=>native('save',{ext:'svg',content:exportText('svg'),name:pageFile(doc)+' map'})},
        {label:'Export Map Image (PNG)',disabled:!doc.sequence,run:()=>graphic('save')}
      ]);
    });

    // Ctrl+Wheel zoom on Map
    $('surface')?.addEventListener('wheel',ev=>{
      if(tab==='map'&&(ev.ctrlKey||ev.metaKey)){
        ev.preventDefault();
        setZoom(zoom+(ev.deltaY<0?.25:-.25));
      }
    },{passive:false});

    // Global clicks to close menus + handle enzyme/primer/ORF clicks on Map & Sequence
    document.addEventListener('click',ev=>{
      if(!ev.target.closest('.menuWrap,#tabListBtn,#tabListMenu,#contextMenu'))closeAllPopups();
      const enz=ev.target.closest('[data-enzyme]');
      if(enz&&(tab==='map'||tab==='sequence')){inspectEnzyme(enz.dataset.enzyme,+enz.dataset.cut);return}
      const pri=ev.target.closest('[data-primer-idx]');
      if(pri&&(tab==='map'||tab==='sequence')){inspectPrimer(+pri.dataset.primerIdx);return}
      const orf=ev.target.closest('[data-orf-idx]');
      if(orf&&(tab==='map'||tab==='sequence')){inspectOrf(+orf.dataset.orfIdx);return}
    });

    // Double-click feature row in sidebar or Features table to jump to Sequence/Map
    document.addEventListener('dblclick',ev=>{
      const feat=ev.target.closest('#list [data-feature], .features tbody [data-feature]');
      if(!feat)return;
      choose(+feat.dataset.feature);
      showTab(tab==='sequence'?'map':'sequence');
    });

    // Keyboard shortcuts: Ctrl+Tab / Ctrl+Shift+Tab, Ctrl+N, Map Zoom Ctrl++/-/0, Escape closes popups
    document.addEventListener('keydown',ev=>{
      if(ev.key==='Escape'){closeAllPopups()}
      const mod=ev.ctrlKey||ev.metaKey;
      if(ev.ctrlKey&&ev.key==='Tab'&&docs.length>1){
        ev.preventDefault();
        receive('moveTab',ev.shiftKey?-1:1);
        return;
      }
      if(mod&&!ev.shiftKey&&!ev.altKey&&ev.key.toLowerCase()==='n'&&!$('options').open&&!$('newSeqDialog').open){
        ev.preventDefault();openNewSeqDialog();return;
      }
      if(mod&&tab==='map'&&!$('options').open&&!$('newSeqDialog').open){
        if(ev.key==='='||ev.key==='+'){ev.preventDefault();setZoom(zoom+.25)}
        else if(ev.key==='-'){ev.preventDefault();setZoom(zoom-.25)}
        else if(ev.key==='0'){ev.preventDefault();setZoom(1)}
      }
    });

    // New Sequence dialog wiring
    $('cancelNewSeq')?.addEventListener('click',()=>$('newSeqDialog').close());
    $('createNewSeq')?.addEventListener('click',createNewSequenceTab);
    $('newSeqDemoBtn')?.addEventListener('click',()=>{$('newSeqDialog').close();openDemoPlasmid()});
    $('newSeqKind')?.addEventListener('change',e=>{
      const kind=e.target.value;
      const topo=$('newSeqTopo');
      if(kind!=='DNA'){topo.value='linear';topo.disabled=true}else topo.disabled=false;
      const ext=kind==='Protein'?'.prot':kind==='RNA'?'.rna':'.dna';
      if(/^Untitled\.(dna|rna|prot)$/i.test($('newSeqName').value.trim()))$('newSeqName').value='Untitled'+ext;
    });
  }

  return {
    bindEvents,
    docIconKey,
    renderTabBar,
    renderProjectSidebar,
    renderSideToolbar,
    mapOptions,
    sequenceView,
    renderSequenceRows,
    jumpToPosition,
    sequenceFind,
    enzymesView,
    primersView,
    updateSelectionBar,
    clearRangeSelection,
    saveTabLayers,
    restoreTabLayers,
    openDemoPlasmid,
    openNewSeqDialog,
    setFilesSidebar,
    setInspectorOpen,
    inspectEnzyme,
    inspectPrimer,
    allEnzymeSites,
    filteredEnzymes,
    get layers(){return layers}
  };
})();
