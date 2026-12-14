function check(ok,message){if(!ok)throw Error('Lab audit UI failed: '+message)}
function input(id,value){
  const el=$(id);el.value=value;el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
}
function choose(key){
  for(const el of $('labSources').querySelectorAll('[data-lab-source]'))
    if(el.checked!==(el.dataset.labSource===key))el.click();
}
const file={...sample,id:'lab-audit-template',name:'Audit.fa',kind:'FASTA',units:'bp',sequence:'GAATTCACGT',circular:false,
  features:[],history:[],primers:[],references:[],lanes:[],rows:[],sections:[],packets:[],warnings:[],metadata:[]};
openDoc(file);showTab('lab');choose(file.id);
// Source-free operations do not retain unrelated checked records or invent lineage.
input('labMethod','revtranslate');input('lab-protein','MK');$('labRun').click();
check($('labError').hidden&&labState.result.selected.length===0&&labState.result.parents.length===0,'source-free result has no consumed inputs');
check(!labState.sources.has(file.id),'source-free run does not retain checked source');
$('labAdd').click();
check(labState.products.at(-1).lab.parentKeys.length===0,'source-free product has no parent keys');
choose(file.id);
input('labMethod','digest');input('lab-enzymeSet','unknown');$('labRun').click();
check(!$('labError').hidden&&!labState.sources.has(file.id),'failed operations do not retain source snapshots');
input('labMethod','circularize');$('labRun').click();
check($('labError').hidden&&labState.sources.has(file.id),'successful operations retain replay source');
const unused={...file,id:'lab-audit-unused',name:'Unused.fa'};
openDoc(unused);showTab('lab');choose(file.id);
document.querySelector('[data-lab-source="lab-audit-unused"]').click();$('labRun').click();
check(labState.result.selected.length===1&&labState.result.selected[0]===file.id,'first-source operation consumes only the first checked record');
check(!labState.sources.has(unused.id),'first-source operation does not retain unused checked record');
const result=labState.result;
const savedProducts=labState.products;
labState.products=Array.from({length:50},(_,i)=>({id:'quota-'+i,sequence:'',name:'Report',lab:{operation:'Test',parents:[]}}));
$('labAdd').click();
check(!$('labError').hidden&&$('labError').textContent.includes('50 products'),'product count limit is visible');
check(labState.result===result&&labState.products.length===50,'failed Add preserves result and retained products');
labState.products=savedProducts;
const savedSources=new Map(labState.sources);
labState.sources.set('quota-big',{key:'quota-big',label:'Retained source',title:'Retained source',letters:'A'.repeat(24000000-file.sequence.length)});
$('labAdd').click();
check(!$('labError').hidden&&$('labError').textContent.includes('24 million'),'product letter limit is visible');
check(labState.result===result&&labState.products.length===savedProducts.length,'letter limit preserves unsaved result');
const another={...file,id:'lab-audit-new',name:'New.fa'};
openDoc(another);showTab('lab');choose(another.id);$('labRun').click();
check(!$('labError').hidden&&!labState.sources.has(another.id),'letter quota rejects without retaining the new source');
labState.sources=savedSources;
for(let i=labState.sources.size;i<1000;i++)labState.sources.set('snapshot-'+i,{key:'snapshot-'+i,label:'Snapshot',title:'Snapshot',letters:'A'});
$('labRun').click();
check(!$('labError').hidden&&$('labError').textContent.includes('1,000 source snapshots'),'snapshot count limit is visible');
check(!labState.sources.has(another.id),'snapshot limit does not retain rejected source');
labState.sources=new Map([...savedSources].filter(([key])=>!key.startsWith('snapshot-')));
// Invalid frame fields must fail instead of disabling silent constraints.
input('labMethod','modifySite');input('lab-enzyme','EcoRI');input('lab-frame','0.5');$('labRun').click();
check(!$('labError').hidden&&$('labError').textContent.includes('whole number'),'fractional frame rejected through controls');
return 'Lab failed-run retention, session quotas and numeric-control checks passed';
