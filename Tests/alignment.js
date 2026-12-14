'use strict';
const assert=require('node:assert/strict');
const {align,profile}=require('../Web/alignment.js');

// Independent full-matrix check of pairwise optimality, including after
// the aligned pairs have been merged into a single reference-based view.
function distance(a,b){
  const matrix=Array.from({length:a.length+1},()=>[]);
  for(let i=0;i<=a.length;i++){
    for(let j=0;j<=b.length;j++){
      matrix[i][j]=!i?j:!j?i:Math.min(matrix[i-1][j-1]+Number(a[i-1]!==b[j-1]),
        matrix[i-1][j]+1,matrix[i][j-1]+1);
    }
  }
  return matrix[a.length][b.length];
}
let seed=654321;
function random(n){
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  return seed%n;
}
const input=strings=>strings.map((letters,i)=>({letters,title:'Row '+i}));
for(let t=0;t<750;t++){
  const strings=Array.from({length:2+random(8)},()=>Array.from({length:random(24)+1},()=>'XYZ'[random(3)]).join(''));
  const source=input(strings),rows=align(source),s=profile(rows);
  assert.deepEqual(source,input(strings));
  assert.equal(s.rows.length,strings.length);
  for(const [i,row] of rows.entries()){
    assert.equal(row.letters.replaceAll('-',''),strings[i]);
    const {matches,substitutions,insertions,deletions}=s.counts[i];
    assert.equal(matches+substitutions+deletions,strings[0].length);
    assert.equal(substitutions+insertions+deletions,distance(strings[0],strings[i]));
  }
  const vote=s.consensus(0,s.width);
  for(let j=0;j<s.width;j++){
    const column=rows.map(r=>r.letters[j]);
    assert.equal(s.refPosition(j),rows[0].letters.slice(0,j+1).replaceAll('-','').length);
    assert.equal(s.differences[j],Number(new Set(column).size>1));
    assert.equal(vote[j],column.find(c=>column.filter(v=>v===c).length>column.length/2)||'·');
  }
}
const text='Z'+'XXYY'.repeat(3000)+'Z';
const other='Y'+text.slice(1,801)+'XYZ'+text.slice(801,-1)+'X';
const band=profile(align(input([text,other])));
assert.equal(band.counts[1].insertions,3);
assert.equal(band.changed,5);
assert.equal(band.refPosition(band.width-1),text.length);
assert.throws(()=>align(input(['X'.repeat(12000),'Z'.repeat(12000)])),/limit/);
assert.throws(()=>align(input(['X'.repeat(250001),'ZZ'])),/250,000/);
assert.throws(()=>align(input(['-.','Y'])),/only gaps/);
assert.throws(()=>profile(input(['X','YY'])),/same column/);
const saved=profile(input(['Nn-.?','N--X?']));
assert.equal(saved.changed,2);
assert.equal(saved.consensus(0,saved.width),'N·-·?');
assert.deepEqual(saved.counts[1],{matches:2,substitutions:0,insertions:1,deletions:1});
console.log('Reference comparison checks passed');
