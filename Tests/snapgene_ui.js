// Verify SnapGene-style multi-tab workspace, menus, side toolbars, double-stranded
// sequence view, restriction enzyme mapping, Enzymes/Primers views, and new-sequence dialog.
function check(ok,msg){if(!ok)throw Error('SnapGene UI check failed: '+msg)}
const original=doc;

// 1. Multi-file tab bar is always visible, even with a single document open.
check(!$('documents').hidden&&document.querySelectorAll('#documents .docTab').length>=1,'tab bar always visible');

// 2. Open built-in plasmid sample + create a new sequence tab so 3 tabs are open at once.
SnapGene.openDemoPlasmid();
const plasmid=doc;
check(plasmid.id==='demo-psg-gfp'&&document.querySelectorAll('#documents .docTab').length>=1,'plasmid opened');
openDoc(sample);
check(document.querySelectorAll('#documents .docTab').length===2,'two tabs open simultaneously');

$('newSeqBtn').click();
check($('newSeqDialog').open,'new sequence dialog opens');
$('newSeqName').value='CustomInsert.dna';
$('newSeqKind').value='DNA';
$('newSeqTopo').value='linear';
$('newSeqText').value='>IgnoredHeader\nATGGAATTCATGGTGAGCAAGGGCGAGGAGCTGTTCACCGGATCCCCCGGGAAGCTT';
$('createNewSeq').click();
check(!$('newSeqDialog').open&&doc.name==='CustomInsert.dna'&&!doc.circular,'created linear DNA tab');
const customDoc=doc;
check(document.querySelectorAll('#documents .docTab').length===3,'three tabs open at once');

// 3. Tab switching preserves per-tab view and supports keyboard Ctrl+Tab & overflow menu.
showTab('sequence');
activate(plasmid);
check(doc===plasmid&&tab==='map','tab switch restores plasmid map view');
document.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',ctrlKey:true,bubbles:true}));
check(doc===sample,'Ctrl+Tab moves to next tab');
document.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',ctrlKey:true,shiftKey:true,bubbles:true}));
check(doc===plasmid,'Ctrl+Shift+Tab moves to previous tab');

$('tabListBtn').click();
check(!$('tabListMenu').hidden&&document.querySelectorAll('#tabListMenu .tabPickBtn').length===3,'tab list dropdown lists all 3 tabs');
document.querySelector('#tabListMenu [data-pick-tab="2"]').click();
check(doc===customDoc&&tab==='sequence','tab list dropdown switches and restores view');
activate(plasmid);

// 4. Collapsible Project Files sidebar & Inspector toggle.
$('toggleFiles').click();
check(!$('projectSidebar').hidden&&document.querySelectorAll('#projectList .projItem').length===3,'project sidebar lists open files');
$('projectFilter').value='CustomInsert';
$('projectFilter').dispatchEvent(new Event('input',{bubbles:true}));
check(document.querySelectorAll('#projectList .projItem').length===1,'project sidebar filters open files');
$('projectFilter').value='';
$('projectFilter').dispatchEvent(new Event('input',{bubbles:true}));
$('projectClose').click();
check($('projectSidebar').hidden,'project sidebar closes');

$('toggleInspector').click();
check(document.querySelector('main').classList.contains('inspectorHidden'),'inspector hides');
$('toggleInspector').click();
check(!document.querySelector('main').classList.contains('inspectorHidden'),'inspector shows');

// 5. Desktop Menu Bar (Enzymes, Actions).
document.querySelector('.menuTrigger[data-menu="actions"]').click();
const actionsPopup=document.querySelector('.menuPopup[data-popup="actions"]');
check(!actionsPopup.hidden&&actionsPopup.textContent.includes('Gibson'),'Actions menu opens');
document.body.click();
check(actionsPopup.hidden,'outside click closes menu');

// 6. Circular & Linear map show restriction enzymes, primers, ORFs, and enzyme inspector.
showTab('map');
check(!$('sideToolbar').hidden,'side toolbar visible on Map');
const ecoOnMap=document.querySelector('#drawing [data-enzyme="EcoRI"]');
check(!!ecoOnMap,'unique cutter EcoRI rendered on circular map');
check(document.querySelectorAll('#drawing [data-primer-idx]').length>=2,'saved primers rendered on circular map');
ecoOnMap.dispatchEvent(new MouseEvent('click',{bubbles:true}));
check($('detail').textContent.includes('EcoRI')&&$('detail').textContent.includes('GAATTC'),'enzyme inspector card opens');
$('sideOrfs').click();
check(document.querySelectorAll('#drawing [data-orf-idx]').length>=1,'ORF toggle draws ORFs on map');
$('sideOrfs').click();
$('layout').click();
check(linear&&!!document.querySelector('#drawing [data-enzyme="EcoRI"]'),'linear map renders enzymes without error');
$('layout').click();

// 7. Double-stranded SnapGene Sequence view + Minimap + Live Selection Status Bar.
showTab('sequence');
jumpTo(560);
check(!!$('seqMinimap')&&!$('seqMinimapWrap').hidden,'sequence minimap visible');
check(document.querySelectorAll('.seqCompLine').length>0,'double-stranded complement rendered');
check(document.querySelectorAll('.seqEnzTag').length>0,'enzyme cut tags rendered in sequence view');
check(document.querySelectorAll('.seqTransLine').length>0,'translation track rendered');
check(document.querySelectorAll('.seqFeatBar').length>0,'inline feature bars rendered');
$('sideComp').click();
check(document.querySelectorAll('.seqCompLine').length===0,'dsDNA toggle hides bottom strand');
$('sideComp').click();
check(document.querySelectorAll('.seqCompLine').length>0,'dsDNA toggle restores bottom strand');
SnapGene.layers.selStart=550;SnapGene.layers.selEnd=595;
SnapGene.updateSelectionBar();
check(!$('selectionBar').hidden&&$('selectionBar').textContent.includes('550..595')&&$('selectionBar').textContent.includes('GC')&&$('selectionBar').textContent.includes('Tm'),'live selection bar computes range, GC%, and Tm');
SnapGene.clearRangeSelection();

// 8. Enzymes view & Primers view.
showTab('enzymes');
check(document.querySelectorAll('.enzymesView tbody tr').length>=10,'Enzymes view lists cutters');
$('enzFreq').value='unique';
$('enzFreq').dispatchEvent(new Event('change',{bubbles:true}));
check(document.querySelectorAll('.enzymesView .enzymeName.unique').length>=10,'Enzymes unique filter');
document.querySelector('.enzymesView [data-jump-pos]').click();
check(tab==='sequence','clicking cut position jumps to Sequence view');

showTab('primers');
check(document.querySelectorAll('.primersView tbody tr').length===3,'Primers view lists saved primers');
document.querySelector('.primersView [data-pri-pos]').click();
check(tab==='sequence','clicking primer binding jumps to Sequence view');

// Clean up created tabs and restore sample
closeDoc(customDoc);
closeDoc(plasmid);
openDoc(original);
showTab('map');
check(!uiErrors.length,'no UI errors: '+uiErrors.join('; '));
return 'SnapGene multi-tab, map, sequence, enzymes, primers and menu checks passed';
