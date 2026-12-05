'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Worker}=require('node:worker_threads');
const C=require('../src/core.cjs');
function finish(e){while(!e.complete)e.step();return e.snapshot();}
test('Lucas–Lehmer recognizes known primes and rejects composite Mersenne numbers',()=>{
  for(const p of [2,3,5,7,13,17,19,31,61,89,107,127,521])assert.equal(finish(C.engine(C.fresh(p))).result,'prime',String(p));
  for(const p of [11,23,29,37,41,47,53,59,67,71])assert.equal(finish(C.engine(C.fresh(p))).result,'composite',String(p));
  for(const p of [0,1,4,12,1000000,3.1])assert.throws(()=>C.fresh(p));
  for(let p=3;p<350;p+=2)if(C.isPrimeExponent(p)){
    const m=(1n<<BigInt(p))-1n;let r=4n;
    for(let i=0;i<p-2;i++)r=(r*r-2n+m)%m;
    assert.equal(finish(C.engine(C.fresh(p))).residue,r.toString(16));
  }
});
test('checkpoint restores the exact residue and rejects corruption',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quiet-hunt-test-'));
  try {
    const file=path.join(dir,'checkpoint.json'),job=C.fresh(127),e=C.engine(job);
    for(let i=0;i<67;i++)e.step();
    const {i,residue}=e.snapshot();C.checkpoint(file,{...job,i,residue});
    assert.equal(C.restore(file).i,67);
    assert.deepEqual(finish(C.engine(C.restore(file))),finish(C.engine(job)));
    fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/"sha256":"./,'"sha256":"z'));
    assert.throws(()=>C.restore(file));
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test('quiet policy locks out battery, sleep, thermal warnings and active use',()=>{
  const ready={armed:true,battery:false,idle:300,thermal:'nominal',sleeping:false,locked:false};
  assert.equal(C.gate(ready),'running');
  for(const [fields,want] of [[{armed:false},'paused'],[{battery:true},'battery'],[{battery:undefined},'battery'],[{sleeping:true},'sleeping'],[{thermal:'serious'},'hot'],[{idle:10},'active'],[{idle:10,locked:true},'running']])assert.equal(C.gate({...ready,...fields}),want);
  assert.equal(C.cooldown(12),108);
  for(const profile of ['short','long'])for(let i=0;i<20;i++)assert.ok(C.isPrimeExponent(C.pick(profile)));
});
test('the worker honors pause and finishes only when enabled',async()=>{
  const flag=new SharedArrayBuffer(4), control=new Int32Array(flag);
  const w=new Worker(path.join(__dirname,'../src/worker.cjs'),{workerData:{job:C.fresh(127),flag}});
  const slice=()=>new Promise(resolve=>{w.once('message',resolve);w.postMessage({});});
  try{
    assert.equal((await slice()).i,0);
    Atomics.store(control,0,1);
    assert.equal((await slice()).result,'prime');
  } finally {await w.terminate();}
});

test('rolling worker budget defers until credited work ages out',()=>{
  const usage=[{at:1000,ms:3000},{at:2000,ms:2800},{at:3000,ms:100}];
  assert.equal(C.budgetDelay(usage,59000),2000);
  assert.equal(C.budgetDelay(usage,61001),0);
  assert.equal(usage.length,2);
});
