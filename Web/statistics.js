'use strict';

// Descriptive views of one existing record, always in file order.
const SequenceStats=(()=>{
  // Standard code (table 1). The four rows use the source's TCAG order.
  // https://www.ncbi.nlm.nih.gov/Taxonomy/Utils/wprintgc.cgi#SG1
  const code='FFLLSSSSYY**CC*W'+'LLLLPPPPHHQQRRRR'+'IIIMTTTTNNKKSSRR'+'VVVVAAAADDEEGGGG';
  const bases='TCAG',digits=new Int8Array(128).fill(-1);
  for(let i=0;i<4;i++)digits[bases.charCodeAt(i)]=i;
  digits[85]=0;
  function type(d){
    // A flat-file archive may contain different molecule types. Its kind is
    // file-wide; the currently selected member's explicit units take priority.
    if(d.units==='aa')return 'protein';
    if(['bp','nt'].includes(d.units))return 'nucleotide';
    if(['Protein','GenPept'].includes(d.kind))return 'protein';
    if(['DNA','RNA','FASTQ'].includes(d.kind))return 'nucleotide';
    if(d.recordAlphabet)return d.recordAlphabet;
    if(/\.faa$/i.test(d.name))return 'protein';
    if(/\.(?:fna|frn|ffn)$/i.test(d.name))return 'nucleotide';
    return 'letters';
  }
  function composition(letters,kind){
    const size=letters.length,tally=new Uint32Array(128);
    for(let i=0;i<size;i++)tally[letters.charCodeAt(i)]++;
    const rows=[];
    let gaps=0,other=0;
    for(let i=0;i<128;i++){
      if(!tally[i])continue;
      const letter=String.fromCharCode(i);
      if('-.'.includes(letter))gaps+=tally[i];
      else if(kind==='nucleotide'&&digits[i]<0)other+=tally[i];
      rows.push({letter,count:tally[i]});
    }
    const valid=size-gaps-other;
    const gc=kind==='nucleotide'&&valid?(tally[67]+tally[71])/valid:null;
    return {rows,size,gaps,other,gc};
  }

  function coverage(features,length,hidden){
    // Split origin-crossing intervals. Only count each covered position once.
    const ranges=[],types=new Map();
    let total=0,translations=0;
    for(const a of features){
      if(!hidden&&a.hidden)continue;
      total++;
      if(a.fields.some(([k,v])=>k.toLowerCase()==='translation'&&v))translations++;
      types.set(a.kind,(types.get(a.kind)||0)+1);
      for(const s of a.segments){
        if(s.kind==='gap')continue;
        if(s.start>s.end)ranges.push([s.start-1,length],[0,s.end]);
        else ranges.push([s.start-1,s.end]);
      }
    }
    let covered=0,last=0;
    ranges.sort(([a],[b])=>a-b);
    for(const [l,r] of ranges){
      covered+=Math.max(0,r-Math.max(l,last));
      last=Math.max(last,r);
    }
    return {covered,total,translations,types:[...types].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))};
  }

  function triplets(letters,offset){
    const bins=new Uint32Array(64);
    const remaining=Math.max(0,letters.length-offset);
    const length=Math.floor(remaining/3);
    let unknown=0,stops=0;
    const at=i=>{
      const j=offset+3*i;
      const a=digits[letters.charCodeAt(j)],b=digits[letters.charCodeAt(j+1)],c=digits[letters.charCodeAt(j+2)];
      return (a|b|c)<0?-1:a*16+b*4+c;
    };
    for(let i=0;i<length;i++){
      const index=at(i);
      if(index===-1){unknown++;continue}
      bins[index]++;
      if(code[index]==='*')stops++;
    }
    const alphabet=letters.includes('U')&&!letters.includes('T')?'UCAG':bases;
    const usage=Array.from(bins,(count,i)=>({
      triplet:alphabet[i>>4]+alphabet[i>>2&3]+alphabet[i&3],
      label:code[i],count
    }));
    return {length,offset,unknown,stops,tail:remaining%3,usage,
      symbol:i=>code[at(i)]??'X'};
  }
  return {type,composition,coverage,triplets};
})();
if(typeof module!=='undefined')module.exports=SequenceStats;
