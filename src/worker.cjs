'use strict';
const {parentPort,workerData}=require('node:worker_threads');
const {performance}=require('node:perf_hooks');
const {engine}=require('./core.cjs');
const flag=new Int32Array(workerData.flag);
const calc=engine(workerData.job);
parentPort.on('message',()=>{
  const start=performance.now(),cpuStart=process.threadCpuUsage?.();
  let count=0;
  while(!calc.complete&&Atomics.load(flag,0)===1&&count<5000&&performance.now()-start<12) {
    calc.step();count++;
  }
  const usedMs=performance.now()-start;
  const cpu=cpuStart?process.threadCpuUsage(cpuStart):null;
  const cpuMs=cpu?(cpu.user+cpu.system)/1000:usedMs;
  parentPort.postMessage({...calc.snapshot(),usedMs,cpuMs,count});
});
