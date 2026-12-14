function check(ok,msg){if(!ok)throw Error('Annotation paging failed: '+msg)}
const original=doc;
const features=Array.from({length:20000},(_,i)=>({
  name:'Label '+(i+1),kind:'region',direction:0,fields:[],
  segments:[{start:10*i+1,end:10*i+5,kind:'standard',color:'',label:''}]
}));
const file={...sample,id:'many',name:'Large record.dna',sequence:'N'.repeat(200000),features};
openDoc(file);
const count=selector=>document.querySelectorAll(selector).length;
check(visible.length===20000&&count('#list .item')===200,'bounded sidebar');
check(!$('annotationPages').hidden&&$('annotationPage').length===100,'all pages');
showTab('features');
$('nextAnnotations').click();
check(count('.features tbody tr')===200&&document.querySelector('.features tbody tr').dataset.feature==='200','table page');
$('annotationPage').value='99';
$('annotationPage').dispatchEvent(new Event('change'));
check($('nextAnnotations').disabled&&$('list').lastElementChild.dataset.feature==='19999','final record');
$('list').lastElementChild.click();
check(selected===19999&&document.querySelector('.features .activeRow').dataset.feature==='19999','late selection');
showTab('map');
check(document.querySelector('#drawing [data-feature="19999"]'),'selection promoted to map');
document.querySelector('#drawing [data-feature="0"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
check($('annotationPage').value==='0'&&$('previousAnnotations').disabled,'selection jumps to matching page');
check(exportText('tsv').trim().split('\n').length===20001,'all matching features exported');
showTab('features');
$('filter').value='Label 20000';
$('filter').dispatchEvent(new Event('input',{bubbles:true}));
check($('annotationPages').hidden&&visible.length===1&&$('list').firstElementChild.dataset.feature==='19999','all pages filtered');
check(count('.features tbody tr')===1&&exportText('tsv').trim().split('\n').length===2,'filtered export');
closeDoc(file);openDoc(original);
return 'Annotation paging checks passed';
