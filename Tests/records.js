// Exercise the viewer's save messages without writing files.
function check(ok,message){if(!ok)throw Error('Records: '+message)}
function input(id,value){
  $(id).value=value;
  $(id).dispatchEvent(new Event('input',{bubbles:true}));
}
function save(id,ext){
  const count=window.sent.length;
  $(id).click();
  const message=window.sent[count];
  check(message?.cmd==='save'&&message.ext===ext,'expected '+ext+' save');
  return message.content;
}
const literal='  n-n <label> & '+ 'N'.repeat(1001);
const member=(title,detail)=>({title,metadata:[['Description',detail]],features:[],sequence:'NN',
  units:'letters',warnings:[],circular:false});
const entry=(name,text)=>({name,sequence:'NN',archivedText:text,link:'',fields:[['Caption',name]],segments:[]});
const fixture={...sample,id:'records-check',name:'Folder',note:'\nNote & <draft>',
  members:[member('Hidden','Page one'),member('Visible','Page two')],
  primers:[entry('Hidden', 'Private text'),entry('Visible',literal)],
  history:[{key:'0',title:'Hidden'},{key:'1',title:'Visible A',parent:0},{key:'2',title:'Visible B',parent:1}],
  references:[{title:'Hidden'},{title:'Visible'}],
  lanes:[{label:'Hidden'},{label:'Visible'}],
  rows:[{title:'Hidden',letters:'NN'},{title:'Visible',letters:'NN'}],
  sections:[['Hidden',0,1],['Visible',1,1]]};
openDoc(fixture);
showTab('file');
check($('note').value===fixture.note,'leading blank line');
input('note',$('note').value+' edited');
$('saveNote').click();
const note=window.sent.at(-1);
check(note.cmd==='note'&&note.text==='\nNote & <draft> edited','note round trip');
receive('saved',note);
showTab('library');
input('libraryQuery',' PAGE TWO ');
check(filteredDocs().includes(fixture),'other member metadata');
adjustPage(fixture,1);
input('libraryQuery','page one');
check(filteredDocs().includes(fixture),'first member metadata after navigation');
showTab('records');
input('recordQuery','  ViSiBle   ');
check(document.querySelectorAll('.memberLine').length===1,'padded member title');
check(document.querySelectorAll('.recordNode').length===2,'matching history');
check($('surface').textContent.includes(literal),'literal saved value');
const raw=save('recordExport','json'),index=JSON.parse(raw);
check(!raw.includes('Hidden')&&!raw.includes('Private text'),'excluded rows leaked');
for(const key of ['members','primers','references','lanes','alignmentRows','sections']){
  check(index[key].length===1,'filtered '+key);
}
check(index.primers[0].sequence===literal&&index.primers[0].fields[0][1]==='Visible','original text and fields');
check(index.history.length===2&&!('parent' in index.history[0])&&index.history[1].parent===0,'remap parents');
check(fixture.history[1].parent===0&&fixture.history[2].parent===1,'unchanged source links');
const ris=save('exportCitations','ris');
check(ris.includes('Visible')&&!ris.includes('Hidden'),'citation export scope');
input('recordQuery','no-such-entry');
check($('recordExport').disabled&&$('exportCitations').disabled,'empty selection');
input('recordQuery','   ');
const full=JSON.parse(save('recordExport','json'));
check(full.primers.length===2&&full.members.length===2&&full.history[2].parent===1,'full index');
return 'Filtered exports, saved text, search and personal note checks passed';
