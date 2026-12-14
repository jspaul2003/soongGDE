'use strict';

// A local, deterministic molecular-biology workbench. Operations never change
// a source file; they create session-only virtual documents and a lineage.
const Lab=(()=>{
  const nucleotides='ACGTURYSWKMBDHVN';
  const fmt=value=>Number(value).toLocaleString('en-US');
  const comp={A:'T',T:'A',U:'A',G:'C',C:'G',R:'Y',Y:'R',S:'S',W:'W',K:'M',M:'K',B:'V',V:'B',D:'H',H:'D',N:'N'};
  const iupac={A:'A',C:'C',G:'G',T:'T',U:'T',R:'AG',Y:'CT',S:'GC',W:'AT',K:'GT',M:'AC',
    B:'CGT',D:'AGT',H:'ACT',V:'ACG',N:'ACGT'};
  // Cut offsets count positions after the indicated top-strand base, starting
  // at zero for the first recognition-site letter. Out-of-site cuts are used
  // for Type IIS enzymes and are resolved from neighboring sequence letters.
  const enzymes={
    EcoRI:{site:'GAATTC',top:1,bottom:5,methyl:['dcm']},
    BamHI:{site:'GGATCC',top:1,bottom:5,methyl:['dam']},
    HindIII:{site:'AAGCTT',top:1,bottom:5},
    NotI:{site:'GCGGCCGC',top:2,bottom:7},
    XhoI:{site:'CTCGAG',top:1,bottom:5},
    SalI:{site:'GTCGAC',top:1,bottom:5},
    XbaI:{site:'TCTAGA',top:1,bottom:5,methyl:['dam']},
    SpeI:{site:'ACTAGT',top:1,bottom:5},
    NheI:{site:'GCTAGC',top:1,bottom:5},
    NcoI:{site:'CCATGG',top:1,bottom:5},
    NdeI:{site:'CATATG',top:2,bottom:5},
    PstI:{site:'CTGCAG',top:5,bottom:1},
    SbfI:{site:'CCTGCAGG',top:6,bottom:2},
    KpnI:{site:'GGTACC',top:5,bottom:1},
    SphI:{site:'GCATGC',top:5,bottom:1},
    AatII:{site:'GACGTC',top:5,bottom:1},
    SacI:{site:'GAGCTC',top:5,bottom:1},
    EcoRV:{site:'GATATC',top:3,bottom:3,methyl:['dam']},
    SmaI:{site:'CCCGGG',top:3,bottom:3},
    BsaI:{site:'GGTCTC',top:7,bottom:11},
    BsmBI:{site:'CGTCTC',top:7,bottom:11},
    Esp3I:{site:'CGTCTC',top:7,bottom:11},
    BbsI:{site:'GAAGAC',top:8,bottom:12}
  };
  const enzymeNames=Object.keys(enzymes);
  const code='FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG';
  const codonIndex=c=>{
    const map={T:0,U:0,C:1,A:2,G:3};
    const a=map[c[0]],b=map[c[1]],g=map[c[2]];
    return a==null||b==null||g==null?-1:a*16+b*4+g;
  };
  const translate=c=>code[codonIndex(c)]??'X';
  const aminoName={A:'Ala',R:'Arg',N:'Asn',D:'Asp',C:'Cys',Q:'Gln',E:'Glu',G:'Gly',H:'His',
    I:'Ile',L:'Leu',K:'Lys',M:'Met',F:'Phe',P:'Pro',S:'Ser',T:'Thr',W:'Trp',Y:'Tyr',V:'Val','*':'Stop'};
  const preferred={A:'GCC',R:'CGT',N:'AAC',D:'GAC',C:'TGC',Q:'CAG',E:'GAG',G:'GGC',H:'CAC',
    I:'ATC',L:'CTG',K:'AAG',M:'ATG',F:'TTC',P:'CCG',S:'AGC',T:'ACC',W:'TGG',Y:'TAC',V:'GTG','*':'TAA'};
  const codons=[];const synonyms={};
  for(const a of 'TCAG')for(const b of 'TCAG')for(const c of 'TCAG'){
    const triplet=a+b+c,aa=translate(triplet);codons.push(triplet);
    (synonyms[aa]??=[]).push(triplet);
  }
  const hosts={
    'E. coli':{A:'GCT',R:'CGT',N:'AAC',D:'GAT',C:'TGC',Q:'CAG',E:'GAA',G:'GGT',H:'CAT',
      I:'ATT',L:'CTG',K:'AAA',M:'ATG',F:'TTT',P:'CCG',S:'TCT',T:'ACT',W:'TGG',Y:'TAT',V:'GTT','*':'TAA'},
    Human:{A:'GCC',R:'AGG',N:'AAC',D:'GAC',C:'TGC',Q:'CAG',E:'GAG',G:'GGC',H:'CAC',
      I:'ATC',L:'CTG',K:'AAG',M:'ATG',F:'TTC',P:'CCC',S:'AGC',T:'ACC',W:'TGG',Y:'TAC',V:'GTG','*':'TGA'},
    Yeast:{A:'GCT',R:'AGA',N:'AAC',D:'GAT',C:'TGT',Q:'CAA',E:'GAA',G:'GGT',H:'CAT',
      I:'ATT',L:'TTG',K:'AAG',M:'ATG',F:'TTT',P:'CCT',S:'TCT',T:'ACT',W:'TGG',Y:'TAT',V:'GTT','*':'TAA'},
    Bacillus:{A:'GCT',R:'CGT',N:'AAT',D:'GAT',C:'TGT',Q:'CAA',E:'GAA',G:'GGT',H:'CAT',
      I:'ATT',L:'CTT',K:'AAA',M:'ATG',F:'TTT',P:'CCG',S:'TCT',T:'ACT',W:'TGG',Y:'TAT',V:'GTT','*':'TAA'},
    Arabidopsis:{A:'GCC',R:'AGG',N:'AAT',D:'GAC',C:'TGC',Q:'CAG',E:'GAG',G:'GGC',H:'CAC',
      I:'ATC',L:'CTG',K:'AAG',M:'ATG',F:'TTC',P:'CCG',S:'AGC',T:'ACC',W:'TGG',Y:'TAC',V:'GTG','*':'TGA'}
  };
  const gatewaySites={
    attB:'GTGGCACAACTTTGT',attP:'CCAAACTTTGTACAAAA',split:10,
    attL:'GTGGCACAACTACAAAA',attR:'CCAAACTTTGTTTTGT'
  };

  function normalize(text){
    return String(text||'').toUpperCase().replaceAll('U','T').replace(/[^A-Z]/g,'');
  }
  function rc(text){
    return [...String(text||'').toUpperCase()].reverse().map(c=>comp[c]??'N').join('');
  }
  function pair(a,b){return a.toUpperCase()===b.toUpperCase()}
  function matchesTemplate(template,oligo,maxMismatch=0){
    template=template.toUpperCase();oligo=oligo.toUpperCase();
    if(oligo.length>template.length)return [];
    const hits=[];
    for(let i=0;i<=template.length-oligo.length;i++){
      let mismatch=0;
      for(let j=0;j<oligo.length;j++){
        const a=template[i+j],b=oligo[j];
        if(!matchesLetter(a,b)&&++mismatch>maxMismatch)break;
      }
      if(mismatch<=maxMismatch)hits.push({position:i,mismatch});
    }
    return hits.sort((a,b)=>a.mismatch-b.mismatch||a.position-b.position);
  }
  function matchesLetter(template,oligo){
    return iupac[oligo]?.includes(template)||iupac[template]?.includes(oligo);
  }
  function wrap(n,pos){
    return ((pos%n)+n)%n;
  }
  function sliceWrap(seq,start,end){
    const n=seq.length;if(start===end)return seq.slice(0,n);
    return start<end?seq.slice(start,end):seq.slice(start)+seq.slice(0,end);
  }
  function scanSites(sequence,name,circular){
    const enzyme=enzymes[name];if(!enzyme)throw Error('Unknown enzyme.');
    const seq=normalize(sequence),L=enzyme.site.length,n=seq.length,hay=circular?seq+seq.slice(0,L):seq;
    const sites=[],seen=new Set();
    for(const strand of [1,-1]){
      const probe=strand===1?enzyme.site:rc(enzyme.site);
      for(let i=0;i<=hay.length-L;i++){
        let ok=true;
        for(let j=0;j<L&&ok;j++)ok=matchesLetter(hay[i+j],probe[j]);
        if(!ok)continue;
        const t=enzyme.top,b=enzyme.bottom;
        let cuts;
        if(strand===1)cuts=[i+t,i+b];
        else cuts=[i+L-t,i+L-b];
        if(circular)cuts=cuts.map(x=>wrap(n,x));
        else if(cuts.some(x=>x<0||x>n))continue;
        const start=wrap(n,i),sameSite=rc(enzyme.site)===enzyme.site,key=start+':'+(sameSite?'same':strand);
        if(!seen.has(key)){seen.add(key);sites.push({enzyme:name,start,strand,cuts,overhang:overhangFor(seq,cuts,t<b)})}
      }
    }
    return sites;
  }
  function overhangFor(seq,cuts,fivePrime){
    const [a,b]=cuts.slice().sort((x,y)=>x-y);
    return {type:fivePrime?"5'":"3'",letters:sliceWrap(seq,a,b)};
  }
  function canonicalOverhang(name){
    const e=enzymes[name],width=Math.abs(e.top-e.bottom);
    if(e.top>6||e.bottom>6)return {type:'variable',letters:'N'.repeat(width)};
    const start=Math.min(e.top,e.bottom),letters=e.site.slice(start,start+width);
    return {type:e.top<e.bottom?"5'":"3'",letters};
  }
  function methylBlocks(seq,site,name){
    const systems={dam:['GATC'],dcm:['CCAGG','CCTGG'],CpG:['CG']};
    const footprint=sliceWrap(seq,site.start,site.start+enzymes[name].site.length);
    return (enzymes[name].methyl||[]).some(system=>systems[system]?.some(motif=>matchesTemplate(footprint,motif).length));
  }
  function cutPositions(sequence,names,circular,methylation=false){
    const seq=normalize(sequence),points=new Set();
    for(const name of names)for(const site of scanSites(seq,name,circular)){
      if(methylation&&methylBlocks(seq,site,name))continue;
      points.add(wrap(seq.length,site.cuts[0]));
    }
    const cuts=[...points].sort((a,b)=>a-b);
    return {seq,cuts};
  }
  function fragmentReport(seq,circular,start,end,enzymesUsed=[]){
    const letters=sliceWrap(seq,start,end),size=letters.length;
    return {letters,size,start,end,enzymes:enzymesUsed,sequence:letters};
  }
  function digest(sequence,circular,names,methylation=false){
    const cleanNames=names.filter(n=>enzymes[n]);
    if(!cleanNames.length)throw Error('Select one or more supported enzymes.');
    const {seq,cuts}=cutPositions(sequence,cleanNames,circular,methylation);
    let fragments=[];
    if(circular){
      if(cuts.length<2)fragments=[fragmentReport(seq,true,0,seq.length,cleanNames)];
      else for(let i=0;i<cuts.length;i++)fragments.push(fragmentReport(seq,true,cuts[i],cuts[(i+1)%cuts.length],cleanNames));
    }else{
      const points=[0,...cuts.filter(x=>x>0&&x<seq.length).sort((a,b)=>a-b),seq.length];
      for(let i=0;i<points.length-1;i++)fragments.push(fragmentReport(seq,false,points[i],points[i+1],cleanNames));
    }
    fragments=fragments.filter(f=>f.size>0).sort((a,b)=>b.size-a.size);
    return {fragments,sites:cleanNames.flatMap(name=>scanSites(seq,name,circular)),length:seq.length};
  }
  function sites(sequence,circular=false,methylation=true){
    const seq=normalize(sequence),rows=[];
    for(const name of enzymeNames)for(const site of scanSites(seq,name,circular)){
      const blocked=methylation&&methylBlocks(seq,site,name);
      rows.push({enzyme:name,...site,blocked});
    }
    return rows.sort((a,b)=>a.start-b.start||a.enzyme.localeCompare(b.enzyme));
  }
  function methylationSites(sequence){
    const seq=normalize(sequence),rows=[];
    for(const [name,motif,note] of [['dam','GATC','Methylation may block enzymes sensitive to Dam'],
      ['dcm','CCAGG','Methylation may block enzymes sensitive to Dcm'],['dcm','CCTGG','Methylation may block enzymes sensitive to Dcm'],
      ['CpG','CG','Common CpG methylation target']])
      for(const hit of matchesTemplate(seq,motif))rows.push({system:name,position:hit.position+1,motif,note});
    return rows;
  }
  function overhangPairs(){
    const rows=enzymeNames.map(name=>({enzyme:name,...canonicalOverhang(name)})),pairs=[];
    for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
      const a=rows[i],b=rows[j];
      if(a.type===b.type&&a.type!=='variable'&&pair(a.letters,b.letters))pairs.push([a.enzyme,b.enzyme,a.type,a.letters]);
    }
    return {rows,pairs};
  }

  function overhangList(text,count){
    const rows=String(text||'').split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean).map(token=>{
      const parts=token.split(/[:>-]/);
      if(parts.length!==2)throw Error('Use overhangs as 5′:3′ four-letter codes, for example AATT:GGCC.');
      return parts.map(x=>normalize(x));
    });
    if(count&&rows.length!==count)throw Error('Enter one 5′:3′ overhang pair for each selected fragment.');
    if(rows.some(([left,right])=>left.length!==4||right.length!==4||!/^[ACGT]{4}$/.test(left)||!/^[ACGT]{4}$/.test(right)))
      throw Error('Overhangs must be four A/C/G/T letters.');
    return rows;
  }
  function checkAdjacentOverhangs(pairs,circular){
    for(let i=0;i<pairs.length-1;i++)if(pairs[i][1]!==pairs[i+1][0])
      throw Error('Fragment '+(i+1)+' 3′ overhang does not match fragment '+(i+2)+' 5′ overhang.');
    if(circular&&pairs.length&&pairs.at(-1)[1]!==pairs[0][0])
      throw Error('The last 3′ overhang does not close to the first 5′ overhang.');
    return pairs;
  }
  function silentInFrame(original,candidate,changedStart,changedEnd,frame=0){
    for(let start=frame;start<original.length;start+=3){
      const end=Math.min(original.length,start+3);
      if(end<changedStart+1||start>changedEnd)continue;
      const a=translate(original.slice(start,end)),b=translate(candidate.slice(start,end));
      if(a!==b)return false;
    }
    return true;
  }
  function substitutions(text,from,to,limit=1){
    const seq=normalize(text),out=[];
    const indices=Array.from({length:Math.max(0,to-from)},(_,i)=>from+i);
    const choose=(start,chosen)=>{
      if(chosen.length){
        const bases=[];
        const build=(offset,cells)=>{
          if(cells.length===chosen.length){
            const candidate=[...seq];
            chosen.forEach((index,k)=>candidate[index]=cells[k]);
            out.push(candidate.join(''));
            return;
          }
          for(const base of 'ACGT'){
            if(base!==seq[chosen[cells.length]])build(offset,cells.concat(base));
          }
        };
        build(0,[]);
      }
      for(let i=start;i<indices.length;i++){
        if(chosen.length<limit)choose(i+1,chosen.concat(indices[i]));
      }
    };
    choose(0,[]);
    return out.filter(candidate=>candidate.length===seq.length&&candidate!==seq);
  }
  function siteMatches(sequence,name,position){
    return scanSites(sequence,name,false).some(site=>site.start===position);
  }
  function modifySiteSequence(seq,enzymeName,mode='remove',maxEdits=1,frame=-1){
    const sequence=normalize(seq);
    if(!enzymes[enzymeName])throw Error('Unknown enzyme.');
    const L=enzymes[enzymeName].site.length;
    if(mode==='remove'){
      const hits=scanSites(sequence,enzymeName,false);
      if(!hits.length)return {sequence,changed:false};
      const site=hits[0],start=site.start,end=start+L;
      const options=substitutions(sequence,start,end,maxEdits)
        .filter(candidate=>!siteMatches(candidate,enzymeName,start));
      if(!options.length)return {sequence,changed:false};
      const chosen=(frame>=0?options.find(x=>silentInFrame(sequence,x,start,end-1,frame)):null)??options[0];
      return {sequence:chosen,changed:true,start,end,original:sequence.slice(start,end),
        modified:chosen.slice(start,end),silent:frame>=0&&silentInFrame(sequence,chosen,start,end-1,frame)};
    }
    const target=normalize(enzymes[enzymeName].site);
    if(target.length!==L)throw Error('The target restriction site has the wrong length.');
    let best=null;
    for(let start=0;start+L<=sequence.length;start++){
      const edits=[...target].filter((x,i)=>x!==sequence[start+i]).length;
      if(edits===0||edits>maxEdits)continue;
      const modified=target,candidate=sequence.slice(0,start)+modified+sequence.slice(start+L);
      if(!best||edits<best.edits)best={sequence:candidate,start,end:start+L,edits,
        original:sequence.slice(start,start+L),modified};
    }
    if(!best)return {sequence,changed:false};
    return {...best,changed:true};
  }

  function gateway(records,selected,params){
    const insert=pickSource(records,selected[0],params.reaction==='LR'?'entry clone':'attB fragment');
    const vector=pickSource(records,selected[1],params.reaction==='LR'?'destination vector':'attP donor vector');
    const reaction=params.reaction==='LR'?'LR':'BP';
    const leftPattern=reaction==='BP'?gatewaySites.attB:gatewaySites.attL;
    const rightPattern=reaction==='BP'?gatewaySites.attP:gatewaySites.attR;
    const leftSites=findAttSites(insert.sequence,leftPattern),rightSites=findAttSites(vector.sequence,rightPattern);
    if(leftSites.length<2)throw Error('The first record needs two '+(reaction==='BP'?'attB':'attL')+' sites.');
    if(rightSites.length<2)throw Error('The second record needs two '+(reaction==='BP'?'attP':'attR')+' sites.');
    const left=leftSites[0],right=leftSites.at(-1),donorLeft=rightSites[0],donorRight=rightSites.at(-1);
    const insertCore=insert.sequence.slice(left.end,right.start);
    const vectorLeft=vector.sequence.slice(0,donorLeft.start);
    const vectorRight=vector.sequence.slice(donorRight.end);
    const junctions=reaction==='BP'?[gatewaySites.attL,gatewaySites.attR]:[gatewaySites.attB,gatewaySites.attP];
    const product=vectorLeft+junctions[0]+insertCore+junctions[1]+vectorRight;
    const at=vectorLeft.length+junctions[0].length;
    return {name:'Gateway '+reaction+' product',sequence:product,circular:vector.circular,
      operation:'Gateway '+reaction+' cloning',parents:[insert.name,vector.name],
      features:[feature('Gateway insert','insert',at+1,at+insertCore.length,1)],
      notes:[reaction+' recombination simulated with simplified att-site halves.',
        'Input sites: '+fmt(left.end-left.start)+' and '+fmt(donorRight.end-donorLeft.start)+' bp.',
        'Verify full-length att-site architecture and reading frame before synthesis.']};
  }
  function findAttSites(sequence,pattern){
    return matchesTemplate(normalize(sequence),pattern)
      .map(hit=>({start:hit.position,end:hit.position+pattern.length}));
  }

  function sourceRecord(record,index=0){
    return {key:record.key,label:record.label,sequence:normalize(record.letters),
      circular:!!record.circular,name:record.title||record.label||('Source '+(index+1)),
      features:record.features||[],primers:record.primers||[]};
  }
  function pickSource(records,key,label='source'){
    const record=records.find(r=>r.key===key);
    if(!record)throw Error('Select a '+label+'.');
    if(!record.letters)throw Error('The selected '+label+' has no sequence.');
    return sourceRecord(record,records.indexOf(record));
  }

  function restrictClone(records,selected,params){
    const vector=pickSource(records,selected[0],'vector'),insert=pickSource(records,selected[1],'insert');
    const left=params.leftEnzyme,right=params.rightEnzyme;
    if(!enzymes[left]||!enzymes[right])throw Error('Choose supported cloning enzymes.');
    const seq=normalize(vector.sequence);
    const primaryCuts=name=>scanSites(seq,name,vector.circular).map(site=>site.cuts[0]);
    const leftCuts=primaryCuts(left),rightCuts=left===right?leftCuts:primaryCuts(right);
    if(left===right&&leftCuts.length<2)throw Error('Using the same enzyme requires two recognition sites.');
    if(left!==right&&(!leftCuts.length||!rightCuts.length))throw Error('Both enzymes must cut the vector once.');
    let start=left===right?Math.min(leftCuts[0],leftCuts[1]):leftCuts[0];
    let end=left===right?Math.max(leftCuts[0],leftCuts[1]):rightCuts[0];
    if(!vector.circular&&start>end)[start,end]=[end,start];
    const insertSeq=normalize(insert.sequence);
    const insertLeft=scanSites(insertSeq,left,insert.circular).map(site=>site.cuts[0]);
    const insertRight=left===right?insertLeft:scanSites(insertSeq,right,insert.circular).map(site=>site.cuts[0]);
    const core=(insertLeft.length&&(left!==right||insertLeft.length>1))
      ?sliceWrap(insertSeq,Math.min(insertLeft[0],left===right?insertLeft[1]:insertRight[0]),
        Math.max(insertLeft[0],left===right?insertLeft[1]:insertRight[0])):insertSeq;
    const carried=reverseInput(params.reverse)?rc(core):core;
    const backbone=vector.circular?sliceWrap(seq,end,start):seq.slice(0,start)+seq.slice(end);
    const product=backbone+carried,at=backbone.length;
    return {name:vector.name+' + '+shortWord(insert.name),sequence:product,circular:vector.circular,
      operation:'Restriction cloning',parents:[vector.name,insert.name],
      features:[feature('Inserted sequence','insert',at+1,at+carried.length,1),
        ...(reverseInput(params.reverse)?[feature('Reverse-oriented insert',at+1,at+carried.length,1)]:[])],
      notes:['Cut with '+left+' and '+right+'.','Vector backbone '+fmt(backbone.length)+' bp; insert '+fmt(carried.length)+' bp.',
        'Verify sticky-end orientation in a wet-lab plan before ordering primers.']};
  }
  function reverseInput(value){return ['true',1,'1','yes','on'].includes(value)}
  function shortWord(text,n=48){return String(text).slice(0,n)}

  function overlap(records,selected,params,circular=reverseInput(params.circularize),min=+params.minOverlap||20){
    if(selected.length<2)throw Error('Select at least two fragments.');
    const items=selected.map((key,i)=>pickSource(records,key,'fragment '+(i+1)));
    if(items.some(r=>r.sequence.length>200000))throw Error('Use fragments of up to 200,000 letters each.');
    const seqs=items.map(r=>r.sequence);
    if(circular&&seqs.length===1)throw Error('Circular overlap assembly needs at least two fragments.');
    let joined=seqs[0],positions=[{name:items[0].name,start:0,length:seqs[0].length}];
    for(let i=1;i<items.length;i++){
      const overlapLength=largestOverlap(joined,seqs[i],Math.max(1,min));
      if(!overlapLength)throw Error('No overlap of at least '+min+' letters between fragments '+(i)+' and '+(i+1)+'.');
      positions.push({name:items[i].name,start:joined.length-overlapLength,length:seqs[i].length});
      joined+=seqs[i].slice(overlapLength);
    }
    const closing=circular?largestOverlap(seqs.at(-1),seqs[0],Math.max(1,min)):0;
    if(circular&&!closing)throw Error('The last and first fragments have no compatible circular overlap.');
    if(circular)joined=joined.slice(0,Math.max(1,joined.length-closing));
    return {name:items[0].name+' assembly',sequence:joined,circular,
      operation:(params.methodLabel||'Overlap assembly'),parents:items.map(r=>r.name),
      features:positions.map((p,i)=>feature(p.name,'assembly_part',wrap(joined.length,p.start)+1,
        Math.min(joined.length,wrap(joined.length,p.start)+p.length),1)),
      notes:['Exact suffix/prefix assembly with a minimum overlap of '+min+' letters.',
        ...(circular?['A '+closing+'-letter overlap closes the molecule.']:['Assembled as a linear molecule.'])]};
  }
  function largestOverlap(a,b,min){
    const limit=Math.min(a.length,b.length);
    for(let n=limit;n>=min;n--)if(a.endsWith(b.slice(0,n)))return n;
    return 0;
  }
  function ligation(records,selected,params){
    if(selected.length<2)throw Error('Select at least two fragments to ligate.');
    const items=selected.map((key,i)=>pickSource(records,key,'fragment '+(i+1)));
    const overhangs=params.overhangs?checkAdjacentOverhangs(overhangList(params.overhangs,items.length),reverseInput(params.circularize)):null;
    const joined=items.map(r=>r.sequence).join('');
    return {name:'Ligated product',sequence:joined,circular:reverseInput(params.circularize),
      operation:'Ligation',parents:items.map(r=>r.name),
      features:items.map((r,i)=>feature(r.name,'ligated_fragment',items.slice(0,i).reduce((n,x)=>n+x.sequence.length,0)+1,
        items.slice(0,i+1).reduce((n,x)=>n+x.sequence.length,0),1)),
      notes:overhangs?['Adjacent overhang compatibility: '+overhangs.map(([l,r])=>l+'→'+r).join('; ')+'.',
        'Fragments are joined in the selected order.']:
        ['Fragments are joined in the selected order. Ends are not modeled here unless overhangs are entered.']};
  }
  function circularize(records,selected){
    const r=pickSource(records,selected[0],'sequence');
    if(r.sequence.length<2)throw Error('A circular molecule needs at least two letters.');
    return {name:r.name+' circular',sequence:r.sequence,circular:true,operation:'Circularization',
      parents:[r.name],features:[feature('Circularized source','source',1,r.sequence.length,1)],
      notes:['Topology is changed in the virtual product; terminal overhangs are not inferred.']};
  }
  function linearClone(records,selected,params){
    const vector=pickSource(records,selected[0],'vector'),insert=pickSource(records,selected[1],'insert');
    const mode=['TA','GC','TOPO'].includes(params.mode)?params.mode:'TOPO';
    const product=vector.sequence+insert.sequence;
    return {name:mode+' cloned construct',sequence:product,circular:reverseInput(params.circularize),
      operation:mode+' cloning',parents:[vector.name,insert.name],
      features:[feature('Insert','insert',vector.sequence.length+1,product.length,1)],
      notes:['Vector is represented as linear at the insertion point.','Mode: '+mode+'.']};
  }
  function typeIIAssembly(records,selected,params){
    const enzyme=['BsaI','BsmBI','Esp3I','BbsI'].includes(params.enzyme)?params.enzyme:'BsaI';
    if(selected.length<2)throw Error('Select at least two donor fragments.');
    const items=selected.map((key,i)=>pickSource(records,key,'fragment '+(i+1))),parts=[];
    const overhangs=checkAdjacentOverhangs(overhangList(params.overhangs,items.length),reverseInput(params.circularize));
    for(const item of items){
      const result=digest(item.sequence,item.circular,[enzyme]);
      const internal=result.fragments.filter(f=>f.start>0&&f.end<item.sequence.length);
      const chosen=internal.sort((a,b)=>a.size-b.size)[0]??result.fragments[0];
      parts.push(chosen.letters);
    }
    const joined=parts.join('');
    return {name:'Type IIS assembly',sequence:joined,circular:reverseInput(params.circularize),operation:'Golden Gate assembly',
      parents:items.map(r=>r.name),features:parts.map((part,i)=>{
        const start=parts.slice(0,i).reduce((n,x)=>n+x.length,0)+1;
        return feature(items[i].name,'assembly_part',start,start+part.length-1,1);
      }),
      notes:['Recognition sites for '+enzyme+' are removed and the intervening cores are joined in order.',
        'Adjacent overhangs validated as '+overhangs.map(([l,r])=>l+'→'+r).join('; ')+'.',
        ...(reverseInput(params.circularize)?['The last overhang closes the circular molecule.']:['Assembled as a linear molecule.'])]};
  }
  function modifySite(records,selected,params){
    const r=pickSource(records,selected[0],'sequence'),enzyme=params.enzyme;
    if(!enzymes[enzyme])throw Error('Choose a supported enzyme.');
    const mode=params.mode==='add'?'add':'remove';
    const maxEdits=Math.max(1,Math.min(3,+params.maxEdits||1));
    const frame=Number.isInteger(+params.frame)?+params.frame:-1;
    const changed=modifySiteSequence(r.sequence,enzyme,mode,maxEdits,frame);
    if(!changed.changed)throw Error(mode==='remove'?'No editable site found.':'No close site can be created with this edit limit.');
    const rows=[[mode,fmt(changed.start+1),changed.original,changed.modified,maxEdits,changed.silent?'Yes':'No']];
    return {name:r.name+' '+mode+' '+enzyme,sequence:changed.sequence,circular:r.circular,
      operation:'Restriction site modification',parents:[r.name],
      features:[feature(enzyme+' site '+mode,params.mode==='add'?'misc_binding':'misc_feature',changed.start+1,changed.end,1)],
      report:{title:'Site modification',metrics:[[1,'Site']],rows,columns:['Mode','Position','Original','Modified','Edits','Silent']},
      notes:['The edited region is '+fmt(changed.end-changed.start)+' bp.','Silent means codons overlapping the edit retain the same translation.']};
  }
  function silentMutations(records,selected,params){
    const r=pickSource(records,selected[0],'sequence'),seq=r.sequence;
    const orfRows=orfs([{key:r.key,letters:seq,title:r.name,circular:r.circular}],[r.key],{minAA:1});
    if(!orfRows.data.length)throw Error('No ORF is available for silent mutation design.');
    const chosen=orfRows.data[Math.max(0,Math.min(orfRows.data.length-1,+params.orfIndex||0))];
    const text=chosen.strand===1?seq:rc(seq),host=hosts[params.host]?params.host:'E. coli';
    let changed=0,rows=[];
    const out=[...text];
    for(let i=0;i+3<=text.length&&(!params.maxChanges||changed<+params.maxChanges);i+=3){
      const aa=translate(text.slice(i,i+3)),original=text.slice(i,i+3);
      const options=(synonyms[aa]||[]).filter(c=>c!==original&&(!params.keepStops||aa!=='*'));
      if(!options.length)continue;
      const next=options.find(c=>c===hosts[host][aa])??options[0];
      if(next===original)continue;
      out.splice(i,3,next);changed++;
      rows.push([fmt(chosen.start+i+1),original,next,aa,host]);
    }
    const product=chosen.strand===1?out.join(''):rc(out.join(''));
    return {name:r.name+' silent mutations',sequence:product,circular:r.circular,
      operation:'Silent mutation design',parents:[r.name],
      features:[feature('Silently varied CDS','CDS',chosen.start+1,chosen.end+1,chosen.strand)],
      report:{title:'Silent codon changes',metrics:[[changed,'Changed codons']],
        rows:rows.slice(0,200),columns:['Codon position','Original','Modified','Amino acid','Host']},
      notes:['Translation is unchanged. Coordinates are reported on the ORF strand.']};
  }
  function applyEdits(records,selected,params){
    const r=pickSource(records,selected[0],'sequence'),seq=r.sequence;
    const rows=[];
    let text=seq;
    const kind=params.kind==='delete'?'delete':params.kind==='substitute'?'substitute':'insert';
    const position=Math.max(1,Math.min(text.length+1,+params.position||1));
    if(kind==='delete'){
      const length=Math.max(1,Math.min(text.length-position+1,+params.length||1));
      const removed=text.slice(position-1,position-1+length);
      text=text.slice(0,position-1)+text.slice(position-1+length);
      rows.push(['Delete',fmt(position),removed,'—',fmt(length)]);
    }else if(kind==='substitute'){
      const letters=normalize(params.letters);
      if(!letters||position+letters.length-1>text.length)throw Error('Enter replacement letters that fit in the sequence.');
      const original=text.slice(position-1,position-1+letters.length);
      text=text.slice(0,position-1)+letters+text.slice(position-1+letters.length);
      rows.push(['Substitute',fmt(position),original,letters,fmt(letters.length)]);
    }else{
      const letters=normalize(params.letters);
      if(!letters)throw Error('Enter letters to insert.');
      text=text.slice(0,position-1)+letters+text.slice(position-1);
      rows.push(['Insert',fmt(position),'—',letters,fmt(letters.length)]);
    }
    return {name:r.name+' edited',sequence:text,circular:r.circular,operation:'Insertion/deletion modeling',
      parents:[r.name],features:[feature(kind+' at '+fmt(position),'edited_sequence',Math.min(text.length,position),
        Math.min(text.length,position+(kind==='insert'?normalize(params.letters).length:1)),1)],
      report:{title:'Applied edit',metrics:[[text.length,'Result bp']],rows,columns:['Operation','Position','Removed','Added','Length']},
      notes:['Downstream coordinates shift after insertion or deletion.']};
  }
  function codonOptimize(records,selected,params){
    const r=pickSource(records,selected[0],'coding sequence'),seq=r.sequence;
    const host=hosts[params.host]?params.host:'E. coli',frame=Math.max(0,Math.min(2,+params.frame||0));
    const codonsIn=seq.slice(frame).match(/.{1,3}/g)||[];
    let out='',changed=0,rows=[];
    for(const original of codonsIn){
      const aa=translate(original),target=hosts[host][aa];
      const next=aa==='X'?original:target;
      if(next!==original)changed++;
      out+=next;rows.push([original,next,aa,next===original?'Same':'Changed']);
    }
    const caI=Math.exp(rows.filter(x=>x[3]==='Changed').reduce((sum,x)=>sum+Math.log(.8),0)/Math.max(1,rows.length));
    return {name:r.name+' codon optimized',sequence:out,circular:false,operation:'Codon optimization',
      parents:[r.name],features:[feature('Optimized CDS','CDS',1,out.length,1)],
      report:{title:'Codon optimization',metrics:[[changed,'Changed codons'],[caI.toFixed(2),'Approx. CAI']],
        rows:rows.slice(0,200),columns:['Original codon','Modified codon','Amino acid','Change']},
      notes:['Host: '+host+'. Ambiguous codons are retained. This is a simple host-preference model, not full CAI optimization.']};
  }
  function syntheticConstruct(records,selected,params){
    const protein=String(params.protein||'').toUpperCase().replace(/[^A-Z*.]/g,'');
    if(!protein)throw Error('Enter a one-letter protein sequence.');
    const host=hosts[params.host]?params.host:'E. coli';
    let coding='';
    for(const aa of protein)coding+=hosts[host][aa]??preferred[aa]??'NNN';
    for(const enzymeName of String(params.avoidEnzymes||'').split(/[\s,;]+/).filter(x=>enzymes[x])){
      const changed=modifySiteSequence(coding,enzymeName,'remove',1);
      if(changed.changed)coding=changed.sequence;
    }
    const prefix=normalize(params.prefix),suffix=normalize(params.suffix);
    const product=prefix+coding+suffix;
    return {name:'Synthetic construct',sequence:product,circular:false,operation:'Synthetic construct design',
      parents:[],features:[feature('Synthetic CDS','CDS',prefix.length+1,prefix.length+coding.length,1)],
      report:{title:'Synthetic construct',metrics:[[protein.length,'Residues'],[product.length,'Construct bp']],
        rows:[['Host',host],['Prefix',prefix||'—'],['CDS',coding],['Suffix',suffix||'—']],
        columns:['Component','Value']},
      notes:['Codons are chosen by host preference. Selected restriction sites are removed by single-base substitutions when possible.']};
  }
  function sequenceAssembly(records,selected,params){
    if(selected.length<2)throw Error('Select at least two reads or fragments.');
    const items=selected.map((key,i)=>pickSource(records,key,'read '+(i+1)));
    const minOverlap=Math.max(1,Math.min(1000,+params.minOverlap||20));
    const maxMismatch=Math.max(0,Math.min(20,+params.maxMismatch||0));
    let blocks=items.map(r=>({sequence:r.sequence,name:r.name}));
    const merges=[];
    while(blocks.length>1){
      let best=null;
      for(let i=0;i<blocks.length;i++)for(let j=0;j<blocks.length;j++){
        if(i===j)continue;
        const overlap=bestOverlap(blocks[i].sequence,blocks[j].sequence,minOverlap,maxMismatch);
        if(overlap&&(!best||overlap.matches>best.matches||overlap.matches===best.matches&&overlap.size>best.size))
          best={...overlap,i,j};
      }
      if(!best)throw Error('No read pairs share an overlap of at least '+minOverlap+' letters.');
      const a=blocks[best.i],b=blocks[best.j],consensus=overlapConsensus(a.sequence.slice(-best.size),b.sequence.slice(0,best.size));
      const joined=a.sequence.slice(0,a.sequence.length-best.size)+consensus+b.sequence.slice(best.size);
      merges.push([a.name,b.name,best.size,best.mismatches,joined.length]);
      blocks=blocks.filter((_,k)=>k!==best.i&&k!==best.j);
      blocks.unshift({sequence:joined,name:a.name+' + '+b.name});
    }
    return {name:'Assembled contig',sequence:blocks[0].sequence,circular:false,
      operation:'Sequence assembly',parents:items.map(r=>r.name),
      features:[feature('Assembled contig','contig',1,blocks[0].sequence.length,1)],
      report:{title:'Assembly merges',metrics:[[blocks[0].sequence.length,'Contig bp'],[merges.length,'Merges']],
        rows:merges.map(m=>[m[0],m[1],fmt(m[2]),fmt(m[3]),fmt(m[4])]),
        columns:['Left block','Right block','Overlap','Mismatches','Result bp']},
      notes:['Greedy overlap-layout-consensus with per-column majority consensus.']};
  }
  function bestOverlap(a,b,minOverlap,maxMismatch){
    const limit=Math.min(a.length,b.length,2000);
    for(let size=limit;size>=minOverlap;size--){
      const left=a.slice(-size),right=b.slice(0,size);let mismatches=0;
      for(let i=0;i<size;i++)if(left[i]!==right[i]&&++mismatches>maxMismatch)break;
      if(mismatches<=maxMismatch)return {size,mismatches,matches:size-mismatches};
    }
    return null;
  }
  function overlapConsensus(a,b){
    return [...a].map((x,i)=>x===b[i]?x:(x<b[i]?x:b[i])).join('');
  }
  function pcrSpecificity(records,selected,params){
    if(selected.length<2)throw Error('Select a template plus one or more comparison records.');
    const f=primerParts(params,'forward'),r=primerParts(params,'reverse');
    const mismatches=Math.max(0,Math.min(8,+params.maxMismatch||0));
    const minSize=Math.max(10,+params.minSize||50),maxSize=Math.max(minSize,+params.maxSize||5000);
    const rows=[];
    for(const key of selected){
      const template=availableRecord(records,key);if(!template||!template.letters)continue;
      const seq=normalize(template.letters),forward=matchesTemplate(seq,f.binding,mismatches);
      const reverse=matchesTemplate(seq,rc(r.binding),mismatches);
      let products=0;
      for(const fh of forward)for(const rh of reverse){
        const size=rh.position+r.binding.length-fh.position;
        if(size>=minSize&&size<=maxSize){products++;rows.push([template.name,fmt(fh.position+1),fmt(rh.position+1),fmt(size),fh.mismatch,rh.mismatch])}
      }
    }
    const intended=rows.filter(row=>row[0]===records.find(r=>r.key===selected[0])?.name).length;
    return {name:'PCR specificity report',sequence:'',circular:false,operation:'Amplification specificity',
      parents:records.filter(r=>selected.includes(r.key)).map(r=>r.name),features:[],
      report:{title:'Predicted amplification specificity',metrics:[[rows.length,'Products'],[intended,'On first template']],
        rows:rows.slice(0,300),columns:['Template','Forward','Reverse','Size bp','F mismatches','R mismatches']},
      notes:['Specificity is evaluated across the selected sequence set, not a genome database.',
        'Products are counted when both primers bind in the proper orientation within the size window.']};
  }
  function hybridization(records,selected,params){
    const template=pickSource(records,selected[0],'target'),probe=normalize(params.probe);
    if(probe.length<8)throw Error('Enter a probe of at least 8 letters.');
    const mismatches=Math.max(0,Math.min(8,+params.maxMismatch||0));
    const stats=oligoTable(probe)[0],rows=[];
    for(const orientation of ['Forward','Reverse']){
      const query=orientation==='Forward'?probe:rc(probe);
      for(const hit of matchesTemplate(template.sequence,query,mismatches).slice(0,100)){
        const penalty=hit.mismatch*2.5;
        rows.push([template.name,orientation,fmt(hit.position+1),hit.mismatch,
          (stats.tm-penalty).toFixed(1),(100*stats.gc).toFixed(0)+'%',stats.hairpin,stats.dimer]);
      }
    }
    return {name:'Hybridization report',sequence:'',circular:template.circular,operation:'Hybridization analysis',
      parents:[template.name],features:[],
      report:{title:'Hybridization candidates',metrics:[[rows.length,'Hits']],
        rows,columns:['Target','Orientation','Position','Mismatches','Tm °C','GC','Hairpin','Self-dimer']},
      notes:['Approximate nearest-neighbor Tm with mismatch penalties; exact hybridization depends on buffer and structure.']};
  }
  function availableRecord(records,key){return records.find(r=>r.key===key)}

  function primerParts(params,kind){
    const binding=normalize(params[kind+'Primer']);
    const tail=normalize(params[kind+'Tail']||'');
    if(!binding)throw Error('Enter a '+kind.toLowerCase()+' primer binding sequence.');
    if(binding.length<10)throw Error('Use a '+kind.toLowerCase()+' primer binding sequence of at least 10 letters.');
    return {binding,tail,full:tail+binding};
  }
  function chooseBinding(seq,oligo,maxMismatch,label){
    const hits=matchesTemplate(seq,oligo,maxMismatch);
    if(!hits.length)throw Error('The '+label+' primer does not bind within '+maxMismatch+' mismatches.');
    return hits[0];
  }
  function pcr(records,selected,params){
    const template=pickSource(records,selected[0],'template');
    const f=primerParts(params,'forward'),r=primerParts(params,'reverse');
    const maxMismatch=Math.max(0,Math.min(8,+params.maxMismatch||0));
    const fh=chooseBinding(template.sequence,f.binding,maxMismatch,'forward');
    const rh=chooseBinding(template.sequence,rc(r.binding),maxMismatch,'reverse');
    let start=fh.position,end=rh.position+r.binding.length;
    if(start<end&&end<=template.sequence.length){
      const middle=template.sequence.slice(start,end);
      if(middle.length<f.binding.length)throw Error('The primer binding sites overlap incompatibly.');
      const product=f.full+middle.slice(f.binding.length)+r.full;
      return {name:'PCR product',sequence:product,circular:false,operation:'PCR simulation',
        parents:[template.name],features:[feature('Forward primer','primer_bind',1,f.full.length,1),
          feature('Amplicon','PCR_product',1,product.length,1),feature('Reverse primer','primer_bind',product.length-r.full.length+1,product.length,1)],
        notes:['Forward binding at '+fmt(start+1)+', reverse at '+fmt(rh.position+1)+'.',
          'Mismatches allowed: '+maxMismatch+'.','5′ tails are retained in the product.']};
    }
    if(!template.circular)throw Error('The forward primer must precede the reverse primer on a linear template.');
    const extended=template.sequence+template.sequence;
    if(end<=start)end+=template.sequence.length;
    const middle=extended.slice(start,end);
    const product=f.full+middle.slice(f.binding.length)+r.full;
    return {name:'Circular PCR product',sequence:product,circular:false,operation:'PCR simulation',
      parents:[template.name],features:[feature('Amplicon','PCR_product',1,product.length,1)],
      notes:['Forward at '+fmt(start+1)+', reverse crosses the origin at '+fmt(wrap(template.sequence.length,rh.position)+1)+'.']};
  }
  function mutagenesis(records,selected,params){
    const result=pcr(records,selected,{...params,methodLabel:'PCR mutagenesis'});
    return {...result,name:'Mutagenesis product',operation:'Site-directed mutagenesis',
      notes:[...result.notes,'Check that both primers introduce the intended mutation.']};
  }
  function filePCR(records,selected,params){
    const template=pickSource(records,selected[0],'template');
    const primers=template.primers.filter(p=>p.sequence&&p.sequence.length>=10);
    if(primers.length<2)throw Error('The selected template has fewer than two usable saved primers.');
    const find=(key,exclude)=>{
      const needle=String(key||'').trim().toLowerCase();
      const match=p=>(!needle||p.name.toLowerCase().includes(needle))&&p!==exclude;
      return primers.find(match)??primers.find(p=>!needle||p.name.toLowerCase().includes(needle));
    };
    const forward=find(params.fileForward,null),reverse=find(params.fileReverse,forward);
    if(!forward||!reverse)throw Error('Choose two saved primer names from the selected record.');
    const product=pcr([{key:template.key,letters:template.sequence,circular:template.circular,title:template.name}],
      [template.key],{...params,forwardPrimer:forward.sequence,reversePrimer:reverse.sequence});
    return {...product,name:template.name+' file PCR',operation:'File primer PCR',
      notes:['Forward saved primer: '+forward.name+'.','Reverse saved primer: '+reverse.name,...product.notes]};
  }
  function overlapPCR(records,selected,params){
    const assembled=overlap(records,selected,{...params,methodLabel:'Overlap extension PCR'},false);
    if(!params.forwardPrimer||!params.reversePrimer)return {...assembled,operation:'Overlap extension PCR'};
    const tempRecord={key:'lab-temporary',letters:assembled.sequence,circular:false,title:assembled.name};
    return pcr([tempRecord],[tempRecord.key],params);
  }

  function melting(seq){
    const s=normalize(seq),length=s.length;
    if(!length)return {tm:0,gc:0,length};
    const gc=(s.match(/[GC]/g)||'').length,at=length-gc;
    return {length,gc:gc/length,tm:length<14?2*at+4*gc:64.9+41*(gc-16.4)/length};
  }
  function oligoTable(text){
    const rows=text.split(/\s*[;\n,]\s*/).map(s=>s.trim()).filter(Boolean).slice(0,100);
    return rows.map((seq,i)=>{
      const s=normalize(seq),m=melting(s),runs=Math.max(...(s.match(/([ACGT])\1*/g)||['A']).map(x=>x.length),0);
      const homo=/^(.)\1+$/.test(s),hairpin=stemScore(s),dimer=suffixPrefix(s,s);
      return {name:'Oligo '+(i+1),sequence:s,length:m.length,gc:m.gc,tm:m.tm,runs,homo,hairpin,dimer};
    });
  }
  function stemScore(s){
    let best=0;
    for(let i=0;i<s.length-3;i++)for(let j=s.length-1;j>i+3;j--){
      let k=0;while(i+k<j-k&&pair(comp[s[i+k]],s[j-k]))k++;
      best=Math.max(best,k);
    }
    return {...best,changed:true};
  }
  function suffixPrefix(a,b){
    for(let n=Math.min(a.length,b.length);n>0;n--)if(a.endsWith(b.slice(0,n)))return n;
    return 0;
  }
  function designPrimers(records,selected,params){
    const template=pickSource(records,selected[0],'template'),seq=template.sequence;
    const start=Math.max(1,Math.min(seq.length,+params.targetStart||1));
    const end=Math.max(start,Math.min(seq.length,+params.targetEnd||start));
    const candidates=(side)=>{
      const list=[];
      const from=side==='forward'?start-1:end;
      for(let length=18;length<=26;length++){
        for(let offset=0;offset<=80;offset++){
          const bindingStart=side==='forward'?from-length-offset:from+offset;
          if(bindingStart<0||bindingStart+length>seq.length)continue;
          const binding=seq.slice(bindingStart,bindingStart+length);
          const oligo=side==='reverse'?rc(binding):binding;
          const stats=oligoTable(oligo)[0];
          const score=Math.abs(stats.tm-60)+Math.abs(100*stats.gc-50)/10+(stats.runs>4?4:0)+
            (side==='forward'&&'GC'.includes(oligo.at(-1))?0:1);
          list.push({side,position:bindingStart+1,length,oligo,tm:stats.tm,gc:stats.gc,score});
        }
      }
      list.sort((a,b)=>a.score-b.score||a.position-b.position);
      return list.slice(0,1)[0];
    };
    const forward=candidates('forward'),reverse=candidates('reverse');
    if(!forward||!reverse)throw Error('Not enough linear flanking sequence for primer design.');
    return {name:'Designed primers',sequence:'',circular:template.circular,operation:'Automated primer design',
      parents:[template.name],features:[],report:{title:'Designed primers',metrics:[],rows:[
        ['Forward',forward.position,forward.oligo,forward.length,forward.tm.toFixed(1),(100*forward.gc).toFixed(0)+'%'],
        ['Reverse',reverse.position,reverse.oligo,reverse.length,reverse.tm.toFixed(1),(100*reverse.gc).toFixed(0)+'%']],
        columns:['Primer','Binding start','Sequence','Length','Tm °C','GC']},
      notes:['Scores favor 58–62 °C, 40–60% GC and short homopolymers.','Synthesize reverse primers as shown; they are reverse complements of the template.']};
  }
  function bindingPredictions(records,selected,params){
    const template=pickSource(records,selected[0],'template'),oligo=normalize(params.oligo);
    if(oligo.length<8)throw Error('Enter an oligo of at least 8 letters.');
    const mismatches=Math.max(0,Math.min(8,+params.maxMismatch||0));
    const forward=matchesTemplate(template.sequence,oligo,mismatches).slice(0,50)
      .map(x=>[template.name,'Forward',fmt(x.position+1),x.mismatch,oligo]);
    const reverse=matchesTemplate(template.sequence,rc(oligo),mismatches).slice(0,50)
      .map(x=>[template.name,'Reverse',fmt(x.position+1),x.mismatch,rc(oligo)]);
    return {name:'Primer binding report',sequence:'',circular:template.circular,operation:'Primer binding prediction',
      parents:[template.name],features:[],report:{title:'Binding predictions',metrics:[[forward.length+reverse.length,'Hits']],
        rows:[...forward,...reverse],columns:['Template','Orientation','Position','Mismatches','Binding sequence']},
      notes:['Matching is case-insensitive and supports IUPAC ambiguity letters.']};
  }

  function crispr(records,selected,params){
    const r=pickSource(records,selected[0],'sequence'),seq=r.sequence;
    if(seq.length<30)throw Error('Use a sequence of at least 30 letters.');
    const rows=[];
    for(const strand of [1,-1]){
      const text=strand===1?seq:rc(seq),limit=seq.length-22;
      for(let i=0;i<=limit;i++){
        const pam=text.slice(i+20,i+23),guide=text.slice(i,i+20);
        if(!/^[ACGT]GG$/.test(pam))continue;
        if(!/^[ACGT]+$/.test(guide))continue;
        const gc=(guide.match(/[GC]/g)||'').length/guide.length,polyT=(guide.match(/T{4,}/)||[])[0]?.length||0;
        let hairpin=0;
        for(let a=0;a<17&&!hairpin;a++)for(let b=19;b>a+3&&!hairpin;b--){
          let k=0;while(a+k<b-k&&pair(comp[guide[a+k]],guide[b-k]))k++;
          hairpin=Math.max(hairpin,k);
        }
        const score=100-Math.abs(100*gc-50)*.7-polyT*2-hairpin*3;
        rows.push({guide,pam,strand,position:i+1,gc,score,polyT,hairpin});
      }
    }
    rows.sort((a,b)=>b.score-a.score||a.position-b.position);
    const comparisons=selected.slice(1).map(key=>availableRecord(records,key)).filter(Boolean).slice(0,20);
    for(const row of rows.slice(0,100)){
      let offTarget=0;
      for(const other of comparisons)offTarget+=matchesTemplate(other.letters,row.guide,2).length;
      row.offTarget=offTarget;
      row.score=Math.max(0,row.score-offTarget*5);
    }
    rows.sort((a,b)=>b.score-a.score||a.position-b.position);
    return {name:'CRISPR guides',sequence:'',circular:r.circular,operation:'Guide RNA identification',
      parents:[r.name],features:[],report:{title:'Guide RNA candidates',metrics:[[rows.length,'NGG sites']],
        rows:rows.slice(0,100).map(x=>[x.guide,x.pam,x.strand===1?'+':'−',fmt(x.position),(100*x.gc).toFixed(0)+'%',x.score.toFixed(0),x.offTarget??0]),
        columns:['Guide (5′→3′)','PAM','Strand','Start','GC','Score','Off-target hits']},
      notes:['SpCas9 PAM model: NGG. Off-target counts use exact/≤2-mismatch matches across the other selected records.']};
  }

  function orfs(records,selected,params){
    const r=pickSource(records,selected[0],'sequence'),seq=r.sequence,minAA=Math.max(1,Math.min(1000,+params.minAA||30));
    const rows=[];
    for(const strand of [1,-1]){
      const text=strand===1?seq:rc(seq);
      for(let frame=0;frame<3;frame++){
        for(let i=frame;i+2<text.length;i+=3){
          if(text.slice(i,i+3)!=='ATG')continue;
          let protein='';
          for(let j=i;j+2<text.length;j+=3){
            const aa=translate(text.slice(j,j+3));protein+=aa;
            if(aa==='*'){if(protein.length-1>=minAA)rows.push({strand,frame,start:i,end:j+2,protein:protein.slice(0,-1),length:protein.length-1});break}
          }
        }
      }
    }
    rows.sort((a,b)=>b.length-a.length||a.start-b.start);
    return {name:'ORF report',sequence:'',circular:r.circular,operation:'Open reading frame detection',
      parents:[r.name],features:[],data:rows.slice(0,200),report:{title:'Open reading frames',metrics:[[rows.length,'Candidates']],
        rows:rows.slice(0,200).map(x=>[fmt(x.start+1),fmt(x.end+1),x.strand===1?'+':'−',x.frame+1,x.length+' aa',x.protein.slice(0,80)]),
        columns:['Start','End','Strand','Frame','Length','Peptide']},
      notes:['ATG is the only start codon. Coordinates are one-based on the displayed strand.']};
  }
  function autoFeatures(records,selected){
    const r=pickSource(records,selected[0],'sequence'),seq=r.sequence,found=[];
    const motif=(name,kind,text,pattern,direction=1)=>{
      for(const hit of matchesTemplate(seq,pattern).slice(0,100))
        found.push(feature(name+' '+fmt(hit.position+1),kind,hit.position+1,hit.position+pattern.length,direction));
    };
    motif('Promoter','-35','DNA','TTGACA');motif('Promoter','-10','DNA','TATAAT');
    motif('Polyadenylation','polyA_signal','DNA','AATAAA');motif('TATA box','TATA_box','DNA','TATAAT');
    const orfResult=orfs([{key:r.key,letters:r.sequence,title:r.name,circular:r.circular}],[r.key],{minAA:50});
    orfResult.data.slice(0,50).forEach((x,i)=>found.push(feature('ORF '+(i+1),'CDS',x.start+1,x.end+1,x.strand===1?1:-1)));
    return {name:r.name+' detected features',sequence:r.sequence,circular:r.circular,
      operation:'Automatic feature detection',parents:[r.name],features:found,
      notes:['Detected conserved motifs and ORFs ≥50 amino acids. Review before saving as biological truth.']};
  }
  function reverseTranslate(records,selected,params){
    const protein=String(params.protein||'').toUpperCase().replace(/[^A-Z*.]/g,'');
    if(!protein)throw Error('Enter a one-letter protein sequence.');
    const host=hosts[params.host]?params.host:'E. coli';
    let dna='',unknown=0;
    for(const aa of protein){
      const codon=hosts[host][aa]??preferred[aa];
      if(codon)dna+=codon;else unknown++;
    }
    return {name:'Reverse translation',sequence:dna,circular:false,operation:'Reverse translation',
      parents:[],features:[],report:{title:'Reverse translation',metrics:[[protein.length,'Residues'],[unknown,'Ambiguous']],
        rows:protein.split('').map((aa,i)=>[i+1,aa,aminoName[aa]||'Unknown',(hosts[host][aa]??preferred[aa])||'—']),
        columns:['Position','AA','Name','Codon']},
      notes:['Host: '+host+'. A single preferred codon is chosen for each residue.']};
  }
  function rnaStructure(records,selected){
    const r=pickSource(records,selected[0],'sequence'),seq=r.sequence.replace(/T/g,'U').replace(/[^ACGU]/g,'N').slice(0,1000);
    const n=seq.length,dp=Array.from({length:n+1},()=>new Uint16Array(n+1));
    const canPair=(a,b,i=0,j=0)=>((a==='A'&&b==='U')||(a==='U'&&b==='A')||(a==='G'&&b==='C')||(a==='C'&&b==='G')||
      (a==='G'&&b==='U')||(a==='U'&&b==='G'))&&j-i>=4;
    for(let len=2;len<n;len++)for(let i=0,j=len;j<n;i++,j++){
      let best=Math.max(dp[i+1][j],dp[i][j-1],dp[i+1][j-1]+(canPair(seq[i],seq[j],i,j)?1:0));
      for(let k=i+1;k<j;k++)best=Math.max(best,dp[i][k]+dp[k+1][j]);
      dp[i][j]=Math.min(999,best);
    }
    const pairs=[],used=new Uint8Array(n);
    function trace(i,j){
      if(i>=j)return;
      if(dp[i][j]===dp[i+1][j]){trace(i+1,j);return}
      if(dp[i][j]===dp[i][j-1]){trace(i,j-1);return}
      if(canPair(seq[i],seq[j],i,j)&&dp[i][j]===dp[i+1][j-1]+1){pairs.push([i,j]);used[i]=used[j]=1;trace(i+1,j-1);return}
      for(let k=i+1;k<j;k++)if(dp[i][j]===dp[i][k]+dp[k+1][j]){trace(i,k);trace(k+1,j);return}
    }
    trace(0,n-1);
    const dots='.'.repeat(n);let text=[...dots];
    for(const [i,j] of pairs)text[i]=text[j]='(';
    return {name:'RNA structure',sequence:'',circular:false,operation:'RNA secondary structure prediction',
      parents:[r.name],features:[],report:{title:'RNA secondary structure',metrics:[[pairs.length,'Base pairs'],[n,'Letters']],
        rows:pairs.slice(0,100).map(([i,j])=>[fmt(i+1),fmt(j+1),seq[i]+'–'+seq[j],j-i]),columns:['5′ base','3′ base','Pair','Distance']},
      notes:['Maximum noncrossing matching with Watson–Crick and G–U pairs; the first 1,000 letters are used.']};
  }

  function feature(name,kind,start,end,direction=1,label=''){
    return {name:String(name).slice(0,180),kind:String(kind).slice(0,80),direction,hidden:false,
      segments:[{start,end,kind:'standard',label,color:''}],fields:[]};
  }
  function gelSvg(lanes,width=520,height=460){
    const clean=text=>String(text).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
    const values=lanes.flatMap(lane=>lane.bands||[]).filter(n=>Number.isInteger(n)&&n>0).sort((a,b)=>b-a);
    if(!values.length)return '';
    const top=58,bottom=height-34,high=values[0],low=values.at(-1);
    const y=size=>high===low?(top+bottom)/2:
      +(top+(bottom-top)*Math.log(high/size)/Math.log(high/low)).toFixed(2);
    const laneWidth=Math.max(48,Math.floor((width-70)/Math.max(1,lanes.length)));
    const axisWidth=laneWidth*lanes.length;
    const totalWidth=axisWidth+70;
    const bandWidth=Math.min(64,laneWidth*.75);
    let axis=`<text x="60" y="24" fill="#abc0ce" font-size="12" text-anchor="end">bp</text>`;
    let plot='';
    lanes.forEach((lane,i)=>{
      const center=i*laneWidth+laneWidth/2,color=lane.role==='Ladder'?'#ffd394':'#90efd9';
      plot+=`<g transform="translate(${i*laneWidth} 0)">
        <rect width="${laneWidth}" height="${height}" fill="${i%2?'#142836':'#101f2c'}"/>
        <path d="M0 0V${height}M0 42H${laneWidth}" stroke="#2d4656"/>
        <text x="${center}" y="25" fill="${color}" font-size="11" text-anchor="middle">${clean(lane.role||'Sample')}</text>
        <text x="${center}" y="39" fill="#f0f5f8" font-size="12" text-anchor="middle">${clean(String(lane.name||'Lane '+(i+1)).slice(0,14))}</text>`;
      for(const size of lane.bands||[]){
        if(!(size>0))continue;
        plot+=`<g transform="translate(${center-bandWidth/2} ${y(size)})"><title>${clean(fmt(size)+' bp')}</title>
          <rect y="-5" width="${bandWidth}" height="10" rx="4" fill="${color}" opacity=".15"/>
          <rect y="-1.5" width="${bandWidth}" height="3" rx="1.5" fill="${color}"/></g>`;
      }
      plot+='</g>';
    });
    for(const size of [...new Set(values)]){
      const yy=y(size);
      axis+=`<text x="60" y="${yy+4}" fill="#abc0ce" font-size="11" text-anchor="end">${clean(fmt(size))}</text>
        <path d="M62 ${yy}h8" stroke="#abc0ce"/>`;
      plot+=`<path d="M0 ${yy}H${axisWidth}" stroke="#abc0ce" stroke-opacity=".16" stroke-dasharray="3 5"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${height}" viewBox="0 0 ${totalWidth} ${height}" font-family="-apple-system,Helvetica,sans-serif"><rect width="100%" height="100%" fill="#101f2c"/>${axis}<g transform="translate(70 0)">${plot}</g></svg>`;
  }
  function makeProduct(result,sourceKey=''){
    const id='lab-'+Math.random().toString(16).slice(2,10)+Date.now().toString(16);
    const product={id,name:result.name,kind:'DNA',sequence:result.sequence,circular:!!result.circular,
      flags:3,size:0,note:'',versions:[],packets:[],warnings:[],svg:result.svg||'',notes:result.notes||[],
      report:result.report||null,parents:result.parents||[],metadata:[['Lab operation',result.operation],
        ['Parents',result.parents.join('; ')||'—'],['Generated',new Date().toISOString()]],virtual:true,
      history:[],references:[],lanes:[],rows:[],sections:[],units:'bp',features:result.features||[],
      lab:{operation:result.operation,method:result.method,key:id,parents:result.parents||[],
        parentKeys:selectedKeys(result.selected||[]),notes:result.notes||[],
        report:result.report||null,selected:selectedKeys(result.selected||[]),params:result.params||{}}};
    return product;
  }
  function selectedKeys(keys){return keys.slice()}

  return {enzymes,enzymeNames,hosts,normalize,rc,digest,sites,methylationSites,overhangPairs,restrictClone,
    overlap,ligation,circularize,linearClone,gateway,typeIIAssembly,modifySite,silentMutations,applyEdits,filePCR,
    codonOptimize,syntheticConstruct,sequenceAssembly,pcr,mutagenesis,overlapPCR,pcrSpecificity,oligoTable,
    designPrimers,bindingPredictions,hybridization,crispr,orfs,autoFeatures,reverseTranslate,rnaStructure,
    feature,makeProduct,matchesTemplate,melting,gelSvg,overhangList,substitutions,siteMatches,modifySiteSequence};
})();
if(typeof module!=='undefined')module.exports=Lab;

let labState;
const labView=(()=>{
  const enzymeOptions=Lab.enzymeNames.map(name=>'<option>'+name+'</option>').join('');
  const methods=[
    {id:'digest',label:'Restriction digestion',help:'Cut the first selected record with the listed enzymes.'},
    {id:'sites',label:'Restriction sites',help:'Find recognition sites and possible methylation conflicts.'},
    {id:'overhangs',label:'Overhang compatibility',help:'Compare built-in enzyme overhangs.'},
    {id:'restrict',label:'Restriction cloning',help:'Use the first record as a vector and the second as an insert.'},
    {id:'overlap',label:'Gibson · In-Fusion · HiFi',help:'Assemble fragments by exact suffix/prefix overlaps.'},
    {id:'typeII',label:'Golden Gate assembly',help:'Remove Type IIS sites and join the intervening cores.'},
    {id:'gateway',label:'Gateway BP · LR',help:'Simulate simplified att-site recombination.'},
    {id:'ligation',label:'Ligation',help:'Join selected fragments in the selected order.'},
    {id:'circularize',label:'Circularization',help:'Change one selected product to circular topology.'},
    {id:'topo',label:'TA · GC · TOPO cloning',help:'Join a linear vector and insert at a prepared end.'},
    {id:'pcr',label:'PCR simulation',help:'Find primer sites and build the double-stranded product strand.'},
    {id:'filePCR',label:'File primer PCR',help:'PCR using two primers saved in the selected SnapGene record.'},
    {id:'mutagenesis',label:'PCR mutagenesis',help:'Run PCR with primers allowed to contain mismatches.'},
    {id:'overlapPCR',label:'Overlap extension PCR',help:'First join overlapping fragments, then optionally amplify.'},
    {id:'specificity',label:'Amplification specificity',help:'Search selected templates for primer-pair products.'},
    {id:'primers',label:'Design primers',help:'Choose oligos around a target interval.'},
    {id:'binding',label:'Primer binding',help:'Predict exact and mismatched oligo binding sites.'},
    {id:'hybridization',label:'Hybridization',help:'Predict oligo binding and approximate Tm.'},
    {id:'edits',label:'Insert · delete · substitute',help:'Apply explicit sequence edits to a virtual product.'},
    {id:'modifySite',label:'Modify restriction site',help:'Remove or create a site with few substitutions.'},
    {id:'silent',label:'Silent mutations',help:'Change synonymous codons without changing translation.'},
    {id:'codon',label:'Codon optimization',help:'Rewrite a coding sequence with host-preferred codons.'},
    {id:'synthetic',label:'Synthetic construct',help:'Reverse-translate, optimize and flank a construct.'},
    {id:'assembly',label:'Sequence assembly',help:'Build a contig by greedy overlap and consensus.'},
    {id:'crispr',label:'CRISPR guides',help:'Find SpCas9 NGG sites and score simple guide properties.'},
    {id:'orfs',label:'Open reading frames',help:'Scan both strands in three frames.'},
    {id:'features',label:'Detect features',help:'Create virtual annotations from common motifs and ORFs.'},
    {id:'rna',label:'RNA structure',help:'Predict a maximum noncrossing RNA secondary structure.'},
    {id:'revtranslate',label:'Reverse translation',help:'Convert a one-letter protein to representative codons.'},
    {id:'align',label:'Reference alignment',help:'Align selected records to the first record.'},
    {id:'gel',label:'Gel simulation',help:'Plot selected sequence lengths with a ladder.'}
  ];
  const definitions={
    digest:[{id:'enzymeSet',label:'Enzymes',type:'text',default:'EcoRI, BamHI'},{id:'methylation',label:'Show methylation conflicts',type:'check'}],
    restrict:[{id:'leftEnzyme',label:'Left enzyme',type:'enzyme',default:'EcoRI'},{id:'rightEnzyme',label:'Right enzyme',type:'enzyme',default:'BamHI'},{id:'reverse',label:'Reverse-complement insert',type:'check'}],
    overlap:[{id:'minOverlap',label:'Minimum overlap',type:'number',default:20},{id:'circularize',label:'Circular assembly',type:'check'}],
    typeII:[{id:'enzyme',label:'Type IIS enzyme',type:'iis',default:'BsaI'},{id:'overhangs',label:'Overhangs 5′:3′',type:'text',default:'AATT:GGCC'},{id:'circularize',label:'Circular assembly',type:'check'}],
    gateway:[{id:'reaction',label:'Reaction',type:'select',options:['BP','LR'],default:'BP'}],
    ligation:[{id:'circularize',label:'Circular product',type:'check'},{id:'overhangs',label:'Fragment overhangs 5′:3′',type:'text',default:''}],
    topo:[{id:'mode',label:'Cloning mode',type:'select',options:['TOPO','TA','GC'],default:'TOPO'},{id:'circularize',label:'Circular product',type:'check'}],
    pcr:[{id:'forwardPrimer',label:'Forward binding 3′ end',type:'text',default:''},{id:'forwardTail',label:'Forward 5′ tail',type:'text',default:''},
      {id:'reversePrimer',label:'Reverse binding 3′ end',type:'text',default:''},{id:'reverseTail',label:'Reverse 5′ tail',type:'text',default:''},
      {id:'maxMismatch',label:'Allowed mismatches',type:'number',default:0}],
    filePCR:[{id:'fileForward',label:'Forward saved primer name',type:'text',default:''},
      {id:'fileReverse',label:'Reverse saved primer name',type:'text',default:''},{id:'maxMismatch',label:'Allowed mismatches',type:'number',default:0}],
    mutagenesis:[{id:'forwardPrimer',label:'Forward primer',type:'text',default:''},{id:'forwardTail',label:'Forward 5′ tail',type:'text',default:''},
      {id:'reversePrimer',label:'Reverse primer',type:'text',default:''},{id:'reverseTail',label:'Reverse 5′ tail',type:'text',default:''},
      {id:'maxMismatch',label:'Allowed mismatches',type:'number',default:2}],
    overlapPCR:[{id:'minOverlap',label:'Fragment overlap',type:'number',default:20},{id:'forwardPrimer',label:'Forward primer',type:'text',default:''},
      {id:'forwardTail',label:'Forward 5′ tail',type:'text',default:''},{id:'reversePrimer',label:'Reverse primer',type:'text',default:''},
      {id:'reverseTail',label:'Reverse 5′ tail',type:'text',default:''},{id:'maxMismatch',label:'Allowed mismatches',type:'number',default:0}],
    specificity:[{id:'forwardPrimer',label:'Forward primer',type:'text',default:''},{id:'reversePrimer',label:'Reverse primer',type:'text',default:''},
      {id:'maxMismatch',label:'Allowed mismatches',type:'number',default:1},{id:'minSize',label:'Minimum product bp',type:'number',default:50},
      {id:'maxSize',label:'Maximum product bp',type:'number',default:5000}],
    primers:[{id:'targetStart',label:'Target start',type:'number',default:1},{id:'targetEnd',label:'Target end',type:'number',default:1}],
    binding:[{id:'oligo',label:'Oligo',type:'text',default:''},{id:'maxMismatch',label:'Allowed mismatches',type:'number',default:0}],
    hybridization:[{id:'probe',label:'Probe',type:'text',default:''},{id:'maxMismatch',label:'Allowed mismatches',type:'number',default:0}],
    edits:[{id:'kind',label:'Edit',type:'select',options:['Insert','Delete','Substitute'],default:'Insert'},
      {id:'position',label:'One-based position',type:'number',default:1},{id:'length',label:'Delete length',type:'number',default:1},
      {id:'letters',label:'Insert/substitute letters',type:'text',default:''}],
    modifySite:[{id:'enzyme',label:'Enzyme',type:'enzyme',default:'EcoRI'},{id:'mode',label:'Modification',type:'select',options:['Remove','Add'],default:'Remove'},
      {id:'maxEdits',label:'Maximum substitutions',type:'number',default:1},{id:'frame',label:'ORF frame 0/1/2',type:'number',default:-1}],
    silent:[{id:'host',label:'Host',type:'select',options:Object.keys(Lab.hosts),default:'E. coli'},{id:'orfIndex',label:'ORF number',type:'number',default:1},
      {id:'maxChanges',label:'Maximum codon changes',type:'number',default:10},{id:'keepStops',label:'Preserve stop codons',type:'check',default:true}],
    codon:[{id:'host',label:'Host',type:'select',options:Object.keys(Lab.hosts),default:'E. coli'},{id:'frame',label:'Frame 0/1/2',type:'number',default:0}],
    synthetic:[{id:'host',label:'Host',type:'select',options:Object.keys(Lab.hosts),default:'E. coli'},{id:'protein',label:'Protein',type:'textarea',default:''},
      {id:'prefix',label:'5′ added DNA',type:'text',default:''},{id:'suffix',label:'3′ added DNA',type:'text',default:''},
      {id:'avoidEnzymes',label:'Avoid enzymes',type:'text',default:'EcoRI, BamHI'}],
    assembly:[{id:'minOverlap',label:'Minimum overlap',type:'number',default:20},{id:'maxMismatch',label:'Overlap mismatches',type:'number',default:0}],
    orfs:[{id:'minAA',label:'Minimum amino acids',type:'number',default:30}],
    revtranslate:[{id:'protein',label:'Protein',type:'textarea',default:''}],
    gel:[{id:'ladder',label:'Ladder bp',type:'text',default:'10000 8000 6000 5000 4000 3000 2000 1500 1000 750 500 250 100'}]
  };
  const state={method:'digest',selected:new Set(),params:{},result:null,products:[],sources:new Map(),error:''};
  labState=state;
  const $id=id=>document.getElementById(id);

  function records(){
    const list=[],seen=new Set();
    const add=(d,member,page)=>{
      const key=d.id+(member?'@'+page:'');
      if(!seen.has(key))return;
      seen.add(key);
      list.push({key,label:member?d.name+' · '+(page+1):d.name,title:member?(member.title||d.name):d.name,
        letters:member?member.sequence:d.sequence,circular:member?.circular??d.circular,
        features:member?.features||d.features,primers:member?.primers||d.primers,product:!!d.lab,virtual:!!d.virtual});
    };
    for(const d of docs){
      if(d.members?.length){d.members.forEach((member,i)=>add(d,member,i));continue}
      if(d.sequence)add(d);
    }
    for(const product of state.products)if(!seen.has(product.id))add(product);
    for(const snapshot of state.sources.values())if(!seen.has(snapshot.key))add(snapshot);
    return list;
  }
  function setParam(id,value){
    state.params[id]=value;
  }
  function paramField(def){
    const value=state.params[def.id]??def.default??'';
    if(def.type==='check')return `<label class="labCheck"><input type="checkbox" id="lab-${def.id}" ${value?'checked':''}> ${esc(def.label)}</label>`;
    if(def.type==='select'||def.type==='enzyme'||def.type==='iis'){
      const options=def.type==='enzyme'?enzymeOptions:def.type==='iis'?'<option>BsaI</option><option>BsmBI</option><option>Esp3I</option><option>BbsI</option>':
        def.options.map(x=>'<option>'+esc(x)+'</option>').join('');
      return `<label>${esc(def.label)}<select id="lab-${def.id}">${options}</select></label>`;
    }
    if(def.type==='textarea')return `<label>${esc(def.label)}<textarea id="lab-${def.id}" rows="4" spellcheck="false">${esc(value)}</textarea></label>`;
    return `<label>${esc(def.label)}<input id="lab-${def.id}" value="${esc(value)}" ${def.type==='number'?'inputmode="numeric"':''}></label>`;
  }
  function selectedCount(method){
    const min=['restrict','topo','align','gateway','specificity'].includes(method)?2:['ligation','overlap','overlapPCR','typeII','assembly'].includes(method)?2:1;
    return min;
  }
  function renderSources(available){
    const box=$id('labSources');
    for(const key of [...state.selected])if(!available.some(r=>r.key===key))state.selected.delete(key);
    box.innerHTML=available.map((r,i)=>`<label class="sourceLine"><input type="checkbox" data-lab-source="${esc(r.key)}"
      ${state.selected.has(r.key)?'checked':''}><span class="ellipsis" title="${esc(r.label)}">${esc(r.label)}</span>
      <small>${fmt(r.letters.length)} bp${r.product?' · product':''}</small></label>`).join('')||
      '<p class="blank">Open a nucleotide file to run a simulation.</p>';
    if(!state.selected.size&&available.length)state.selected.add(available[0].key);
    for(const input of box.querySelectorAll('input'))input.checked=state.selected.has(input.dataset.labSource);
  }
  function renderResult(){
    const result=state.result,box=$id('labResult');
    if(!result){box.innerHTML='<p class="muted">Run an operation to see a simulated report and product.</p>';return}
    const metrics=result.sequence?[[fmt(result.sequence.length),'Letters'],[result.circular?'Circular':'Linear','Topology'],
      [fmt(result.features?.length||0),'Features']]:result.report?.metrics||[];
    box.innerHTML=`<div class="compareMetrics">${metrics.map(([v,label])=>`<div><b>${esc(v)}</b><span>${esc(label)}</span></div>`).join('')}</div>
      <div class="row"><h3>${esc(result.name)}</h3><div class="grow"></div><button id="labAdd">Add product</button>
      <button id="labExport">Export JSON</button></div>
      ${(result.notes||[]).map(note=>'<p class="muted">'+esc(note)+'</p>').join('')}
      ${result.svg?`<div class="labGel">${result.svg}</div>`:''}
      ${result.report?plainTable(result.report.columns,result.report.rows):''}`;
    $id('labAdd').onclick=()=>addProduct(result);
    $id('labExport').onclick=()=>{
      const clean={...result,sequence:result.sequence||undefined,features:undefined,selected:undefined,params:undefined};
      native('save',{ext:'json',name:'Lab '+result.operation,content:JSON.stringify(clean,null,2)});
    };
  }
  function renderProducts(){
    const box=$id('labProducts');
    box.innerHTML=state.products.length?'<table><thead><tr><th>Product</th><th>Operation</th><th>Parents</th><th>Size</th><th></th></tr></thead><tbody>'+
      state.products.slice().reverse().map(p=>`<tr><td>${esc(p.name)}</td><td>${esc(p.lab.operation)}</td>
        <td>${esc(p.lab.parents.join('; ')||'—')}</td><td>${p.sequence?fmt(p.sequence.length)+' bp':'Report'}</td>
        <td><button data-open="${p.id}">Open</button><button data-replay="${p.id}">Replay</button><button data-reconstruct="${p.id}">Reconstruct</button></td></tr>`).join('')+
      '</tbody></table>':'<p class="muted">No lab products in this session.</p>';
  }
  function addProduct(result){
    const product=Lab.makeProduct({...result,method:result.method||state.method,selected:[...state.selected],params:state.params});
    state.products.push(product);state.result=product;
    openDoc(product);showTab('lab');
    renderProducts();renderResult();toast('Lab product added to this session.');
  }
  function runOperation(method,keys,params){
    const available=records(),selected=[...keys];
    for(const key of keys){
      const record=available.find(r=>r.key===key);
      if(record&&!state.sources.has(key))state.sources.set(key,{...record});
    }
    if(!['revtranslate','synthetic'].includes(method)&&selected.length<selectedCount(method))throw Error('Select enough source records.');
    let result;
    const first=available.find(r=>r.key===selected[0]);
    switch(method){
      case 'digest':{
        const names=params.enzymeSet.split(/[\s,;]+/).filter(Boolean);
        const digest=Lab.digest(first.letters,first.circular,names,!!params.methylation);
        const chosen=digest.fragments[0];
        result={name:first.name+' digest',sequence:chosen.sequence,features:[Lab.feature('Digest fragment','misc_feature',1,chosen.size,1)],
          parents:[first.name],notes:['Cut with '+names.join(', ')+'.'],report:{title:'Digest fragments',
          metrics:[[digest.fragments.length,'Fragments'],[fmt(digest.length),'Input bp']],
          rows:digest.fragments.map(f=>[fmt(f.size),f.start+1,f.end,fmt(f.sequence.length)]),
          columns:['Size bp','Start','End','Product bp']}};
        break;
      }
      case 'sites':{
        const rows=Lab.sites(first.letters,first.circular).map(x=>[x.enzyme,fmt(x.start+1),x.strand===1?'+':'−',x.overhang.type,x.overhang.letters,x.blocked?'Possible':'No']);
        const methyl=Lab.methylationSites(first.letters).map(x=>[x.system,x.motif,fmt(x.position),x.note]);
        result={name:first.name+' restriction sites',sequence:'',parents:[first.name],notes:['Recognition sites are searched on both strands.'],
          report:{title:'Restriction sites',metrics:[[rows.length,'Sites']],
          rows:rows.concat(methyl.map(r=>['Methylation '+r[0],r[2],r[1],r[3],'',''])),columns:['Enzyme','Position','Strand','Overhang','Sequence','Methylation']}};
        break;
      }
      case 'overhangs':{
        const {rows,pairs}=Lab.overhangPairs();
        result={name:'Overhang compatibility',sequence:'',parents:[],notes:['Compatible enzymes have the same overhang class and complementary sequence.'],
          report:{title:'Compatible enzyme pairs',metrics:[[pairs.length,'Pairs']],rows:pairs,columns:['Enzyme A','Enzyme B','Overhang','Sequence']}};
        break;
      }
      case 'restrict':result=Lab.restrictClone(available,selected,params);break;
      case 'overlap':result=Lab.overlap(available,selected,{...params,methodLabel:'Overlap assembly'});break;
      case 'typeII':result=Lab.typeIIAssembly(available,selected,params);break;
      case 'gateway':result=Lab.gateway(available,selected,params);break;
      case 'ligation':result=Lab.ligation(available,selected,params);break;
      case 'circularize':result=Lab.circularize(available,selected);break;
      case 'topo':result=Lab.linearClone(available,selected,params);break;
      case 'pcr':result=Lab.pcr(available,selected,params);break;
      case 'filePCR':result=Lab.filePCR(available,selected,params);break;
      case 'mutagenesis':result=Lab.mutagenesis(available,selected,params);break;
      case 'overlapPCR':result=Lab.overlapPCR(available,selected,params);break;
      case 'specificity':result=Lab.pcrSpecificity(available,selected,params);break;
      case 'primers':result=Lab.designPrimers(available,selected,params);break;
      case 'binding':result=Lab.bindingPredictions(available,selected,params);break;
      case 'hybridization':result=Lab.hybridization(available,selected,params);break;
      case 'edits':result=Lab.applyEdits(available,selected,params);break;
      case 'modifySite':result=Lab.modifySite(available,selected,params);break;
      case 'silent':result=Lab.silentMutations(available,selected,params);break;
      case 'codon':result=Lab.codonOptimize(available,selected,params);break;
      case 'synthetic':result=Lab.syntheticConstruct(available,selected,params);break;
      case 'assembly':result=Lab.sequenceAssembly(available,selected,params);break;
      case 'crispr':result=Lab.crispr(available,selected,params);break;
      case 'orfs':result=Lab.orfs(available,selected,params);break;
      case 'features':result=Lab.autoFeatures(available,selected);break;
      case 'rna':result=Lab.rnaStructure(available,selected);break;
      case 'revtranslate':result=Lab.reverseTranslate([],[],params);break;
      case 'align':{
        const rows=selected.map((key,i)=>({letters:available.find(r=>r.key===key).letters,title:available.find(r=>r.key===key).title}));
        const aligned=Alignment.align(rows),summary=Alignment.profile(aligned);
        result={name:'Reference alignment',sequence:'',parents:rows.map(r=>r.title),notes:['Unit-cost global alignment against the first selected record.'],
          report:{title:'Alignment summary',metrics:[[summary.width,'Columns'],[summary.changed,'Differing']],
          rows:summary.rows.map((r,i)=>[r.title,...Object.values(summary.counts[i])]),columns:['Row','Matches','Substitutions','Insertions','Deletions']}};
        break;
      }
      case 'gel':{
        const ladder=(params.ladder||'').trim().split(/\s+/).map(Number).filter(n=>Number.isInteger(n)&&n>0).slice(0,128);
        const rows=selected.map((key,i)=>{const r=available.find(x=>x.key===key);return [r.label,'Sample',fmt(r.letters.length)]});
        const lanes=[{name:'Ladder',role:'Ladder',bands:ladder},
          ...selected.map(key=>{const r=available.find(x=>x.key===key);return {name:r.label,role:'Sample',bands:[r.letters.length]}})];
        result={name:'Gel simulation',sequence:'',parents:selected.map(k=>available.find(r=>r.key===k).title),
          notes:['Each selected record is plotted as one band; use Digest or PCR first to make fragment products.'],
          report:{title:'Predicted bands',metrics:[[ladder.length,'Ladder bands'],[selected.length,'Sample lanes']],
          rows:[...ladder.map(n=>['Ladder','Ladder',fmt(n)]),...rows],columns:['Lane','Role','Size bp']}};
        result.svg=Lab.gelSvg(lanes);
        break;
      }
      default:throw Error('Unsupported operation.');
    }
    result.selected=selected;result.params=params;result.method=method;
    state.error='';state.result=result;
    return result;
  }

  return function labView(){
    const available=records(),method=methods.find(m=>m.id===state.method)||methods[0];
    const fields=(definitions[method.id]||[]).map(paramField).join('');
    $('tools').innerHTML=`<h2>Lab</h2><select id="labMethod" aria-label="Lab operation">
      ${methods.map(m=>`<option value="${m.id}" ${m.id===state.method?'selected':''}>${esc(m.label)}</option>`).join('')}</select>
      <div class="grow"></div><button id="labRun" class="primary">Run</button>`;
    $('surface').innerHTML=`<div id="labContent">
      <p class="muted">${esc(method.help)} Products are virtual, session-only documents and do not modify source files.</p>
      <div class="labGrid"><section><h2>Sources</h2><div id="labSources"></div></section>
        <section><h2>Parameters</h2><div id="labParams">${fields||'<p class="muted">This operation has no parameters.</p>'}</div></section></div>
      <p id="labError" class="warning" role="alert" hidden></p>
      <div id="labResult"></div>
      <div class="row"><h2>Products and lineage</h2><span class="badge">${state.products.length}</span></div>
      <div id="labProducts"></div></div>`;
    $id('labMethod').value=state.method;
    $id('labMethod').onchange=e=>{state.method=e.target.value;state.error='';state.result=null;labView()};
    renderSources(available);
    for(const def of definitions[method.id]||[]){
      const input=$id('lab-'+def.id);
      if(!input)continue;
      if(def.type==='check')input.onchange=()=>setParam(def.id,input.checked);
      else input.oninput=()=>setParam(def.id,input.value);
      if(state.params[def.id]===undefined)setParam(def.id,def.type==='check'?(def.default||false):def.default??'');
    }
    $id('labSources').onchange=e=>{
      const key=e.target.dataset.labSource;if(!key)return;
      if(e.target.checked)state.selected.add(key);else state.selected.delete(key);
      $id('labError').hidden=true;
    };
    $id('labRun').onclick=()=>{
      try{runOperation(state.method,[...state.selected],state.params)}catch(error){state.result=null;state.error=error.message}
      $id('labError').textContent=state.error;$id('labError').hidden=!state.error;
      if(state.error)$id('labResult').innerHTML='<p class="muted">Run an operation to see a simulated report and product.</p>';
      else renderResult();
    };
    $id('labProducts').onclick=e=>{
      const open=e.target.dataset.open,replay=e.target.dataset.replay,reconstruct=e.target.dataset.reconstruct;
      if(open){const product=state.products.find(p=>p.id===open);if(product){openDoc(product);showTab('lab')}}
      if(replay){
        const product=state.products.find(p=>p.id===replay);
        if(product){
          try{runOperation(product.lab.method,product.lab.parentKeys,product.lab.params);
            $id('labError').hidden=true;renderResult();toast('Replayed '+product.lab.operation+'.')}
          catch(error){$id('labError').textContent=error.message;$id('labError').hidden=false}
        }
      }
      if(reconstruct){
        const product=state.products.find(p=>p.id===reconstruct);
        if(product){
          try{
            const missing=product.lab.parentKeys.filter(key=>!records().some(r=>r.key===key));
            if(missing.length)throw Error('No snapshot for parent '+missing[0]+'.');
            runOperation(product.lab.method,product.lab.parentKeys,product.lab.params);
            $id('labError').hidden=true;renderResult();toast('Reconstructed '+product.lab.operation+'.');
          }catch(error){$id('labError').textContent=error.message;$id('labError').hidden=false}
        }
      }
    };
    renderResult();renderProducts();
  };
})();
