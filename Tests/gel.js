// Run in the browser harness with a stubbed native bridge. Only supplied
// numbers are plotted, never the contents of the underlying document.
function check(condition,what){if(!condition)throw Error('Gel check failed: '+what)}
function input(id,value){
  const el=$(id);el.value=value;
  el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
}
const original=doc;
const file={...sample,id:'gel-check',name:'Archive.gel',kind:'Gel',sequence:'',features:[],history:[],note:'private note',
  lanes:[{label:'A <image> & B',number:'07',role:'Reference'},{label:'',number:'09',role:'Document'}]};
const index=JSON.stringify(archiveData(file));
openDoc(file);showTab('gel');
check($('gelName').value==='A <image> & B'&&$('gelStored').textContent.includes('07'),'literal name and saved ID');
check($('gelRole').value==='Ladder'&&!$('gelWork').querySelector('image'),'reference role and escaped markup');
check($('gelExport').disabled&&!document.querySelector('[data-gel-band]'),'empty archive');
input('gelSizes','10');
check(!$('gelPlot').innerHTML.match(/NaN|Infinity/),'single size');
input('gelSizes','1000 100\n10 10');
const bands=Array.from(document.querySelectorAll('[data-gel-band]'));
const ys=bands.map(el=>el.getBoundingClientRect().y);
check(ys.length===3&&ys[0]<ys[1]&&Math.abs(ys[2]-2*ys[1]+ys[0])<1,'log spacing');
check($('gelValues').textContent.includes('10 × 2'),'repeated sizes');
input('gelLane',1);input('gelRole','Digest');
for(const bad of ['0','-1','1.5','1,000','1e3','100000000','2 '.repeat(129),' '.repeat(2049)]){
  input('gelSizes',bad);
  check(!$('gelError').hidden&&$('gelExport').disabled&&!$('gelValues').childElementCount,'reject invalid list');
}
input('gelLane',0);
check($('gelExport').disabled&&$('gelInspect').textContent.includes('lane 2'),'invalid lane blocks partial export');
input('gelLane',1);input('gelSizes','100 99');
document.querySelector('[data-gel-lane="0"] [data-gel-band="100"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
check($('gelLane').value==='0'&&$('gelInspect').textContent.includes('2 of 2'),'inspect matching sizes');
document.querySelector('[data-gel-size="10"]').click();
check($('gelInspect').textContent.includes('1 of 2'),'size button');
$('gelAdd').click();input('gelName','<script> & "quote"\x0b');input('gelRole','PCR');input('gelSizes','500 400');
$('gelRemove').click();check($('gelLane').options.length===2,'remove');
$('gelUndo').click();check($('gelRole').value==='PCR'&&$('gelSizes').value==='500 400','undo');
showTab('records');showTab('gel');
check($('gelSizes').value==='500 400'&&JSON.stringify(archiveData(file))===index&&!file.dirty,'session state and unchanged source');

const bridge=window.webkit.messageHandlers.native,send=bridge.postMessage;
let saved;
try {
  bridge.postMessage=m=>{saved=m};
  $('gelExport').click();
} finally {bridge.postMessage=send}
check(saved.cmd==='save'&&saved.ext==='svg'&&!saved.content.includes(file.note),'export excludes personal note');
const svg=new DOMParser().parseFromString(saved.content,'image/svg+xml');
check(!svg.querySelector('parsererror,script,image')&&svg.querySelectorAll('[data-gel-band]').length===7,'valid inert SVG');
check(svg.documentElement.textContent.includes('1000 100 10 10'),'all supplied numbers in key');

const other={...file,id:'gel-other',lanes:Array(30).fill(file.lanes[0])};
openDoc(other);showTab('gel');
check($('gelLane').options.length===24&&$('gelAdd').disabled&&$('gelExport').disabled,'bounded archived lanes and separate state');
closeDoc(other);check($('gelSizes').value==='500 400','return to first file');
closeDoc(file);openDoc(original);
return 'Gel chart checks passed';
