function check(ok,message){if(!ok)throw Error('Viewer audit: '+message)}
const empty={features:[],history:[],references:[],primers:[],lanes:[],rows:[],sections:[],packets:[],warnings:[],metadata:[]};
const original=doc;

// Local filenames and FASTA titles can contain controls forbidden by XML 1.0.
// The source strings stay intact while both map layouts remain exportable.
const title='Record\u0001 & <name> 🧬';
const file={...sample,...empty,id:'audit-map',name:title+'.fa',sequence:'ACGTACGT',
  members:[{title,sequence:'ACGTACGT',units:'bp',circular:true,metadata:[],warnings:[],
    features:[{name:'Feature\u000B & <name>',kind:'region',direction:1,fields:[],
      segments:[{start:2,end:5,kind:'standard',label:'',color:''}]}]}]};
openDoc(file);
for(const asLinear of [false,true]){
  linear=asLinear;
  const svg=exportText('svg');
  const parsed=new DOMParser().parseFromString(svg,'image/svg+xml');
  check(!parsed.querySelector('parsererror'),'SVG with control characters is valid XML');
  check(!/[\u0001\u000B]/.test(svg)&&parsed.documentElement.textContent.includes('& <name>'),'only XML-forbidden characters replaced');
  check((await rasterMap(svg)).startsWith('iVBORw0KGgo'),'map with controls can render as PNG');
}
check(file.name===title+'.fa'&&file.members[0].title===title,'source metadata preserved');

// Per-record alphabet overrides the first member's file-wide kind.
const mixed={...sample,...empty,id:'audit-mixed',name:'Mixed.gb',kind:'GenPept',sequence:'',
  members:[
    {title:'Protein',sequence:'MKF',units:'aa',circular:false,metadata:[],features:[],warnings:[]},
    {title:'DNA',sequence:'ATGAAATTT',units:'bp',circular:false,metadata:[],features:[],warnings:[]}
  ]};
openDoc(mixed);showTab('analyze');
check($('analysisKind').value==='protein','protein member alphabet');
adjustPage(mixed,1);
check($('analysisKind').value==='nucleotide','nucleotide member alphabet');
document.querySelector('[data-analysis="translation"]').click();
check([...document.querySelectorAll('#translationGrid b')].map(el=>el.textContent).join('')==='MKF','mixed-file nucleotide translation');
showTab('lab');receive('find');
check(tab==='records'&&document.activeElement===$('recordQuery'),'Find from Lab focuses a visible search field');

// The native Save shortcut is available on every tab, including virtual products.
const bridge=window.webkit.messageHandlers.native,post=bridge.postMessage,messages=[];
try{
  bridge.postMessage=message=>messages.push(message);
  const virtual={...sample,...empty,id:'audit-virtual',name:'Virtual',sequence:'ACGT',virtual:true};
  openDoc(virtual);receive('saveNote');
  check(!messages.some(message=>message.cmd==='note')&&!virtual.sending,'virtual Save does not send a nonexistent file ID');

  // A stale save acknowledgement must not clear a newer unsaved note.
  openDoc(mixed);showTab('file');
  $('note').value='first';$('note').dispatchEvent(new Event('input',{bubbles:true}));
  savePersonalNote();const first=messages.at(-1);
  $('note').value='second';$('note').dispatchEvent(new Event('input',{bubbles:true}));
  receive('saved',first);
  check(mixed.dirty&&mixed.note==='second','older save does not clear newer edit');
  savePersonalNote();const second=messages.at(-1);receive('saved',first);
  check(mixed.dirty,'older request cannot clear pending newer save');
  receive('saved',second);check(!mixed.dirty,'current acknowledgement clears saved edit');
  closeDoc(virtual);
}finally{bridge.postMessage=post}
closeDoc(mixed);closeDoc(file);openDoc(original);
return 'Viewer SVG exports, mixed-member alphabet and note lifecycle audit checks passed';
