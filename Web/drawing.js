'use strict';
const $=id=>document.getElementById(id);
const uiErrors=[];
window.addEventListener('error',event=>{if(uiErrors.length<10)uiErrors.push(String(event.message||'Unknown error'))});
window.addEventListener('unhandledrejection',event=>{if(uiErrors.length<10)uiErrors.push(String(event.reason))});
const fmt = n => Number(n).toLocaleString('en-US');
const esc = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
// XML 1.0 cannot represent controls accepted in local filenames and FASTA
// titles. Keep them in source metadata, but replace them in standalone SVG.
const svgEsc = value => esc(String(value??'').replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,' '));
const short = (s,n) => [...s].length>n?[...s].slice(0,n-1).join('')+'…':s;
// Classic SnapGene-inspired vivid plasmid feature colors
const palette=['#f6d55c','#66bb6a','#64b5f6','#ff8a65','#ba68c8','#4dd0e1','#f06292','#aed581','#ffb74d','#7986cb','#4db6ac','#e57373'];
const tint = i => segmentTint(i,doc.features[i]?.segments.find(s=>s.kind!=='gap'));
const baseName = d=>d.name.replace(/\.[^.]+$/,'');
const unit = d=>d.units||({'DNA':d.flags&2?'bp':'nt','Protein':'aa','RNA':'nt'}[d.kind]||'letters');
const posLabel = s=>fmt(s.start)+(s.start===s.end?'':(s.start>s.end?' ↻ ':'–')+fmt(s.end));
const coordinates = a=>a.segments.map(posLabel).join(', ')||'No range';
const bounds = (s,n)=>s.start<=s.end?[[s.start-1,s.end]]:[[s.start-1,n],[0,s.end]];
const span = (s,n)=>s.start<=s.end?s.end-s.start+1:n-s.start+s.end+1;
const included = (a,p)=>a&&a.segments.some(s=>s.kind!=='gap'&&(s.start<=s.end?p>=s.start&&p<=s.end:p>=s.start||p<=s.end));
const arrow = a=>({1:'→',2:'←',3:'↔'}[a.direction]||'');
const caption = (x,y,str,size=13,anchor='middle',color='#1f2937',weight=500,cls='')=>{
  const c=cls||(size<=12||color==='#64748b'?'mapSubtle':'mapLabel');
  return `<text class="${c}" x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${svgEsc(str)}</text>`;
};
function svgStart(w,h,title){
  return `<svg id="drawing" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="-apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif" aria-label="${svgEsc(title)}"><title>${svgEsc(title)}</title>`;
}
function niceStep(n,desired){
  const step=n/desired,p=10**Math.floor(Math.log10(step));
  return Math.max(1,([1,2,2.5,5,10].find(x=>x*p>=step)||10)*p);
}
function mapData(d,indexes,choice){
  const n=d.sequence.length,maxSegments=4000;
  const ids=indexes.filter(i=>i!==choice).slice(0,choice==null?800:799);
  if(choice!=null)ids.unshift(choice);
  const entries=[];
  let used=0,limited=ids.length<indexes.length;
  for(const i of ids){
    const a=d.features[i],all=a.segments.filter(s=>s.kind!=='gap');
    if(all.length>maxSegments-used&&i!==choice){limited=true;continue}
    const parts=all.slice(0,maxSegments-used);
    if(parts.length<all.length)limited=true;
    used+=parts.length;
    const size=parts.reduce((sum,s)=>sum+span(s,n),0);
    if(size)entries.push({i,a,parts,size,ranges:parts.flatMap(s=>bounds(s,n).map(r=>[...r,s]))});
  }
  entries.sort((x,y)=>Number(y.i===choice)-Number(x.i===choice)||y.size-x.size);
  // Keep occupied ranges sorted and disjoint. Comparing every segment with
  // every earlier segment is quadratic for large multipart annotations.
  const merge=ranges=>{
    const result=[];
    for(const [a,b] of ranges.slice().sort((x,y)=>x[0]-y[0])){
      const last=result.at(-1);
      if(last&&a<=last[1])last[1]=Math.max(last[1],b);
      else result.push([a,b]);
    }
    return result;
  };
  const tracks=[];
  for(const e of entries){
    const occupied=merge(e.ranges);
    const room=track=>{
      let i=0;
      for(const [a,b] of occupied){
        while(i<track.length&&track[i][1]<=a)i++;
        if(i<track.length&&track[i][0]<b)return false;
      }
      return true;
    };
    let lane=tracks.findIndex(room);
    if(lane<0){lane=tracks.length;tracks.push([])}
    tracks[lane]=merge([...tracks[lane],...occupied]);e.lane=lane;
  }
  return {entries,tracks:tracks.length,n,limited};
}
function featureGroup(e,choice,body){
  const chosen=e.i===choice;
  return `<g data-feature="${e.i}" class="${chosen?'chosen':''}" opacity="${choice==null||chosen?1:.47}"><title>${svgEsc(e.a.name+' • '+coordinates(e.a))}</title>${body}</g>`;
}
function contrastInk(hex){
  const m=/^#([a-f0-9]{2})([a-f0-9]{2})([a-f0-9]{2})$/i.exec(hex||'');
  if(!m)return '#111827';
  const r=parseInt(m[1],16),g=parseInt(m[2],16),b=parseInt(m[3],16);
  return (r*299+g*587+b*114)/1000>138?'#111827':'#ffffff';
}
function stackColumnLabels(list,minY,maxY,gap){
  list.sort((a,b)=>a.targetY-b.targetY);
  let last=minY-gap;
  for(const o of list){o.ly=Math.max(last+gap,o.targetY);last=o.ly}
  last=maxY+gap;
  for(const o of list.slice().reverse()){o.ly=Math.min(last-gap,o.ly);last=o.ly}
}
function circleMap(d,indexes,choice,labels,opts={}){
  const showFeatures=opts.showFeatures!==false;
  const showEnzymes=opts.showEnzymes!==false&&Array.isArray(opts.enzymes)&&opts.enzymes.length>0;
  const showPrimers=opts.showPrimers!==false&&Array.isArray(d.primers)&&d.primers.length>0;
  const showOrfs=!!opts.showOrfs&&Array.isArray(opts.orfs)&&opts.orfs.length>0;
  const sel=opts.selection;
  const chosenEnz=opts.selectedEnzyme;
  const {entries,tracks,n,limited}=showFeatures?mapData(d,indexes,choice):{entries:[],tracks:0,n:d.sequence.length,limited:false};
  const W=960,H=680,cx=480,cy=340,R=208,TAU=2*Math.PI;
  const point=(t,r)=>[+(cx+Math.sin(t*TAU)*r).toFixed(2),+(cy-Math.cos(t*TAU)*r).toFixed(2)];
  const pt=(t,r)=>point(t,r).join(' ');
  const laneWidth=Math.min(20,96/Math.max(1,Math.min(12,tracks)));
  const ring=(start,end,r,th,dir)=>{
    if(end-start>=1)end=start+0.99999;
    const tip=Math.min((end-start)*.42,th*.68/(TAU*r)),left=dir===2||dir===3,right=dir===1||dir===3;
    const a=start+(left?tip:0),b=end-(right?tip:0),lo=r-th/2,hi=r+th/2,large=+(b-a>.5);
    return `M ${pt(a,lo)} L ${left?pt(start,r)+' L ':''}${pt(a,hi)} A ${hi} ${hi} 0 ${large} 1 ${pt(b,hi)} L ${right?pt(end,r)+' L ':''}${pt(b,lo)} A ${lo} ${lo} 0 ${large} 0 ${pt(a,lo)} Z`;
  };
  let defs='',svg=svgStart(W,H,d.name);

  // Selection wedge highlight
  if(sel&&sel.start>=1&&sel.end>=1&&n>0){
    const sLen=sel.start<=sel.end?(sel.end-sel.start+1):(n-sel.start+sel.end+1);
    const t0=(sel.start-1)/n,t1=t0+Math.min(0.9999,sLen/n),large=+(t1-t0>.5);
    const rOut=R+14,rIn=R-42;
    svg+=`<path d="M ${pt(t0,rIn)} L ${pt(t0,rOut)} A ${rOut} ${rOut} 0 ${large} 1 ${pt(t1,rOut)} L ${pt(t1,rIn)} A ${rIn} ${rIn} 0 ${large} 0 ${pt(t0,rIn)} Z" fill="#2563eb" fill-opacity=".14" stroke="#2563eb" stroke-opacity=".55" stroke-width="1"/>`;
  }

  // SnapGene double-ring plasmid backbone
  svg+=`<circle class="mapDisc mapRule" cx="${cx}" cy="${cy}" r="${R}" fill="#ffffff" stroke="#1f2937" stroke-width="1.8"/>`;
  svg+=`<circle class="mapRuleInner" cx="${cx}" cy="${cy}" r="${R-6}" fill="none" stroke="#64748b" stroke-width="0.95"/>`;

  // Coordinate ruler ticks
  const tick=Math.ceil(niceStep(n,10));
  for(let v=0;v<n;v+=tick%5===0?tick/5:1){
    const t=(tick===1?v+.5:v)/n,major=v%tick===0;
    if(v>0&&n-v<tick*.38)continue;
    svg+=`<path class="mapRuleInner" d="M ${pt(t,R-6)} L ${pt(t,R-(major?16:11))}" stroke="${major?'#475569':'#94a3b8'}" stroke-width="${major?1.2:0.85}"/>`;
    if(major){const [x,y]=point(t,R-31);svg+=caption(x,y+4,fmt(tick===1?v+1:v||1),11,'middle','#64748b',450)}
  }

  // Optional ORFs on inner amber track
  if(showOrfs){
    const orfR=R-46-Math.min(4,tracks)*laneWidth-10;
    if(orfR>72){
      for(const [idx,orf] of opts.orfs.slice(0,24).entries()){
        const start=(orf.start)/n,end=start+Math.max(1,(orf.end-orf.start+1))/n;
        const dir=orf.strand===1?1:2;
        svg+=`<g data-orf-idx="${idx}"><title>${svgEsc('ORF '+(idx+1)+' ('+orf.length+' aa, '+fmt(orf.start+1)+'–'+fmt(orf.end+1)+')')}</title>
          <path d="${ring(start,end,orfR,6,dir)}" fill="#f59e0b" fill-opacity=".75" stroke="#b45309" stroke-width=".6"/></g>`;
      }
    }
  }

  // Optional saved primers (SnapGene purple arrows along outer/inner ring edge)
  if(showPrimers){
    d.primers.slice(0,40).forEach((p,idx)=>{
      for(const s of (p.segments||[]).slice(0,4)){
        if(s.kind==='gap'||!s.start||!s.end)continue;
        const start=(s.start-1)/n,frac=Math.max(0.012,span(s,n)/n),end=start+frac;
        const dir=p.direction||s.direction||(s.start<=s.end?1:2);
        const pr=dir===1?R+10:R-12;
        svg+=`<g data-primer-idx="${idx}"><title>${svgEsc('Primer: '+p.name+' ('+posLabel(s)+')')}</title>
          <path d="${ring(start,end,pr,6.5,dir)}" fill="#9333ea" stroke="#581c87" stroke-width=".6"/></g>`;
      }
    });
  }

  // Feature arrows + curved arc labels / outer leader list
  const outerLabels=[[],[]];
  let strokes='',arcLabels='';
  let arcSeq=0;
  for(const e of entries){
    if(e.lane>=12)continue;
    const r=e.lane===0?R-3:R-48-laneWidth*(e.lane-.4);
    const th=e.lane===0?16:Math.max(10,laneWidth*.82);
    let shape='';
    const mainSeg=e.parts.reduce((p,q)=>span(p,n)>span(q,n)?p:q);
    let drewInside=false;
    for(const s of e.parts){
      const start=(s.start-1)/n,frac=span(s,n)/n,end=start+frac;
      const fill=segmentTint(e.i,s);
      const chosen=e.i===choice;
      shape+=`<path d="${ring(start,end,r,th,e.a.direction)}" fill="${fill}" stroke="${chosen?'#0f172a':'#334155'}" stroke-width="${chosen?2:0.85}"/>`;
      if(frac*r*TAU<3)shape+=`<circle cx="${point(start,r)[0]}" cy="${point(start,r)[1]}" r="2.4" fill="${fill}" stroke="#334155" stroke-width=".6"/>`;
      // SnapGene-style curved label right inside wide arcs
      if(labels&&s===mainSeg&&th>=12){
        const arcPx=frac*r*TAU;
        const txt=short(e.a.name,20);
        if(arcPx>txt.length*7.2+18){
          const mid=(start+end)/2%1;
          const bottom=mid>0.25&&mid<0.75;
          const pad=0.008;
          const a0=start+pad,a1=Math.min(end-pad,start+0.99);
          if(a1>a0){
            const pid='sgArc'+(++arcSeq);
            const large=+(a1-a0>.5);
            const pathD=bottom
              ?`M ${pt(a1,r)} A ${r} ${r} 0 ${large} 0 ${pt(a0,r)}`
              :`M ${pt(a0,r)} A ${r} ${r} 0 ${large} 1 ${pt(a1,r)}`;
            defs+=`<path id="${pid}" d="${pathD}"/>`;
            const ink=contrastInk(fill);
            arcLabels+=`<text class="mapFeatureArcLabel" font-size="10.5" font-weight="${chosen?700:600}" fill="${ink}" pointer-events="none"><textPath xlink:href="#${pid}" href="#${pid}" startOffset="50%" text-anchor="middle" dominant-baseline="central">${svgEsc(txt)}</textPath></text>`;
            drewInside=true;
          }
        }
      }
    }
    strokes+=featureGroup(e,choice,shape);
    const t=((mainSeg.start-1+span(mainSeg,n)/2)/n)%1,side=+(t<.5);
    const [x,y]=point(t,r+th*.45);
    if((labels&&!drewInside||choice===e.i)&&outerLabels[side].length<22){
      outerLabels[side].push({kind:'feature',x,y,t,e,targetY:cy+(y-cy)*1.16});
    }
  }
  if(defs)svg+=`<defs>${defs}</defs>`;
  svg+=strokes+arcLabels;

  // Restriction enzyme sites arrayed cleanly outside the ring
  if(showEnzymes){
    const maxEnz=36;
    const shownEnz=opts.enzymes.slice(0,maxEnz);
    for(const [idx,enz] of shownEnz.entries()){
      const t=((enz.cutPos-1)/n)%1,side=+(t<.5);
      const [x,y]=point(t,R+1);
      outerLabels[side].push({kind:'enzyme',x,y,t,enz,idx,targetY:cy+(y-cy)*1.24});
    }
  }

  // Place all outer labels (enzymes + short features) without collisions
  for(const side of [0,1]){
    const list=outerLabels[side];
    if(!list.length)continue;
    const gap=list.length>22?16:list.length>14?20:24;
    stackColumnLabels(list,24,H-24,gap);
    for(const item of list){
      const edge=side?730:230,tip=side?742:218,sign=side?1:-1;
      const [u,v]=point(item.t,R+(item.kind==='enzyme'?18:24));
      if(item.kind==='enzyme'){
        const enz=item.enz,isUnique=enz.count===1,isChosen=chosenEnz&&chosenEnz.enzyme===enz.enzyme&&chosenEnz.cutPos===enz.cutPos;
        const labelTxt=enz.enzyme+(enz.blocked?'*':'')+' ('+fmt(enz.cutPos)+')';
        const lineStroke=isChosen?'#2563eb':isUnique?'#64748b':'#cbd5e1';
        const cls=isUnique?'mapEnzymeUnique':'mapEnzymeMulti';
        const color=isChosen?'#2563eb':isUnique?'#1d4ed8':'#64748b';
        svg+=`<g data-enzyme="${svgEsc(enz.enzyme)}" data-cut="${enz.cutPos}" class="${isChosen?'chosen':''}"><title>${svgEsc(enz.enzyme+' • Cuts at '+fmt(enz.cutPos)+' ('+(isUnique?'Unique cutter':enz.count+' cuts')+(enz.blocked?', Dam blocked':'')+')')}</title>
          <path class="mapEnzymeTick" d="M ${item.x} ${item.y} L ${u} ${v} L ${edge} ${item.ly} L ${tip} ${item.ly}" stroke="${lineStroke}" fill="none" stroke-width="${isChosen?1.6:1}"/>
          ${caption(tip+sign*5,item.ly+3.8,labelTxt,isUnique?11.5:11,side?'start':'end',color,isUnique||isChosen?700:450,cls)}
        </g>`;
      }else{
        const e=item.e,chosen=choice===e.i;
        const shade=chosen?'#2563eb':'#94a3b8';
        const line=`<path d="M ${item.x} ${item.y} L ${u} ${v} L ${edge} ${item.ly} L ${tip} ${item.ly}" stroke="${shade}" fill="none" stroke-width="${chosen?1.6:1.15}"/><rect x="${tip-3.5}" y="${item.ly-3.5}" width="7" height="7" rx="1.5" fill="${tint(e.i)}" stroke="#334155" stroke-width=".6"/>`;
        svg+=featureGroup(e,choice,line+caption(tip+sign*9,item.ly+4,short(e.a.name,20),12.5,side?'start':'end','#111827',chosen?700:580));
      }
    }
  }

  // Center plasmid title block
  const maxTitle=tracks>4?14:22;
  svg+=caption(cx,cy-14,short(currentLabel(d),maxTitle),tracks>4?17:21,'middle','#111827',700);
  svg+=caption(cx,cy+11,fmt(n)+' '+unit(d),15,'middle','#2563eb',600);
  svg+=caption(cx,cy+32,'Circular '+d.kind,12,'middle','#64748b',450);
  if(tracks>12||limited)svg+=caption(cx,H-14,'Dense map · some annotations omitted; select one to bring it forward',11.5,'middle','#64748b',450);
  return svg+'</svg>';
}

function linearMap(d,indexes,choice,labels,opts={}){
  const showFeatures=opts.showFeatures!==false;
  const showEnzymes=opts.showEnzymes!==false&&Array.isArray(opts.enzymes)&&opts.enzymes.length>0;
  const showPrimers=opts.showPrimers!==false&&Array.isArray(d.primers)&&d.primers.length>0;
  const showOrfs=!!opts.showOrfs&&Array.isArray(opts.orfs)&&opts.orfs.length>0;
  const sel=opts.selection;
  const chosenEnz=opts.selectedEnzyme;
  const {entries,tracks,n,limited}=showFeatures?mapData(d,indexes,choice):{entries:[],tracks:0,n:d.sequence.length,limited:false};
  const w=1080,left=64,right=1016;
  const hasEnz=showEnzymes&&opts.enzymes.length>0;
  // Pre-place restriction enzyme labels with collision-free spreading & dynamic rows
  const placedEnz=[];
  let enzRows=0;
  if(hasEnz){
    const shown=opts.enzymes.slice(0,40).slice().sort((a,b)=>a.cutPos-b.cutPos);
    const xPos=v=>left+v/n*(right-left);
    const rowEnds=[];
    for(const enz of shown){
      const ex=xPos(enz.cutPos-0.5);
      const isUnique=enz.count===1;
      const txt=enz.enzyme+(enz.blocked?'*':'')+' ('+fmt(enz.cutPos)+')';
      const estW=txt.length*6.4+14;
      let chosenRow=-1,chosenLx=Math.max(left+estW/2,Math.min(right-estW/2,ex));
      for(let r=0;r<rowEnds.length;r++){
        const minCenter=rowEnds[r]+estW/2+6;
        if(chosenLx>=minCenter){chosenRow=r;break}
        if(minCenter<=right-estW/2&&minCenter-ex<140){chosenRow=r;chosenLx=minCenter;break}
      }
      if(chosenRow<0){
        if(rowEnds.length<8){
          chosenRow=rowEnds.length;
          rowEnds.push(-Infinity);
        }else{
          chosenRow=rowEnds.indexOf(Math.min(...rowEnds));
          chosenLx=Math.min(right-estW/2,Math.max(chosenLx,rowEnds[chosenRow]+estW/2+6));
        }
      }
      rowEnds[chosenRow]=chosenLx+estW/2;
      placedEnz.push({enz,ex,lx:chosenLx,rowIdx:chosenRow,txt,isUnique});
    }
    enzRows=rowEnds.length;
  }
  const enzBand=enzRows?28+enzRows*19:0;
  const extraRows=(showPrimers?26:0)+(showOrfs?24:0);
  const maxLanes=Math.min(20,tracks);
  const laneStep=44;
  const top=86+enzBand;
  const h=Math.max(460,top+72+maxLanes*laneStep+extraRows);
  const x=v=>left+v/n*(right-left);
  let svg=svgStart(w,h,d.name);

  // Header title & length
  svg+=caption(left,34,short(currentLabel(d),54),19,'start','#111827',700);
  svg+=caption(right,34,fmt(n)+' '+unit(d),14,'end','#2563eb',600);

  // Selection highlight band
  if(sel&&sel.start>=1&&sel.end>=1&&n>0){
    const parts=sel.start<=sel.end?[[sel.start-1,sel.end]]:[[sel.start-1,n],[0,sel.end]];
    for(const [a,b] of parts){
      const lx=x(a),rx=Math.max(lx+2,x(b));
      svg+=`<rect x="${lx}" y="${top-14}" width="${rx-lx}" height="${maxLanes*laneStep+extraRows+34}" fill="#2563eb" fill-opacity=".12" stroke="#2563eb" stroke-opacity=".45" stroke-width="1"/>`;
    }
  }

  // Restriction enzyme labels above backbone (collision-free)
  if(placedEnz.length){
    for(const {enz,ex,lx,rowIdx,txt,isUnique} of placedEnz){
      const isChosen=chosenEnz&&chosenEnz.enzyme===enz.enzyme&&chosenEnz.cutPos===enz.cutPos;
      const ly=top-30-rowIdx*19;
      const stroke=isChosen?'#2563eb':isUnique?'#64748b':'#cbd5e1';
      const color=isChosen?'#2563eb':isUnique?'#1d4ed8':'#64748b';
      const cls=isUnique?'mapEnzymeUnique':'mapEnzymeMulti';
      svg+=`<g data-enzyme="${svgEsc(enz.enzyme)}" data-cut="${enz.cutPos}" class="${isChosen?'chosen':''}"><title>${svgEsc(enz.enzyme+' • Cuts at '+fmt(enz.cutPos)+' ('+(isUnique?'Unique cutter':enz.count+' cuts')+')')}</title>
        <path class="mapEnzymeTick" d="M ${ex} ${top} L ${ex} ${top-14} L ${lx} ${ly+4}" stroke="${stroke}" fill="none" stroke-width="${isChosen?1.5:0.85}"/>
        ${caption(lx,ly,txt,isUnique?11:10.5,'middle',color,isUnique||isChosen?700:450,cls)}
      </g>`;
    }
  }

  // Double-line dsDNA backbone + coordinate ticks
  svg+=`<path class="mapRule" d="M ${left} ${top}H${right}" stroke="#1f2937" stroke-width="2.2"/>`;
  svg+=`<path class="mapRuleInner" d="M ${left} ${top+4}H${right}" stroke="#64748b" stroke-width="1"/>`;
  const tick=Math.ceil(niceStep(n,10));
  for(let v=0;v<n;v+=tick){
    if(v&&n-v<tick*.38)break;
    const at=x(tick===1?v+.5:v);
    svg+=caption(at,top-10,fmt(tick===1?v+1:v||1),11.5,'middle','#64748b',450)+`<path class="mapRule" d="M ${at} ${top-6}v6" stroke="#475569"/><path class="mapGuide" d="M ${at} ${top+6}v${laneStep*maxLanes+extraRows+8}" stroke="#e2e8f0" stroke-dasharray="3 4"/>`;
  }
  if(tick>1)svg+=caption(right,top-10,fmt(n),11.5,'middle','#64748b',450);

  let cursorY=top+16;
  // Primers track
  if(showPrimers){
    d.primers.slice(0,40).forEach((p,idx)=>{
      for(const s of (p.segments||[]).slice(0,4)){
        if(s.kind==='gap'||!s.start||!s.end)continue;
        for(const [a,b] of bounds(s,n)){
          const l=x(a),r=Math.max(l+10,x(b)),dir=p.direction||s.direction||(s.start<=s.end?1:2),tip=Math.min((r-l)/3,7);
          const pl=dir===2?tip:0,pr=dir===1?tip:0;
          svg+=`<g data-primer-idx="${idx}"><title>${svgEsc('Primer: '+p.name+' ('+posLabel(s)+')')}</title>
            <path d="M ${l} ${cursorY+5} L ${l+pl} ${cursorY} H ${r-pr} L ${r} ${cursorY+5} L ${r-pr} ${cursorY+10} H ${l+pl} Z" fill="#9333ea" stroke="#581c87" stroke-width=".6"/></g>`;
        }
      }
    });
    cursorY+=22;
  }

  // Feature tracks
  for(const e of entries){
    if(e.lane>=20)continue;
    const y=cursorY+e.lane*laneStep;
    let body='';
    for(const [a,b,s] of e.ranges){
      const l=x(a),r=Math.max(l+3,x(b)),width=r-l,tip=Math.min(width/3,10),p=[2,3].includes(e.a.direction)?tip:0,q=[1,3].includes(e.a.direction)?tip:0;
      const fill=segmentTint(e.i,s),chosen=choice===e.i;
      body+=`<path d="M ${l} ${y+9} L ${l+p} ${y} H ${r-q} L ${r} ${y+9} L ${r-q} ${y+18} H ${l+p} Z" fill="${fill}" stroke="${chosen?'#0f172a':'#334155'}" stroke-width="${chosen?1.8:0.85}"/>`;
      if(labels||chosen){
        const text=short(e.a.name,chosen?26:Math.max(4,Math.floor((width-14)/6.8)));
        if(width>=text.length*6.8+18){
          body+=caption((l+r)/2,y+12.8,text,11,'middle',contrastInk(fill),chosen?700:600,'mapFeatureArcLabel');
        }else if(width>=26||chosen){
          body+=caption((l+r)/2,y+32,short(e.a.name,chosen?24:Math.max(6,Math.floor(width/6.5))),11.5,'middle','#1f2937',chosen?700:520);
        }
      }
    }
    svg+=featureGroup(e,choice,body);
  }
  cursorY+=maxLanes*laneStep+4;

  // ORFs track
  if(showOrfs){
    for(const [idx,orf] of opts.orfs.slice(0,24).entries()){
      const l=x(orf.start),r=Math.max(l+6,x(orf.end+1)),dir=orf.strand===1?1:2,tip=Math.min((r-l)/3,7);
      const pl=dir===2?tip:0,pr=dir===1?tip:0;
      svg+=`<g data-orf-idx="${idx}"><title>${svgEsc('ORF '+(idx+1)+' ('+orf.length+' aa)')}</title>
        <path d="M ${l} ${cursorY+5} L ${l+pl} ${cursorY} H ${r-pr} L ${r} ${cursorY+5} L ${r-pr} ${cursorY+10} H ${l+pl} Z" fill="#f59e0b" fill-opacity=".8" stroke="#b45309" stroke-width=".6"/></g>`;
    }
  }

  if(tracks>20||limited)svg+=caption(w/2,h-18,'Dense map · some annotations omitted; select one to bring it forward',11.5,'middle','#64748b',450);
  return svg+'</svg>';
}

function drawMap(d,ids,choice,labels,linear,opts){
  return d.circular&&!linear?circleMap(d,ids,choice,labels,opts):linearMap(d,ids,choice,labels,opts);
}
