function check(ok,message){if(!ok)throw Error('Compare check failed: '+message)}
const original=doc;
const rows=[
  {group:1,title:'<em>Reference</em>',key:8,letters:'XX-YZ'},
  {group:1,title:'Second',key:7,letters:'Xx-ZZ'},
  {group:1,title:'Third',key:6,letters:'YY.YZ'},
  {group:2,title:'Fourth',key:3,letters:'ZZ-Z'},
  {group:2,title:'Fifth',key:7,letters:'Zz.z'}
];
const stored={...sample,id:'saved',name:'Rows.sto',kind:'Stockholm',sequence:'',features:[],history:[],rows,note:'secret note'};
const originalJSON=JSON.stringify(stored);
openDoc(stored);
document.querySelector('[data-goto=compare]').click();
check(tab==='compare'&&$('compareColumn').value==='1','first differing column');
check(!$('compareContent').querySelector('em'),'escaped row title');
check(document.querySelector('.consensus code').textContent==='XX-YZ','strict majority');
$('nextChange').click();
check($('compareColumn').value==='2','next change');
$('previousChange').click();$('previousChange').click();
check($('compareColumn').value==='4'&&$('comparePosition').textContent==='Reference 3','reference coordinates and wrap');
function change(id,v){
  $(id).value=v;
  $(id).dispatchEvent(new Event('change',{bubbles:true}));
}
change('compareRef',1);
check(document.querySelector('.reference b').textContent.includes('Second'),'choose reference');
change('compareSource',1);
check($('nextChange').disabled&&document.querySelectorAll('.alignedRow').length===3,'second group');
change('compareColumn',3);
check($('comparePosition').textContent==='Gap after 2','gap coordinate');
change('compareColumn',80);
check($('compareColumn').value==='3','reject out of range');
check(JSON.stringify(stored)===originalJSON,'archive preserved');

const members=['XXYZ','XXYYZ','YZ','ZZZ'].map((sequence,i)=>({title:'Item '+i,sequence,features:[],warnings:[]}));
const file={...sample,id:'cells',name:'collection.fa',sequence:members[0].sequence,features:[],history:[],members,note:'secret note'};
openDoc(file);showTab('compare');
check(!!$('compareRun')&&!$('compareRun').disabled,'two default rows');
change('compareMethod','stored');$('compareRun').click();
check(!$('compareIssue').hidden,'reject unequal stored columns');
change('compareMethod','align');$('compareRun').click();
check(document.querySelectorAll('.alignedRow').length===3,'two rows plus consensus');
check(document.querySelector('.alignedRow:not(.reference) code').textContent==='XXYYZ','pair alignment');
const bridge=window.webkit.messageHandlers.native,post=bridge.postMessage;
let saved;
try{
  bridge.postMessage=x=>{saved=x};
  $('compareExport').click();
}finally{bridge.postMessage=post}
check(saved.ext==='json'&&JSON.parse(saved.content).rows[1].insertions===1,'correct export');
check(!saved.content.includes('secret note')&&!saved.content.includes('XXY'),'no raw contents');
$('changeRows').click();
$('compareChoices').querySelector('[data-choice="2"] [type=radio]').click();
$('compareRun').click();
check(document.querySelectorAll('.alignedRow').length===4&&document.querySelector('.reference b').textContent.includes('Item 2'),'multiple alignment using a different reference');
showTab('map');showTab('compare');
check(document.querySelectorAll('.alignedRow').length===4,'preserve comparison');
change('pageChoice',3);
check($('pick3').checked===false&&$('pick0').checked,'select new active member');
$('compareClear').click();
check($('compareRun').disabled,'clear selection');
closeDoc(file);closeDoc(stored);openDoc(original);
return 'Comparison UI checks passed';
