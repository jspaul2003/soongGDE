'use strict';
const assert=require('node:assert/strict');
const Lab=require('../Web/lab.js');
const record=(key,letters,circular=false)=>({key,title:key,letters,circular});
const reverse=text=>[...text].reverse().map(base=>({A:'T',C:'G',G:'C',T:'A'})[base]).join('');

// Coordinates always address the source, even when translation uses its reverse complement.
const coding='ATGAAATAG';
const forward=Lab.orfs([record('orf','CC'+coding+'GGGGG')],['orf'],{minAA:2}).data;
assert.equal(forward.length,1);
assert.deepEqual([forward[0].start,forward[0].end,forward[0].strand,forward[0].protein],[2,10,1,'MK']);
const reverseORF=Lab.orfs([record('orf','CCC'+reverse(coding)+'GGGGG')],['orf'],{minAA:2}).data;
assert.equal(reverseORF.length,1);
assert.deepEqual([reverseORF[0].start,reverseORF[0].end,reverseORF[0].strand,reverseORF[0].protein],[3,11,-1,'MK']);
assert.deepEqual([reverseORF[0].strandStart,reverseORF[0].strandEnd],[5,13]);
const nested=Lab.orfs([record('orf','ATGATGAAATAA')],['orf'],{minAA:2}).data;
assert.deepEqual(nested.map(row=>row.protein),['MMK','MK']);
assert.equal(Lab.orfs([record('orf','ATGAAAAAA')],['orf'],{minAA:1}).data.length,0);
const longCoding='ATG'+'AAA'.repeat(49)+'TAA';
const annotated=Lab.autoFeatures([record('orf','CCC'+reverse(longCoding)+'GGGGG')],['orf']);
const cds=annotated.features.find(feature=>feature.kind==='CDS');
assert.equal(cds.direction,2);
assert.deepEqual([cds.segments[0].start,cds.segments[0].end],[4,156]);
const motif=Lab.autoFeatures([record('motif','CC'+reverse('TTGACA')+'GG')],['motif']).features;
assert.ok(motif.some(feature=>feature.kind==='-35'&&feature.direction===2&&feature.segments[0].start===3));
assert.equal(Lab.autoFeatures([record('unknown','N'.repeat(30))],['unknown']).features.length,0);

// Unknown residues retain a codon slot rather than silently deleting amino acids.
const back=Lab.reverseTranslate([],[],{protein:'M X K *'});
assert.equal(back.sequence,'ATGNNNAAATAA');
assert.equal(back.sequence.length,12);
assert.equal(back.report.metrics[1][0],1);
assert.throws(()=>Lab.reverseTranslate([],[],{protein:'M.K'}),/one-letter amino acid/);

// A guide needs a 20-base protospacer and adjacent PAM, on either strand.
const guide='ACGTACTGATCGTACAGTCA';
assert.equal(guide.length,20);
const target=guide+'AGG';
const getGuide=result=>result.data.find(row=>row.guide===guide);
const alone=Lab.crispr([record('target',target)],['target'],{});
assert.equal(getGuide(alone).position,1);
assert.equal(getGuide(alone).offTarget,0,'the intended locus must not count as its own off-target');
assert.ok(Number.isFinite(getGuide(alone).score));
const reverseGuide=getGuide(Lab.crispr([record('target',reverse(target)+'AAAAA')],['target'],{}));
assert.equal(reverseGuide.strand,-1);
assert.equal(reverseGuide.position,4,'reverse guide starts after the reverse PAM on the reference');
const compared=Lab.crispr([record('target',target),record('no-pam',guide+'AAA'),record('reverse',reverse(guide+'TGG').toLowerCase())],
  ['target','no-pam','reverse'],{});
assert.equal(getGuide(compared).offTarget,1,'only the reverse-strand PAM-qualified site counts');
const repeated=getGuide(Lab.crispr([record('target',target+'TTTT'+target)],['target'],{}));
assert.equal(repeated.offTarget,1,'another locus in the source must count');
const rotated=target.slice(11)+target.slice(0,11);
assert.equal(getGuide(Lab.crispr([record('target',rotated,true)],['target'],{})).position,13);
const shortlist=Lab.crispr([record('target',(target+'TTTT').repeat(110))],['target'],{});
assert.equal(shortlist.data.length,100);
assert.ok(shortlist.data.every(row=>Number.isInteger(row.offTarget)&&row.offTarget>0));

// Independently enumerate noncrossing pair choices for short RNAs.
const complementary=(a,b)=>['AU','UA','GC','CG','GU','UG'].includes(a+b);
function exhaustive(seq){
  const memo=new Map();
  function best(start,end){
    if(end-start<4)return 0;
    const key=start+':'+end;if(memo.has(key))return memo.get(key);
    let score=best(start+1,end);
    for(let partner=start+4;partner<=end;partner++)if(complementary(seq[start],seq[partner]))
      score=Math.max(score,1+best(start+1,partner-1)+best(partner+1,end));
    memo.set(key,score);return score;
  }
  return best(0,seq.length-1);
}
let seed=37;
const sequences=['GAAAC','GAAC','GGGAAACCC','GUGAAACAC'];
for(let sample=0;sample<40;sample++){
  let sequence='';for(let n=0;n<11;n++){seed=(seed*1664525+1013904223)>>>0;sequence+='ACGU'[seed>>>30]}
  sequences.push(sequence);
}
for(const sequence of sequences){
  const fold=Lab.rnaStructure([record('rna',sequence)],['rna']);
  const {pairs,dotBracket}=fold.structure;
  assert.equal(pairs.length,exhaustive(sequence),sequence);
  assert.equal(fold.report.metrics[0][0],pairs.length);
  const used=new Set();
  for(const [left,right] of pairs){
    assert.ok(right-left>=4&&complementary(sequence[left],sequence[right]));
    assert.ok(!used.has(left)&&!used.has(right));used.add(left);used.add(right);
    assert.equal(dotBracket[left],'(');assert.equal(dotBracket[right],')');
    for(const [a,b] of pairs)assert.ok(!(left<a&&a<right&&right<b),'no crossing pairs');
  }
  let depth=0;
  for(const char of dotBracket){if(char==='(')depth++;if(char===')')depth--;assert.ok(depth>=0)}
  assert.equal(depth,0);
}
console.log('Predictive sequence, source coordinates, guide specificity and RNA checks passed');
