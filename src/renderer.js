'use strict';
const el=id=>document.getElementById(id);
let current=null;
const explanations={
  waiting:'Choose a candidate to get started.',
  paused:'Nothing is running. Enable Quiet Hunt to use idle time.',
  battery:'No math runs on battery. Plug in to continue when idle.',
  active:'No math runs while you’re using the Mac.',
  hot:'Work will resume when the Mac cools down.',
  sleeping:'No work is done during sleep.',
  running:'Running the exact Lucas–Lehmer test in short bursts.',
  prime:'The final residue is zero. This Mersenne number is prime. That does not establish a new discovery or a payout.',
  composite:'The final residue is nonzero. This Mersenne number is composite.',
  error:'Work is stopped. Your last good checkpoint is kept if available.'
};
function draw(s){
  current=s;
  el('tag').textContent=s.reasonLabel;
  el('candidate').textContent=s.p?'2^'+s.p.toLocaleString()+' − 1':'No candidate set';
  el('progress').max=s.total||1;
  el('progress').value=s.finished&&!s.total?1:s.done;
  el('counts').textContent=s.total?s.done.toLocaleString()+' / '+s.total.toLocaleString()+' steps':(s.finished?'Trivial exact case':'0 steps');
  el('time').textContent=(s.activeMs/1000).toFixed(1)+'s compute';
  el('explanation').textContent=explanations[s.reason];
  el('problem').textContent=s.error||'';
  el('enable').disabled=!s.p||s.finished;
  el('enable').textContent=s.armed?'Pause and save':'Enable Quiet Hunt';
}
function safely(action){return async event=>{event?.preventDefault();el('problem').textContent='';try{await action();}catch(e){el('problem').textContent=e.message.split('Error: ').at(-1);}};}
window.quiet.onState(draw);
window.quiet.read().then(draw).catch(e=>{el('problem').textContent=e.message;});
el('pick').addEventListener('click',safely(async()=>{el('exponent').value=await window.quiet.pick(el('range').value);el('exponent').focus();}));
el('choose').addEventListener('submit',safely(async()=>draw(await window.quiet.choose(el('exponent').value.trim()))));
el('enable').addEventListener('click',safely(async()=>draw(await window.quiet.arm(!current?.armed))));
el('gimps').addEventListener('click',safely(()=>window.quiet.gimps()));
