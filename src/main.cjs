'use strict';
const {app,BrowserWindow,Menu,Tray,nativeImage,ipcMain,powerMonitor,shell,dialog,session}=require('electron');
const {Worker}=require('node:worker_threads');
const {performance}=require('node:perf_hooks');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const C=require('./core.cjs');
const smoke=process.argv.includes('--quiet-hunt-smoke');
if(smoke)app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'quiet-hunt-smoke-')));
app.setName('Quiet Hunt');
app.enableSandbox();
const flag=new Int32Array(new SharedArrayBuffer(4));
const statusLabels={waiting:'Ready',paused:'Paused',battery:'Waiting for wall power',active:'Waiting for five minutes of idle time',hot:'Paused for temperature',sleeping:'Paused while asleep',running:'Testing quietly',prime:'Proven prime',composite:'Proven composite',error:'Paused after an error'};
let window,tray,job=null,worker=null,inFlight=false,timer,pollTimer,armed=false,sleeping=false,locked=false,quit=false,reason='waiting',error='',file,lastWrite=0,lastTitle='';
let signals={battery:undefined,idle:0,thermal:'unknown'};
const usage=[];
if(!smoke&&!app.requestSingleInstanceLock())app.quit();
else app.on('second-instance',()=>show());
function current(){
  const live=job&&job.i<job.p-2;
  return {p:job?.p??null,done:job?.i??0,total:job?job.p-2:0,activeMs:job?.activeMs??0,armed,reason,reasonLabel:statusLabels[reason],error,finished:!!job&&!live};
}
function publish(){
  const data=current();
  if(window&&!window.isDestroyed())window.webContents.send('quiet-state',data);
  if(tray&&lastTitle!==reason+'|'+armed+'|'+data.p){
    lastTitle=reason+'|'+armed+'|'+data.p;
    tray.setToolTip('Quiet Hunt · '+statusLabels[reason]);
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:statusLabels[reason],enabled:false},
      {label:'Open Quiet Hunt',click:show},
      {label:armed?'Pause':'Enable Quiet Hunt',enabled:!!job&&!data.finished,click:()=>setArmed(!armed)},
      {type:'separator'},
      {label:'Quit Quiet Hunt',click:()=>app.quit()}]));
  }
}
function save(){
  if(!job)return;
  try{C.checkpoint(file,job);lastWrite=Date.now();}
  catch(e){armed=false;Atomics.store(flag,0,0);reason='error';error='Could not write your checkpoint. '+e.message;}
}
function detect(){
  try{signals.battery=powerMonitor.isOnBatteryPower();}catch{signals.battery=undefined;}
  try{signals.idle=powerMonitor.getSystemIdleTime();}catch{signals.idle=0;}
  try{signals.thermal=powerMonitor.getCurrentThermalState();}catch{signals.thermal='unknown';}
}
function onFailure(message){
  armed=false;Atomics.store(flag,0,0);clearTimeout(timer);inFlight=false;
  if(worker){const old=worker;worker=null;void old.terminate();}
  save();error=message;reason='error';publish();
}
function refresh(){
  if(!job)reason=error?'error':'waiting';
  else if(job.i===job.p-2)reason=job.residue==='0'?'prime':'composite';
  else reason=error?'error':C.gate({...signals,armed,sleeping,locked});
  Atomics.store(flag,0,reason==='running'?1:0);
  if(reason!=='running'&&timer){clearTimeout(timer);timer=null;}
  if(reason==='running'&&!timer&&!inFlight)queue(0);
  publish();
}
function queue(delay){
  if(quit)return;
  timer=setTimeout(()=>{
    timer=null;
    if(quit||reason!=='running'||inFlight)return;
    const wait=C.budgetDelay(usage,performance.now());
    if(wait){queue(wait);return;}
    if(!worker){
      const next=new Worker(path.join(__dirname,'worker.cjs'),{workerData:{job,flag:flag.buffer}});
      worker=next;
      next.on('error',e=>{if(worker===next)onFailure('The calculation stopped: '+e.message);});
      next.on('exit',code=>{if(worker===next&&code!==0)onFailure('The calculation stopped unexpectedly.');});
      next.on('message',m=>{
        if(worker!==next||quit)return;
        inFlight=false;
        usage.push({at:performance.now(),ms:m.cpuMs});
        job.i=m.i;job.residue=m.residue;job.activeMs+=m.cpuMs;
        if(m.result||reason!=='running'||Date.now()-lastWrite>=3000)save();
        if(m.result){worker=null;void next.terminate();armed=false;}
        if(!m.result&&reason==='running'&&!error)queue(C.cooldown(m.usedMs));
        refresh();
      });
    }
    inFlight=true;
    worker.postMessage('slice');
  },delay);
}
function setArmed(action){
  if(!job||job.i===job.p-2)return current();
  armed=action;error='';
  if(!armed){Atomics.store(flag,0,0);save();}
  detect();refresh();return current();
}
function show(){
  if(!window||window.isDestroyed())return;
  window.show();window.focus();
}
function accept(event){
  if(!window||event.sender!==window.webContents||event.senderFrame?.url!==window.webContents.mainFrame.url)throw Error('Request did not come from Quiet Hunt.');
}
function endpoint(name,cb){ipcMain.handle('quiet-'+name,(event,...args)=>{accept(event);return cb(...args);});}
function bind(){
  endpoint('read',current);
  endpoint('pick',profile=>C.pick(profile));
  endpoint('choose',async raw=>{
    if(typeof raw!=='string'||!/^[0-9]{1,6}$/.test(raw))throw Error('Enter an exponent, not the expanded number.');
    const chosen=C.fresh(Number(raw));
    if(job&&job.p===chosen.p)return current();
    if(job&&job.i<job.p-2){
      const answer=await dialog.showMessageBox(window,{type:'question',title:'Replace this candidate?',message:'This replaces the current candidate and its saved progress.',buttons:['Keep current','Replace'],defaultId:0,cancelId:0});
      if(answer.response!==1)return current();
    }
    armed=false;Atomics.store(flag,0,0);
    if(worker){const old=worker;worker=null;void old.terminate();}
    inFlight=false;clearTimeout(timer);timer=null;job=chosen;error='';save();refresh();
    return current();
  });
  endpoint('arm',flag=>setArmed(flag===true));
  endpoint('gimps',()=>shell.openExternal('https://www.mersenne.org/gettingstarted/'));
}
app.whenReady().then(async()=>{
  file=path.join(app.getPath('userData'),'hunt.json');
  try{fs.mkdirSync(path.dirname(file),{recursive:true});job=C.restore(file);}
  catch(e){error='Saved progress could not be loaded. '+e.message;}
  window=new BrowserWindow({width:760,height:785,minWidth:540,minHeight:620,show:false,backgroundColor:'#0b1412',
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false}});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',event=>event.preventDefault());
  session.defaultSession.setPermissionRequestHandler((_wc,_permission,reply)=>reply(false));
  if(!smoke){
    try{tray=new Tray(nativeImage.createEmpty());tray.setTitle('◉ Quiet Hunt');}catch{}
    window.on('close',event=>{if(!quit&&tray){event.preventDefault();window.hide();}});
    window.once('ready-to-show',()=>window.show());
  }
  bind();
  for(const [event,fn] of [['suspend',()=>sleeping=true],['resume',()=>sleeping=false],['lock-screen',()=>locked=true],['unlock-screen',()=>locked=false],['on-battery',()=>{}],['on-ac',()=>{}],['thermal-state-change',()=>{}]]){
    powerMonitor.on(event,()=>{fn();detect();refresh();if(reason!=='running')save();});
  }
  pollTimer=setInterval(()=>{detect();refresh();},750);
  detect();refresh();
  await window.loadFile(path.join(__dirname,'index.html'));
  if(smoke){
    try{
      const report=await window.webContents.executeJavaScript("(async()=>({title:document.title,job:(await window.quiet.read()).p,armed:(await window.quiet.choose('127')).armed,chosen:(await window.quiet.read()).p,sandbox:typeof window.require==='undefined',button:!!document.querySelector('#enable')}))()");
      console.log(JSON.stringify(report));
      if(report.title!=='Quiet Hunt'||report.job!==null||report.armed||report.chosen!==127||!report.sandbox||!report.button)throw Error('desktop smoke test failed');
      app.exit(0);
    }catch(e){console.error(e);app.exit(1);}
  }
}).catch(e=>{console.error(e);app.exit(1);});
app.on('activate',show);
app.on('before-quit',()=>{quit=true;armed=false;Atomics.store(flag,0,0);clearInterval(pollTimer);clearTimeout(timer);save();});
app.on('window-all-closed',()=>app.quit());
