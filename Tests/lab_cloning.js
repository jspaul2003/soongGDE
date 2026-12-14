'use strict';
const assert=require('node:assert/strict');
const Lab=require('../Web/lab.js');
const records=(vector,insert,circular=false)=>[
  {key:'v',title:'Vector',letters:vector,circular},
  {key:'i',title:'Insert',letters:insert,circular:false}
];
const clone=(v,i,params={},circular=false)=>Lab.restrictClone(records(v,i,circular),['v','i'],
  {leftEnzyme:'EcoRI',rightEnzyme:'BamHI',...params});
const site=(sequence,enzyme,circular=false)=>Lab.sites(sequence,circular,false).find(row=>row.enzyme===enzyme);

// Independent cut conventions from the NEB recognition-sequence chart:
// NotI GC/GGCCGC, NdeI CA/TATG; BsaI GGTCTC(1/5).
assert.deepEqual(site('GCGGCCGC','NotI').cuts,[2,6]);
assert.deepEqual(site('GCGGCCGC','NotI').overhang,{type:"5'",letters:'GGCC'});
assert.deepEqual(site('CATATG','NdeI').cuts,[2,4]);
assert.deepEqual(site('CATATG','NdeI').overhang,{type:"5'",letters:'TA'});
assert.deepEqual(site('GATATC','EcoRV').overhang,{type:'blunt',letters:''});
assert.deepEqual(site('TTTTAACCGAGACCTTT','BsaI').cuts,[3,7]);
assert.deepEqual(site('TTTTAACCGAGACCTTT','BsaI').overhang,{type:"5'",letters:'TAAC'});
assert.deepEqual(site('AATTCGGG','EcoRI',true).cuts,[0,4]);
assert.deepEqual(site('TTCGGGAA','EcoRI',true).overhang,{type:"5'",letters:'AATT'});
assert.equal(site('NNNNNN','EcoRI'),undefined,'unknown bases cannot establish a cut');
const cut=Lab.digest('TTTGAATTCCCC',true,['EcoRI']).fragments[0];
assert.equal(cut.sequence,'AATTCCCCTTTG');
assert.equal(cut.circular,false);
assert.equal(Lab.digest('TTTGGGCCC',true,['EcoRI']).fragments[0].circular,true);
assert.throws(()=>Lab.digest('ACGT',false,['EcoRI','unknown']),/supported enzymes/);
const ends=Lab.overhangPairs().rows;
assert.equal(ends.find(row=>row.enzyme==='NotI').letters,'GGCC');
assert.equal(ends.find(row=>row.enzyme==='EcoRV').type,'blunt');
assert.ok(Lab.overhangPairs().pairs.some(([a,b])=>a==='EcoRV'&&b==='SmaI'));
// NEB: BamHI is Dam-insensitive; XbaI is blocked only by an overlapping Dam site.
assert.deepEqual(Lab.digest('GGATCCACGT',false,['BamHI'],true).fragments.map(f=>f.sequence),['GATCCACGT','G']);
assert.equal(Lab.sites('GATCTAGA',false,true).find(row=>row.enzyme==='XbaI').blocked,true);
assert.equal(Lab.sites('AATCTAGAAA',false,true).find(row=>row.enzyme==='XbaI').blocked,false);
assert.equal(Lab.sites('TCTAGATC',true,true).find(row=>row.enzyme==='XbaI').blocked,true);

// Replacing AAAA between EcoRI/BamHI with CGTC must preserve both vector arms.
const v='TTTGAATTCAAAAGGATCCCCC',i='GGGGAATTCCGTCGGATCCTTT';
assert.equal(clone(v,i).sequence,'TTTGAATTCCGTCGGATCCCCC');
assert.equal(clone(v,i,{},true).sequence,'GATCCCCCTTTGAATTCCGTCG');
assert.throws(()=>clone(v,'ACGTACGT'),/exactly once/);
assert.throws(()=>clone(v,'GAATTCACGT'),/exactly once/);
assert.throws(()=>clone(v+'GAATTC',i),/exactly once/);
assert.throws(()=>clone(v,i,{reverse:true}),/wrong order/);
const reverse=clone('AAAGAATTCCCCGAATTCTTT','GGGGAATTCACGTAAGAATTCCCC',
  {leftEnzyme:'EcoRI',rightEnzyme:'EcoRI',reverse:true});
assert.equal(reverse.sequence,'AAAGAATTCTTACGTGAATTCTTT');
assert.equal(reverse.features[0].direction,2);
assert.equal(reverse.features[0].kind,'insert');
assert.ok(reverse.features[0].segments.every(s=>Number.isInteger(s.start)&&Number.isInteger(s.end)));
assert.equal(clone('AAAGAATTCTTT','GGGGAATTCACGTAAGAATTCCCC',
  {leftEnzyme:'EcoRI',rightEnzyme:'EcoRI'},true).sequence,'AATTCTTTAAAGAATTCACGTAAG');

// Checkbox booleans must reach ligation and exact-overlap assembly.
assert.equal(Lab.ligation(records('ACGT','TGCA'),['v','i'],{circularize:true}).circular,true);
const overlap=Lab.overlap(records('AAACCC','CCCGGGAAA'),['v','i'],{minOverlap:3,circularize:true});
assert.equal(overlap.sequence,'AAACCCGGG');
assert.equal(overlap.circular,true);
assert.throws(()=>Lab.overlap(records('ACGT','ACGT'),['v','i'],{minOverlap:4,circularize:true}),/nonempty circular/);

// Donors: BsaI + spacer + left fusion site + payload + right fusion site + spacer + reverse BsaI.
const donor=(left,payload,right)=>'GGTCTCA'+left+payload+right+'AGAGACC';
const donors=records(donor('AATG','CCCC','GGCC'),donor('GGCC','TTTT','AATG'));
const gate=Lab.typeIIAssembly(donors,['v','i'],{enzyme:'BsaI',overhangs:'AATG:GGCC,GGCC:AATG',circularize:true});
assert.equal(gate.sequence,'AATGCCCCGGCCTTTT');
assert.equal(gate.circular,true);
assert.equal(site(gate.sequence,'BsaI',true),undefined);
assert.throws(()=>Lab.typeIIAssembly(records('ACGT','TGCA'),['v','i'],
  {enzyme:'BsaI',overhangs:'AATG:GGCC,GGCC:AATG'}),/exactly two/);
assert.throws(()=>Lab.typeIIAssembly(donors,['v','i'],
  {enzyme:'BsaI',overhangs:'AAAA:CCCC,CCCC:AAAA'}),/sequence-derived/);
assert.throws(()=>Lab.typeIIAssembly(records(donor('AATG','GGTCTCAAAA','GGCC'),donor('GGCC','TTTT','AATG')),['v','i'],
  {enzyme:'BsaI',overhangs:'AATG:GGCC,GGCC:AATG'}),/exactly two/);
const circularDonors=donors.map(d=>({...d,circular:true,letters:d.letters.slice(9)+d.letters.slice(0,9)}));
assert.equal(Lab.typeIIAssembly(circularDonors,['v','i'],
  {enzyme:'BsaI',overhangs:'AATG:GGCC,GGCC:AATG',circularize:true}).sequence,gate.sequence);
console.log('Cloning, restriction-end and Golden Gate regressions passed');
