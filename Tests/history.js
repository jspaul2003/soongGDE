// Run in the viewer as an async function. These are invented labels and links.
function assert(ok,message){if(!ok)throw Error('History check failed: '+message)}
const original=doc;
const file={...sample,id:'history-fixture',name:'Atlas history',history:[
  {key:'A',title:'First draft'},
  {key:'B',title:'East edition',parent:0},
  {key:'A',title:'<b>Saved copy</b>',parent:1},
  {key:'D',title:'West edition',parent:0},
  {key:'',title:'',parent:5},
  {key:'Z',title:'Later entry',parent:4},
  {key:'?"><img>',title:'Bad link',parent:6}
]};
const before=JSON.stringify(file.history);
const current=()=>$('historyInfo').querySelector('h3').textContent;
const choose=i=>$('historyList').querySelector('[data-history-pick="'+i+'"]').click();
function search(value){
  $('recordQuery').value=value;
  $('recordQuery').dispatchEvent(new Event('input',{bubbles:true}));
}
openDoc(file);showTab('records');
choose(2);
assert($('historyPath').children.length===3&&$('historyForward').disabled,'duplicate keys are independent');
assert(current()==='<b>Saved copy</b>'&&!$('historyPanel').querySelector('b,img'),'literal labels');
$('historyPlay').click();
assert(current()==='First draft'&&$('historyBack').disabled&&$('historyPlay').textContent==='Pause','restart path');
$('historyPlay').click();
assert($('historyPlay').textContent==='Play path','pause');
$('historyForward').click();
assert(current()==='East edition'&&$('historyStep').textContent==='2 of 3','forward step');
$('historyBack').click();
$('historyInfo').querySelector('[data-history-pick="3"]').click();
assert(current()==='West edition'&&$('historyPath').children.length===2,'sibling branch');
showTab('file');showTab('records');
assert(current()==='West edition','selection survives view change');
search('#b');
assert(document.querySelectorAll('.recordNode').length===1&&current()==='East edition','search by stored ID');
assert($('historyPath').children.length===2,'filtered path retains ancestry');
$('historyPath').firstElementChild.click();
$('historyInfo').querySelector('[data-history-pick="3"]').click();
assert(!$('recordQuery').value&&current()==='West edition','reveal another branch from filtered results');
search('missing-label');
assert(!$('historyPanel'),'hide unmatched histories');
search('');
assert(current()==='West edition','clearing a search restores the selected branch');
choose(5);
assert($('historyPath').children.length===2,'forward link breaks cycle');
$('historyBack').click();
assert(current()==='Untitled record'&&$('historyInfo').textContent.includes('Missing parent'),'broken ancestry');
choose(6);
assert($('historyPlay').disabled&&$('historyPath').children.length===1,'self reference');
assert(JSON.stringify(archiveData(file).history)===before,'export preserves the original index');
closeDoc(file);

const large={...file,id:'history-many',history:Array.from({length:513},(_,i)=>({
  title:'Record '+i,key:String(i),parent:i?0:null
}))};
openDoc(large);showTab('records');
$('historyList').dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));
assert(current()==='Record 512'&&$('historyList').scrollTop>0,'navigate to last block');
$('historyBack').click();
$('historyChildren').value='257';
$('historyChildren').dispatchEvent(new Event('change',{bubbles:true}));
assert(current()==='Record 257'&&document.activeElement.dataset.historyPick==='257','navigate across blocks');
closeDoc(large);openDoc(original);
return 'Saved history checks passed';
