function check(ok,msg){if(!ok)throw Error('Lab UI failed: '+msg)}
function input(id,value){const el=$(id);el.value=value;el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))}
const file={...sample,id:'lab-check',name:'Lab.dna',sequence:'TTGAATTCAAAGGGATCCTTACGT',circular:true,features:[],history:[],references:[],lanes:[],rows:[],sections:[],packets:[],warnings:[],metadata:[]};
openDoc(file);showTab('lab');
check($('labMethod')&&$('labSources').querySelector('input').checked,'lab form and default source');
check([...document.querySelectorAll('#labMethod option')].some(option=>option.value==='filePCR'),'file primer operation');
input('labMethod','digest');input('lab-enzymeSet','EcoRI, BamHI');$('labRun').click();
check($('labResult').textContent.includes('Digest fragments'),'digest report');
$('labAdd').click();
check(labState.products.length===1&&labState.products[0].sequence.length===14,'product created');
check(tab==='lab'&&docs.some(d=>d.virtual&&d.sequence.length===14),'virtual document added');
input('labMethod','sites');$('labRun').click();
check($('labResult').textContent.includes('Restriction sites'),'site report');
input('labMethod','overhangs');$('labRun').click();
check($('labResult').textContent.includes('Compatible enzyme pairs'),'overhang report');
input('labMethod','gel');$('labRun').click();
check(document.querySelector('#labResult .labGel svg'),'rendered gel ladder');
const replay=document.querySelector('[data-replay]');
replay.click();
check(!$('labError').hidden===false,'replay succeeded');
openDoc(sample);showTab('lab');
check(labState.products.length===1&&$('labSources').textContent.includes('Lab.dna'),'lineage retained across documents');
return 'Lab UI checks passed';
