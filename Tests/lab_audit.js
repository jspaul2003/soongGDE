'use strict';
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const Lab=require('../Web/lab.js');
const Stats=require('../Web/statistics.js');
const record=(letters,key='s')=>({key,title:key,letters});
const sequence='GAATTC';

// Invalid constraints must not silently become unconstrained edits or rounded coordinates.
for(const frame of [0.5,'bad',Infinity])
  assert.throws(()=>Lab.modifySite([record(sequence)],['s'],{enzyme:'EcoRI',frame,maxEdits:1}),/whole number/);
for(const maxEdits of [0,1.5,Infinity])
  assert.throws(()=>Lab.modifySite([record(sequence)],['s'],{enzyme:'EcoRI',maxEdits}),/whole number/);
assert.throws(()=>Lab.substitutions('ACGT',0,4,20),/whole number/);
assert.throws(()=>Lab.overhangList('AAA1A:GGCC',1),/nucleotide/);
assert.deepEqual(Lab.methylationSites('NNNNNN'),[]);
assert.deepEqual(Lab.methylationSites('GATCCCAGGCG').map(row=>[row.system,row.position]),[['dam',1],['dcm',5],['CpG',10]]);
assert.equal(Lab.sourceRecord({...record('ACGT'),kind:'GenPept',units:'bp'}).sequence,'ACGT');
assert.throws(()=>Lab.sourceRecord({...record('ACGT'),kind:'DNA',units:'aa'}),/nucleotide/);
assert.throws(()=>Lab.methylationSites('CG'.repeat(10001)),/10,000/);
assert.throws(()=>Lab.bindingPredictions([record('ACGT'.repeat(20))],['s'],{oligo:'ACGTACGT',maxMismatch:0.5}),/whole number/);
assert.throws(()=>Lab.designPrimers([record('ACGT'.repeat(100))],['s'],{targetStart:40.5,targetEnd:80}),/whole number/);
assert.throws(()=>Lab.orfs([record('ATGAAATAA')],['s'],{minAA:1.5}),/whole number/);

// Synonymous local candidate evaluation must retain full-sequence translation in each frame.
const peptide=(text,frame)=>{
  const translation=Stats.triplets(text,frame);
  return Array.from({length:translation.length},(_,i)=>translation.symbol(i)).join('');
};
for(let before=0;before<6;before++)for(let after=0;after<6;after++)for(let frame=0;frame<3;frame++){
  const original='C'.repeat(before)+'GAATTC'+'G'.repeat(after);
  const result=Lab.modifySiteSequence(original,'EcoRI','remove',3,frame);
  if(result.changed){
    assert.equal(result.sequence.length,original.length);
    assert.equal(peptide(result.sequence,frame),peptide(original,frame));
    assert.ok(!result.sequence.includes('GAATTC'));
    assert.ok(result.edits<=3);
  }
}
// Old code materialized thousands of 500 kb candidate strings. This must fit a small heap.
const memoryCheck=spawnSync(process.execPath,['--max-old-space-size=64','-e',`
  const assert=require('node:assert/strict'),Lab=require('./Web/lab.js');
  const original='GAATTC'+'A'.repeat(500000);
  const result=Lab.modifySiteSequence(original,'EcoRI','remove',3);
  assert.equal(result.sequence.length,original.length);
  assert.equal(result.edits,1);assert.ok(!result.sequence.includes('GAATTC'));
`],{cwd:require('node:path').resolve(__dirname,'..'),encoding:'utf8',timeout:10000});
assert.equal(memoryCheck.status,0,'site editing exceeded its heap/time budget: '+memoryCheck.stderr);

// Compare linear-time overlap discovery against a small independent brute-force oracle.
let seed=97;
const randomSequence=length=>Array.from({length},()=>{seed=(seed*1664525+1013904223)>>>0;return 'ACGT'[seed>>>30]}).join('');
for(let trial=0;trial<100;trial++){
  const a=randomSequence(7+trial%19),b=trial%2?randomSequence(9+trial%13):a.slice(-5)+randomSequence(7);
  let overlap=0;
  for(let size=1;size<=Math.min(a.length,b.length);size++)if(a.slice(-size)===b.slice(0,size))overlap=size;
  const inputs=[record(a,'a'),record(b,'b')];
  if(overlap)assert.equal(Lab.overlap(inputs,['a','b'],{minOverlap:1}).sequence,a+b.slice(overlap));
  else assert.throws(()=>Lab.overlap(inputs,['a','b'],{minOverlap:1}),/No overlap/);
}
const longA='A'.repeat(199999)+'C',longB='C'+'G'.repeat(199999);
assert.equal(Lab.overlap([record(longA,'a'),record(longB,'b')],['a','b'],{minOverlap:1}).sequence.length,399999);
const tooMany=Array.from({length:33},(_,i)=>record('ACGT',String(i)));
assert.throws(()=>Lab.sequenceAssembly(tooMany,tooMany.map(r=>r.key),{}),/32 reads/);
assert.throws(()=>Lab.overlap(tooMany,tooMany.map(r=>r.key),{}),/32 fragments/);
assert.throws(()=>Lab.sequenceAssembly([record('A'.repeat(125001),'a'),record('C'.repeat(125000),'b')],['a','b'],{}),/250,000/);
const expensive=['C','G','T','CC'].map((tail,i)=>record('A'.repeat(2000)+tail,String(i)));
assert.throws(()=>Lab.sequenceAssembly(expensive,expensive.map(r=>r.key),{minOverlap:1,maxMismatch:0}),/20 million/);
assert.throws(()=>Lab.matchesTemplate('A'.repeat(50001),'A'),/50,000/);
assert.throws(()=>Lab.orfs([record('A'.repeat(250001))],['s'],{minAA:1}),/250,000/);
assert.deepEqual(Lab.autoFeatures([record('N'.repeat(100000))],['s']).features,[]);
const reverse=Lab.reverseTranslate([],[],{protein:'M'.repeat(201)});
assert.equal(reverse.sequence.length,603);assert.equal(reverse.report.rows.length,200);
assert.throws(()=>Lab.reverseTranslate([],[],{protein:'M'.repeat(50001)}),/50,000/);
const recoded=Lab.codonOptimize([record('AAA'.repeat(201))],['s'],{host:'Human'});
assert.equal(recoded.sequence,'AAG'.repeat(201));assert.equal(recoded.report.rows.length,200);
assert.throws(()=>Lab.codonOptimize([record('A'.repeat(1000001))],['s'],{}),/1,000,000/);
console.log('Lab input constraints, exact motifs, bounded search and memory regressions passed');
