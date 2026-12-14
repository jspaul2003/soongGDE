'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context={window:{addEventListener(){}},document:{getElementById(){}},console};
vm.createContext(context);
vm.runInContext(fs.readFileSync(require.resolve('../Web/drawing.js'),'utf8'),context);
// Within the reader's XML element and per-feature limits, but previously
// quadratic even before generating an unbounded SVG full of paths.
context.stress={sequence:'A'.repeat(500000),features:Array.from({length:70},(_,i)=>({
  name:'Multipart '+i,segments:Array.from({length:2048},(_,j)=>({
    start:(i*2048+j)*3+1,end:(i*2048+j)*3+1,kind:'standard'}))
}))};
const data=vm.runInContext('mapData(stress,stress.features.map((_,i)=>i),69)',context,{timeout:3000});
assert.equal(data.limited,true);
assert.equal(data.entries[0].i,69);
assert.equal(data.entries[0].parts.length,2048,'selected annotation remains complete');
assert.ok(data.entries.reduce((n,e)=>n+e.parts.length,0)<=4000);
assert.equal(data.tracks,1,'disjoint segments can share a track');

// Track assignment agrees with a separate pairwise intersection check.
let seed=1;
const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
for(let trial=0;trial<40;trial++){
  context.fixture={sequence:'N'.repeat(100),features:Array.from({length:30},(_,i)=>({
    name:'F'+i,segments:Array.from({length:1+random(5)},()=>{
      const start=1+random(100),end=1+random(100);return {start,end,kind:'standard'};
    })
  }))};
  const mapped=vm.runInContext('mapData(fixture,fixture.features.map((_,i)=>i),null)',context);
  for(const a of mapped.entries)for(const b of mapped.entries){
    if(a.i===b.i||a.lane!==b.lane)continue;
    assert.ok(!a.ranges.some(([x,y])=>b.ranges.some(([l,r])=>x<r&&l<y)),'overlapping features never share a track');
  }
}
console.log('Bounded multipart map rendering and track intersection checks passed');
