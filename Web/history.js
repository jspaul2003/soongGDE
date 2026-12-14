'use strict';
// Reader visits parents before their children. Use source indices so duplicate
// or missing saved IDs can never join unrelated branches.
const historyChoices=new WeakMap();
function historyPanel(nodes,match){
  if(!nodes.length)return;
  const tree=[],visible=[];
  for(const [i,node] of nodes.entries()){
    const p=node?.parent,key=String(node?.key??''),title=String(node?.title||'Untitled record');
    // Ignoring forward and self references also keeps every walk acyclic.
    const parent=Number.isInteger(p)&&p>=0&&p<i?p:null;
    const label=key?'#'+(key.length>24?key.slice(0,10)+'…'+key.slice(-10):key):'Row '+fmt(i+1);
    tree.push({parent,children:[],depth:parent===null?0:tree[parent].depth+1,
      broken:p!=null&&parent===null,label,title});
    if(parent!==null)tree[parent].children.push(i);
    if(match(title+' '+key)||(key&&match('#'+key))){
      tree[i].line=visible.length;
      visible.push(i);
    }
  }
  if(!visible.length)return;
  const saved=historyChoices.get(nodes);
  let selected=visible.includes(saved)?saved:visible.find(i=>!tree[i].children.length)??visible[0];
  const heading=recordHeading('Document history',visible.length,
    'Select a record to review its path. Playback follows saved labels and parent links only.');
  const rows=visible.map(i=>{
    const {parent,label,title,depth,broken,children}=tree[i];
    const relation=broken?'Missing parent':parent===null?'Root':'Parent '+tree[parent].label;
    const branches=children.length>1?'<small>'+fmt(children.length)+' children</small>':'';
    return `<button class="recordNode" data-history-pick="${i}" tabindex="-1" aria-pressed="false" style="--depth:${Math.min(depth,9)}"
      title="${esc(title+' · '+relation+' · Row '+fmt(i+1))}">
      <span class="branch" aria-hidden="true">${broken?'?':parent===null?'●':'└'}</span>
      <span class="badge">${esc(label)}</span><strong class="ellipsis">${esc(title)}</strong>${branches}</button>`;
  });
  // Preserve source order. Limit WebKit layout to the selected block and
  // the blocks around the current scroll position on long histories.
  const batch=64,lineHeight=45;
  let list='';
  for(let n=0;n<rows.length;n+=batch){
    const block=rows.slice(n,n+batch);
    list+=`<div style="height:${block.length*lineHeight}px"><div hidden>${block.join('')}</div></div>`;
  }
  const html=heading+`<div id="historyPanel">
    <div id="historyList" role="group" aria-label="History in file order" style="--row-height:${lineHeight}px">${list}</div>
    <section class="historyDetail" aria-label="Saved lineage">
      <div class="historyControls">
        <h3>Saved path</h3><small id="historyStep"></small><div class="grow"></div>
        <div class="historyButtons">
          <button id="historyBack" title="Previous step" aria-label="Previous step"><i>${icon('next')}</i></button>
          <button id="historyPlay" class="primary">Play path</button>
          <button id="historyForward" title="Next step" aria-label="Next step"><i>${icon('next')}</i></button>
        </div>
      </div>
      <div id="historyPath" role="group" aria-label="Path from first saved ancestor"></div>
      <div id="historyInfo"><h3 aria-live="polite"></h3><dl></dl></div>
    </section>
  </div>`;
  function mount(){
    const panel=$('historyPanel'),outline=$('historyList'),trail=$('historyPath');
    const back=$('historyBack'),play=$('historyPlay'),forward=$('historyForward'),info=$('historyInfo');
    const lines=outline.querySelectorAll('.recordNode');
    const row=i=>lines[tree[i].line];
    let path=[],step=0,timer=null,marker=null,firstBlock,selectedBlock;
    function showBlocks(){
      const here=Math.floor(outline.scrollTop/(batch*lineHeight));
      const chosen=Math.floor(tree[selected].line/batch);
      if(here===firstBlock&&chosen===selectedBlock)return;
      firstBlock=here;selectedBlock=chosen;
      for(let n=0;n<outline.children.length;n++){
        outline.children[n].firstElementChild.hidden=n!==chosen&&Math.abs(n-here)>1;
      }
    }
    if(outline.children.length>1)outline.addEventListener('scroll',showBlocks);
    function stop(){
      clearInterval(timer);timer=null;
      play.textContent='Play path';
    }
    function select(i,focus=false){
      stop();
      const line=row(i);
      if(focus)historyChoices.set(nodes,i);
      if(!line){
        // A child of the current step may be outside the search results.
        $('recordQuery').value=recordQuery='';
        renderRecords();
        $('historyList').querySelector('[aria-pressed="true"]').focus();
        return;
      }
      const previous=row(selected);
      previous.tabIndex=-1;previous.setAttribute('aria-pressed','false');
      selected=i;
      line.tabIndex=0;line.setAttribute('aria-pressed','true');
      const top=tree[i].line*lineHeight,bottom=top+lineHeight;
      if(top<outline.scrollTop)outline.scrollTop=top;
      if(bottom>outline.scrollTop+outline.clientHeight)outline.scrollTop=bottom-outline.clientHeight;
      showBlocks();
      if(focus)line.focus({preventScroll:true});
      path=[];
      for(let j=i;j!==null;j=tree[j].parent)path.push(j);
      path.reverse();
      trail.innerHTML=path.map((id,k)=>`<button data-history-step="${k}"
        title="${esc(tree[id].title)}" aria-label="Step ${k+1}, ${esc(tree[id].title)}">${esc(tree[id].label)}</button>`).join('');
      display(path.length-1);
    }
    function display(position){
      if(position<0||position>=path.length)return;
      step=position;
      back.disabled=step===0;forward.disabled=step===path.length-1;play.disabled=path.length<2;
      if(forward.disabled)stop();
      $('historyStep').textContent=fmt(step+1)+' of '+fmt(path.length);
      trail.querySelector('[aria-current]')?.removeAttribute('aria-current');
      const active=trail.children[step];
      active.setAttribute('aria-current','step');
      trail.scrollLeft=active.offsetLeft+(active.offsetWidth-trail.clientWidth)/2;
      const i=path[step],node=tree[i];
      marker?.removeAttribute('aria-current');
      marker=row(i);
      marker?.setAttribute('aria-current','step');
      const link=(id,action)=>`<button ${action}><span class="badge">${esc(tree[id].label)}</span>
        <span class="ellipsis">${esc(tree[id].title)}</span></button>`;
      const parent=node.parent!==null?link(node.parent,'data-history-step="'+(step-1)+'"'):
        node.broken?'Missing parent':'Root record';
      const children=node.children.length>8?
        '<select id="historyChildren" aria-label="Open a child record"><option value="">Choose a child…</option>'+
        node.children.map(k=>`<option value="${k}">${esc(tree[k].label+' '+tree[k].title)}</option>`).join('')+'</select>':
        node.children.map(k=>link(k,k===path[step+1]?'data-history-step="'+(step+1)+'"':'data-history-pick="'+k+'"')).join('');
      if(info.contains(document.activeElement))active.focus({preventScroll:true});
      info.querySelector('h3').textContent=node.title;
      info.querySelector('dl').innerHTML=`<dt>Parent</dt><dd>${parent}</dd>
        <dt>Children${node.children.length>1?' ('+fmt(node.children.length)+')':''}</dt><dd>${children||'None saved'}</dd>`;
      info.scrollTop=0;
    }
    function advance(){
      if(!panel.isConnected||document.hidden){stop();return}
      display(step+1);
    }
    panel.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button||button.disabled)return;
      if(button===play&&!timer){
        if(forward.disabled)display(0);
        play.textContent='Pause';timer=setInterval(advance,1500);
        return;
      }
      stop();
      if(button===back)display(step-1);
      if(button===forward)display(step+1);
      if(button.dataset.historyStep!=null)display(+button.dataset.historyStep);
      if(button.dataset.historyPick!=null)select(+button.dataset.historyPick,true);
    });
    info.addEventListener('change',event=>{
      if(event.target.id!=='historyChildren'||!event.target.value)return;
      const index=+event.target.value;
      stop();
      if(index===path[step+1])display(step+1);else select(index,true);
    });
    outline.addEventListener('keydown',event=>{
      const index=tree[selected].line;
      const to={ArrowDown:index+1,ArrowUp:index-1,Home:0,End:visible.length-1}[event.key];
      if(!Number.isInteger(to))return;
      event.preventDefault();
      if(visible[to]!=null)select(visible[to],true);
    });
    select(selected);
  }
  return {html,mount};
}
