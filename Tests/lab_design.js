'use strict';
const assert=require('node:assert/strict');
const Lab=require('../Web/lab.js');
const Stats=require('../Web/statistics.js');
const source=letters=>[{key:'s',title:'Template',letters}];
const rc=text=>[...text].reverse().map(x=>({A:'T',T:'A',C:'G',G:'C'})[x]).join('');
const peptide=text=>{const codons=Stats.triplets(text,0);return Array.from({length:codons.length},(_,i)=>codons.symbol(i)).join('')};

// Synonymous changes must preserve length/translation and stay inside the selected ORF.
const coding='ATGAAATTTTAA',flanked='GG'+coding+'CC';
const silent=Lab.silentMutations(source(flanked),['s'],{orfIndex:1,maxChanges:2,keepStops:true});
assert.equal(silent.sequence,'GGATGAAGTTCTAACC');
assert.equal(peptide(silent.sequence.slice(2,-2)),peptide(coding));
assert.equal(silent.sequence.length,flanked.length);
assert.deepEqual(silent.features[0].segments.map(s=>[s.start,s.end]),[[3,14]]);
const reversed=Lab.silentMutations(source(rc(flanked)),['s'],{orfIndex:1,maxChanges:2,keepStops:true});
assert.equal(reversed.sequence,rc(silent.sequence));
assert.equal(reversed.features[0].direction,2);
const two=coding+'CCCCATGGCCTAA';
assert.equal(Lab.silentMutations(source(two),['s'],{orfIndex:2,maxChanges:1}).sequence,coding+'CCCCATGGCTTAA');
assert.equal(Lab.silentMutations(source(flanked),['s'],{maxChanges:0}).sequence,flanked);
assert.throws(()=>Lab.silentMutations(source(flanked),['s'],{orfIndex:0}),/ORF number/);

// Every fixed host preset must encode the same standard-code amino acid.
const allCodons=[];for(const a of 'ACGT')for(const b of 'ACGT')for(const c of 'ACGT')allCodons.push(a+b+c);
const all=allCodons.join('');
for(const host of Object.keys(Lab.hosts)){
  const result=Lab.codonOptimize(source('CC'+all+'A'),['s'],{host,frame:2});
  assert.equal(result.sequence.length,all.length+3);
  assert.equal(result.sequence.slice(0,2),'CC');assert.equal(result.sequence.at(-1),'A');
  assert.equal(peptide(result.sequence.slice(2,-1)),peptide(all),host);
  assert.ok(!result.report.metrics.some(([,label])=>label.includes('CAI')));
}

// Removing EcoRI from EF must be synonymous, including every repeat and junction.
const synthetic=Lab.syntheticConstruct([],[],{protein:'EFEF',host:'E. coli',avoidEnzymes:'EcoRI'});
assert.equal(peptide(synthetic.sequence),'EFEF');
assert.ok(!synthetic.sequence.includes('GAATTC'));
assert.throws(()=>Lab.syntheticConstruct([],[],{protein:'M',prefix:'GAATTC',avoidEnzymes:'EcoRI'}),/Cannot remove/);
assert.equal(Lab.syntheticConstruct([],[],{protein:'MXK'}).sequence,'ATGNNNAAA');
assert.throws(()=>Lab.syntheticConstruct([],[],{protein:'M.K'}),/one-letter amino acid/);
assert.throws(()=>Lab.syntheticConstruct([],[],{protein:'EF',avoidEnzymes:'unknown'}),/supported enzymes/);

// UI title-case option values must invoke the requested edit and site operation.
assert.equal(Lab.applyEdits(source('ACGTACGT'),['s'],{kind:'Delete',position:2,length:3}).sequence,'AACGT');
assert.equal(Lab.applyEdits(source('ACGT'),['s'],{kind:'Substitute',position:2,letters:'TT'}).sequence,'ATTT');
assert.equal(Lab.applyEdits(source('ACGT'),['s'],{kind:'Insert',position:5,letters:'AA'}).sequence,'ACGTAA');
assert.deepEqual(Lab.applyEdits(source('ACGT'),['s'],{kind:'Delete',position:1,length:4}).features,[]);
assert.throws(()=>Lab.applyEdits(source('ACGT'),['s'],{kind:'Delete',position:5,length:1}),/position/);
const site=Lab.modifySite(source('GAATTACGTACGT'),['s'],{enzyme:'EcoRI',mode:'Add',maxEdits:1});
assert.equal(site.sequence,'GAATTCCGTACGT');
assert.equal(site.report.rows[0][4],1);
const kept=Lab.modifySiteSequence('GAATTC','EcoRI','remove',1,0);
assert.equal(peptide(kept.sequence),'EF');assert.ok(kept.silent);
assert.throws(()=>Lab.modifySiteSequence('GAATTC','EcoRI','remove',1,99),/frame/);
const ambiguous=Lab.modifySiteSequence('NGAATTCN','EcoRI','remove',1,0);
if(ambiguous.changed){
  assert.equal(ambiguous.sequence.slice(0,3),'NGA');
  assert.equal(ambiguous.sequence.slice(6),'CN');
}

assert.equal(Lab.matchesTemplate('R','D').length,1);
assert.equal(Lab.matchesTemplate('Y','R').length,0);
assert.throws(()=>Lab.circularize(source('ACGT-EF'),['s']),/nucleotide/);
assert.throws(()=>Lab.circularize([{...source('ACGT')[0],units:'aa'}],['s']),/nucleotide/);
assert.throws(()=>Lab.applyEdits(source('ACGT'),['s'],{kind:'Insert',position:2,letters:'HELLO'}),/nucleotide/);
assert.throws(()=>Lab.syntheticConstruct([],[],{protein:'M',prefix:'HELLO'}),/nucleotide/);
assert.throws(()=>Lab.digest('ACGT-EF',false,['EcoRI']),/nucleotide/);
// Assembly ties are unresolved, never an arbitrary lexicographically chosen base.
const assembly=Lab.sequenceAssembly([{key:'a',letters:'TTTACG'},{key:'b',letters:'ATGCCC'}],['a','b'],{minOverlap:3,maxMismatch:1});
assert.equal(assembly.sequence,'TTTANGCCC');
console.log('Silent design, synonymous recoding, edit and input-validation checks passed');
