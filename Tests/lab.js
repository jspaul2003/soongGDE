'use strict';
const assert=require('node:assert/strict');
const Lab=require('../Web/lab.js');

// Restriction recognition, both strands and an in-silico methylation block.
assert.deepEqual(Lab.digest('TTGAATTCAAAGGGATCCTTACGT',false,['EcoRI','BamHI']).fragments.map(f=>f.sequence),
  ['GATCCTTACGT','AATTCAAAGG','TTG']);
assert.deepEqual(Lab.digest('TTGAATTCAAAGGGATCCTTACGT',true,['EcoRI']).fragments.map(f=>f.size),[24]);
assert.deepEqual(Lab.digest('TTGAATTCAAAGGGATCCTTACGT',true,['EcoRI','BamHI']).fragments.map(f=>f.size),[14,10]);
assert.deepEqual(Lab.digest('GGATCCACGT',false,['BamHI'],true).fragments.map(f=>f.sequence),['GGATCCACGT']);
assert.equal(Lab.sites('ACTAGTTCTAGA',false,false).filter(x=>x.enzyme==='XbaI').length,1);
assert.ok(Lab.overhangPairs().pairs.some(([a,b])=>new Set([a,b]).has('XbaI')&&new Set([a,b]).has('SpeI')));

// A circular vector and a linear insert produce a virtual product with one insert annotation.
const vector='TTGAATTCAAAGGGATCCTTACGT',insert='GAATTCINSSEQUENCEGGATCC';
const cloned=Lab.restrictClone([{key:'vector',letters:vector,circular:true,title:'Vector'},
  {key:'insert',letters:insert,circular:false,title:'Insert'}],['vector','insert'],
  {leftEnzyme:'EcoRI',rightEnzyme:'BamHI',reverse:false});
assert.equal(cloned.sequence.length,31);
assert.ok(cloned.sequence.includes('INSSEQTENCE'));
assert.equal(cloned.features[0].kind,'insert');
assert.deepEqual(Lab.rc('ACYG'),('ACYG'.split('').reverse().map(c=>({A:'T',C:'G',Y:'R',G:'C'})[c]??'N')).join(''));

// Exact suffix/prefix assembly and PCR product construction.
const assembled=Lab.overlap([{key:'a',letters:'ACGTTTAAGGC',title:'A'},{key:'b',letters:'AAGGCCCCG',title:'B'}],
  ['a','b'],{minOverlap:4,circularize:false});
assert.equal(assembled.sequence,'ACGTTTAAGGCCCCG');
const template='ACGTACGTACGTACGTAAAAGGTACCTTTTTTTTTTAAAAAAAAAA';
const pcr=Lab.pcr([{key:'t',letters:template,title:'Template'}],['t'],
  {forwardPrimer:'ACGTACGTAC',reversePrimer:'TTTTTTTTTT',forwardTail:'GAATTC',reverseTail:'',maxMismatch:0});
assert.equal(pcr.sequence,'GAATTCACGTACGTACGTACGTAAAAGGTACCTTTTTTTTTTAAAAAAAAAATTTTTTTTTT');
assert.equal(pcr.features.length,3);
assert.ok(pcr.notes.some(n=>n.includes('Forward binding at 1')));

// Primer predictions, guides, ORFs and RNA pairing all produce bounded reports.
assert.equal(Lab.bindingPredictions([{key:'t',letters:template,title:'Template'}],['t'],
  {oligo:'ACGTACGTAC',maxMismatch:0}).report.rows.length,4);
assert.ok(Lab.crispr([{key:'g',letters:'A'.repeat(10)+'GGGGGGGGGGGGGGGGGGGGGG'+'GGG'+'ACGT'}],['g'],{}).report.rows.length>0);
const orfs=Lab.orfs([{key:'o',letters:'ATGAAATTTTAGGGATGAAATAA',title:'O'}],['o'],{minAA:2});
assert.equal(orfs.report.rows[0][4],'3 aa');
assert.equal(Lab.rnaStructure([{key:'r',letters:'GGGAAACCC'}],['r']).report.metrics[0][0],3);
assert.equal(Lab.reverseTranslate([],[],{protein:'MKF*'}).sequence,'ATGAAATTTTAA');
assert.equal(Lab.autoFeatures([{key:'f',letters:'TTGACAATGAAATTTTAGTATAATAAAA',title:'F'}],['f']).features.length,4);
assert.equal(Lab.oligoTable('ACGTACGTACGT')[0].gc,.5);
const product=Lab.makeProduct({name:'Test product',sequence:'ACGT',circular:false,operation:'Test',
  parents:['Test source'],features:[Lab.feature('Test','source',1,4)],notes:['ok'],method:'digest',selected:['x'],params:{}});
assert.equal(product.kind,'DNA');assert.equal(product.lab.operation,'Test');assert.equal(product.virtual,true);
const gatewayInput=[
  {key:'attb',letters:'GTGGCACAACTTTGTACGTACGTGTGGCACAACTTTGT',title:'attB fragment'},
  {key:'attp',letters:'CCAAACTTTGTACAAAAGGTCCAAACTTTGTACAAAA',circular:true,title:'attP donor'}];
assert.equal(Lab.gateway(gatewayInput,['attb','attp'],{reaction:'BP'}).sequence.length,41);
assert.equal(Lab.modifySite([{key:'s',letters:'GAATTACGTACGTACGTACGTACGT',title:'S'}],['s'],
  {enzyme:'EcoRI',mode:'add',maxEdits:1}).sequence,'GAATTCCGTACGTACGTACGTACGT');
assert.equal(Lab.silentMutations([{key:'o',letters:'ATGAAATTTTAA',title:'O'}],['o'],{maxChanges:2}).sequence,'ATGAAGTTTTCA');
assert.equal(Lab.applyEdits([{key:'s',letters:'ACGTACGT',title:'S'}],['s'],{kind:'delete',position:2,length:3}).sequence,'AACGT');
assert.equal(Lab.codonOptimize([{key:'c',letters:'ATGAAATTTTAA',title:'C'}],['c'],{host:'Human'}).sequence,'ATGAAGTTCTGA');
assert.equal(Lab.syntheticConstruct([],[],{protein:'MKF*',host:'E. coli'}).sequence,'ATGAAATTTTAA');
assert.equal(Lab.sequenceAssembly([{key:'a',letters:'ACGTTTAAGGC',title:'A'},{key:'b',letters:'AAGGCCCCG',title:'B'}],['a','b'],{minOverlap:4}).sequence,
  'ACGTTTAAGGCCCCG');
assert.ok(Lab.pcrSpecificity([{key:'s',letters:'ACGTACGTACGTACGT',title:'S'},{key:'o',letters:'TTTTACGTACGTAAAA',title:'O'}],
  ['s','o'],{forwardPrimer:'ACGTACGTAC',reversePrimer:'ACGTACGTAC',minSize:10,maxSize:50}).report.rows.length>0);
assert.ok(Lab.hybridization([{key:'s',letters:'ACGTACGTACGTACGT',title:'S'}],['s'],{probe:'ACGTACGTAC'}).report.rows.length>0);
assert.ok(Lab.gelSvg([{name:'Ladder',role:'Ladder',bands:[1000,500]},{name:'S',role:'Sample',bands:[500]}]).startsWith('<svg'));
assert.deepEqual(Lab.overhangList('AATT:GGCC,TTAA:CCGG',2),[['AATT','GGCC'],['TTAA','CCGG']]);
const filePCRSource=[{key:'template',letters:'ACGTACGTACGTACGTAAAA'+'TTTTTTTTTTAAAAAAAAAA',circular:false,title:'Template',
  primers:[{name:'Forward',sequence:'ACGTACGTAC',link:'',segments:[],fields:[]},
           {name:'Reverse',sequence:'TTTTTTTTTT',link:'',segments:[],fields:[]}]}];
assert.ok(Lab.filePCR(filePCRSource,['template'],{fileForward:'forward',fileReverse:'reverse'}).sequence.startsWith('ACGTACGTAC'));
console.log('Lab simulation checks passed');
