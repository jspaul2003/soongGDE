// Browser checks use only the N-only example and invented positional notation.
function check(condition,what){if(!condition)throw Error('Structure check failed: '+what)}
function input(id,value,event='input'){
  $(id).value=value;
  $(id).dispatchEvent(new Event(event,{bubbles:true}));
}
const shortValue='.((..).).(.)';
const {pairs,partner}=parseStructure(shortValue,12);
check(pairs===3&&partner[1]===0&&partner[2]===8&&partner[8]===2&&partner[3]===6&&partner[12]===10,'nested and separate pairs');
for(const [value,length] of [['',0],['.',2],['.',1.5],['. .',3],['[..]',4],[').(',3],['(.',2],[null,1],['.'.repeat(250001),250001]]){
  let rejected=false;
  try{parseStructure(value,length)}catch{rejected=true}
  check(rejected,'invalid input or unsupported length');
}

const original=doc;
const before=JSON.stringify(original);
showTab('analyze');
document.querySelector('[data-analysis="structure"]').click();
check(!$('structurePlot')&&$('structureSave').disabled&&$('analysisExport').hidden,'no generated result');
const length=doc.sequence.length,raw='('+shortValue+'.'.repeat(length-14)+')';
input('structureText','<script>'+'.'.repeat(length-8));$('structureSave').click();
check(!$('structureError').hidden&&!$('structurePlot')&&!annotationStructure(),'reject invalid symbols without saving');
input('structureText','  (\n'+raw.slice(1)+'\t');$('structureSave').click();
check(annotationStructure()===raw&&JSON.parse(exportText('gde')).structure===raw,'normalized text and annotated copy');
check($('structureEditor').hidden&&$('structurePosition').value==='1'&&!$('structureClipped').hidden,'first window');
check($('structurePlot').querySelectorAll('.structureArc').length===4&&$('structurePrev').disabled,'arcs touching the window');
$('structurePartner').click();
check(+$('structurePosition').value===length&&$('structureDetail').textContent.includes('paired with 1'),'jump to remote partner');
$('structureNext').click();
check($('structurePosition').value==='3'&&$('structurePartner').textContent==='Go to 9','pair navigation by smaller endpoint');
$('structurePrev').click();check($('structurePosition').value==='1','previous pair');
input('structureSlider',2);check($('structurePartner').hidden,'inspect unpaired position');
document.querySelector('[data-pair-at="4"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
check($('structurePosition').value==='4'&&$('structurePartner').textContent==='Go to 7','select arc');
input('structurePosition','0','change');check($('structurePosition').value==='4','reject out-of-range position');
$('structureIn').click();
check($('structurePlot').querySelectorAll('.structurePoint').length===24,'zoom');
showTab('map');showTab('analyze');
check($('structurePosition').value==='4','preserve cursor');
$('structureEdit').click();
input('structureText','()');$('structureSave').click();
check(annotationStructure()===raw&&!$('structureError').hidden,'invalid replacement preserves current result');
$('structureClear').click();
check(!annotationStructure()&&!$('structurePlot')&&$('structureText').value==='','clear');
AnnotationEdits.history('undo');check(annotationStructure()===raw&&$('structurePlot'),'undo');
AnnotationEdits.history('redo');check(!annotationStructure()&&!$('structurePlot'),'redo');
check(JSON.stringify(original)===before,'original document unchanged');

const members=['First','Second'].map(title=>({title,sequence:'N'.repeat(12),units:'letters',features:[],metadata:[],warnings:[]}));
const archive={...sample,id:'structure-archive',name:'Structure.fa',kind:'FASTA',members};
openDoc(archive);showTab('analyze');document.querySelector('[data-analysis="structure"]').click();
check($('analysisKind').value==='letters'&&!annotationStructure(),'unspecified alphabet');
input('structureText',shortValue);$('structureSave').click();
const save=window.sent.filter(m=>m.cmd==='annotationsSave').at(-1);
check(save.id===archive.id&&JSON.parse(save.text).pages[0].structure===shortValue,'save to local annotations');
receive('annotationsSaved',{id:archive.id,request:save.request});
input('pageChoice','1','change');
check(!annotationStructure()&&!$('structurePlot'),'no structure on other member');
input('pageChoice','0','change');
check(annotationStructure()===shortValue&&$('structurePlot'),'return to saved member');
closeDoc(archive);

const dense={...sample,id:'dense-structure',sequence:'N'.repeat(250000),features:[],structure:'('.repeat(125000)+')'.repeat(125000)};
openDoc(dense);showTab('analyze');document.querySelector('[data-analysis="structure"]').click();
$('structureOut').click();$('structureOut').click();
check($('structurePlot').querySelectorAll('.structurePoint').length===192&&$('structureOut').disabled,'bounded dense diagram');
input('structurePosition','125000','change');
check($('structurePartner').textContent==='Go to 125,001'&&$('structureNext').disabled,'deep nesting');
closeDoc(dense);
const single={...dense,id:'single-structure',sequence:'N',structure:'.'};
openDoc(single);showTab('analyze');document.querySelector('[data-analysis="structure"]').click();
check($('structureNext').disabled&&$('structureIn').disabled&&!/NaN|Infinity/.test($('structurePlot').innerHTML),'one unpaired position');
closeDoc(single);openDoc(original);
return 'Structure UI checks passed';
