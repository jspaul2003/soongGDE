function check(ok,msg){if(!ok)throw Error('Lab UI failed: '+msg)}
function input(id,value){const el=$(id);el.value=value;el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))}
function sources(){return [...$('labSources').querySelectorAll('input[data-lab-source]')]}
function sourceKeys(){return sources().map(el=>el.dataset.labSource)}
function choose(keys){
  for(const el of sources())if(el.checked!==keys.includes(el.dataset.labSource))el.click();
  check(keys.every(key=>sources().some(el=>el.dataset.labSource===key&&el.checked)),'requested sources selectable');
}
function run(){
  $('labRun').click();
  check($('labError').hidden&&labState.result,'operation succeeded: '+$('labError').textContent);
  return labState.result;
}
const empty={features:[],history:[],references:[],lanes:[],rows:[],sections:[],packets:[],warnings:[],metadata:[]};
// The reader transports every member and the viewer restores the selected member.
const archive={...sample,...empty,id:'lab-multi',name:'Two records.fa',kind:'FASTA',sequence:'',circular:false,
  members:[
    {title:'First template',sequence:'ACGTACGT',circular:false,features:[],metadata:[],warnings:[],units:'bp'},
    {title:'Second template',sequence:'AGGTACGT',circular:false,features:[],metadata:[],warnings:[],units:'bp'}
  ]};
const keys=['lab-multi@0','lab-multi@1'];
openDoc(archive);showTab('lab');
check(doc.sequence==='ACGTACGT','first record opened in viewer');
check(JSON.stringify(sourceKeys())===JSON.stringify(keys),'both opened records appear exactly once');
check(sources()[0].checked,'default source selected');
input('pageChoice','1');
check(doc.sequence==='AGGTACGT','second record accessible in viewer');
check(JSON.stringify(sourceKeys())===JSON.stringify(keys)&&sources()[0].checked,'member navigation preserves source identities and selection');

input('labMethod','circularize');choose([keys[1]]);
let result=run();
check(result.sequence==='AGGTACGT'&&result.circular&&result.parents[0]==='Second template','second member supplies sequence and name');
$('labAdd').click();
const secondProduct=labState.products.at(-1);
check(sourceKeys().filter(key=>key===secondProduct.id).length===1,'open product appears once');
choose([keys[0]]);result=run();
check(result.sequence==='ACGTACGT'&&result.parents[0]==='First template','first member supplies sequence and name');
$('labAdd').click();
const firstProduct=labState.products.at(-1);

input('labMethod','align');choose([]);$('labRun').click();
check(!$('labError').hidden&&$('labError').textContent==='Select enough source records.','empty selection still rejected');
choose(keys);result=run();
check(result.report.rows.length===2&&result.parents.join('|')==='First template|Second template','multi-source operation receives both members');
check(document.querySelectorAll('#labResult tbody tr').length===2,'alignment result rendered');
$('labAdd').click();
const reportProduct=labState.products.at(-1);
check(!reportProduct.sequence&&!sourceKeys().includes(reportProduct.id)&&sources().length===4,'report-only product excluded from sequence sources');

closeDoc(archive);showTab('lab');
check(keys.every(key=>sourceKeys().filter(value=>value===key).length===1),'closed file retains distinct source snapshots');
for(const [product,sequence,name] of [[firstProduct,'ACGTACGT','First template'],[secondProduct,'AGGTACGT','Second template']]){
  document.querySelector(`[data-replay="${product.id}"]`).click();
  check($('labError').hidden&&labState.result.sequence===sequence&&labState.result.parents[0]===name,'closed member replay preserves sequence and provenance');
}
closeDoc(secondProduct);showTab('lab');
check(sourceKeys().filter(key=>key===secondProduct.id).length===1,'closed virtual product remains available once');
openDoc(archive);showTab('lab');
check(keys.every(key=>sourceKeys().filter(value=>value===key).length===1),'reopened file deduplicates source snapshots');

const file={...sample,...empty,id:'lab-check',name:'Lab.dna',sequence:'TTGAATTCAAAGGGATCCTTACGT',circular:true};
openDoc(file);showTab('lab');choose([file.id]);
check(sourceKeys().filter(key=>key===file.id).length===1,'single-record file selectable');
check([...document.querySelectorAll('#labMethod option')].some(option=>option.value==='filePCR'),'file primer operation');
input('labMethod','digest');input('lab-enzymeSet','EcoRI, BamHI');result=run();
check(result.report.title==='Digest fragments'&&document.querySelector('#labResult table'),'digest report');
check(result.name==='Lab.dna digest'&&result.parents[0]==='Lab.dna','single-record name and provenance');
$('labAdd').click();
const digestProduct=labState.products.at(-1);
check(digestProduct.sequence.length===14,'digest product created');
check(tab==='lab'&&docs.includes(digestProduct),'virtual document added');
check(sourceKeys().filter(key=>key===digestProduct.id).length===1,'digest product deduplicated');
input('labMethod','sites');result=run();
check(result.report.title==='Restriction sites'&&$('labResult').textContent.includes('EcoRI'),'site report');
input('labMethod','overhangs');result=run();
check(result.report.title==='Compatible enzyme pairs'&&document.querySelector('#labResult table'),'overhang report');
input('labMethod','gel');run();
check(document.querySelector('#labResult .labGel svg'),'rendered gel ladder');
document.querySelector(`[data-replay="${digestProduct.id}"]`).click();
check($('labError').hidden&&labState.result.sequence===digestProduct.sequence,'digest replay succeeded');
openDoc(sample);showTab('lab');
check(labState.products.includes(digestProduct)&&$('labSources').textContent.includes('Lab.dna'),'lineage retained across documents');
return 'Lab source discovery, selection, products and replay checks passed';
