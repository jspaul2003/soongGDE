function check(ok,message){if(!ok)throw Error('Lab operation UI failed: '+message)}
function input(id,value){
  const el=$(id);check(el,'control '+id);
  el.value=value;el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
}
function choose(keys){
  for(const el of $('labSources').querySelectorAll('[data-lab-source]'))
    if(el.checked!==keys.includes(el.dataset.labSource))el.click();
}
function run(){
  $('labRun').click();check($('labError').hidden&&labState.result,'Run: '+$('labError').textContent);
  return labState.result;
}
const empty={features:[],history:[],references:[],primers:[],lanes:[],rows:[],sections:[],packets:[],warnings:[],metadata:[]};
const create=(id,name,sequence)=>({...sample,...empty,id,name,sequence,circular:false,kind:'DNA',units:'bp'});
const template=create('operation-template','PCR template','GGACGTCAGTCATTAGGCGATCCGATGACC');
const short=create('operation-short','Short fragment','ACGTACGT');
const site=create('operation-site','Site template','GAATTACGTACGTACGTACGTACGT');
openDoc(template);openDoc(short);openDoc(site);showTab('lab');

// Select controls must display the values actually passed to the operation.
input('labMethod','restrict');
check($('lab-leftEnzyme').value==='EcoRI'&&$('lab-rightEnzyme').value==='BamHI','restriction enzyme defaults');
input('lab-rightEnzyme','HindIII');
input('labMethod','modifySite');
check($('lab-mode').value==='Remove'&&$('lab-enzyme').value==='EcoRI','site modification defaults');
input('lab-mode','Add');choose([site.id]);
let result=run();
check(result.sequence==='GAATTCCGTACGTACGTACGTACGT','capitalized Add selection creates site');
input('labMethod','topo');
check($('lab-mode').value==='TOPO','different operation keeps independent mode default');
input('lab-mode','TA');
input('labMethod','modifySite');
check($('lab-mode').value==='Add','site modification mode restored');
input('labMethod','restrict');
check($('lab-rightEnzyme').value==='HindIII','enzyme choice restored when returning');

input('labMethod','edits');choose([short.id]);
input('lab-kind','Delete');input('lab-position','2');input('lab-length','3');
check(run().sequence==='AACGT','capitalized Delete selection deletes requested bases');
input('labMethod','ligation');choose([short.id,site.id]);
$('lab-circularize').click();
result=run();
check(result.circular&&result.sequence===short.sequence+site.sequence,'checkbox boolean makes circular ligation');
input('labMethod','edits');
check($('lab-kind').value==='Delete'&&$('lab-position').value==='2','edit parameters restored');

// An exact PCR run is checked end to end through the same controls users edit.
input('labMethod','pcr');choose([template.id]);
input('lab-forwardPrimer','ACGTCAGTCA');input('lab-reversePrimer','TCATCGGATC');
input('lab-forwardTail','GGAA');input('lab-reverseTail','CCTA');
result=run();
const expected='GGAAACGTCAGTCATTAGGCGATCCGATGATAGG';
check(result.sequence===expected,'PCR sequence includes both tails in the correct strand');
check(result.features.at(-1).direction===2,'reverse primer annotation direction');

// Editing the form after Run must not rewrite the saved product's recipe.
input('lab-forwardTail','TTTT');choose([short.id]);
$('labAdd').click();
const product=labState.products.at(-1);
check(product.sequence===expected,'saved result retains calculated sequence');
check(product.lab.params.forwardTail==='GGAA'&&product.lab.params.reverseTail==='CCTA','saved result retains run-time parameter values');
check(product.lab.parentKeys.length===1&&product.lab.parentKeys[0]===template.id,'saved result retains run-time source selection');
check(product.parents.length===1&&product.parents[0]==='PCR template','saved result retains source name');
input('lab-forwardTail','CCCC');
document.querySelector(`[data-replay="${product.id}"]`).click();
check($('labError').hidden&&labState.result.sequence===expected,'replay uses saved recipe after form edits');
check(labState.result.selected[0]===template.id&&labState.result.params.forwardTail==='GGAA','replay preserves saved parent and parameters');
return 'Lab parameter controls, cloning, PCR and recipe provenance checks passed';
