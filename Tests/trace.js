// Run inside the viewer as an async function. All traces are generated here.
function assert(ok,message){if(!ok)throw Error('Trace check failed: '+message)}
function packed(rows,width){
  const result=[];
  for(const row of rows){
    for(let i=0;i<row.length;i++){
      const v=row[i]-2*(row[i-1]||0)+(row[i-2]||0);
      if(width===2)result.push(v>>8&255);
      result.push(v&255);
    }
  }
  return btoa(String.fromCharCode(...result));
}
for(const width of [1,2]){
  const peak=width===1?255:65535;
  const rows=[[peak,0,peak,0],[1,2,3,4],[peak,peak,peak,peak],[0,peak-4,1,2]];
  const {channels,count,maximum}=readTraceSignals({width,samples:packed(rows,width)});
  assert(count===4&&maximum===peak,'signal dimensions');
  rows.forEach((row,i)=>assert(row.every((v,j)=>channels[i][j]===v),'delta decoding '+width+' byte'));
}
assert(tracePath([1,8,0,6,7,4],0,6,3,i=>i,v=>v).includes('1 8L2 0'),'extrema in source order');

const original=doc,originalTab=tab;
openDoc(sample);showTab('trace');
assert($('surface').textContent.includes('Artificial signals')&&!sample.trace,'isolated example');
assert([...$('tracePlot').querySelectorAll('.traceCall')].every(el=>el.textContent==='N'),'example labels');
const rows=Array.from({length:4},(_,k)=>Array.from({length:500},(_,i)=>i*(k+1)));
const trace={width:2,samples:packed(rows,2),peaks:[3,55,490],calls:'N<?'};
const file={...sample,id:'trace-test',name:'Test.scf',sequence:'',features:[],kind:'SCF archive',
  sections:[['Samples','128','4000']],trace};
openDoc(file);showTab('trace');
assert($('tracePlot').querySelectorAll('.traceLine').length===4,'four paths');
assert($('traceCall').value==='1'&&$('traceSample').value==='4'&&$('tracePrev').disabled,'first call');
assert(document.querySelector('[data-channel="2"] span').textContent==='9','raw value');
$('traceNext').click();
assert($('traceLabel').textContent==='<'&&$('traceSample').value==='56','literal label');
$('traceNext').click();
assert($('traceNext').disabled&&$('traceSample').value==='491','last call');
$('traceFit').click();
assert($('traceOut').disabled&&$('traceWindow').textContent.includes('500'),'fit');
$('traceIn').click();
assert(!$('traceOut').disabled,'zoom');
$('traceSlider').value=10;
$('traceSlider').dispatchEvent(new Event('input'));
assert($('traceSample').value==='10'&&!$('traceCall').value,'off-label selection');
$('tracePrev').click();
assert($('traceSample').value==='4','previous label');
$('traceSample').value='0';
$('traceSample').dispatchEvent(new Event('change'));
assert($('traceSample').value==='4','invalid sample');
$('traceCall').value='3';
$('traceCall').dispatchEvent(new Event('change'));
assert($('traceSample').value==='491','jump by call number');
for(let i=0;i<3;i++)document.querySelector('[data-channel="'+i+'"]').click();
assert($('tracePlot').querySelectorAll('.traceLine').length===1,'toggle channels');
assert(document.querySelector('[data-channel="3"]').disabled,'one channel remains');
$('tools').querySelector('[data-goto="records"]').click();
$('surface').querySelector('[data-goto="trace"]').click();
assert($('traceSample').value==='491'&&$('tracePlot').querySelectorAll('.traceLine').length===1,'restore cursor');
assert(!('trace' in archiveData(file))&&!('trace' in JSON.parse(exportText('json'))),'metadata only');
closeDoc(file);

const tiny={...file,id:'one-point',trace:{width:1,samples:'AAAAAA==',peaks:[],calls:''}};
openDoc(tiny);showTab('trace');
assert(!$('tracePlot').innerHTML.match(/NaN|Infinity/)&&!$('traceCall')&&$('traceIn').disabled,'one zero point');
closeDoc(tiny);

const signed=[-32768,-3,17,32767,42,100,-2,-1];
const abi={width:2,abif:'analyzed',peaks:[0,1],calls:'NN',
  samples:btoa(String.fromCharCode(...signed.flatMap(v=>[v>>8&255,v&255])))};
const decoded=readTraceSignals(abi);
assert(decoded.minimum===-32768&&decoded.maximum===32767&&
  signed.every((v,i)=>decoded.channels[Math.floor(i/2)][i%2]===v),'signed ABIF signal');
const archive={...file,id:'abi-test',kind:'ABIF archive',name:'Synthetic.ab1',trace:abi};
openDoc(archive);
assert(document.querySelector('.traceInfo h2').textContent==='Analyzed signal','analyzed ABIF source');
assert(document.querySelector('[data-channel="0"] span').textContent==='-32,768','negative signal');
$('traceNext').click();
assert(document.querySelector('[data-channel="1"] span').textContent==='32,767','positive signal');
closeDoc(archive);
const raw={...archive,id:'raw-test',trace:{...abi,abif:'raw',peaks:[],calls:''}};
openDoc(raw);
assert(document.querySelector('.traceInfo h2').textContent==='Raw signal'&&!$('traceCall'),'unlabeled raw ABIF');
closeDoc(raw);
const missing={...file,id:'no-signal',trace:null};
openDoc(missing);showTab('trace');
assert(!$('tracePlot')&&$('openTrace'),'no generated fallback on an actual document');
closeDoc(missing);openDoc(original);showTab(originalTab);
return 'SCF and ABIF trace checks passed';
