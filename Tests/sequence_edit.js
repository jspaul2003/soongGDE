// Exercise SnapGene-style sequence writing, direct typing, paste/cut, deletion,
// coordinate shifting, reverse-complement, circular origin rotation, topology switch,
// undo/redo, and FASTA / GenBank exports.
function check(ok,msg){if(!ok)throw Error('Sequence edit check failed: '+msg)}
const original=doc;

const seq0='ATGAAATTTCCCGGGTTTAAA'; // 21 bp
const testDoc={
  ...sample,id:'seq-edit-test',name:'Editable.dna',kind:'DNA',units:'bp',circular:true,virtual:true,
  sequence:seq0,
  features:[
    {name:'Left',kind:'promoter',direction:1,hidden:false,segments:[{start:1,end:6,kind:'standard',label:'',color:''}],fields:[]},
    {name:'Middle',kind:'CDS',direction:1,hidden:false,segments:[{start:7,end:15,kind:'standard',label:'',color:''}],fields:[]},
    {name:'Right',kind:'terminator',direction:2,hidden:false,segments:[{start:16,end:21,kind:'standard',label:'',color:''}],fields:[]}
  ],
  primers:[
    {name:'P1',direction:1,sequence:'ATGAAATTT',link:'',segments:[{start:1,end:9,kind:'primer_bind',color:'#9333ea',label:''}],fields:[]}
  ],
  history:[],references:[],lanes:[],rows:[],sections:[],packets:[],warnings:[],metadata:[]
};

openDoc(testDoc);
showTab('sequence');
jumpTo(7); // cursor on base 7 (start of 'Middle' = TTTCCCGGG)

// 1. Direct typing inserts bases in INS mode and shifts downstream features cleanly.
document.dispatchEvent(new KeyboardEvent('keydown',{key:'G',bubbles:true}));
document.dispatchEvent(new KeyboardEvent('keydown',{key:'A',bubbles:true}));
document.dispatchEvent(new KeyboardEvent('keydown',{key:'A',bubbles:true}));
document.dispatchEvent(new KeyboardEvent('keydown',{key:'T',bubbles:true}));
document.dispatchEvent(new KeyboardEvent('keydown',{key:'T',bubbles:true}));
document.dispatchEvent(new KeyboardEvent('keydown',{key:'C',bubbles:true}));
check(doc.sequence==='ATGAAAGAATTCTTTCCCGGGTTTAAA','direct typing inserts GAATTC before position 7');
check(doc.features[0].segments[0].start===1&&doc.features[0].segments[0].end===6,'upstream feature unchanged');
check(doc.features[1].segments[0].start===13&&doc.features[1].segments[0].end===21,'feature starting at insert shifts right');
check(doc.features[2].segments[0].start===22&&doc.features[2].segments[0].end===27,'downstream feature shifts right');
check(SequenceEdits.isDirty(doc),'marks document sequence as modified');
// Enzyme cache must detect the newly typed EcoRI site immediately!
check(SnapGene.allEnzymeSites(doc).sites.some(s=>s.enzyme==='EcoRI'),'typed EcoRI site detected immediately');
check(document.querySelectorAll('.seqEnzTag').length>=1,'EcoRI tag rendered in Sequence view');

// 2. Backspace deletes base before cursor; Overwrite mode replaces single base in place.
document.dispatchEvent(new KeyboardEvent('keydown',{key:'Backspace',bubbles:true}));
check(doc.sequence==='ATGAAAGAATTCTTTCCCGGGTTTAAA'.slice(0,11)+'TTTCCCGGGTTTAAA','Backspace deletes base before cursor');
check(!SnapGene.allEnzymeSites(doc).sites.some(s=>s.enzyme==='EcoRI'),'enzyme cache updates when site broken');

// Ctrl+Z undoes Backspace and restores EcoRI
document.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}));
check(doc.sequence==='ATGAAAGAATTCTTTCCCGGGTTTAAA','Ctrl+Z restores deleted base');
check(SnapGene.allEnzymeSites(doc).sites.some(s=>s.enzyme==='EcoRI'),'EcoRI restored on undo');

// Overwrite mode (OVR) replaces base at focusPos without changing length
$('seqWriteMode').click();
check(SequenceEdits.overwrite&&$('seqWriteMode').textContent==='OVR','toggle overwrite mode');
jumpTo(1);
document.dispatchEvent(new KeyboardEvent('keydown',{key:'C',bubbles:true}));
check(doc.sequence.startsWith('CTGAAA')&&doc.sequence.length===27,'overwrite replaces base in place');
$('seqWriteMode').click();
check(!SequenceEdits.overwrite,'return to insert mode');

// 3. Selection replacement via typing + Delete key on selection + Arrow/Shift+Arrow
jumpTo(1);
document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',shiftKey:true,bubbles:true}));
document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',shiftKey:true,bubbles:true}));
check(annotationRange()?.start===1&&annotationRange()?.end===3,'Shift+Arrow extends selection');
document.dispatchEvent(new KeyboardEvent('keydown',{key:'A',bubbles:true}));
check(doc.sequence.startsWith('AAAA')&&doc.sequence.length===25,'typing over selection replaces selected bases');

// Undo back to original 21 bp
SequenceEdits.revertToOriginal();
check(doc.sequence===seq0&&doc.features[1].segments[0].start===7,'revert restores original sequence and coordinates');

// 4. Edit Sequence dialog: Insert / Replace, Full Sequence, Transform (RC, Set Origin, Topology, Case)
$('editSeqBtn').click();
check($('seqEditDialog').open,'edit sequence dialog opens');
$('seqSpliceAction').value='insertAfter';
$('seqSpliceAction').dispatchEvent(new Event('change'));
$('seqSpliceStart').value='6';
$('seqEditInput').value='>Header\nGGA TCC 123';
$('applySeqEdit').click();
check(!$('seqEditDialog').open&&doc.sequence==='ATGAAAGGATCCTTTCCCGGGTTTAAA','dialog inserts cleaned FASTA/spaced bases');
check(SnapGene.allEnzymeSites(doc).sites.some(s=>s.enzyme==='BamHI'),'BamHI site detected after dialog insert');

// Edit Full Sequence tab
SequenceEdits.openEditDialog('full');
$('seqFullText').value='ATGAAAGAATTCTTTCCCGGGTTTAAA';
$('applySeqEdit').click();
check(doc.sequence==='ATGAAAGAATTCTTTCCCGGGTTTAAA','full sequence editor applies edit');

// Transform: Reverse complement entire sequence flips features & directions
SequenceEdits.reverseComplement();
check(doc.sequence===Lab.rc('ATGAAAGAATTCTTTCCCGGGTTTAAA'),'reverse complement sequence');
check(doc.features[0].direction===2&&doc.features[2].direction===1,'reverse complement flips feature directions');
SequenceEdits.undo();
check(doc.sequence==='ATGAAAGAATTCTTTCCCGGGTTTAAA','undo reverse complement');

// Transform: Set circular origin rotates sequence and features
SequenceEdits.rotateOrigin(7);
check(doc.sequence==='GAATTCTTTCCCGGGTTTAAAATGAAA','rotate origin shifts sequence');
check(doc.features[0].segments[0].start===22&&doc.features[0].segments[0].end===27,'rotate origin remaps feature coordinates');

// Transform: Topology circular <-> linear
SequenceEdits.toggleTopology();
check(!doc.circular,'toggle topology to linear');
SequenceEdits.toggleTopology();
check(doc.circular,'toggle topology back to circular');

// Transform: Case conversion
SequenceEdits.changeCase(false,1,6);
check(doc.sequence.startsWith('gaattcTTT'),'lowercase selected range');
SequenceEdits.changeCase(true);
check(doc.sequence.startsWith('GAATTCTTT'),'uppercase entire sequence');

// 5. Adding an annotation AFTER editing sequence works seamlessly
$('addAnnotation').click();
$('annotationName').value='Post-edit site';
$('annotationStart').value='1';
$('annotationEnd').value='6';
$('saveAnnotation').click();
check(doc.features.some(f=>f.name==='Post-edit site'),'add annotation after sequence edit');

// 6. Export FASTA (.fa) & GenBank (.gb)
const fa=exportText('fa');
check(fa.startsWith('>Editable\n')&&fa.replace(/^>.*\n/,'').replace(/\s/g,'')===doc.sequence,'FASTA export contains edited sequence');
const gb=exportText('gb');
check(gb.startsWith('LOCUS ')&&gb.includes('circular')&&gb.includes('/label="Post-edit site"')&&gb.includes('ORIGIN')&&gb.trimEnd().endsWith('//'),'GenBank export contains edited sequence and annotations');

closeDoc(testDoc);
openDoc(original);
showTab('map');
check(!uiErrors.length,'no UI errors: '+uiErrors.join('; '));
return 'Sequence writing, direct typing, coordinate adjustment, transforms and FASTA/GenBank export checks passed';
