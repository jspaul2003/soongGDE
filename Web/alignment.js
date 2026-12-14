'use strict';

// Text-only comparison. The caller chooses the reference. The original strings
// are never rewritten. Dots and hyphens both denote gaps in stored alignments.
const Alignment=(()=>{
  const maxRows=32, maxLength=250000, maxCells=20000000;
  const widthError='These records exceed the comparison limit. Select fewer or shorter records, or open a saved alignment.';
  const normalize=s=>s.toUpperCase().replaceAll('.','-');

  function pair(a,b,budget){
    // Trim common ends. A global unit-cost edit alignment is exact inside
    // a band of radius r whenever its final cost is <= r. Otherwise fail
    // explicitly instead of showing a constrained path as the optimum.
    let left=0,right=0;
    while(left<a.length&&left<b.length&&a[left]===b[left])left++;
    while(right+left<a.length&&right+left<b.length&&a[a.length-1-right]===b[b.length-1-right])right++;
    let n=a.length-left-right,m=b.length-left-right;
    if(!n||!m){
      return {letters:a.slice(0,left)+'-'.repeat(n)+a.slice(left+n),
        insertions:m?new Map([[left,b.slice(left,left+m)]]):new Map()};
    }
    const capacity=Math.floor(budget/n);
    const radius=capacity>=m+1?Math.max(n,m):Math.floor((capacity-1)/2);
    if(radius<Math.abs(n-m))throw Error(widthError);
    const stride=Math.min(m+1,2*radius+1);
    const steps=new Uint8Array(n*stride);
    let prev=new Uint32Array(m+1),curr=new Uint32Array(m+1);
    const inf=n+m+1;
    for(let j=0;j<=m;j++)prev[j]=j>radius?inf:j;
    for(let i=1;i<=n;i++){
      const start=Math.max(1,i-radius),end=Math.min(m,i+radius),offset=(i-1)*stride-start;
      curr[start-1]=start===1&&i<=radius?i:inf;
      for(let j=start;j<=end;j++){
        const sub=prev[j-1]+(a[left+i-1]===b[left+j-1]?0:1);
        const del=prev[j]+1,add=curr[j-1]+1;
        const best=Math.min(sub,del,add);
        curr[j]=best;
        steps[offset+j]=sub===best?0:del===best?1:2;
      }
      if(end<m)curr[end+1]=inf;
      const swap=prev;prev=curr;curr=swap;
    }
    if(prev[m]>radius)throw Error(widthError);
    // Keep insertions at their reference boundary, including before the first
    // and after the last letter. This also handles repeated source characters.
    const insertions=new Map(),aligned=new Array(n);
    const step=()=>steps[(n-1)*stride+m-Math.max(1,n-radius)];
    while(n||m){
      if(!n||m&&step()===2){
        const end=m;
        do {m--}while(m&&(!n||step()===2));
        insertions.set(left+n,b.slice(left+m,left+end));
      }else{
        const letter=!m||step()===1?'-':b[left+ --m];
        aligned[--n]=letter;
      }
    }
    return {letters:a.slice(0,left)+aligned.join('')+a.slice(a.length-right),insertions};
  }

  function align(rows){
    if(rows.length<2||rows.length>maxRows)throw Error('Select 2–'+maxRows+' records.');
    const raw=rows.map(r=>{
      if(r.letters.length>maxLength)throw Error('Use records of up to 250,000 letters each.');
      const s=normalize(r.letters).replaceAll('-','');
      if(!s)throw Error('A selected record contains only gaps.');
      return s;
    });
    const reference=raw[0],budget=Math.floor(maxCells/(raw.length-1));
    const widths=new Map(),parts=[{letters:reference,insertions:new Map()}];
    for(const text of raw.slice(1)){
      const part=pair(reference,text,budget);
      for(const [index,s] of part.insertions)widths.set(index,Math.max(s.length,widths.get(index)||0));
      parts.push(part);
    }
    const slots=[...widths.entries()].sort(([a],[b])=>a-b);
    const length=slots.reduce((n,[,w])=>n+w,reference.length);
    if(length*rows.length>8388608)throw Error(widthError);
    return parts.map(({letters,insertions},i)=>{
      const output=[];
      let last=0;
      for(const [index,width] of slots){
        output.push(letters.slice(last,index),(insertions.get(index)||'').padEnd(width,'-'));
        last=index;
      }
      output.push(letters.slice(last));
      return {...rows[i],letters:output.join('')};
    });
  }

  function profile(input){
    const width=input[0]?.letters.length;
    if(!width||input.length<2||input.some(r=>r.letters.length!==width)){
      throw Error('Choose at least two rows with the same column count.');
    }
    const rows=input.map(r=>({...r,letters:normalize(r.letters)}));
    const differences=new Uint8Array(width),consensus=new Uint8Array(width);
    const positions=new Uint32Array(Math.ceil(width/1024));
    const counts=rows.map(()=>({matches:0,substitutions:0,insertions:0,deletions:0}));
    const histogram=new Uint16Array(128),ref=rows[0].letters, gap=45;
    let changed=0,called=0,refLength=0;
    for(let j=0;j<width;j++){
      if(j%1024===0)positions[j/1024]=refLength;
      const code=ref.charCodeAt(j);
      if(code!==gap)refLength++;
      consensus[j]=126; // A tilde is outside the reader alphabet and means no strict majority.
      for(let i=0;i<rows.length;i++){
        const c=rows[i].letters.charCodeAt(j),stat=counts[i];
        if(++histogram[c]>rows.length/2)consensus[j]=c;
        if(c===code){
          if(c!==gap)stat.matches++;
        }else{
          differences[j]=1;
          if(code===gap)stat.insertions++;
          else if(c===gap)stat.deletions++;
          else stat.substitutions++;
        }
      }
      for(let i=0;i<rows.length;i++)histogram[rows[i].letters.charCodeAt(j)]=0;
      changed+=differences[j];
      if(consensus[j]!==126)called++;
    }
    const refPosition=index=>{
      const block=Math.floor(index/1024);
      let pos=positions[block];
      for(let j=block*1024;j<=index;j++)if(ref[j]!=='-')pos++;
      return pos;
    };
    return {rows,width,counts,differences,changed,called,refPosition,
      consensus:(from,to)=>new TextDecoder().decode(consensus.subarray(from,to)).replaceAll('~','·')};
  }
  return {align,profile,maxRows};
})();
if(typeof module!=='undefined')module.exports=Alignment;
