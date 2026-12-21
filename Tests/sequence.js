// Run inside the browser suite with the same inert native bridge as Tests/ui.js.
function check(ok,message){if(!ok)throw Error('Sequence check failed: '+message)}
const original=doc;
const seg=(start,end,kind='standard',color='#3094ab')=>({start,end,kind,color,custom:true,label:''});
const feature=(name,direction,...segments)=>({name,direction,segments,kind:'region',fields:[]});
const file={...sample,id:'sequence-lines',name:'Locations',sequence:'N'.repeat(900),features:[
  feature('Across rows',1,seg(8,260)),
  feature('Across origin',3,seg(895,5)),
  feature('<b>Two parts</b>',2,seg(3,12),seg(13,16,'gap'),seg(17,31,'standard','#993366')),
  feature('Single letter',0,seg(33,33))
]};
openDoc(file);showTab('sequence');
const tracks=i=>[...document.querySelectorAll('.seqTrack[data-feature="'+i+'"]')];
const find=(i,start)=>tracks(i).find(b=>+b.dataset.start===start);
function point(base){
  const zero=base-1,begin=zero-zero%perLine;
  const line=document.querySelector('.letters[data-start="'+begin+'"]');
  const walker=document.createTreeWalker(line,NodeFilter.SHOW_TEXT);
  let n=zero-begin,node;
  while((node=walker.nextNode())){
    if(n<node.length)return [node,n];
    n-=node.length;
  }
  throw Error('Missing displayed position '+base);
}
const domRange=document.createRange();
function extent(from,to){
  const [node,index]=point(to);
  domRange.setStart(...point(from));domRange.setEnd(node,index+1);
}
for(const letters of [12,14,18]){
  applyOptions({...prefs,letters,group:letters===12?5:10});
  const b=find(2,17);
  extent(17,31);
  const text=domRange.getBoundingClientRect(),track=b.getBoundingClientRect();
  check(Math.abs(text.left-track.left)<1&&Math.abs(text.right-track.right)<1,'track aligns to grouped letters at '+letters+'px');
}
check(tracks(2).length===2&&!document.querySelector('.seqTrack b'),'gap skipped and labels escaped');
check(find(2,17).style.getPropertyValue('--c')==='#993366','custom segment color');
check(find(1,1).classList.contains('rightTip')&&!find(1,1).classList.contains('leftTip'),'first wrapped segment');
check(find(2,3).classList.contains('leftTip')&&!find(0,8).classList.contains('rightTip'),'direction and continuations');
check(find(0,8).getBoundingClientRect().top!==find(2,3).getBoundingClientRect().top,'overlap lanes');
check(+find(3,33).dataset.end===33,'single letter width');
const uiSelection=window.getSelection();
const last=perLine+12;
extent(9,last);
uiSelection.removeAllRanges();uiSelection.addRange(domRange);
check(selectedRange()?.start===9&&selectedRange()?.end===last,'inclusive range across rows');
check(!/[^N\s]/.test(uiSelection.toString()),'label-free selection');
uiSelection.setBaseAndExtent(domRange.endContainer,domRange.endOffset,domRange.startContainer,domRange.startOffset);
check(selectedRange()?.start===9&&selectedRange()?.end===last,'backwards selection');
$('addAnnotation').click();
check($('annotationStart').valueAsNumber===9&&$('annotationEnd').valueAsNumber===last,'send selection to editor');
$('cancelAnnotation').click();uiSelection.removeAllRanges();
check(!selectedRange(),'cleared selection');
SnapGene.layers.selStart=9;SnapGene.layers.selEnd=last;
SnapGene.updateSelectionBar();
document.querySelector('.menuTrigger[data-menu="features"]').click();
Array.from(document.querySelectorAll('[data-popup="features"] button')).find(b=>b.textContent.includes('Add Annotation')).click();
check($('annotationStart').valueAsNumber===9&&$('annotationEnd').valueAsNumber===last,'menu retains selection');
$('cancelAnnotation').click();SnapGene.clearRangeSelection();
check(!annotationRange()&&$('addAnnotation').getAttribute('aria-label')==='Add annotation','clear range for next annotation');
jumpTo(9);extent(17,17);
const target=domRange.getBoundingClientRect();
point(17)[0].parentElement.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,shiftKey:true,clientX:target.left+target.width/2}));
check(annotationRange()?.start===9&&annotationRange()?.end===17,'extend from focus across letter groups');
showTab('map');showTab('sequence');
check(annotationRange()?.start===9&&document.querySelector('.letters').style.background,'restore range on returning to sequence');
SnapGene.clearRangeSelection();
find(0,perLine+1).click();
check(selected===0&&document.querySelector('mark'),'track selects annotation');
jumpTo(900);
applyOptions({...prefs,letters:12,group:5});
check(document.querySelector('.spot'),'retain visible position after reflow');
check(find(1,895).classList.contains('leftTip')&&!find(1,895).classList.contains('rightTip'),'last wrapped segment');
$('findText').value='NN';nextMatch();resizeSequence();
check($('findText').value==='NN'&&document.querySelector('.match'),'preserved match');
closeDoc(file);

const max=8388608;
const large={...sample,id:'sequence-large',sequence:'N'.repeat(max),
  features:Array.from({length:515},(_,i)=>feature('Label '+i,0,seg(1,max)))};
openDoc(large);showTab('sequence');
jumpTo(max);
check(document.querySelector('.spot')&&document.querySelectorAll('.seqRow').length<40,'bounded end of large record');
check([...document.querySelectorAll('.letters')].some(el=>+el.dataset.start+el.textContent.length===max),'last base rendered');
const previousScroll=$('surface').scrollTop;
document.querySelector('.seqMore').click();
check(document.querySelectorAll('#trackPicker [data-feature]').length===50,'bounded dense chooser');
const search=document.querySelector('#trackPicker input');
search.value='Label 514';search.dispatchEvent(new Event('input'));
document.querySelector('#trackPicker [data-feature]').click();
check(selected===514&&tracks(514).some(b=>b.ariaPressed==='true'),'selected track promoted');
check($('annotationPage').value==='2','selection follows to sidebar page');
check($('surface').scrollTop===previousScroll,'chooser preserves location');
closeDoc(large);openDoc(original);
applyOptions(defaults);
return 'Sequence track checks passed';
