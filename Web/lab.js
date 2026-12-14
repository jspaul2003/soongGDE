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
    EcoRI:{site:'GAATTC',top:1,bottom:5},
    BamHI:{site:'GGATCC',top:1,bottom:5},
    HindIII:{site:'AAGCTT',top:1,bottom:5},
    NotI:{site:'GCGGCCGC',top:2,bottom:6},
    XhoI:{site:'CTCGAG',top:1,bottom:5},
    SalI:{site:'GTCGAC',top:1,bottom:5},
    XbaI:{site:'TCTAGA',top:1,bottom:5,methyl:['dam']},
    SpeI:{site:'ACTAGT',top:1,bottom:5},
    NheI:{site:'GCTAGC',top:1,bottom:5},
    NcoI:{site:'CCATGG',top:1,bottom:5},
    NdeI:{site:'CATATG',top:2,bottom:4},
    PstI:{site:'CTGCAG',top:5,bottom:1},
    SbfI:{site:'CCTGCAGG',top:6,bottom:2},
    KpnI:{site:'GGTACC',top:5,bottom:1},
    SphI:{site:'GCATGC',top:5,bottom:1},
    AatII:{site:'GACGTC',top:5,bottom:1},
    SacI:{site:'GAGCTC',top:5,bottom:1},
    EcoRV:{site:'GATATC',top:3,bottom:3},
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
  function nucleotideSequence(text,allowEmpty=false){
    const letters=String(text||'').replace(/\s/g,'').toUpperCase();
    if((!allowEmpty&&!letters)||/[^ACGTURYSWKMBDHVN]/.test(letters))
      throw Error('Use an ungapped nucleotide sequence containing only IUPAC nucleotide letters.');
    return letters.replaceAll('U','T');
  }
  function integerParam(value,fallback,min,max,label){
    const number=value==null?fallback:Number(value);
    if(value===''||!Number.isInteger(number)||number<min||number>max)
      throw Error(label+' must be a whole number from '+min+' to '+max+'.');
    return number;
  }
  function rc(text){
    return [...String(text||'').toUpperCase()].reverse().map(c=>comp[c]??'N').join('');
  }
  function pair(a,b){return a.toUpperCase()===b.toUpperCase()}
  function matchesTemplate(template,oligo,maxMismatch=0){
    template=template.toUpperCase();oligo=oligo.toUpperCase();
    if(!oligo.length||oligo.length>template.length)return [];
    maxMismatch=integerParam(maxMismatch,0,0,oligo.length,'Allowed mismatches');
    if(template.length*oligo.length>20000000)throw Error('Sequence matching exceeds 20 million base comparisons; use a smaller target or shorter pattern.');
    const hits=[];
    for(let i=0;i<=template.length-oligo.length;i++){
      let mismatch=0;
      for(let j=0;j<oligo.length;j++){
        const a=template[i+j],b=oligo[j];
        if(!matchesLetter(a,b)&&++mismatch>maxMismatch)break;
      }
      if(mismatch<=maxMismatch){
        if(hits.length===50000)throw Error('Sequence matching exceeds 50,000 hits; use a more specific pattern or smaller target.');
        hits.push({position:i,mismatch});
      }
    }
    return hits.sort((a,b)=>a.mismatch-b.mismatch||a.position-b.position);
  }
  function matchesLetter(template,oligo){
    const a=iupac[template],b=iupac[oligo];
    return !!a&&!!b&&[...a].some(base=>b.includes(base));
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
    const seq=nucleotideSequence(sequence),L=enzyme.site.length,n=seq.length;
    if(n<L)return [];
    const hay=circular?seq+seq.slice(0,L-1):seq,sites=[],seen=new Set();
    for(const strand of [1,-1]){
      const probe=strand===1?enzyme.site:rc(enzyme.site);
      for(let i=0;i<=hay.length-L;i++){
        // Unresolved template bases do not establish a restriction site.
        if(hay.slice(i,i+L)!==probe)continue;
        const t=enzyme.top,b=enzyme.bottom;
        // Reversing the recognition site also exchanges the two strands.
        const rawCuts=strand===1?[i+t,i+b]:[i+L-b,i+L-t];
        if(!circular&&rawCuts.some(x=>x<0||x>n))continue;
        const cuts=circular?rawCuts.map(x=>wrap(n,x)):rawCuts;
        const start=wrap(n,i),sameSite=rc(enzyme.site)===enzyme.site,key=start+':'+(sameSite?'same':strand);
        if(!seen.has(key)){
          if(sites.length===10000)throw Error('Restriction calculations support at most 10,000 sites per enzyme.');
          seen.add(key);
          sites.push({enzyme:name,start,strand,cuts,overhang:overhangFor(seq,rawCuts,circular)});
        }
      }
    }
    return sites.sort((a,b)=>a.start-b.start||b.strand-a.strand);
  }
  function overhangFor(seq,cuts,circular){
    const [top,bottom]=cuts,width=Math.abs(top-bottom),start=Math.min(top,bottom);
    const letters=circular?Array.from({length:width},(_,i)=>seq[wrap(seq.length,start+i)]).join(''):seq.slice(start,start+width);
    return {type:width?(top<bottom?"5'":"3'"):'blunt',letters};
  }
  function canonicalOverhang(name){
    const e=enzymes[name],width=Math.abs(e.top-e.bottom);
    if(e.top>e.site.length||e.bottom>e.site.length)return {type:'variable',letters:'N'.repeat(width)};
    const start=Math.min(e.top,e.bottom),letters=e.site.slice(start,start+width);
    return {type:width?(e.top<e.bottom?"5'":"3'"):'blunt',letters};
  }
  function methylBlocks(seq,site,name,circular=false){
    // Currently model the known Dam overlap of XbaI, including flanking bases.
    if(name!=='XbaI')return false;
    const at=position=>circular?seq[wrap(seq.length,position)]:(seq[position]||'');
    return at(site.start-2)+at(site.start-1)==='GA'||at(site.start+6)+at(site.start+7)==='TC';
  }
  function cutPositions(sequence,names,circular,methylation=false){
    const seq=nucleotideSequence(sequence),points=new Set();
    for(const name of names)for(const site of scanSites(seq,name,circular)){
      if(methylation&&methylBlocks(seq,site,name,circular))continue;
      points.add(site.cuts[0]);
    }
    const cuts=[...points].sort((a,b)=>a-b);
    return {seq,cuts};
  }
  function fragmentReport(seq,circular,start,end,enzymesUsed=[],uncut=false){
    const letters=circular?sliceWrap(seq,start,end):seq.slice(start,end),size=letters.length;
    return {letters,size,start,end,circular:!!uncut,enzymes:enzymesUsed,sequence:letters};
  }
  function digest(sequence,circular,names,methylation=false){
    if(!names.length||names.some(n=>!enzymes[n]))throw Error('Select one or more supported enzymes.');
    const cleanNames=[...new Set(names)];
    const {seq,cuts}=cutPositions(sequence,cleanNames,circular,methylation);
    let fragments=[];
    if(circular){
      if(!cuts.length)fragments=[fragmentReport(seq,true,0,seq.length,cleanNames,true)];
      else for(let i=0;i<cuts.length;i++)fragments.push(fragmentReport(seq,true,cuts[i],cuts[(i+1)%cuts.length],cleanNames));
      if(cuts.length===1){
        fragments[0].letters=fragments[0].sequence=seq.slice(cuts[0])+seq.slice(0,cuts[0]);
      }
    }else{
      const points=[0,...cuts.filter(x=>x>0&&x<seq.length),seq.length];
      for(let i=0;i<points.length-1;i++)fragments.push(fragmentReport(seq,false,points[i],points[i+1],cleanNames));
    }
    fragments=fragments.filter(f=>f.size>0).sort((a,b)=>b.size-a.size);
    return {fragments,sites:cleanNames.flatMap(name=>scanSites(seq,name,circular)),length:seq.length};
  }
  function sites(sequence,circular=false,methylation=true){
    const seq=nucleotideSequence(sequence),rows=[];
    for(const name of enzymeNames)for(const site of scanSites(seq,name,circular)){
      const blocked=methylation&&methylBlocks(seq,site,name,circular);
      rows.push({enzyme:name,...site,blocked});
      if(rows.length>10000)throw Error('Restriction-site reports support at most 10,000 sites.');
    }
    return rows.sort((a,b)=>a.start-b.start||a.enzyme.localeCompare(b.enzyme));
  }
  function methylationSites(sequence){
    const seq=nucleotideSequence(sequence),rows=[];
    for(const [name,motif,note] of [['dam','GATC','Methylation may block enzymes sensitive to Dam'],
      ['dcm','CCAGG','Methylation may block enzymes sensitive to Dcm'],['dcm','CCTGG','Methylation may block enzymes sensitive to Dcm'],
      ['CpG','CG','Common CpG methylation target']])
      for(let at=seq.indexOf(motif);at>=0;at=seq.indexOf(motif,at+1)){
        if(rows.length===10000)throw Error('Methylation motif reports support at most 10,000 resolved sites.');
        rows.push({system:name,position:at+1,motif,note});
      }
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
      return parts.map(x=>nucleotideSequence(x));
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
    const first=Math.max(frame,frame+3*Math.floor((changedStart-frame)/3));
    for(let start=first;start<original.length&&start<=changedEnd;start+=3){
      const end=Math.min(original.length,start+3);
      if(end<changedStart+1||start>changedEnd)continue;
      const originalCodon=original.slice(start,end),candidateCodon=candidate.slice(start,end);
      if(originalCodon===candidateCodon)continue;
      if(!/^[ACGT]{3}$/.test(originalCodon)||!/^[ACGT]{3}$/.test(candidateCodon))return false;
      const a=translate(originalCodon),b=translate(candidateCodon);
      if(a!==b)return false;
    }
    return true;
  }
  function substitutions(text,from,to,limit=1){
    const seq=nucleotideSequence(text),out=[];
    limit=integerParam(limit,1,1,3,'Maximum substitutions');
    if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<from||to>seq.length)
      throw Error('Substitution interval must lie within the sequence.');
    if(seq.length>4096||to-from>8)throw Error('Substitution enumeration supports at most eight positions in a 4,096-letter context.');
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
    const sequence=nucleotideSequence(seq);
    maxEdits=integerParam(maxEdits,1,1,3,'Maximum substitutions');
    if(![-1,0,1,2].includes(frame))throw Error('Choose frame -1 (unconstrained), 0, 1 or 2.');
    if(!['add','remove'].includes(mode))throw Error('Choose Add or Remove for site modification.');
    if(!enzymes[enzymeName])throw Error('Unknown enzyme.');
    const L=enzymes[enzymeName].site.length;
    if(mode==='remove'){
      const hits=scanSites(sequence,enzymeName,false);
      if(!hits.length)return {sequence,changed:false};
      const site=hits[0],start=site.start,end=start+L;
      // Only the site and its overlapping codons are needed to choose edits.
      // Enumerating thousands of whole plasmid/genome copies can exhaust memory.
      const contextStart=Math.max(0,start-2),contextEnd=Math.min(sequence.length,end+2);
      const context=sequence.slice(contextStart,contextEnd),localStart=start-contextStart,localEnd=end-contextStart;
      const localFrame=frame<0?-1:wrap(3,frame-contextStart),patterns=[enzymes[enzymeName].site,rc(enzymes[enzymeName].site)];
      const options=substitutions(context,localStart,localEnd,maxEdits)
        .map(candidate=>({candidate,edits:[...candidate].filter((x,i)=>x!==context[i]).length}))
        .sort((a,b)=>a.edits-b.edits);
      const chosen=options.find(({candidate})=>!patterns.includes(candidate.slice(localStart,localEnd))&&
        (frame<0||silentInFrame(context,candidate,localStart,localEnd-1,localFrame)));
      if(!chosen)return {sequence,changed:false};
      const modified=chosen.candidate.slice(localStart,localEnd);
      return {sequence:sequence.slice(0,start)+modified+sequence.slice(end),changed:true,start,end,
        original:sequence.slice(start,end),modified,edits:chosen.edits,silent:frame>=0};
    }
    const target=normalize(enzymes[enzymeName].site);
    if(target.length!==L)throw Error('The target restriction site has the wrong length.');
    let best=null;
    for(let start=0;start+L<=sequence.length;start++){
      const edits=[...target].filter((x,i)=>x!==sequence[start+i]).length;
      if(edits===0||edits>maxEdits)continue;
      const modified=target,candidate=sequence.slice(0,start)+modified+sequence.slice(start+L);
      if(frame>=0&&!silentInFrame(sequence,candidate,start,start+L-1,frame))continue;
      if(!best||edits<best.edits)best={sequence:candidate,start,end:start+L,edits,
        original:sequence.slice(start,start+L),modified,silent:frame>=0};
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
      notes:['Illustrative sequence splicing with synthetic att motifs; this is not a validated Gateway reaction predictor.',
        'Input sites: '+fmt(left.end-left.start)+' and '+fmt(donorRight.end-donorLeft.start)+' bp.',
        'Verify full-length att-site architecture and reading frame before synthesis.']};
  }
  function findAttSites(sequence,pattern){
    return matchesTemplate(normalize(sequence),pattern)
      .map(hit=>({start:hit.position,end:hit.position+pattern.length}));
  }

  function sourceRecord(record,index=0){
    const letters=nucleotideSequence(record.letters);
    if(record.units==='aa'||!['bp','nt'].includes(record.units)&&['Protein','GenPept'].includes(record.kind))
      throw Error('Use a nucleotide record for this operation.');
    return {key:record.key,label:record.label,sequence:normalize(letters),
      circular:!!record.circular,name:record.title||record.name||record.label||('Source '+(index+1)),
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
    const seq=vector.sequence,insertSeq=reverseInput(params.reverse)?rc(insert.sequence):insert.sequence;
    const boundaries=(sequence,circular,isVector)=>{
      const a=scanSites(sequence,left,circular),b=left===right?a:scanSites(sequence,right,circular);
      if(left===right){
        if(isVector&&circular&&a.length===1)return [a[0],a[0]];
        if(a.length!==2)throw Error('Using one enzyme requires exactly two sites per record, or one site in a circular vector.');
        return a.slice().sort((x,y)=>x.cuts[0]-y.cuts[0]);
      }
      if(a.length!==1||b.length!==1)throw Error('Each cloning enzyme must cut each record exactly once.');
      return [a[0],b[0]];
    };
    let [vectorLeft,vectorRight]=boundaries(seq,vector.circular,true);
    let [insertLeft,insertRight]=boundaries(insertSeq,insert.circular,false);
    // On a linear vector, preserve the order of its physical left/right arms.
    if(!vector.circular&&vectorLeft.cuts[0]>vectorRight.cuts[0]){
      [vectorLeft,vectorRight]=[vectorRight,vectorLeft];
      [insertLeft,insertRight]=[insertRight,insertLeft];
    }
    const start=vectorLeft.cuts[0],end=vectorRight.cuts[0];
    const insertStart=insertLeft.cuts[0],insertEnd=insertRight.cuts[0];
    if(!insert.circular&&insertStart>=insertEnd)
      throw Error('The insert sites are in the wrong order. Reverse-complement the insert or change the enzyme order.');
    if(insertStart===insertEnd)throw Error('The insert must have two distinct cut positions.');
    const compatible=(a,b)=>a.overhang.type===b.overhang.type&&a.overhang.letters===b.overhang.letters;
    if(!compatible(vectorLeft,insertLeft)||!compatible(vectorRight,insertRight))
      throw Error('The digested vector and insert ends are incompatible.');
    const carried=insert.circular?sliceWrap(insertSeq,insertStart,insertEnd):insertSeq.slice(insertStart,insertEnd);
    const backbone=vector.circular?(start===end?seq.slice(end)+seq.slice(0,start):sliceWrap(seq,end,start)):seq.slice(0,start)+seq.slice(end);
    const at=vector.circular?backbone.length:start;
    const product=vector.circular?backbone+carried:seq.slice(0,start)+carried+seq.slice(end);
    return {name:vector.name+' + '+shortWord(insert.name),sequence:product,circular:vector.circular,
      operation:'Restriction cloning',parents:[vector.name,insert.name],
      features:[feature(reverseInput(params.reverse)?'Reverse-oriented insert':'Inserted sequence','insert',at+1,at+carried.length,reverseInput(params.reverse)?2:1)],
      notes:['Cut with '+left+' and '+right+'.','Vector backbone '+fmt(backbone.length)+' bp; insert '+fmt(carried.length)+' bp.',
        'Both digested junctions have matching overhang sequences and end types.']};
  }
  function reverseInput(value){return [true,'true',1,'1','yes','on'].includes(value)}
  function shortWord(text,n=48){return String(text).slice(0,n)}

  function overlap(records,selected,params,circular=reverseInput(params.circularize),min=+params.minOverlap||20){
    min=integerParam(params.minOverlap??min,20,1,200000,'Minimum overlap');
    if(selected.length<2)throw Error('Select at least two fragments.');
    if(selected.length>32)throw Error('Overlap assembly supports at most 32 fragments.');
    const items=selected.map((key,i)=>pickSource(records,key,'fragment '+(i+1)));
    if(items.some(r=>r.sequence.length>200000))throw Error('Use fragments of up to 200,000 letters each.');
    if(items.reduce((sum,item)=>sum+item.sequence.length,0)>2000000)throw Error('Overlap assembly supports at most 2,000,000 input letters.');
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
    if(circular&&closing>=joined.length)throw Error('The overlaps do not define a nonempty circular product.');
    if(circular)joined=joined.slice(0,joined.length-closing);
    return {name:items[0].name+' assembly',sequence:joined,circular,
      operation:(params.methodLabel||'Overlap assembly'),parents:items.map(r=>r.name),
      features:positions.map(p=>feature(p.name,'assembly_part',p.length>=joined.length?1:wrap(joined.length,p.start)+1,
        p.length>=joined.length?joined.length:wrap(joined.length,p.start+p.length-1)+1,1)),
      notes:['Exact suffix/prefix assembly with a minimum overlap of '+min+' letters.',
        ...(circular?['A '+closing+'-letter overlap closes the molecule.']:['Assembled as a linear molecule.'])]};
  }
  function largestOverlap(a,b,min){
    // KMP prefix matching avoids quadratic suffix/prefix comparisons.
    const limit=Math.min(a.length,b.length),prefix=b.slice(0,limit),failure=new Uint32Array(limit);
    for(let i=1,j=0;i<limit;i++){
      while(j&&prefix[i]!==prefix[j])j=failure[j-1];
      if(prefix[i]===prefix[j])j++;
      failure[i]=j;
    }
    let matched=0;
    for(let i=a.length-limit;i<a.length;i++){
      while(matched&&(matched===limit||a[i]!==prefix[matched]))matched=failure[matched-1];
      if(a[i]===prefix[matched])matched++;
    }
    return matched>=min?matched:0;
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
      notes:['Vector is represented as linear at the insertion point.','Mode: '+mode+'.',
        'Sequence concatenation only: terminal A/T or G/C bases, topoisomerase chemistry, and end compatibility are not inferred.']};
  }
  function typeIIAssembly(records,selected,params){
    const enzyme=params.enzyme||'BsaI';
    if(!['BsaI','BsmBI','Esp3I','BbsI'].includes(enzyme))throw Error('Choose a supported Type IIS enzyme.');
    if(selected.length<2)throw Error('Select at least two donor fragments.');
    const items=selected.map((key,i)=>pickSource(records,key,'fragment '+(i+1))),parts=[];
    const circular=reverseInput(params.circularize);
    const overhangs=checkAdjacentOverhangs(overhangList(params.overhangs,items.length),circular);
    for(const [index,item] of items.entries()){
      let seq=item.sequence,sites=scanSites(seq,enzyme,item.circular);
      if(sites.length!==2||sites[0].strand===sites[1].strand)
        throw Error('Each donor needs exactly two inward-facing '+enzyme+' sites and no internal sites.');
      if(item.circular){
        const origin=sites.find(site=>site.strand===1).start;
        seq=seq.slice(origin)+seq.slice(0,origin);
        sites=scanSites(seq,enzyme,false);
      }
      if(sites.length!==2||sites[0].strand!==1||sites[1].strand!==-1||sites[0].cuts[1]>sites[1].cuts[0])
        throw Error('The '+enzyme+' sites must flank the donor core and cut inward without overlapping.');
      const [left,right]=sites,actual=[left.overhang.letters,right.overhang.letters];
      if(actual.some((letters,i)=>letters!==overhangs[index][i]))
        throw Error('Entered overhangs do not match the sequence-derived ends of fragment '+(index+1)+'.');
      parts.push(seq.slice(left.cuts[0],right.cuts[0]));
    }
    const joined=parts.join('');
    if(scanSites(joined,enzyme,circular).length)
      throw Error('The assembled junctions retain or create a '+enzyme+' site.');
    return {name:'Type IIS assembly',sequence:joined,circular,operation:'Golden Gate assembly',
      parents:items.map(r=>r.name),features:parts.map((part,i)=>{
        const start=parts.slice(0,i).reduce((n,x)=>n+x.length,0)+1;
        return feature(items[i].name,'assembly_part',start,start+part.length-1,1);
      }),
      notes:['Recognition sites for '+enzyme+' are removed; the top strands between their cuts are joined in order.',
        'Sequence-derived overhangs validated as '+overhangs.map(([l,r])=>l+'→'+r).join('; ')+'.',
        ...(circular?['The last overhang closes the circular molecule.']:['The linear product retains its terminal cohesive ends.'])]};
  }
  function modifySite(records,selected,params){
    const r=pickSource(records,selected[0],'sequence'),enzyme=params.enzyme;
    if(!enzymes[enzyme])throw Error('Choose a supported enzyme.');
    const mode=String(params.mode??'remove').toLowerCase();
    const maxEdits=integerParam(params.maxEdits,1,1,3,'Maximum substitutions');
    const frame=integerParam(params.frame,-1,-1,2,'Reading frame');
    const changed=modifySiteSequence(r.sequence,enzyme,mode,maxEdits,frame);
    if(!changed.changed)throw Error(mode==='remove'?'No editable site found.':'No close site can be created with this edit limit.');
    const rows=[[mode,fmt(changed.start+1),changed.original,changed.modified,changed.edits,changed.silent?'Yes':'No']];
    return {name:r.name+' '+mode+' '+enzyme,sequence:changed.sequence,circular:r.circular,
      operation:'Restriction site modification',parents:[r.name],
      features:[feature(enzyme+' site '+mode,mode==='add'?'misc_binding':'misc_feature',changed.start+1,changed.end,1)],
      report:{title:'Site modification',metrics:[[1,'Site']],rows,columns:['Mode','Position','Original','Modified','Edits','Silent']},
      notes:['The edited region is '+fmt(changed.end-changed.start)+' bp.','Silent means codons overlapping the edit retain the same translation.']};
  }
  function silentMutations(records,selected,params){
    const r=pickSource(records,selected[0],'sequence'),seq=r.sequence;
    const orfRows=orfs([{key:r.key,letters:seq,title:r.name,circular:r.circular}],[r.key],{minAA:1});
    if(!orfRows.data.length)throw Error('No ORF is available for silent mutation design.');
    const index=Number(params.orfIndex??1)-1;
    if(!Number.isInteger(index)||index<0||index>=orfRows.data.length)throw Error('Choose an available one-based ORF number.');
    const chosen=orfRows.data[index];
    const text=chosen.strand===1?seq:rc(seq),host=hosts[params.host]?params.host:'E. coli';
    const limit=Number(params.maxChanges??10);
    if(!Number.isInteger(limit)||limit<0)throw Error('Maximum codon changes must be a nonnegative integer.');
    let changed=0,rows=[];
    const out=[...text];
    for(let i=chosen.strandStart;i+2<=chosen.strandEnd&&changed<limit;i+=3){
      const aa=translate(text.slice(i,i+3)),original=text.slice(i,i+3);
      const options=(synonyms[aa]||[]).filter(c=>c!==original&&(!params.keepStops||aa!=='*'));
      if(!options.length)continue;
      const next=options.find(c=>c===hosts[host][aa])??options[0];
      if(next===original)continue;
      out.splice(i,3,...next);changed++;
      rows.push([fmt(chosen.strand===1?i+1:seq.length-i-2),original,next,aa,host]);
    }
    const product=chosen.strand===1?out.join(''):rc(out.join(''));
    return {name:r.name+' silent mutations',sequence:product,circular:r.circular,
      operation:'Silent mutation design',parents:[r.name],
      features:[feature('Silently varied CDS','CDS',chosen.start+1,chosen.end+1,chosen.strand===1?1:2)],
      report:{title:'Silent codon changes',metrics:[[changed,'Changed codons']],
        rows:rows.slice(0,200),columns:['Codon position','Original','Modified','Amino acid','Host']},
      notes:['Translation of the selected ORF is unchanged; other sequence letters are retained. Coordinates use the forward source sequence.']};
  }
  function applyEdits(records,selected,params){
    const r=pickSource(records,selected[0],'sequence'),seq=r.sequence;
    const rows=[];
    let text=seq;
    const kind=String(params.kind||'insert').toLowerCase();
    if(!['insert','delete','substitute'].includes(kind))throw Error('Choose Insert, Delete or Substitute.');
    const position=Number(params.position??1);
    if(!Number.isInteger(position)||position<1||position>text.length+(kind==='insert'?1:0))
      throw Error('Enter a position within the sequence (or immediately after it for insertion).');
    if(kind==='delete'){
      const length=Number(params.length??1);
      if(!Number.isInteger(length)||length<1||position+length-1>text.length)throw Error('Enter a deletion length that fits in the sequence.');
      const removed=text.slice(position-1,position-1+length);
      text=text.slice(0,position-1)+text.slice(position-1+length);
      rows.push(['Delete',fmt(position),removed,'—',fmt(length)]);
    }else if(kind==='substitute'){
      const letters=nucleotideSequence(params.letters);
      if(!letters||position+letters.length-1>text.length)throw Error('Enter replacement letters that fit in the sequence.');
      const original=text.slice(position-1,position-1+letters.length);
      text=text.slice(0,position-1)+letters+text.slice(position-1+letters.length);
      rows.push(['Substitute',fmt(position),original,letters,fmt(letters.length)]);
    }else{
      const letters=nucleotideSequence(params.letters);
      if(!letters)throw Error('Enter letters to insert.');
      text=text.slice(0,position-1)+letters+text.slice(position-1);
      rows.push(['Insert',fmt(position),'—',letters,fmt(letters.length)]);
    }
    return {name:r.name+' edited',sequence:text,circular:r.circular,operation:'Insertion/deletion modeling',
      parents:[r.name],features:text.length?[feature(kind+' at '+fmt(position),'edited_sequence',Math.min(text.length,position),
        Math.min(text.length,position+(kind==='delete'?1:normalize(params.letters).length)-1),1)]:[],
      report:{title:'Applied edit',metrics:[[text.length,'Result bp']],rows,columns:['Operation','Position','Removed','Added','Length']},
      notes:['Downstream coordinates shift after insertion or deletion.']};
  }
  function codonOptimize(records,selected,params){
    const r=pickSource(records,selected[0],'coding sequence'),seq=r.sequence;
    if(seq.length>1000000)throw Error('Codon recoding supports at most 1,000,000 input letters.');
    const host=hosts[params.host]?params.host:'E. coli',frame=Number(params.frame??0);
    if(!Number.isInteger(frame)||frame<0||frame>2)throw Error('Choose reading frame 0, 1 or 2.');
    let out=seq.slice(0,frame),changed=0,rows=[];
    for(let i=frame;i<seq.length;i+=3){
      const original=seq.slice(i,i+3);
      const aa=translate(original),target=hosts[host][aa];
      const next=aa==='X'?original:target;
      if(next!==original)changed++;
      out+=next;
      if(rows.length<200)rows.push([original,next,aa,next===original?'Same':'Changed']);
    }
    return {name:r.name+' codon optimized',sequence:out,circular:r.circular,operation:'Codon optimization',
      parents:[r.name],features:out.length>frame?[feature('Recoded sequence','CDS',frame+1,out.length,1)]:[],
      report:{title:'Codon optimization',metrics:[[changed,'Changed codons']],
        rows:rows.slice(0,200),columns:['Original codon','Modified codon','Amino acid','Change']},
      notes:['Preset: '+host+'. Ambiguous and incomplete codons and letters before the selected frame are retained.',
        'Uses a fixed codon lookup; no reference codon frequencies or expression model are available, so CAI is not calculated.',
        'Up to 1,000,000 input letters are recoded; the table shows the first 200 codons.']};
  }
  function syntheticConstruct(records,selected,params){
    const protein=String(params.protein||'').toUpperCase().replace(/\s/g,'');
    const host=hosts[params.host]?params.host:'E. coli';
    let coding=reverseTranslate([],[],{...params,host}).sequence;
    const avoid=[...new Set(String(params.avoidEnzymes||'').split(/[\s,;]+/).filter(Boolean))];
    if(avoid.some(name=>!enzymes[name]))throw Error('Choose supported enzymes to avoid.');
    if(avoid.length&&coding.includes('N'))throw Error('Resolve ambiguous protein residues before removing restriction sites.');
    const prefix=nucleotideSequence(params.prefix,true),suffix=nucleotideSequence(params.suffix,true);
    let product=prefix+coding+suffix;
    let comparisons=0;
    const hits=text=>avoid.flatMap(name=>[...new Set([enzymes[name].site,rc(enzymes[name].site)])]
      .flatMap(pattern=>{
        comparisons+=text.length*pattern.length;
        if(comparisons>20000000)throw Error('Synonymous site removal exceeds 20 million base comparisons; use a shorter construct or fewer avoided sites.');
        return matchesTemplate(text,pattern).map(hit=>({start:hit.position,end:hit.position+pattern.length,name}));
      }));
    let remaining=hits(product),steps=0;
    while(remaining.length){
      if(++steps>200)throw Error('Too many restriction sites for this synonymous recoding search.');
      let next=null;
      // Recode only complete CDS codons touching a site; flanks stay unchanged.
      for(const hit of remaining){
        const first=Math.max(0,Math.floor((hit.start-prefix.length)/3)*3);
        for(let i=first;i<coding.length&&prefix.length+i<hit.end&&!next;i+=3){
          const original=coding.slice(i,i+3),aa=translate(original);
          for(const codon of synonyms[aa]||[]){
            if(codon===original)continue;
            const candidate=coding.slice(0,i)+codon+coding.slice(i+3);
            const full=prefix+candidate+suffix,found=hits(full);
            if(found.length<remaining.length){next={coding:candidate,product:full,hits:found};break}
          }
        }
        if(next)break;
      }
      if(!next)throw Error('Cannot remove all requested sites with this synonymous recoding search while preserving the protein and flanks.');
      coding=next.coding;product=next.product;remaining=next.hits;
    }
    return {name:'Synthetic construct',sequence:product,circular:false,operation:'Synthetic construct design',
      parents:[],features:[feature('Synthetic CDS','CDS',prefix.length+1,prefix.length+coding.length,1)],
      report:{title:'Synthetic construct',metrics:[[protein.length,'Residues'],[product.length,'Construct bp']],
        rows:[['Host',host],['Prefix',prefix||'—'],['CDS',coding],['Suffix',suffix||'—']],
        columns:['Component','Value']},
      notes:['Codons start from the fixed '+host+' preset. Restriction-site removal uses synonymous codon substitutions and preserves the requested protein.',
        'The bounded greedy search may reject constructs requiring coordinated changes; unresolved residues use NNN.']};
  }
  function sequenceAssembly(records,selected,params){
    if(selected.length<2)throw Error('Select at least two reads or fragments.');
    if(selected.length>32)throw Error('Sequence assembly supports at most 32 reads.');
    const items=selected.map((key,i)=>pickSource(records,key,'read '+(i+1)));
    if(items.reduce((sum,item)=>sum+item.sequence.length,0)>250000)throw Error('Sequence assembly supports at most 250,000 input letters.');
    const minOverlap=integerParam(params.minOverlap,20,1,1000,'Minimum overlap');
    const maxMismatch=integerParam(params.maxMismatch,0,0,20,'Overlap mismatches');
    const budget={remaining:20000000};
    let blocks=items.map(r=>({sequence:r.sequence,name:r.name}));
    const merges=[];
    while(blocks.length>1){
      let best=null;
      for(let i=0;i<blocks.length;i++)for(let j=0;j<blocks.length;j++){
        if(i===j)continue;
        const overlap=bestOverlap(blocks[i].sequence,blocks[j].sequence,minOverlap,maxMismatch,budget);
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
      notes:['Greedy forward-orientation overlap assembly. Conflicting overlap bases become N; read quality and coverage are not modeled.',
        'Limited to 32 reads, 250,000 input letters and 20 million base comparisons.']};
  }
  function bestOverlap(a,b,minOverlap,maxMismatch,budget){
    const limit=Math.min(a.length,b.length,2000);
    for(let size=limit;size>=minOverlap;size--){
      const left=a.slice(-size),right=b.slice(0,size);let mismatches=0;
      for(let i=0;i<size;i++){
        if(--budget.remaining<0)throw Error('Sequence assembly exceeds 20 million base comparisons; use fewer or shorter reads.');
        if(left[i]!==right[i]&&++mismatches>maxMismatch)break;
      }
      if(mismatches<=maxMismatch)return {size,mismatches,matches:size-mismatches};
    }
    return null;
  }
  function overlapConsensus(a,b){
    return [...a].map((x,i)=>x===b[i]?x:'N').join('');
  }
  function bindingHits(sequence,oligo,maxMismatch,circular=false){
    if(!sequence.length||oligo.length>sequence.length)return [];
    const searchable=circular?sequence+sequence.slice(0,oligo.length-1):sequence;
    if(searchable.length*oligo.length>20000000)throw Error('Primer matching exceeds 20 million base comparisons; use a smaller target or shorter oligo.');
    return matchesTemplate(searchable,oligo,maxMismatch).filter(hit=>hit.position<sequence.length);
  }
  function primerPairs(template,f,r,maxMismatch){
    const pairs=[],seen=new Set(),n=template.sequence.length;
    let comparisons=0,forwardCount=0,reverseCount=0;
    for(const strand of [1,-1]){
      const sequence=strand===1?template.sequence:rc(template.sequence);
      const forwardHits=bindingHits(sequence,f.binding,maxMismatch,template.circular);
      const reverseHits=bindingHits(sequence,rc(r.binding),maxMismatch,template.circular);
      forwardCount+=forwardHits.length;reverseCount+=reverseHits.length;
      comparisons+=forwardHits.length*reverseHits.length;
      if(comparisons>100000)throw Error('Too many primer-site pairs; use more specific primers or a smaller template.');
      for(const fh of forwardHits)for(const rh of reverseHits){
        let reverseStart=rh.position;
        if(template.circular&&reverseStart<fh.position+f.binding.length)reverseStart+=n;
        const end=reverseStart+r.binding.length,size=end-fh.position;
        // This model requires inward-facing, nonoverlapping binding intervals
        // and at most one trip around a circular template.
        if(reverseStart<fh.position+f.binding.length||template.circular&&size>n)continue;
        const regionStart=strand===1?fh.position:wrap(n,n-end);
        // Identical primers can describe the same physical product from both
        // strands. Different tails/substitutions can produce distinct ends.
        const key=regionStart+':'+size+':'+(f.full===r.full?'symmetric':strand);
        if(seen.has(key))continue;
        seen.add(key);
        const forwardPosition=strand===1?fh.position:wrap(n,n-fh.position-f.binding.length);
        const reversePosition=strand===1?rh.position:wrap(n,n-rh.position-r.binding.length);
        pairs.push({fh,rh,reverseStart,end,size,strand,sequence,forwardPosition,reversePosition});
      }
    }
    pairs.sort((a,b)=>(a.fh.mismatch+a.rh.mismatch)-(b.fh.mismatch+b.rh.mismatch)||
      a.size-b.size||a.fh.position-b.fh.position||a.rh.position-b.rh.position);
    return {forwardCount,reverseCount,pairs};
  }
  function pcrSpecificity(records,selected,params){
    if(selected.length<2)throw Error('Select a template plus one or more comparison records.');
    const f=primerParts(params,'forward'),r=primerParts(params,'reverse');
    const mismatches=integerParam(params.maxMismatch,0,0,8,'Allowed mismatches');
    const minSize=integerParam(params.minSize,50,10,1000000,'Minimum product size');
    const maxSize=integerParam(params.maxSize,5000,minSize,1000000,'Maximum product size');
    const rows=[],templates=selected.map(key=>pickSource(records,key,'template'));
    let products=0,intended=0;
    for(const [index,template] of templates.entries()){
      for(const hit of primerPairs(template,f,r,mismatches).pairs){
        const size=hit.size+f.tail.length+r.tail.length;
        if(size<minSize||size>maxSize)continue;
        products++;if(index===0)intended++;
        if(rows.length<300)rows.push([template.name,fmt(hit.forwardPosition+1),fmt(hit.reversePosition+1),fmt(size),hit.fh.mismatch,hit.rh.mismatch,
          hit.strand===1?'+':'−',hit.strand===1?'−':'+']);
      }
    }
    return {name:'PCR specificity report',sequence:'',circular:false,operation:'Amplification specificity',
      parents:templates.map(r=>r.name),features:[],
      report:{title:'Predicted amplification specificity',metrics:[[products,'Products'],[intended,'On first template']],
        rows,columns:['Template','Forward','Reverse','Size bp','F mismatches','R mismatches','Forward strand','Reverse strand']},
      notes:['Candidate products are evaluated across the selected sequence set, not a genome database.',
        'Both template orientations are searched. Binding positions use the stored record coordinates; strand columns give primer directions.',
        'Both primer sites must face inward without overlapping; circular products span at most one template length. Sizes include supplied tails.',
        'Mismatch counts do not model polymerase extension efficiency. Up to 300 candidate rows are shown.']};
  }
  function hybridization(records,selected,params){
    const template=pickSource(records,selected[0],'target'),probe=nucleotideSequence(params.probe);
    if(probe.length<8)throw Error('Enter a probe of at least 8 letters.');
    const mismatches=integerParam(params.maxMismatch,0,0,8,'Allowed mismatches');
    const stats=oligoTable(probe)[0],rows=[];
    for(const orientation of ['Forward','Reverse']){
      const query=orientation==='Forward'?probe:rc(probe);
      for(const hit of bindingHits(template.sequence,query,mismatches,template.circular).slice(0,100)){
        const penalty=hit.mismatch*2.5;
        rows.push([template.name,orientation,fmt(hit.position+1),hit.mismatch,
          (stats.tm-penalty).toFixed(1),(100*stats.gc).toFixed(0)+'%',stats.hairpin,stats.dimer]);
      }
    }
    return {name:'Hybridization report',sequence:'',circular:template.circular,operation:'Hybridization analysis',
      parents:[template.name],features:[],
      report:{title:'Hybridization candidates',metrics:[[rows.length,'Hits']],
        rows,columns:['Target','Orientation','Position','Mismatches','Tm °C','GC','Hairpin','Self-dimer']},
      notes:['Tm uses simple length/GC formulas with an illustrative 2.5 °C penalty per mismatch, not a nearest-neighbor model.',
        'Hairpin and self-dimer values are complementary-run lengths, not thermodynamic predictions. Salt, concentration and reaction conditions are not modeled.']};
  }
  function availableRecord(records,key){return records.find(r=>r.key===key)}

  function primerParts(params,kind){
    const binding=nucleotideSequence(params[kind+'Primer'],true);
    const tail=nucleotideSequence(params[kind+'Tail'],true);
    if(!binding)throw Error('Enter a '+kind.toLowerCase()+' primer binding sequence.');
    if(binding.length<10)throw Error('Use a '+kind.toLowerCase()+' primer binding sequence of at least 10 letters.');
    if([...binding+tail].some(base=>!nucleotides.includes(base)))throw Error('Primer sequences must contain only IUPAC nucleotide letters.');
    return {binding,tail,full:tail+binding};
  }
  function pcr(records,selected,params){
    const template=pickSource(records,selected[0],'template');
    const f=primerParts(params,'forward'),r=primerParts(params,'reverse');
    const maxMismatch=integerParam(params.maxMismatch,0,0,8,'Allowed mismatches');
    const {forwardCount,reverseCount,pairs}=primerPairs(template,f,r,maxMismatch);
    if(!forwardCount)throw Error('The forward primer does not bind within '+maxMismatch+' mismatches.');
    if(!reverseCount)throw Error('The reverse primer does not bind within '+maxMismatch+' mismatches.');
    if(!pairs.length)throw Error('No inward-facing, nonoverlapping primer pair fits the template.');
    const {fh,rh,reverseStart,end,strand,sequence,forwardPosition,reversePosition}=pairs[0];
    const extended=template.circular?sequence+sequence:sequence;
    // Both primers replace their binding intervals. The reverse primer is
    // written as its reverse complement on the displayed product strand.
    const product=f.full+extended.slice(fh.position+f.binding.length,reverseStart)+rc(r.full);
    const crossesOrigin=end>template.sequence.length;
    return {name:crossesOrigin?'Circular PCR product':'PCR product',sequence:product,circular:false,operation:'PCR simulation',
      parents:[template.name],features:[feature('Forward primer','primer_bind',1,f.full.length,1),
        feature('Amplicon','PCR_product',1,product.length,1),
        feature('Reverse primer','primer_bind',product.length-r.full.length+1,product.length,2)],
      notes:['Forward binding at '+fmt(forwardPosition+1)+' ('+(strand===1?'+':'−')+'), reverse at '+fmt(reversePosition+1)+' ('+(strand===1?'−':'+')+').',
        '5′ tails and primer substitutions are retained; the reverse primer is reverse-complemented in this strand.',
        'Selected the fewest-mismatch, then shortest product from '+fmt(pairs.length)+' inward-facing primer pair(s).',
        'Mismatches allowed: '+maxMismatch+'. Binding is a sequence-match model, not a prediction of amplification efficiency.',
        ...(crossesOrigin?['The product crosses the circular template origin.']:[])]};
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
      return primers.find(match);
    };
    const forward=find(params.fileForward,null),reverse=find(params.fileReverse,forward);
    if(!forward||!reverse)throw Error('Choose two saved primer names from the selected record.');
    const product=pcr([{key:template.key,letters:template.sequence,circular:template.circular,title:template.name}],
      [template.key],{...params,forwardPrimer:forward.sequence,reversePrimer:reverse.sequence,forwardTail:'',reverseTail:''});
    return {...product,name:template.name+' file PCR',operation:'File primer PCR',
      notes:['Forward saved primer: '+forward.name+'.','Reverse saved primer: '+reverse.name,...product.notes]};
  }
  function overlapPCR(records,selected,params){
    const assembled=overlap(records,selected,{...params,methodLabel:'Overlap extension PCR'},false);
    if(!params.forwardPrimer||!params.reversePrimer)return {...assembled,operation:'Overlap extension PCR'};
    const tempRecord={key:'lab-temporary',letters:assembled.sequence,circular:false,title:assembled.name};
    const result=pcr([tempRecord],[tempRecord.key],params);
    return {...result,operation:'Overlap extension PCR',parents:assembled.parents,notes:[...assembled.notes,...result.notes]};
  }

  function melting(seq){
    const s=nucleotideSequence(seq,true),length=s.length;
    if(!length)return {tm:0,gc:0,length};
    if(!/^[ACGT]+$/.test(s))throw Error('Tm estimates require resolved A/C/G/T oligo letters.');
    const gc=(s.match(/[GC]/g)||'').length,at=length-gc;
    return {length,gc:gc/length,tm:length<14?2*at+4*gc:64.9+41*(gc-16.4)/length};
  }
  function oligoTable(text){
    const rows=text.split(/\s*[;\n,]\s*/).map(s=>s.trim()).filter(Boolean).slice(0,100);
    return rows.map((seq,i)=>{
      if(normalize(seq).length>200)throw Error('Oligo structure heuristics support up to 200 letters per oligo.');
      const s=nucleotideSequence(seq),m=melting(s),runs=Math.max(...(s.match(/([ACGT])\1*/g)||['A']).map(x=>x.length),0);
      const homo=/^(.)\1+$/.test(s),hairpin=stemScore(s),dimer=suffixPrefix(s,s);
      return {name:'Oligo '+(i+1),sequence:s,length:m.length,gc:m.gc,tm:m.tm,runs,homo,hairpin,dimer};
    });
  }
  function stemScore(s){
    let best=0;
    for(let i=0;i<s.length-3;i++)for(let j=s.length-1;j>i+3;j--){
      let k=0;while(j-k-(i+k)-1>=3&&comp[s[i+k]]===s[j-k])k++;
      best=Math.max(best,k);
    }
    return best;
  }
  function suffixPrefix(a,b){
    const complement=rc(b);
    for(let n=Math.min(a.length,b.length);n>0;n--)if(complement.includes(a.slice(-n)))return n;
    return 0;
  }
  function designPrimers(records,selected,params){
    const template=pickSource(records,selected[0],'template'),seq=template.sequence;
    const start=integerParam(params.targetStart,1,1,seq.length,'Target start');
    const end=integerParam(params.targetEnd,start,start,seq.length,'Target end');
    const candidates=(side)=>{
      const list=[];
      const from=side==='forward'?start-1:end;
      for(let length=18;length<=26;length++){
        for(let offset=0;offset<=80;offset++){
          const bindingStart=side==='forward'?from-length-offset:from+offset;
          if(bindingStart<0||bindingStart+length>seq.length)continue;
          const binding=seq.slice(bindingStart,bindingStart+length);
          if(!/^[ACGT]+$/.test(binding))continue;
          const oligo=side==='reverse'?rc(binding):binding;
          const stats=oligoTable(oligo)[0];
          const score=Math.abs(stats.tm-60)+Math.abs(100*stats.gc-50)/10+(stats.runs>4?4:0)+
            ('GC'.includes(oligo.at(-1))?0:1);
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
      notes:['Heuristic scores favor estimated Tm near 60 °C, GC near 50% and short homopolymers in linear flanking sequence.',
        'Tm uses simple length/GC formulas; salt, concentration, specificity and reaction efficiency are not modeled.',
        'Synthesize reverse primers as shown; they are reverse complements of the template.']};
  }
  function bindingPredictions(records,selected,params){
    const template=pickSource(records,selected[0],'template'),oligo=nucleotideSequence(params.oligo);
    if(oligo.length<8)throw Error('Enter an oligo of at least 8 letters.');
    if([...oligo].some(base=>!nucleotides.includes(base)))throw Error('Oligo sequences must contain only IUPAC nucleotide letters.');
    const mismatches=integerParam(params.maxMismatch,0,0,8,'Allowed mismatches');
    const forward=bindingHits(template.sequence,oligo,mismatches,template.circular).slice(0,50)
      .map(x=>[template.name,'Forward',fmt(x.position+1),x.mismatch,oligo]);
    const reverse=bindingHits(template.sequence,rc(oligo),mismatches,template.circular).slice(0,50)
      .map(x=>[template.name,'Reverse',fmt(x.position+1),x.mismatch,rc(oligo)]);
    return {name:'Primer binding report',sequence:'',circular:template.circular,operation:'Primer binding prediction',
      parents:[template.name],features:[],report:{title:'Binding predictions',metrics:[[forward.length+reverse.length,'Hits']],
        rows:[...forward,...reverse],columns:['Template','Orientation','Position','Mismatches','Binding sequence']},
      notes:['Matching is case-insensitive and supports IUPAC ambiguity letters.']};
  }

  function crispr(records,selected,params){
    const r=pickSource(records,selected[0],'sequence');
    if(r.sequence.length<23)throw Error('Use a sequence of at least 23 letters.');
    const sitesFor=record=>{
      const sites=[],seq=record.sequence,n=seq.length;
      if(n<23)return sites;
      for(const strand of [1,-1]){
        const oriented=strand===1?seq:rc(seq);
        const text=record.circular?oriented+oriented.slice(0,22):oriented;
        const limit=record.circular?n:n-22;
        for(let i=0;i<limit;i++){
          const pam=text.slice(i+20,i+23),guide=text.slice(i,i+20);
          if(!/^[ACGT]GG$/.test(pam)||!/^[ACGT]{20}$/.test(guide))continue;
          const start=strand===1?i:wrap(n,n-i-20);
          sites.push({key:record.key,guide,pam,strand,strandStart:i,position:start+1});
        }
      }
      return sites;
    };
    const sources=[...new Set(selected)].map(key=>pickSource(records,key));
    if(sources.reduce((n,source)=>n+source.sequence.length,0)>250000)
      throw Error('Use at most 250,000 selected letters for the local guide search.');
    const targets=sources.flatMap(sitesFor);
    if(targets.length>20000)throw Error('Use sequences with at most 20,000 NGG sites for the local guide search.');
    const candidates=targets.filter(site=>site.key===r.key).map(site=>{
      const gc=(site.guide.match(/[GC]/g)||'').length/20;
      const polyT=Math.max(0,...(site.guide.match(/T{4,}/g)||[]).map(run=>run.length));
      const hairpin=stemScore(site.guide);
      return {...site,gc,polyT,hairpin,score:100-Math.abs(100*gc-50)*.7-polyT*2-hairpin*3};
    });
    candidates.sort((a,b)=>b.score-a.score||a.position-b.position||b.strand-a.strand);
    // Fully score the displayed shortlist; never mix unsearched rows with zero-hit rows.
    const rows=candidates.slice(0,100);
    for(const row of rows){
      let offTarget=0;
      for(const target of targets){
        if(target.key===row.key&&target.strand===row.strand&&target.strandStart===row.strandStart)continue;
        let mismatches=0;
        for(let i=0;i<20&&mismatches<=2;i++)if(row.guide[i]!==target.guide[i])mismatches++;
        if(mismatches<=2)offTarget++;
      }
      row.offTarget=offTarget;row.score=Math.max(0,row.score-offTarget*5);
    }
    rows.sort((a,b)=>b.score-a.score||a.position-b.position||b.strand-a.strand);
    return {name:'CRISPR guides',sequence:'',circular:r.circular,operation:'Guide RNA identification',
      parents:sources.map(source=>source.name),features:[],data:rows,
      report:{title:'Guide RNA candidates',metrics:[[candidates.length,'NGG sites']],
        rows:rows.map(x=>[x.guide,x.pam,x.strand===1?'+':'−',fmt(x.position),(100*x.gc).toFixed(0)+'%',x.score.toFixed(0),x.offTarget]),
        columns:['Guide (5′→3′)','PAM','Strand','Start (reference)','GC','Heuristic score','Other NGG hits']},
      notes:['SpCas9 model: 20 A/C/G/T bases followed by NGG, searched on both strands. Start is the first reference coordinate of the guide interval.',
        'The top 100 candidates by sequence heuristic are checked for ≤2-mismatch NGG sites across all selected records, excluding the intended locus. Circular origins are included.',
        'Scores are unvalidated sequence heuristics, not predicted editing efficiency. This selected-record search is not genome-wide off-target validation.']};
  }

  function orfs(records,selected,params){
    const r=pickSource(records,selected[0],'sequence'),seq=r.sequence,minAA=integerParam(params.minAA,30,1,1000,'Minimum amino acids');
    if(seq.length>250000)throw Error('ORF analysis supports at most 250,000 input letters.');
    const rows=[],strands=[seq,rc(seq)];
    for(const strand of [1,-1]){
      const text=strands[strand===1?0:1];
      for(let frame=0;frame<3;frame++){
        let stop=-1;
        const last=frame+3*Math.floor((text.length-frame-3)/3);
        for(let i=last;i>=frame;i-=3){
          const codon=text.slice(i,i+3);
          if(translate(codon)==='*'){stop=i;continue}
          if(codon!=='ATG'||stop<0||(stop-i)/3<minAA)continue;
          const strandStart=i,strandEnd=stop+2;
          rows.push({strand,frame,strandStart,strandEnd,
            start:strand===1?strandStart:seq.length-1-strandEnd,
            end:strand===1?strandEnd:seq.length-1-strandStart,length:(stop-i)/3});
        }
      }
    }
    rows.sort((a,b)=>b.length-a.length||a.start-b.start);
    const data=rows.slice(0,200).map(row=>{
      const text=strands[row.strand===1?0:1];let protein='';
      for(let i=row.strandStart;i<row.strandEnd-2;i+=3)protein+=translate(text.slice(i,i+3));
      return {...row,protein};
    });
    return {name:'ORF report',sequence:'',circular:r.circular,operation:'Open reading frame detection',
      parents:[r.name],features:[],data,report:{title:'Open reading frames',metrics:[[rows.length,'Candidates']],
        rows:data.map(x=>[fmt(x.start+1),fmt(x.end+1),x.strand===1?'+':'−',x.frame+1,x.length+' aa',x.protein.slice(0,80)]),
        columns:['Start','End','Strand','Frame','Length','Peptide']},
      notes:['Standard genetic code; complete ATG-to-stop ORFs only, including nested starts. Peptides exclude the stop codon.',
        'Coordinates are one-based inclusive intervals on the source sequence, including the stop codon. Frame is relative to the indicated strand. Origin-spanning ORFs are not searched.']};
  }
  function autoFeatures(records,selected){
    const r=pickSource(records,selected[0],'sequence'),seq=r.sequence,found=[];
    const motif=(name,kind,pattern)=>{
      for(const strand of [1,-1]){
        const query=strand===1?pattern:rc(pattern);
        let count=0;
        for(let at=seq.indexOf(query);at>=0&&count<100;at=seq.indexOf(query,at+1),count++)
          found.push(feature(name+' '+fmt(at+1),kind,at+1,at+pattern.length,strand===1?1:2));
      }
    };
    motif('Promoter motif','-35','TTGACA');motif('Promoter motif','-10','TATAAT');
    motif('Polyadenylation motif','polyA_signal','AATAAA');motif('TATA motif','TATA_box','TATAAT');
    const orfResult=orfs([{key:r.key,letters:r.sequence,title:r.name,circular:r.circular}],[r.key],{minAA:50});
    orfResult.data.slice(0,50).forEach((x,i)=>found.push(feature('ORF '+(i+1),'CDS',x.start+1,x.end+1,x.strand===1?1:2)));
    return {name:r.name+' detected features',sequence:r.sequence,circular:r.circular,
      operation:'Automatic feature detection',parents:[r.name],features:found,
      notes:['Exact short-motif matches on both strands and complete ORFs ≥50 amino acids. These candidates do not establish biological function; origin-spanning features are not searched.']};
  }
  function reverseTranslate(records,selected,params){
    const protein=String(params.protein||'').toUpperCase().replace(/\s/g,'');
    if(!protein)throw Error('Enter a one-letter protein sequence.');
    if(protein.length>50000)throw Error('Reverse translation supports at most 50,000 amino acid symbols.');
    if(!/^[A-Z*]+$/.test(protein))throw Error('Use one-letter amino acid symbols, * for stop, and whitespace only.');
    const host=hosts[params.host]?params.host:'E. coli';
    let dna='',unknown=0;
    for(const aa of protein){
      const codon=hosts[host][aa]??preferred[aa];
      dna+=codon||'NNN';if(!codon)unknown++;
    }
    return {name:'Reverse translation',sequence:dna,circular:false,operation:'Reverse translation',
      parents:[],features:[],report:{title:'Reverse translation',metrics:[[protein.length,'Residues'],[unknown,'Ambiguous']],
        rows:protein.slice(0,200).split('').map((aa,i)=>[i+1,aa,aminoName[aa]||'Unknown',(hosts[host][aa]??preferred[aa])||'NNN']),
        columns:['Position','AA','Name','Codon']},
      notes:['Host: '+host+'. A single preferred codon is chosen for each resolved residue; NNN preserves the position of unsupported or ambiguous residues.',
        'The product contains every residue; the table shows the first 200.']};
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
    const pairs=[];
    function trace(i,j){
      if(i>=j)return;
      if(dp[i][j]===dp[i+1][j]){trace(i+1,j);return}
      if(dp[i][j]===dp[i][j-1]){trace(i,j-1);return}
      if(canPair(seq[i],seq[j],i,j)&&dp[i][j]===dp[i+1][j-1]+1){pairs.push([i,j]);trace(i+1,j-1);return}
      for(let k=i+1;k<j;k++)if(dp[i][j]===dp[i][k]+dp[k+1][j]){trace(i,k);trace(k+1,j);return}
    }
    trace(0,n-1);
    const dots='.'.repeat(n);let text=[...dots];
    for(const [i,j] of pairs){text[i]='(';text[j]=')'}
    return {name:'RNA structure',sequence:'',circular:false,operation:'RNA secondary structure prediction',
      parents:[r.name],features:[],structure:{sequence:seq,dotBracket:text.join(''),pairs},report:{title:'RNA secondary structure',metrics:[[pairs.length,'Base pairs'],[n,'Letters']],
        rows:pairs.slice(0,100).map(([i,j])=>[fmt(i+1),fmt(j+1),seq[i]+'–'+seq[j],j-i]),columns:['5′ base','3′ base','Pair','Distance']},
      notes:['Maximum noncrossing matching with Watson–Crick and G–U pairs and at least three unpaired bases in each hairpin loop; the first 1,000 letters are used.',
        'This base-pair-count model does not calculate folding free energy or predict a thermodynamic minimum.']};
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
        report:result.report||null,selected:selectedKeys(result.selected||[]),params:{...result.params}}};
    return product;
  }
  function selectedKeys(keys){return keys.slice()}

  return {enzymes,enzymeNames,hosts,normalize,rc,digest,sites,methylationSites,overhangPairs,restrictClone,
    overlap,ligation,circularize,linearClone,gateway,typeIIAssembly,modifySite,silentMutations,applyEdits,filePCR,
    codonOptimize,syntheticConstruct,sequenceAssembly,pcr,mutagenesis,overlapPCR,pcrSpecificity,oligoTable,
    designPrimers,bindingPredictions,hybridization,crispr,orfs,autoFeatures,reverseTranslate,rnaStructure,
    feature,makeProduct,matchesTemplate,melting,gelSvg,overhangList,substitutions,siteMatches,modifySiteSequence,sourceRecord};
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
    {id:'gateway',label:'Gateway BP · LR (illustrative)',help:'Illustrate sequence splicing using synthetic att motifs; full Gateway site architecture is not modeled.'},
    {id:'ligation',label:'Ligation',help:'Join selected fragments in the selected order.'},
    {id:'circularize',label:'Circularization',help:'Change one selected product to circular topology.'},
    {id:'topo',label:'TA · GC · TOPO construct sketch',help:'Concatenate prepared vector and insert sequences; terminal chemistry and end compatibility are not predicted.'},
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
    digest:[{id:'enzymeSet',label:'Enzymes',type:'text',default:'EcoRI, BamHI'},{id:'methylation',label:'Assume Dam methylation for overlapping XbaI sites',type:'check'}],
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
  const state={method:'digest',selected:new Set(),params:{},parameterSets:{},result:null,products:[],sources:new Map(),error:''};
  const maxProducts=50,maxSnapshots=1000,maxRetainedLetters=24000000;
  labState=state;
  const $id=id=>document.getElementById(id);

  function checkRetention(additions=[],extraLetters=0){
    if(state.sources.size+additions.length>maxSnapshots)
      throw Error('Lab retains at most 1,000 source snapshots per session. Start a new session to release them.');
    const sourceLetters=[...state.sources.values(),...additions].reduce((sum,r)=>sum+r.letters.length,0);
    const productLetters=state.products.reduce((sum,p)=>sum+(p.sequence?.length||0),0);
    if(sourceLetters+productLetters+extraLetters>maxRetainedLetters)
      throw Error('Lab retains at most 24 million sequence letters in sources and products per session. Start a new session to release them.');
  }

  function records(){
    const list=[],seen=new Set();
    const append=record=>{
      if(seen.has(record.key)||!record.letters)return;
      seen.add(record.key);
      list.push(record);
    };
    const add=(d,member,page)=>{
      const key=d.id+(member?'@'+page:'');
      const title=member?(member.title||d.name):d.name;
      append({key,label:member?d.name+' · '+(page+1):d.name,title,name:title,
        letters:member?member.sequence:d.sequence,circular:member?.circular??d.circular,
        kind:member?.kind??d.kind,units:member?.units??d.units,
        features:member?.features||d.features,primers:member?.primers||d.primers,product:!!d.lab,virtual:!!d.virtual});
    };
    for(const d of docs){
      if(d.members?.length){d.members.forEach((member,i)=>add(d,member,i));continue}
      if(d.sequence)add(d);
    }
    for(const product of state.products)add(product);
    // Snapshots already have the Lab record shape (key/letters), not id/sequence.
    for(const snapshot of state.sources.values())append(snapshot);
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
    const min=['revtranslate','synthetic','overhangs'].includes(method)?0:
      ['restrict','topo','align','gateway','specificity'].includes(method)?2:['ligation','overlap','overlapPCR','typeII','assembly'].includes(method)?2:1;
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
    $id('labAdd').onclick=()=>{
      try{addProduct(result)}catch(error){
        state.error=error.message;$id('labError').textContent=state.error;$id('labError').hidden=false;
      }
    };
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
    if(state.products.length>=maxProducts)throw Error('Lab retains at most 50 products per session. Start a new session to release them.');
    checkRetention([],result.sequence?.length||0);
    const product=Lab.makeProduct({...result,method:result.method||result.lab?.method,
      selected:result.selected||result.lab?.parentKeys||[],params:result.params||result.lab?.params||{}});
    state.products.push(product);state.result=product;state.error='';
    openDoc(product);showTab('lab');
    renderProducts();renderResult();toast('Lab product added to this session.');
  }
  function runOperation(method,keys,params){
    params={...params};
    const available=records();
    const selected=['revtranslate','synthetic','overhangs'].includes(method)?[]:
      ['restrict','topo','gateway'].includes(method)?[...keys].slice(0,2):
      ['overlap','typeII','ligation','overlapPCR','specificity','assembly','crispr','align','gel'].includes(method)?[...keys]:[...keys].slice(0,1);
    const additions=[...new Set(selected)].filter(key=>!state.sources.has(key))
      .map(key=>available.find(r=>r.key===key)).filter(Boolean);
    checkRetention(additions);
    if(!['revtranslate','synthetic'].includes(method)&&selected.length<selectedCount(method))throw Error('Select enough source records.');
    let result;
    const first=available.find(r=>r.key===selected[0]);
    switch(method){
      case 'digest':{
        const source=Lab.sourceRecord(first);
        const names=params.enzymeSet.split(/[\s,;]+/).filter(Boolean);
        const digest=Lab.digest(source.sequence,source.circular,names,!!params.methylation);
        const chosen=digest.fragments[0];
        result={name:first.name+' digest',sequence:chosen.sequence,circular:!!chosen.circular,features:[Lab.feature('Digest fragment','misc_feature',1,chosen.size,1)],
          parents:[first.name],notes:['Cut with '+names.join(', ')+'.'],report:{title:'Digest fragments',
          metrics:[[digest.fragments.length,'Fragments'],[fmt(digest.length),'Input bp']],
          rows:digest.fragments.map(f=>[fmt(f.size),f.start+1,f.end,fmt(f.sequence.length)]),
          columns:['Size bp','Start','End','Product bp']}};
        break;
      }
      case 'sites':{
        const source=Lab.sourceRecord(first);
        const rows=Lab.sites(source.sequence,source.circular).map(x=>[x.enzyme,fmt(x.start+1),x.strand===1?'+':'−',x.overhang.type,x.overhang.letters,x.blocked?'Possible Dam block':'Not assessed']);
        const methyl=Lab.methylationSites(source.sequence).map(x=>[x.system,x.motif,fmt(x.position),x.note]);
        result={name:first.name+' restriction sites',sequence:'',parents:[first.name],notes:['Recognition sites are searched on both strands. Methylation blocking is modeled only for XbaI overlapping Dam sites; methylation state is not inferred from sequence.'],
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
    result.operation??=methods.find(m=>m.id===method)?.label||method;
    result.selected=selected;result.params=params;result.method=method;
    checkRetention(additions,result.sequence?.length||0);
    for(const record of additions)state.sources.set(record.key,{...record});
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
    $id('labMethod').onchange=e=>{
      state.parameterSets[state.method]=state.params;state.method=e.target.value;
      state.params=state.parameterSets[state.method]||{};state.error='';state.result=null;labView();
    };
    renderSources(available);
    for(const def of definitions[method.id]||[]){
      const input=$id('lab-'+def.id);
      if(!input)continue;
      if(state.params[def.id]===undefined)setParam(def.id,def.type==='check'?(def.default||false):def.default??'');
      if(def.type==='check')input.onchange=()=>setParam(def.id,input.checked);
      else{
        input.value=state.params[def.id];
        input.oninput=input.onchange=()=>setParam(def.id,input.value);
      }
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
