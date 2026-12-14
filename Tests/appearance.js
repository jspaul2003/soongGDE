function check(ok,msg){if(!ok)throw Error('Appearance check failed: '+msg)}
const theme=()=>document.documentElement.dataset.theme;
const saved=exportText('svg');
function pick(mode){
  $('appearance').value=mode;
  $('appearance').dispatchEvent(new Event('change',{bubbles:true}));
}
check(theme()==='dark'&&prefs.appearance==='system','inherit dark');
$('themeButton').click();
check(theme()==='light'&&$('themeButton').ariaPressed==='false','toggle light');
$('themeButton').click();
check(theme()==='dark'&&$('themeButton').ariaPressed==='true','toggle dark');
check(window.sent.at(-1).settings.appearance==='dark','persist toolbar choice');
$('optionsButton').click();pick('light');
check(theme()==='light','preview light');
$('cancelPrefs').click();
await new Promise(resolve=>setTimeout(resolve,60));
check(theme()==='dark','cancel preview');
$('optionsButton').click();pick('light');$('savePrefs').click();
check(prefs.appearance==='light'&&theme()==='light','save override');
check(window.sent.at(-1).settings.appearance==='light','preference message');
check(getComputedStyle(document.body).backgroundColor==='rgb(255, 255, 255)','light paper');
check(saved===exportText('svg'),'appearance-independent map export');
receive('settings',{palette:'arc',showHidden:false,group:20,letters:18});
check(theme()==='dark'&&prefs.letters===18&&prefs.group===20&&!prefs.showHidden,'older preferences');
check(getComputedStyle(document.body).backgroundColor!==getComputedStyle(document.body).color,'dark surface');
showTab('records');$('recordQuery').value='Atlas';
$('recordQuery').dispatchEvent(new Event('input',{bubbles:true}));
$('optionsButton').click();$('resetPrefs').click();$('savePrefs').click();
check($('recordQuery').value==='Atlas','preserve data while changing display preferences');
check(prefs.letters===14&&prefs.appearance==='system','defaults');
const file={...sample,id:'saved-note',name:'notes.fa'};
openDoc(file);showTab('file');
function edit(text){
  $('note').value=text;
  $('note').dispatchEvent(new Event('input',{bubbles:true}));
}
edit('First');savePersonalNote();
const sent=window.sent.at(-1);
edit('Second');
check(window.sent.at(-1).cmd==='dirty','native guard after further edits');
savePersonalNote();
const later=window.sent.at(-1);
receive('saved',sent);
check(doc.dirty&&$('saved').textContent==='Unsaved changes','late acknowledgment');
receive('saved',later);
check(!doc.dirty&&$('saved').textContent==='Saved on this device','save acknowledgment');
return 'Appearance checks passed';
