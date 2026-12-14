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
const palette=['#188f82','#567ace','#e18b42','#9a72c5','#d35e79','#489dbc','#86a44e','#cc6954','#4f65af','#37ab99','#cb9d2b','#a66296'];
const tint = i => segmentTint(i,doc.features[i]?.segments.find(s=>s.kind!=='gap'));
const baseName = d=>d.name.replace(/\.[^.]+$/,'');
const unit = d=>d.units||({'DNA':d.flags&2?'bp':'nt','Protein':'aa','RNA':'nt'}[d.kind]||'letters');
const posLabel = s=>fmt(s.start)+(s.start===s.end?'':(s.start>s.end?' ↻ ':'–')+fmt(s.end));
const coordinates = a=>a.segments.map(posLabel).join(', ')||'No range';
const bounds = (s,n)=>s.start<=s.end?[[s.start-1,s.end]]:[[s.start-1,n],[0,s.end]];
const span = (s,n)=>s.start<=s.end?s.end-s.start+1:n-s.start+s.end+1;
const included = (a,p)=>a&&a.segments.some(s=>s.kind!=='gap'&&(s.start<=s.end?p>=s.start&&p<=s.end:p>=s.start||p<=s.end));
const arrow = a=>({1:'→',2:'←',3:'↔'}[a.direction]||'');
const caption = (x,y,str,size=14,anchor='middle',color='#304955',weight=500)=>`<text class="${size<=13||color==='#688189'?'mapSubtle':'mapLabel'}" x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${svgEsc(str)}</text>`;
function svgStart(w,h,title){
  return `<svg id="drawing" xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="-apple-system, Helvetica, sans-serif" aria-label="${svgEsc(title)}"><title>${svgEsc(title)}</title>`;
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
function circleMap(d,indexes,choice,labels){
  const {entries,tracks,n,limited}=mapData(d,indexes,choice),cx=450,cy=345,R=219,TAU=2*Math.PI;
  const point=(t,r)=>[cx+Math.sin(t*TAU)*r,cy-Math.cos(t*TAU)*r];
  const pt=(t,r)=>point(t,r).join(' ');
  const laneWidth=Math.min(26,112/Math.max(1,Math.min(12,tracks)));
  const ring=(start,end,r,th,dir)=>{
    if(end-start>=1)end=start+0.99999;
    const tip=Math.min((end-start)*.4,th*.6/(TAU*r)),left=dir===2||dir===3,right=dir===1||dir===3;
    const a=start+(left?tip:0),b=end-(right?tip:0),lo=r-th/2,hi=r+th/2,large=+(b-a>.5);
    return `M ${pt(a,lo)} L ${left?pt(start,r)+' L ':''}${pt(a,hi)} A ${hi} ${hi} 0 ${large} 1 ${pt(b,hi)} L ${right?pt(end,r)+' L ':''}${pt(b,lo)} A ${lo} ${lo} 0 ${large} 0 ${pt(a,lo)} Z`;
  };
  let svg=svgStart(900,690,d.name);
  svg+=`<circle class="mapDisc mapRule" cx="${cx}" cy="${cy}" r="${R}" fill="#fff" stroke="#314e57" stroke-width="2.1"/><circle cx="${cx}" cy="${cy}" r="${R-7}" fill="none" stroke="#7c969b" stroke-width="1"/>`;
  const tick=Math.ceil(niceStep(n,10));
  for(let v=0;v<n;v+=tick%5===0?tick/5:1){
    const t=(tick===1?v+.5:v)/n,major=v%tick===0;
    if(v>0&&n-v<tick*.38)continue;
    svg+=`<path d="M ${pt(t,R-7)} L ${pt(t,R-(major?19:13))}" stroke="${major?'#607981':'#a7b9bb'}" stroke-width="${major?1.4:1}"/>`;
    if(major){const [x,y]=point(t,R-42);svg+=caption(x,y+4,fmt(tick===1?v+1:v||1),12,'middle','#627881',450)}
  }
  const leaders=[[],[]];
  let strokes='';
  for(const e of entries){
    if(e.lane>=12)continue;
    const r=e.lane===0?R-2:R-59-laneWidth*(e.lane-.45);
    let shape='';
    for(const s of e.parts){
      const start=(s.start-1)/n,end=start+span(s,n)/n;
      shape+=`<path d="${ring(start,end,r,laneWidth*.84,e.a.direction)}" fill="${segmentTint(e.i,s)}" stroke="${e.i===choice?'#163740':prefs.palette==='source'?'#556a70':'#fff'}" stroke-width="${e.i===choice?2:.75}"/>`;
      if((end-start)*r*TAU<3)shape+=`<circle cx="${point(start,r)[0]}" cy="${point(start,r)[1]}" r="2.25" fill="${tint(e.i)}"/>`;
    }
    strokes+=featureGroup(e,choice,shape);
    let s=e.parts.reduce((p,q)=>span(p,n)>span(q,n)?p:q);
    const t=((s.start-1+span(s,n)/2)/n)%1,side=+(t<.5);
    const [x,y]=point(t,r+laneWidth*.43);
    if((labels||choice===e.i)&&leaders[side].length<20)leaders[side].push({x,y,e,t});
  }
  svg+=strokes;
  for(const side of [0,1]){
    const list=leaders[side].sort((a,b)=>a.y-b.y);
    let last=26;
    for(const o of list){o.ly=Math.max(last+29,cy+(o.y-cy)*1.15);last=o.ly}
    last=664;
    for(const o of list.slice().reverse()){o.ly=Math.min(last-29,o.ly);last=o.ly}
    for(const {x,y,ly,e,t} of list){
      const edge=side?710:190,tip=side?723:177,sign=side?1:-1;
      const [u,v]=point(t,R+22);
      const shade=choice===e.i?tint(e.i):'#8ea5ab';
      const line=`<path d="M ${x} ${y} L ${u} ${v} L ${edge} ${ly} L ${tip} ${ly}" stroke="${shade}" fill="none" stroke-width="1.35"/><circle cx="${tip}" cy="${ly}" r="3.7" fill="${tint(e.i)}"/>`;
      svg+=featureGroup(e,choice,line+caption(tip+sign*10,ly+5,short(e.a.name,17),15,side?'start':'end','#203e48',choice===e.i?700:540));
    }
  }
  const maxTitle=tracks>3?12:18;
  svg+=caption(cx,cy-20,short(currentLabel(d),maxTitle),tracks>3?19:24,'middle','#203740',650);
  svg+=caption(cx,cy+9,fmt(n)+' '+unit(d),18,'middle','#2e5661',520);
  svg+=caption(cx,cy+36,'Circular '+d.kind,14,'middle','#688189',450);
  if(tracks>12||limited)svg+=caption(cx,663,'Dense map · some annotations omitted; select one to bring it forward',13);
  return svg+'</svg>';
}
function linearMap(d,indexes,choice,labels){
  const {entries,tracks,n,limited}=mapData(d,indexes,choice),w=1000,left=62,right=938;
  const maxLanes=Math.min(20,tracks),h=Math.max(470,224+maxLanes*57),top=(h-maxLanes*57)/2;
  const x=v=>left+v/n*(right-left);
  let svg=svgStart(w,h,d.name);
  svg+=caption(left,top-61,short(currentLabel(d),48),22,'start','#213c46',620)+caption(right,top-61,fmt(n)+' '+unit(d),17,'end','#4c626c');
  svg+=`<path class="mapRule" d="M ${left} ${top}H${right}" stroke="#35545a" stroke-width="3"/>`;
  const tick=Math.ceil(niceStep(n,10));
  for(let v=0;v<n;v+=tick){
    if(v&&n-v<tick*.38)break;
    const at=x(tick===1?v+.5:v);
    svg+=caption(at,top-15,fmt(tick===1?v+1:v||1),13)+`<path class="mapRule" d="M ${at} ${top-8}v8" stroke="#45626a"/><path class="mapGuide" d="M ${at} ${top+4}v${57*maxLanes}" stroke="#dce5e6" stroke-dasharray="3 4"/>`;
  }
  if(tick>1)svg+=caption(right,top-15,fmt(n),13);
  for(const e of entries){
    if(e.lane>=20)continue;
    const y=top+18+e.lane*57;
    let body='';
    for(const [a,b,s] of e.ranges){
      const l=x(a),r=Math.max(l+2,x(b)),width=r-l,tip=Math.min(width/3,10),p=[2,3].includes(e.a.direction)?tip:0,q=[1,3].includes(e.a.direction)?tip:0;
      body+=`<path d="M ${l} ${y+10} L ${l+p} ${y} H ${r-q} L ${r} ${y+10} L ${r-q} ${y+20} H ${l+p} Z" fill="${segmentTint(e.i,s)}" stroke="${choice===e.i?'#163740':prefs.palette==='source'?'#556a70':'#fff'}" stroke-width="1"/>`;
      if((labels||choice===e.i)&&(width>=38||choice===e.i))body+=caption((l+r)/2,y+39,short(e.a.name,choice===e.i?20:Math.floor(width/9)),14);
    }
    svg+=featureGroup(e,choice,body);
  }
  if(tracks>20||limited)svg+=caption(500,h-30,'Dense map · some annotations omitted; select one to bring it forward',13);
  return svg+'</svg>';
}
function drawMap(d,ids,choice,labels,linear){
  return d.circular&&!linear?circleMap(d,ids,choice,labels):linearMap(d,ids,choice,labels);
}
