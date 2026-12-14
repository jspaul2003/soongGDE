'use strict';
const assert=require('node:assert/strict');
const Lab=require('../Web/lab.js');
const forward='ACGTCAGTCA',reverse='TCATCGGATC';
const target='ACGTCAGTCATTAGGCGATCCGATGA';
const template={key:'target',title:'Target',letters:'GG'+target+'CC',circular:false};
const params={forwardPrimer:forward,reversePrimer:reverse,maxMismatch:0};

// The product strand contains the forward primer and the reverse complement
// of the reverse primer exactly once; tails are written in product orientation.
let product=Lab.pcr([template],['target'],params);
assert.equal(product.sequence,target);
assert.equal(product.features.at(-1).direction,2);
assert.deepEqual(product.features.at(-1).segments.map(({start,end})=>[start,end]),[[17,26]]);
assert.equal(Lab.pcr([template],['target'],{...params,forwardTail:'GGAA',reverseTail:'CCTA'}).sequence,
  'GGAAACGTCAGTCATTAGGCGATCCGATGATAGG');
assert.equal(Lab.mutagenesis([template],['target'],{...params,
  forwardPrimer:'ACGTCAGTCT',reversePrimer:'ACATCGGATC',maxMismatch:1}).sequence,
  'ACGTCAGTCTTTAGGCGATCCGATGT');

// PCR cannot depend on which strand was saved in the input file.
const reversedTemplate={...template,letters:Lab.rc(template.letters)};
assert.equal(Lab.pcr([reversedTemplate],['target'],params).sequence,target);
assert.equal(Lab.pcr([reversedTemplate],['target'],{...params,forwardTail:'GGAA',reverseTail:'CCTA'}).sequence,
  'GGAAACGTCAGTCATTAGGCGATCCGATGATAGG');
assert.ok(Lab.pcr([reversedTemplate],['target'],params).notes[0].includes('Forward binding at 19 (−), reverse at 3 (+)'));

// An early reverse site cannot cause a valid later primer pair to be missed.
const repeated={...template,letters:'GATCCGATGATTACGTCAGTCAGGGATCCGATGA'};
assert.equal(Lab.pcr([repeated],['target'],params).sequence,'ACGTCAGTCAGGGATCCGATGA');
assert.throws(()=>Lab.pcr([{...template,letters:'GATCCGATGATTACGTCAGTCA'}],['target'],params),/inward-facing/);
assert.throws(()=>Lab.pcr([{...template,letters:'ACGTACGTACGTACGT'}],['target'],
  {forwardPrimer:'ACGTACGTAC',reversePrimer:'GTACGTACGT'}),/nonoverlapping/);

// Rotating a circular record must not change the amplified sequence. These
// rotations put the origin inside each primer site as well as between sites.
const ring=target+'CCCCCCCCCC';
for(const offset of [5,14,20]){
  const circle={...template,letters:ring.slice(offset)+ring.slice(0,offset),circular:true};
  product=Lab.pcr([circle],['target'],params);
  assert.equal(product.sequence,target,'circular origin offset '+offset);
  assert.equal(product.circular,false);
  assert.equal(Lab.pcr([{...circle,letters:Lab.rc(circle.letters)}],['target'],params).sequence,target,
    'reverse-complemented circular origin offset '+offset);
}
const crossing={...template,letters:ring.slice(5)+ring.slice(0,5),circular:true};
const bindings=Lab.bindingPredictions([crossing],['target'],{oligo:forward,maxMismatch:0});
assert.ok(bindings.report.rows.some(row=>row[1]==='Forward'&&row[2]==='32'));
assert.ok(Lab.hybridization([crossing],['target'],{probe:forward,maxMismatch:0})
  .report.rows.some(row=>row[1]==='Forward'&&row[2]==='32'));

// Identically named templates are counted by selected source identity, and
// the size reported by specificity agrees with PCR including supplied tails.
const other={...template,key:'other',letters:'ACGTCAGTCACCGATCCGATGA'};
let specificity=Lab.pcrSpecificity([template,other],['target','other'],
  {...params,forwardTail:'GGAA',reverseTail:'CCTA',minSize:20,maxSize:50});
assert.deepEqual(specificity.report.metrics,[[2,'Products'],[1,'On first template']]);
assert.deepEqual(specificity.parents,['Target','Target']);
assert.deepEqual(specificity.report.rows.map(row=>row[3]),['34','30']);
specificity=Lab.pcrSpecificity([crossing,{...other,letters:'CCCCCCCCCCCCCCCCCCCC'}],['target','other'],
  {...params,minSize:20,maxSize:50});
assert.equal(specificity.report.rows.length,1);
assert.equal(specificity.report.rows[0][1],'32');
specificity=Lab.pcrSpecificity([reversedTemplate,{...other,letters:'CCCCCCCCCCCCCCCCCCCC'}],['target','other'],
  {...params,minSize:20,maxSize:50});
assert.deepEqual(specificity.report.metrics,[[1,'Products'],[1,'On first template']]);
assert.deepEqual(specificity.report.rows[0].slice(1),['19','3','26',0,0,'−','+']);

// Identical primers describe a single physical amplicon even when found
// from both template orientations.
const symmetric={...template,letters:forward+'TTAGGC'+Lab.rc(forward)};
specificity=Lab.pcrSpecificity([symmetric,{...other,letters:'CCCCCCCCCCCCCCCCCCCC'}],['target','other'],
  {forwardPrimer:forward,reversePrimer:forward,minSize:20,maxSize:50});
assert.deepEqual(specificity.report.metrics,[[1,'Products'],[1,'On first template']]);

// Saved oligos must be distinct; unrelated manually entered tails must not
// silently be attached when switching to saved-primer PCR.
const saved={...template,primers:[{name:'Forward',sequence:forward},{name:'Reverse',sequence:reverse}]};
assert.equal(Lab.filePCR([saved],['target'],{fileForward:'Forward',fileReverse:'Reverse',forwardTail:'AAAA'}).sequence,target);
assert.throws(()=>Lab.filePCR([saved],['target'],{fileForward:'Forward',fileReverse:'Forward'}),/two saved primer/);

const overlapSources=[{key:'left',title:'Left',letters:'ACGTCAGTCATTAGGC'},
  {key:'right',title:'Right',letters:'TTAGGCGATCCGATGA'}];
product=Lab.overlapPCR(overlapSources,['left','right'],{...params,minOverlap:6});
assert.equal(product.sequence,target);
assert.deepEqual(product.parents,['Left','Right']);
assert.equal(product.operation,'Overlap extension PCR');

// These are sequence heuristics, not thermodynamic structure predictions.
const [polyA,stem]=Lab.oligoTable('AAAAAAAAAAAA;GCGCAAAGCGC');
assert.equal(polyA.dimer,0);
assert.equal(polyA.hairpin,0);
assert.equal(stem.hairpin,4);
assert.equal(stem.dimer,4);
assert.equal(polyA.tm,24);
assert.throws(()=>Lab.melting('NNNNNNNN'),/resolved A\/C\/G\/T/);
console.log('PCR sequence, primer pairing, circular binding and heuristic checks passed');
