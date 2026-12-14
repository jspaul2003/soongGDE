function check(ok,message){if(!ok)throw Error('Analysis check failed: '+message)}
const original=doc;
const change=(el,value)=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))};
const view=v=>document.querySelector('[data-analysis="'+v+'"]').click();
function feature(kind,start,end,hidden=false){
  return {name:'Feature '+kind,kind,hidden,direction:1,fields:[],segments:[{kind:'standard',start,end,color:'',label:''}]};
}
const file={...sample,id:'counts',name:'test.fna',kind:'FASTA',units:'letters',sequence:'NnN-.?'+('N'.repeat(360)),
  features:[feature('First',360,6),feature('First',3,8),feature('Other',20,30,true)],note:'private',history:[]};
const before=JSON.stringify(file);
openDoc(file);showTab('analyze');
check($('analysisKind').value==='nucleotide','extension hint');
check($('analysisBody').textContent.includes('26 positions'),'merge overlaps and wraparound');
applyOptions({...prefs,showHidden:false});
check($('analysisBody').textContent.includes('15 positions'),'exclude hidden annotations');
document.querySelector('[data-category="0"]').click();
check(tab==='features'&&visible.length===2&&typeFilter==='First','open matching annotations');
showTab('analyze');view('translation');
check($('translationGrid').childElementCount===120&&$('prevCodons').disabled,'bounded translation');
$('nextCodons').click();
check($('translationGrid').childElementCount===2&&$('nextCodons').disabled,'page end');
change($('analysisFrame'),'1');
check(document.querySelector('[data-position]').dataset.position==='2','frame start');
document.querySelector('[data-position="5"]').click();
check(tab==='sequence'&&focusPos===5,'source jump');
showTab('analyze');view('usage');
check(!$('analysisBody').querySelector('table'),'no resolved counts');
$('includeZero').click();
check(document.querySelectorAll('#analysisBody tbody tr').length===64,'zero count rows');
const bridge=window.webkit.messageHandlers.native,post=bridge.postMessage;
let output;
try{bridge.postMessage=m=>{output=m};$('analysisExport').click()}
finally{bridge.postMessage=post}
const data=JSON.parse(output.content);
check(data.counts.frame===2&&!data.note&&!data.sequence&&data.counts.unknown===121,'summary only');
change($('analysisKind'),'protein');
check($('analysisViews').hidden&&!$('translationGrid'),'protein context');
check(JSON.stringify(file)===before,'original unchanged');
applyOptions(defaults);
closeDoc(file);openDoc(original);
return 'Analysis UI checks passed';
