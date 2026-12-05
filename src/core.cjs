'use strict';
const {randomInt,createHash,timingSafeEqual}=require('node:crypto');
const fs=require('node:fs');
const MIN=2, MAX=150000;
function isPrimeExponent(n) {
  if(!Number.isSafeInteger(n)||n<MIN||n>MAX)return false;
  if(n%2===0)return n===2;
  for(let d=3;d*d<=n;d+=2)if(n%d===0)return false;
  return true;
}
function pick(profile='short') {
  const [low,high]=profile==='long'?[15001,60000]:[3001,12000];
  for(let i=0;i<512;i++) {
    const p=randomInt(low,high+1);
    if(isPrimeExponent(p))return p;
  }
  return profile==='long'?15013:3001;
}
function fresh(p) {
  if(!isPrimeExponent(p))throw Error('Enter a prime exponent from 2 to '+MAX.toLocaleString('en-US')+'.');
  return {p,i:0,residue:p===2?'0':'4',activeMs:0,startedAt:Date.now()};
}
function maskFor(p){return (1n<<BigInt(p))-1n;}
function engine(job){
  const {p}=job, mask=maskFor(p), shift=BigInt(p), total=p-2;
  let i=job.i,s=BigInt('0x'+job.residue);
  return {get complete(){return i===total;},step(){
    if(i>=total)return;
    const x=s*s-2n;
    if(x<0n)s=x+mask;
    else {s=(x&mask)+(x>>shift);if(s>=mask)s-=mask;}
    i++;
  },snapshot(){return {i,residue:s.toString(16),result:i===total?(s===0n?'prime':'composite'):null};}};
}
function validJob(j) {
  return j&&isPrimeExponent(j.p)&&Number.isInteger(j.i)&&j.i>=0&&j.i<=j.p-2&&
    typeof j.residue==='string'&&/^(0|[1-9a-f][0-9a-f]*)$/.test(j.residue)&&j.residue.length<=Math.ceil(j.p/4)&&
    BigInt('0x'+j.residue)<maskFor(j.p)&&
    (j.i!==0||j.residue===(j.p===2?'0':'4'))&&Number.isFinite(j.activeMs)&&j.activeMs>=0&&
    Number.isFinite(j.startedAt)&&j.startedAt>0;
}
function digest(value){return createHash('sha256').update(value).digest('hex');}
function checkpoint(file,job) {
  if(!validJob(job))throw Error('Invalid checkpoint state.');
  const payload=JSON.stringify({version:1,job}), temp=file+'.tmp';
  const fd=fs.openSync(temp,'w',0o600);
  try{fs.writeFileSync(fd,JSON.stringify({payload,sha256:digest(payload)}));fs.fsyncSync(fd);}
  finally{fs.closeSync(fd);}
  fs.renameSync(temp,file);
}
function restore(file) {
  if(!fs.existsSync(file))return null;
  if(fs.statSync(file).size>90000)throw Error('Checkpoint is too large.');
  const {payload,sha256}=JSON.parse(fs.readFileSync(file,'utf8'));
  if(typeof payload!=='string'||typeof sha256!=='string'||!/^[0-9a-f]{64}$/.test(sha256)||
    !timingSafeEqual(Buffer.from(sha256,'hex'),Buffer.from(digest(payload),'hex')))throw Error('Checkpoint integrity check failed.');
  const record=JSON.parse(payload);
  if(record.version!==1||!validJob(record.job))throw Error('Checkpoint format not supported.');
  return record.job;
}
function gate({armed,battery,idle,thermal,sleeping,locked},threshold=300) {
  if(!armed)return 'paused';
  if(sleeping)return 'sleeping';
  if(battery!==false)return 'battery';
  if(['serious','critical'].includes(thermal))return 'hot';
  if(idle<threshold&&!locked)return 'active';
  return 'running';
}
function cooldown(ms){return Math.max(25,Math.ceil(ms*9));}
function budgetDelay(samples,now,ceiling=5850,span=60000){
  while(samples.length&&samples[0].at<=now-span)samples.shift();
  let total=samples.reduce((sum,item)=>sum+item.ms,0);
  for(const item of samples){
    if(total<ceiling)return 0;
    total-=item.ms;
    if(total<ceiling)return Math.max(1,Math.ceil(item.at+span-now));
  }
  return 0;
}
module.exports={budgetDelay,MIN,MAX,isPrimeExponent,pick,fresh,engine,validJob,checkpoint,restore,gate,cooldown,digest};
