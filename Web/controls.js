'use strict';
const defaults={appearance:'system',palette:'arc',showHidden:true,letters:14,group:10};
let prefs={...defaults};
const systemDark=matchMedia('(prefers-color-scheme: dark)');
function setTheme(mode){
  const dark=mode==='system'?systemDark.matches:mode==='dark';
  document.documentElement.dataset.theme=dark?'dark':'light';
  $('themeButton').setAttribute('aria-pressed',String(dark));
  $('themeButton').title=dark?'Switch to light mode':'Switch to dark mode';
}
function syncTheme(){
  setTheme($('options').open?$('appearance').value:prefs.appearance);
}
systemDark.addEventListener('change',syncTheme);
$('options').addEventListener('close',syncTheme);
$('appearance').addEventListener('change',syncTheme);
syncTheme();
function applyOptions(input) {
  prefs={
    appearance:['light','dark'].includes(input.appearance)?input.appearance:'system',
    palette:input.palette==='source'?'source':'arc',
    showHidden:input.showHidden!==false,
    letters:[12,14,16,18].includes(+input.letters)?+input.letters:14,
    group:[5,10,20].includes(+input.group)?+input.group:10
  };
  setTheme(prefs.appearance);
  document.documentElement.style.setProperty('--letter-size',prefs.letters+'px');
  refreshList();detail();status();
  if(tab==='map')renderMap();
  if(tab==='features')featureTable();
  if(tab==='analyze')analyzeView();
  if(tab==='sequence')sequenceView();
}
function updatePanel(p){
  $('appearance').value=p.appearance;setTheme(p.appearance);
  $('palette').value=p.palette;$('hiddenFeatures').checked=p.showHidden;
  $('letterSize').value=p.letters;$('groupSize').value=p.group;
}
function optionsPanel(){
  updatePanel(prefs);
  if(!$('options').open)$('options').showModal();
}
function adjustPage(d,i){
  const member=d.members?.[i];if(!member)return;
  const oldTab=tab;
  store.set(doc.id,{tab,selected,filter,linear,zoom,focusPos,labels});
  Object.assign(d,member,{page:i});
  store.set(d.id,{tab:oldTab,labels,zoom:1});
  doc=null;activate(d);
}
function pageSelector(d){
  if(!d.members?.length)return '';
  return `<select aria-label="Record in file" title="Select a record" id="pageChoice">${d.members.map((v,i)=>`<option value="${i}" ${i===(d.page||0)?'selected':''}>${i+1}/${d.members.length} · ${esc(short(currentLabel(d,i),70))}</option>`).join('')}</select>`;
}
function currentLabel(d,index=d.page||0){
  const stored=d.metadata?.find(([k])=>k==='Record'||(['FASTA','FASTQ'].includes(d.kind)&&k==='Header'));
  return AnnotationEdits.info(d,index)?.title||d.members?.[index]?.title||d.recordTitle||stored?.[1]||baseName(d);
}
function pageFile(d){
  return baseName(d)+(d.members?.length?' - record '+((d.page||0)+1):'');
}
function pageList(d){
  return (d.members||[]).map((item,i)=>({index:i+1,title:currentLabel(d,i),length:item.sequence.length,features:item.features.length,units:item.units}));
}
function pageIndexHtml(){
  const pages=pageList(doc);if(!pages.length)return '';
  const matching=pages.filter(p=>p.title.toLowerCase().includes(recordQuery.toLowerCase()));
  if(!matching.length)return '';
  return recordHeading('Records in this file',matching.length,'Select any title to open its sequence. The personal note belongs to the whole file.')+'<div class="reportBox">'+matching.map(p=>`<button class="memberLine ${p.index===1+(doc.page||0)?'chosen':''}" data-page="${p.index-1}"><span class="badge">${p.index}</span><span class="ellipsis">${esc(p.title)}</span><span class="grow"></span><small>${fmt(p.length)} ${esc(p.units)}</small></button>`).join('')+'</div>';
}
function segmentTint(i,seg){
  return (seg?.custom||prefs.palette==='source')&&/^#[a-f0-9]{6}$/i.test(seg?.color||'')?seg.color:palette[i%palette.length];
}
async function rasterMap(svg){
  const img=new Image();
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  await img.decode();
  const canvas=document.createElement('canvas');
  const factor=2400/Math.max(img.naturalWidth,img.naturalHeight);
  canvas.width=Math.round(img.naturalWidth*factor);canvas.height=Math.round(img.naturalHeight*factor);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/png').split(',')[1];
}
async function graphic(action){
  if(!doc.sequence){toast('Open a document with a map first.',true);return}
  try{
    const name=pageFile(doc)+' map',svg=exportText('svg');
    const content=await rasterMap(svg);
    native(action,{name,content,ext:'png'});
  } catch(error){toast('Could not render the map. '+error.message,true)}
}
document.addEventListener('change',e=>{
  if(e.target.id==='pageChoice')adjustPage(doc,+e.target.value);
  if(e.target.id==='typeChoice'){
    typeFilter=e.target.value;refreshList();detail();status();
    if(tab==='map')renderMap();else if(tab==='sequence')sequenceView();else if(tab==='features')featureTable();
  }
});
$('optionsButton').onclick=optionsPanel;
$('themeButton').onclick=()=>{
  prefs.appearance=document.documentElement.dataset.theme==='dark'?'light':'dark';
  setTheme(prefs.appearance);
  native('preferences',{settings:prefs});
};
$('resetPrefs').onclick=()=>updatePanel(defaults);
$('savePrefs').onclick=()=>{
  applyOptions({appearance:$('appearance').value,palette:$('palette').value,showHidden:$('hiddenFeatures').checked,letters:+$('letterSize').value,group:+$('groupSize').value});
  native('preferences',{settings:prefs});$('options').close();
};
$('cancelPrefs').onclick=()=>$('options').close();

// Imported notes are read inside an inert template. Never insert its elements,
// links, styles, attributes, or external references in the document.
function storedText(text){
  if(!/<(?:html|body)\b/i.test(text))return esc(text);
  const template=document.createElement('template');
  template.innerHTML=text;
  const tags={B:'b',I:'i',SUP:'sup',SUB:'sub',STRONG:'strong',EM:'em',U:'u',P:'div',DIV:'div'};
  function format(node,depth){
    if(node.nodeType===3)return esc(node.data);
    if(node.nodeType!==1||['STYLE','SCRIPT','SVG','MATH','TEMPLATE','IFRAME','NOSCRIPT','TITLE'].includes(node.tagName))return '';
    if(depth>32)return esc(node.textContent);
    if(node.tagName==='BR')return '<br>';
    const children=Array.from(node.childNodes,x=>format(x,depth+1)).join('');
    const tag=Object.hasOwn(tags,node.tagName)?tags[node.tagName]:null;
    return tag?'<'+tag+'>'+children+'</'+tag+'>':children;
  }
  const result=Array.from(template.content.childNodes,n=>format(n,0)).join('');
  return (result||'<span class="muted">No displayable text</span>')+'<details><summary>Stored markup</summary><code>'+esc(text)+'</code></details>';
}
function fileDetails(){
  return '<dl>'+fileFields().map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+(['Description','Comments'].includes(k)?storedText(v):esc(v))+'</dd>').join('')+'</dl>';
}
function referenceExport(d){
  const line=(key,v)=>v?key+'  - '+String(v).replace(/[\r\n\t]+/g,' ').trim()+'\r\n':'';
  return rowsOf(d,'references').map(r=>{
    const parts=[line('TY',r.type==='Journal Article'?'JOUR':'GEN'),line('TI',r.title),line('JO',r.journalName),line('VL',r.volume),line('IS',r.issue),line('DO',r.doi)];
    if(r.date)parts.push(line('DA',r.date));
    if(r.pubMedID)parts.push(line('AN','PMID '+r.pubMedID));
    // The file contains an unsplit author string. Preserve it without guessing
    // boundaries or assigning family names to individual people.
    if(r.authors)parts.push(line('N1','Authors as stored: '+r.authors));
    if(r.pages)parts.push(line('N1','Pages as stored: '+r.pages));
    return parts.join('')+'ER  - \r\n\r\n';
  }).join('');
}
let noteRequest=0;
function savePersonalNote(){
  if(doc===sample){toast('Open a file to save a personal note.');return}
  doc.sending=++noteRequest;
  native('note',{id:doc.id,text:doc.note,request:doc.sending});
}
