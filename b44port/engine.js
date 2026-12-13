// SurfStrong with Jerson: game engine (canvas, audio, input, levels, leaderboard hooks)
/* eslint-disable */
let started=false;
export function startGame(hooks){
if(started)return;started=true;

// ---------- setup ----------
const W0=960,H0=540,HZ=250,WATER=400,SX=250;
const cv=document.getElementById('c'),ctx=cv.getContext('2d');
const $=id=>document.getElementById(id);
const isTouch=matchMedia('(pointer:coarse)').matches||('ontouchstart' in window);
document.body.classList.toggle('touch',isTouch);
const K=isTouch?{jump:'JUMP',spin:'SPIN',flip:'FLIP',grab:'GRAB'}:{jump:'SPACE',spin:'K',flip:'L',grab:'J'};
$('keys').textContent=isTouch
  ?'Left thumb: JUMP (hold to go higher). Right thumb: SPIN, FLIP and GRAB. Land on rails to grind, then trick off them for a combo.'
  :'SPACE jump (hold to go higher) · K spin · L flip · J grab (hold) · land on rails to grind, trick off them for a combo · P pause';

const store={get(k,d){try{const v=localStorage.getItem('ssg_'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},
             set(k,v){try{localStorage.setItem('ssg_'+k,JSON.stringify(v))}catch(e){}}};
let unlocked=store.get('lvl',0),best=store.get('best',0),muted=store.get('mute',false);

let scaleF=1;
function fit(){
  const r=$('stage').getBoundingClientRect();
  let w=r.width-12,h=r.height-12;
  if(w/h>16/9)w=h*16/9;else h=w*9/16;
  cv.style.width=w+'px';cv.style.height=h+'px';
  const dpr=Math.min(2,window.devicePixelRatio||1);
  cv.width=Math.max(1,Math.round(w*dpr));cv.height=Math.max(1,Math.round(h*dpr));
  scaleF=cv.width/W0;
}
const ro=new ResizeObserver(fit);ro.observe($('stage'));fit();

// ---------- levels and story ----------
const STORIES=[
 {place:'La Libertad',text:'Jerson grew up on the waves of La Libertad. Today he is teaching you rule number one: stay on your board. Hop the birds floating on the water.'},
 {place:'La Libertad at dawn',text:'The fishing pangas are heading out at sunrise. Jump the boats, and when you see a pink rail, land on it to grind.'},
 {place:'El Tunco',text:'Word on the beach: sharks have been spotted off El Tunco. Jerson is not scared. Jump them and keep the stoke up.'},
 {place:'The Pier',text:'The old pier at La Libertad. Locals say nobody has ground the whole thing. Hold jump to get up there and change that.'},
 {place:'El Zonte',text:'El Zonte is calling. Bigger swell, faster waves. Chain grabs, grinds, spins and flips without touching the water for a huge combo.'},
 {place:'Punta Roca',text:'Punta Roca, one of the most famous waves in El Salvador. Only the strong surf here. Surf Strong.'}
];
const story=l=>l<STORIES.length?STORIES[l]:{place:'Open Pacific',text:`The swell keeps building. Level ${l}. How far can Jerson ride?`};
const levelName=l=>l===0?'Learner Mode':'Level '+l;
const POOLS=[['bird'],['bird','bird','panga','rail'],['bird','panga','shark','shark','rail','longrail'],['bird','panga','shark','rail','pier','railrun','railrun'],['bird','panga','shark','shark','longrail','pier','railrun','railrun']];
function cfg(l){return{target:l===0?300:450+l*150,speed:260+Math.min(l,12)*35,ramp:.25,pool:POOLS[Math.min(l,4)],
  minGap:Math.max(300,640-l*50),varGap:Math.max(200,420-l*20)}}
const TIPS={
 0:[{d:0,t:`Tap ${K.jump} to hop over the birds`},{d:70,t:`Hold ${K.jump} to jump higher`},{d:120,t:`In the air, tap ${K.spin} for a 360`},{d:180,t:`Tap ${K.flip} in the air for a backflip`},{d:240,t:`Hold ${K.grab} in the air, let go before you land`}],
 1:[{d:0,t:'Land on the pink rail to grind it'},{d:60,t:`Hold ${K.jump} to clear the fishing boats`},{d:130,t:'Grab onto a rail, grind, then trick off it: one big combo'}],
 2:[{d:0,t:'Sharks ahead. Jump them!'},{d:90,t:'Long rails: pop up, trick, land back on the rail'}],
 3:[{d:0,t:'Rail stairs: pop from each rail up to the next one'},{d:120,t:`Hold ${K.jump} to get up on the pier and grind`}],
 5:[{d:0,t:'Three-rail stairs now. Keep climbing!'}]
};
const CLEAR={bird:'BIRD HOP',panga:'BOAT JUMP',shark:'SHARK JUMP'};

// ---------- state ----------
let mode='menu',level=0,C=cfg(0),score=0,levelStartScore=0,lives=3,dist=0,scroll=0,t=0,spd=220;
const freshP=(inv=0)=>({state:'ride',y:WATER,vy:0,spin:0,spinT:0,flip:0,flipT:0,air:null,grind:null,chain:null,wipeT:0,inv});
let P=freshP();
let rideCheer=12,halfSaid=false,objs=[],parts=[],pops=[],gap=600,shake=0,tip=null,tipIdx=0,grindTick=0;
const inp={jump:false,grab:false};
const stars=Array.from({length:80},()=>({x:Math.random()*W0,y:Math.random()*(HZ-30),r:Math.random()*1.4+.3,p:Math.random()*6}));
const waterY=x=>WATER+Math.sin(x*.011+t*1.8)*5;

// ---------- audio ----------
let AC=null,master,musicG,sfxG,noiseBuf,nextT=0,step=0;
const SPB=60/104/4;
const CHORDS=[[220,261.63,329.63],[174.61,220,261.63],[261.63,329.63,392],[196,246.94,293.66]];
const ROOTS=[110,87.31,130.81,98];
function initAudio(){
  if(AC){if(AC.state==='suspended')AC.resume();return}
  try{AC=new (window.AudioContext||window.webkitAudioContext)()}catch(e){return}
  master=AC.createGain();master.gain.value=muted?0:.8;master.connect(AC.destination);
  musicG=AC.createGain();musicG.gain.value=.32;musicG.connect(master);
  sfxG=AC.createGain();sfxG.gain.value=.7;sfxG.connect(master);
  noiseBuf=AC.createBuffer(1,AC.sampleRate,AC.sampleRate);
  const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  nextT=AC.currentTime+.05;setInterval(sched,25);
}
function blip(dest,type,f1,f2,time,dur,vol,lp){
  const o=AC.createOscillator(),g=AC.createGain();o.type=type;
  o.frequency.setValueAtTime(f1,time);if(f2&&f2!==f1)o.frequency.exponentialRampToValueAtTime(f2,time+dur);
  g.gain.setValueAtTime(.0001,time);g.gain.exponentialRampToValueAtTime(vol,time+.01);g.gain.exponentialRampToValueAtTime(.0001,time+dur);
  let n=o;if(lp){const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=lp;o.connect(f);n=f}
  n.connect(g);g.connect(dest);o.start(time);o.stop(time+dur+.03);
}
function hiss(dest,time,dur,vol,type,freq){
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();
  s.buffer=noiseBuf;f.type=type;f.frequency.value=freq;
  g.gain.setValueAtTime(vol,time);g.gain.exponentialRampToValueAtTime(.0001,time+dur);
  s.connect(f);f.connect(g);g.connect(dest);s.start(time,Math.random()*.5);s.stop(time+dur+.02);
}
function pad(ch,time,dur){
  ch.forEach(f=>{const o=AC.createOscillator(),g=AC.createGain(),lp=AC.createBiquadFilter();
    o.type='sawtooth';o.frequency.value=f;o.detune.value=(Math.random()-.5)*14;lp.type='lowpass';lp.frequency.value=900;
    g.gain.setValueAtTime(0,time);g.gain.linearRampToValueAtTime(.035,time+.5);g.gain.linearRampToValueAtTime(0,time+dur);
    o.connect(lp);lp.connect(g);g.connect(musicG);o.start(time);o.stop(time+dur+.05)});
}
function playStep(st,time){
  const bar=Math.floor(st/16)%4,s=st%16,ch=CHORDS[bar];
  if(s%4===0)blip(musicG,'sine',150,42,time,.16,.9);
  if(s===4||s===12)hiss(musicG,time,.14,.35,'bandpass',1800);
  if(s%2===1)hiss(musicG,time,.04,.12,'highpass',7000);
  if(s%2===0)blip(musicG,'sawtooth',ROOTS[bar]*(s%4===2?2:1),0,time,SPB*1.7,.22,500);
  blip(musicG,'square',ch[s%3]*2,0,time,SPB*.8,.035,2400);
  if(s===0)pad(ch,time,SPB*16);
}
function sched(){if(!AC)return;while(nextT<AC.currentTime+.12){playStep(step,nextT);nextT+=SPB;step=(step+1)%64}}
const sfx={
  jump(){AC&&blip(sfxG,'square',280,720,AC.currentTime,.14,.12,3000)},
  spin(){AC&&hiss(sfxG,AC.currentTime,.25,.3,'bandpass',1400)},
  land(){AC&&hiss(sfxG,AC.currentTime,.18,.4,'lowpass',700)},
  grind(){AC&&blip(sfxG,'sawtooth',900,1200,AC.currentTime,.07,.05,4000)},
  wipe(){if(!AC)return;hiss(sfxG,AC.currentTime,.8,.55,'lowpass',900);blip(sfxG,'sine',420,70,AC.currentTime,.5,.3)},
  trick(){if(!AC)return;[660,880,1320].forEach((f,i)=>blip(sfxG,'square',f,0,AC.currentTime+i*.06,.12,.08,3500))},
  win(){if(!AC)return;[523,659,784,1047,1319].forEach((f,i)=>blip(sfxG,'square',f,0,AC.currentTime+i*.09,.22,.1,3500))}
};
function setMute(m){muted=m;store.set('mute',m);$('bMute').textContent=m?'✕':'♪';if(master)master.gain.value=m?0:.8;if(m)try{speechSynthesis.cancel()}catch(e){}}
// ---------- Spanish callouts ----------
const SAY={
  trick:['¡Olé!','¡Muy bien!','Hang ten!','Gnarly, amigo!','¡Eso!','¡Buena!','¡Qué chivo!','¡Así se hace!'],
  big:['Gnarly, amigo!','¡Muy bien!','¡Qué chivo!','¡Brutal!','¡Tremendo!','¡Increíble!','¡Olé, olé, olé!'],
  grind:['Hang ten!','¡Dale!','¡Dale, dale!','¡Sigue!'],
  wipe:['¡Ay, no!','¡Uy!','¡Casi!','¡Otra vez!','¡Ay, caramba!','¡Híjole!','¡Qué pena!','Wipeout, amigo!','¡Levántate!'],
  close:['¡Por poco!','¡Casi, casi!','Whoa, amigo!','¡Uf, qué cerca!'],
  ride:['¡Qué buena ola!','¡Arriba!','Surf strong!','¡Vamos, vamos!','Cowabunga!','¡Qué rico!','¡Puro surf!'],
  over:['¡Se acabó!','¡Mañana otra vez!','¡No te rindas!'],
  go:['¡Apúrate!','¡Vamos!','¡A surfear!','¡Vámonos!'],
  shark:['¡Cuidado, tiburón!','¡Cuidado!'],
  done:['¡Lo lograste!','¡Qué chivo!','¡Eres fuerte!','¡Campeón!']
};
let callout=null,lastSay=-9,esVoice=null,enVoice=null;
function pickVoice(){try{const v=speechSynthesis.getVoices().filter(x=>/^es/i.test(x.lang));
  esVoice=v.find(x=>/es[-_](MX|US|419|SV)/i.test(x.lang))||v[0]||null;
  const e=speechSynthesis.getVoices().filter(x=>/^en/i.test(x.lang));enVoice=e.find(x=>/en[-_]US/i.test(x.lang))||e[0]||null}catch(e){}}
try{pickVoice();speechSynthesis.addEventListener('voiceschanged',pickVoice)}catch(e){}
function say(kind,force){
  const now=performance.now()/1000;if(!force&&now-lastSay<1.1)return;lastSay=now;
  const list=SAY[kind],txt=list[Math.floor(Math.random()*list.length)];
  callout={t:txt,life:1.3,big:kind==='big'||kind==='done'};
  if(muted)return;
  try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(txt.replace(/[¡!]/g,''));
    const en=!txt.startsWith('¡'),v=en?enVoice:esVoice;u.lang=v?v.lang:(en?'en-US':'es-MX');if(v)u.voice=v;u.rate=1.15;u.pitch=1.1;u.volume=1;speechSynthesis.speak(u)}catch(e){}
}
setMute(muted);

// ---------- flow ----------
function show(id){document.querySelectorAll('.ov').forEach(o=>o.classList.toggle('on',o.id===id))}
function refreshMenu(){
  $('bPlay').textContent=unlocked>0?'CONTINUE: '+levelName(unlocked).toUpperCase():'PLAY';
  $('bNew').style.display=unlocked>0?'':'none';
}
function goMenu(){mode='menu';show('ovMenu');refreshMenu()}
function showStory(l){
  level=l;const s=story(l);
  $('stPlace').textContent=s.place;$('stName').textContent=levelName(l);$('stText').textContent=s.text;
  mode='story';show('ovStory');
}
function startLevel(l){
  level=l;C=cfg(l);dist=0;lives=3;levelStartScore=score;objs=[];parts=[];pops=[];gap=520;tipIdx=0;tip=null;
  P=freshP();
  inp.jump=inp.grab=false;mode='play';show('');callout=null;halfSaid=false;setTimeout(()=>{if(mode==='play')say('go',true)},400);
}
function saveBest(){if(score>best){best=Math.floor(score);store.set('best',best)}}
function levelDone(){
  mode='done';const bonus=lives*250;score+=bonus;saveBest();say('done',true);
  unlocked=Math.max(unlocked,level+1);store.set('lvl',unlocked);
  $('dnBonus').textContent=`${levelName(level)} cleared. Boards left bonus: +${bonus}`;
  $('dnScore').textContent=Math.floor(score).toLocaleString()+' pts';
  show('ovDone');sfx.win();
}
function gameOver(){
  say('over',true);
  openSubmit();
  mode='over';saveBest();$('ovScore').textContent=Math.floor(score).toLocaleString()+' pts';show('ovOver');
}
function pause(){if(mode==='play'){mode='paused';show('ovPause')}}
function resume(){if(mode==='paused'){mode='play';show('')}}
function goFull(){
  if(!isTouch)return;const el=document.documentElement;
  try{if(!document.fullscreenElement&&el.requestFullscreen){
    el.requestFullscreen().then(()=>{if(screen.orientation&&screen.orientation.lock)screen.orientation.lock('landscape').catch(()=>{})}).catch(()=>{})}}catch(e){}
}
$('bPlay').onclick=()=>{goFull();score=0;showStory(unlocked)};
$('bNew').onclick=()=>{goFull();score=0;unlocked=0;store.set('lvl',0);showStory(0)};
$('bGo').onclick=()=>startLevel(level);
$('bNext').onclick=()=>showStory(level+1);
$('bRetry').onclick=()=>{score=levelStartScore;startLevel(level)};
$('bMenu').onclick=goMenu;$('bMenu2').onclick=goMenu;$('bQuit').onclick=goMenu;
$('bResume').onclick=resume;
$('bPause').onclick=()=>mode==='play'?pause():resume();
$('bMute').onclick=()=>{initAudio();setMute(!muted)};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});

// ---------- online leaderboard (Base44) ----------
let lastSaved=null;
function renderBoard(el,rows,highlight){
  el.textContent='';
  if(!rows||!rows.length){const li=document.createElement('li');li.className='empty';li.textContent=rows?'No scores yet. Be the first!':'Couldn\'t load scores right now.';el.appendChild(li);return}
  rows.forEach(r=>{const li=document.createElement('li');if(highlight&&r.id===highlight)li.className='me';
    const n=document.createElement('span');n.className='n';n.textContent=r.name||'Surfer';
    const sc=document.createElement('span');sc.className='s';sc.textContent=Number(r.score||0).toLocaleString();
    li.append(n,sc);el.appendChild(li)});
}
async function refreshBoard(el){try{renderBoard(el,await hooks.loadTop(),lastSaved)}catch(e){renderBoard(el,null)}}
function openSubmit(){
  const f=$('lbForm');lastSaved=null;$('lbMsg').textContent='';
  f.style.display=Math.floor(score)>0?'':'none';
  $('lbName').value=store.get('name','');$('lbSave').disabled=false;
  refreshBoard($('lbOver'));
}
$('lbForm').addEventListener('submit',async e=>{
  e.preventDefault();const name=$('lbName').value.trim().slice(0,16);
  if(!name){$('lbMsg').textContent='Type a name first.';$('lbName').focus();return}
  $('lbSave').disabled=true;$('lbMsg').textContent='Saving...';
  try{const rec=await hooks.submitScore({name,score:Math.floor(score),level});lastSaved=rec&&rec.id;store.set('name',name);
    $('lbForm').style.display='none';$('lbMsg').textContent='Saved! You\'re on the board.';refreshBoard($('lbOver'))}
  catch(err){$('lbSave').disabled=false;$('lbMsg').textContent='Couldn\'t save. Try again.'}
});
$('bBoard').onclick=()=>{show('ovBoard');$('lbList').textContent='';refreshBoard($('lbList'))};
$('bBoardClose').onclick=goMenu;
refreshMenu();

// ---------- install as an app ----------
{
  const top=(()=>{try{return window.top===window}catch(e){return false}})();
  const standalone=matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches||navigator.standalone===true;
  const iOS=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  let deferred=null;const b=$('bInstall');
  if(top&&'serviceWorker' in navigator&&window.isSecureContext){
    navigator.serviceWorker.register('/sw.js').catch(()=>{});
  }
  addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;if(top&&!standalone)b.hidden=false});
  addEventListener('appinstalled',()=>{b.hidden=true;deferred=null});
  if(top&&!standalone&&iOS&&window.isSecureContext)b.hidden=false;
  b.onclick=async()=>{
    if(deferred){deferred.prompt();try{await deferred.userChoice}catch(e){}deferred=null;b.hidden=true}
    else if(iOS)show('ovIOS');
  };
  $('bIOSok').onclick=goMenu;
}

// ---------- input ----------
function act(a,down){
  if(a==='jump'){inp.jump=down;if(down&&mode==='play'&&(P.state==='ride'||P.state==='grind'))doJump()}
  else if(a==='spin'){if(down&&mode==='play'&&P.state==='air'){P.spinT+=360;sfx.spin()}}
  else if(a==='flip'){if(down&&mode==='play'&&P.state==='air'){P.flipT+=360;sfx.spin()}}
  else if(a==='grab')inp.grab=down;
}
document.querySelectorAll('[data-act]').forEach(b=>{
  const a=b.dataset.act;
  b.addEventListener('pointerdown',e=>{e.preventDefault();initAudio();b.classList.add('on');try{b.setPointerCapture(e.pointerId)}catch(_){}act(a,true)});
  const up=()=>{if(b.classList.contains('on')){b.classList.remove('on');act(a,false)}};
  b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);b.addEventListener('lostpointercapture',up);
  b.addEventListener('contextmenu',e=>e.preventDefault());
});
cv.addEventListener('pointerdown',e=>{e.preventDefault();initAudio();act('jump',true)});
cv.addEventListener('pointerup',()=>act('jump',false));
document.addEventListener('pointerdown',initAudio,{once:false});
const KEYMAP={Space:'jump',ArrowUp:'jump',KeyW:'jump',KeyK:'spin',KeyC:'spin',ArrowRight:'spin',KeyL:'flip',KeyV:'flip',ArrowLeft:'flip',KeyJ:'grab',KeyX:'grab',ArrowDown:'grab'};
addEventListener('keydown',e=>{
  if(e.target&&e.target.tagName==='INPUT')return;
  initAudio();
  if((e.code==='Space'||e.code==='Enter')&&mode!=='play'){const b=document.querySelector('.ov.on .btn');if(b){e.preventDefault();b.click()}return}
  if(e.code==='KeyP'||e.code==='Escape'){mode==='play'?pause():resume();return}
  const a=KEYMAP[e.code];if(!a)return;e.preventDefault();if(e.repeat)return;act(a,true);
});
addEventListener('keyup',e=>{if(e.target&&e.target.tagName==='INPUT')return;const a=KEYMAP[e.code];if(a&&a!=='spin')act(a,false)});

// ---------- game logic ----------
function pop(text,color,y){y=Math.max(178,y??P.y-120);let n=0;while(n++<6&&pops.some(q=>Math.abs(q.y-y)<26))y+=28;pops.push({text,color,x:SX+30,y,life:1.5})}
function doJump(){
  if(P.state==='grind')endGrind();
  if(!P.chain)P.chain={pts:0,names:[]};
  P.state='air';P.vy=-640;P.air={grab:0,clears:[]};P.spin=P.spinT=P.flip=P.flipT=0;sfx.jump();
}
function endGrind(){
  const g=P.grind;if(!g)return;
  if(!P.chain)P.chain={pts:0,names:[]};
  P.chain.pts+=Math.round(g.pts);
  if(!P.chain.rails)P.chain.rails=[];
  if(!P.chain.rails.includes(g.o)){P.chain.rails.push(g.o);P.chain.names.push(g.o.type==='pier'?'PIER GRIND':'RAIL GRIND')}
  P.grind=null;P.state='air';P.vy=0;P.air={grab:0,clears:[]};P.spin=P.spinT=P.flip=P.flipT=0;
}
function land(o){
  const rem=Math.max(P.spinT-P.spin,P.flipT-P.flip),grabbing=inp.grab&&P.air&&P.air.grab>.05;
  const bad=rem>60?'UNDER-ROTATED!':grabbing?'LET GO OF THE GRAB!':null;
  if(bad&&level>0){wipe(bad);return}
  const spins=Math.round(P.spinT/360),flips=Math.round(P.flipT/360);
  P.spin=P.spinT=P.flip=P.flipT=0;
  if(bad)pop('SKETCHY! '+(rem>60?'Finish the rotation':'Let go before landing'),'#ffe74c');
  else bank(spins,flips,!o);
  if(o){
    const last=P.chain&&P.chain.lastRail;
    if(last&&last!==o){const up=o.top<last.top-20,b=up?400:250;P.chain.pts+=b;P.chain.names.push(up?'UP TRANSFER':'TRANSFER');pop((up?'UP TRANSFER':'TRANSFER')+'!','#a6ff3a',P.y-100)}
    if(!P.chain)P.chain={pts:0,names:[]};
    P.chain.lastRail=o;P.state='grind';P.grind={o,pts:0};P.y=o.top;sfx.land();say('grind')}
  else{P.state='ride';sfx.land();payout()}
}
function bank(spins,flips,quiet){
  const a=P.air||{grab:0,clears:[]},names=[];let pts=0;
  if(spins>0){pts+=500*spins;names.push(spins===1?'360':(spins*360)+'')}
  if(flips>0){pts+=700*flips;names.push(flips===1?'BACKFLIP':flips===2?'DOUBLE BACKFLIP':flips+'X BACKFLIP')}
  if(a.grab>.15){pts+=150+Math.round(a.grab*400);names.push('GRAB')}
  a.clears.forEach(c=>{pts+=150;names.push(CLEAR[c])});
  P.air={grab:0,clears:[]};
  if(!pts)return;
  if(!P.chain)P.chain={pts:0,names:[]};
  P.chain.pts+=pts;P.chain.names.push(...names);
  if(!quiet){pop(names.join(' + '),'#22e0ff',P.y-130);sfx.trick();say('trick',true)}
}
function payout(){
  const c=P.chain;P.chain=null;if(!c||!c.pts)return;
  const mult=Math.min(10,c.names.length),total=c.pts*mult;score+=total;
  pop(mult>1?'COMBO x'+mult:c.names[0],'#22e0ff',P.y-160);if(mult>1)pop(c.names.slice(-3).join(' + '),'#ffffff',P.y-92);pop('+'+total.toLocaleString(),'#ffe74c',P.y-126);
  sfx.trick();say(mult>=4?'big':'trick',true);
}
function wipe(reason){
  if(P.chain&&P.chain.pts)pop('COMBO LOST','#ff7ac0',P.y-160);
  say('wipe',true);
  P.state='wipe';P.wipeT=1.3;P.vy=-220;P.grind=null;P.chain=null;P.spin=P.spinT=0;shake=12;sfx.wipe();pop(reason,'#ff2e93');
  for(let i=0;i<34;i++)parts.push({x:SX+(Math.random()-.5)*50,y:WATER,vx:(Math.random()-.5)*360,vy:-150-Math.random()*320,g:900,life:.9,max:.9,c:Math.random()<.5?'#ffffff':'#22e0ff',r:2+Math.random()*3});
}
function respawn(){
  lives--;if(lives<=0){gameOver();return}
  P=freshP(1.8);
  objs=objs.filter(o=>o.x>SX+380||o.x+o.w<SX-120);gap=Math.max(gap,300);
}
function spawn(){
  const type=C.pool[Math.floor(Math.random()*C.pool.length)];
  const o={type,x:W0+40,seed:Math.random()*6,done:false};
  if(type==='shark'&&Math.random()<.45)say('shark');
  if(type==='bird')o.w=46;else if(type==='shark')o.w=70;else if(type==='panga')o.w=124;
  else if(type==='rail'){o.w=240+Math.random()*160;o.top=WATER-74}
  else if(type==='longrail'){o.type='rail';o.w=720+Math.random()*300;o.top=WATER-74-Math.floor(Math.random()*2)*40}
  else if(type==='railrun'){
    const n=level>=5?3:2;let x=o.x,end=x;
    for(let i=0;i<n;i++){const w=230+Math.random()*90;objs.push({type:'rail',x,w,top:WATER-74*(i+1),seed:0,done:false});end=x+w;x=end+150+Math.random()*60}
    gap=end-o.x+C.minGap+Math.random()*C.varGap;return}
  else{o.w=480+Math.random()*220;o.top=WATER-112}
  objs.push(o);gap=o.w+C.minGap+Math.random()*C.varGap;
}
function hb(o){
  if(o.type==='bird')return[o.x+6,WATER-28,o.x+o.w-6,WATER];
  if(o.type==='shark')return[o.x+20,WATER-42,o.x+60,WATER];
  if(o.type==='panga')return[o.x+6,WATER-78,o.x+o.w-8,WATER];
  return null;
}
function update(dt){
  t+=dt;
  spd=C.speed*(1+C.ramp*Math.min(1,dist/C.target));
  const mv=(P.state==='wipe'?spd*.3:spd)*dt;
  scroll+=mv;dist+=mv/40;
  for(const o of objs)o.x-=mv;
  objs=objs.filter(o=>o.x+o.w>-220);
  gap-=mv;if(gap<=0)spawn();
  if(P.inv>0)P.inv-=dt;

  const tl=TIPS[level];
  if(tl&&tipIdx<tl.length&&dist>=tl[tipIdx].d){tip={t:tl[tipIdx].t,life:4};tipIdx++}
  if(tip&&(tip.life-=dt)<=0)tip=null;
  if(!halfSaid&&dist>=C.target*.55){halfSaid=true;say('go')}
  if((rideCheer-=dt)<=0){rideCheer=10+Math.random()*12;if(P.state==='ride'&&P.inv<=0)say('ride')}

  if(P.state==='ride'){
    P.y=waterY(SX);
    if(Math.random()<.6)parts.push({x:SX-42,y:P.y-4,vx:-spd*.5-Math.random()*90,vy:-60-Math.random()*130,g:600,life:.5,max:.5,c:'#e9ffff',r:1.5+Math.random()*2});
  }else if(P.state==='air'){
    const prev=P.y,g=(inp.jump&&P.vy<0)?1150:2300;
    P.vy+=g*dt;P.y+=P.vy*dt;
    if(P.spinT>P.spin)P.spin=Math.min(P.spinT,P.spin+1000*dt);
    if(P.flipT>P.flip)P.flip=Math.min(P.flipT,P.flip+900*dt);
    if(inp.grab)P.air.grab+=dt;
    for(const o of objs){
      if((o.type==='rail'||o.type==='pier')&&P.vy>0&&prev<=o.top+2&&P.y>=o.top&&SX>=o.x+4&&SX<=o.x+o.w-4){P.y=o.top;land(o);break}
    }
    if(P.state==='air'&&P.vy>0&&P.y>=waterY(SX)){P.y=waterY(SX);land(null)}
  }else if(P.state==='grind'){
    const o=P.grind.o;P.y=o.top;P.grind.pts+=(o.type==='pier'?300:250)*dt;
    if((grindTick-=dt)<=0){grindTick=.1;sfx.grind()}
    for(let i=0;i<2;i++)parts.push({x:SX+(Math.random()-.5)*30,y:o.top,vx:-150-Math.random()*250,vy:-60-Math.random()*160,g:700,life:.4,max:.4,c:Math.random()<.5?'#ffe74c':'#ff7ac0',r:1.5+Math.random()*1.5});
    if(SX>o.x+o.w-4||!objs.includes(o))endGrind();
  }else if(P.state==='wipe'){
    P.vy+=900*dt;P.y=Math.min(P.y+P.vy*dt,WATER+30);P.flip+=540*dt;
    if((P.wipeT-=dt)<=0){respawn();if(mode!=='play')return}
  }

  if(P.state==='ride'||P.state==='air'){
    const sb=[SX-24,P.y-66,SX+24,P.y-2];
    for(const o of objs){
      const h=hb(o);if(!h)continue;
      if(P.inv<=0&&sb[0]<h[2]&&sb[2]>h[0]&&sb[1]<h[3]&&sb[3]>h[1]){wipe('WIPED OUT!');break}
      if(sb[0]<h[2]&&sb[2]>h[0])o.mg=Math.min(o.mg??999,h[1]-sb[3]);
      if(!o.done&&o.x+o.w<SX-24){o.done=true;if(P.state==='air'){P.air.clears.push(o.type);if((o.mg??999)<16){P.chain=P.chain||{pts:0,names:[]};P.chain.pts+=100;P.chain.names.push('CLOSE CALL');pop('CLOSE CALL!','#ffe74c');say('close',true)}}}
    }
  }
  stepFx(dt);
  if(shake>0)shake=Math.max(0,shake-40*dt);
  if(dist>=C.target&&P.state==='ride')levelDone();
}
function idle(dt){t+=dt;spd=220;scroll+=spd*dt;P.state='ride';P.spin=P.flip=0;P.y=waterY(SX);
  if(Math.random()<.6)parts.push({x:SX-42,y:P.y-4,vx:-spd*.5-Math.random()*90,vy:-60-Math.random()*130,g:600,life:.5,max:.5,c:'#e9ffff',r:1.5+Math.random()*2});
  stepFx(dt)}
function stepFx(dt){
  for(const p of parts){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=p.g*dt;p.life-=dt}
  parts=parts.filter(p=>p.life>0);
  for(const p of pops){p.y-=40*dt;p.life-=dt}
  if(callout&&(callout.life-=dt)<=0)callout=null;
  pops=pops.filter(p=>p.life>0);
}

// ---------- drawing ----------
function poly(pts,fill){ctx.beginPath();ctx.moveTo(pts[0],pts[1]);for(let i=2;i<pts.length;i+=2)ctx.lineTo(pts[i],pts[i+1]);ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
function line(x1,y1,x2,y2,c,w){ctx.strokeStyle=c;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()}
function circ(x,y,r,c){ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()}
function ell(x,y,rx,ry,c,rot=0){ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(x,y,rx,ry,rot,0,Math.PI*2);ctx.fill()}
function txt(s,x,y,size,color,align='center',font='Permanent Marker',glow=true){
  ctx.font=`${size}px '${font}', cursive`;ctx.textAlign=align;ctx.textBaseline='middle';
  if(glow){ctx.shadowColor=color;ctx.shadowBlur=12}
  ctx.lineWidth=4;ctx.strokeStyle='#12032a';ctx.strokeText(s,x,y);
  ctx.fillStyle=color;ctx.fillText(s,x,y);ctx.shadowBlur=0;
}
function palm(x,y,s){
  ctx.strokeStyle='#12052a';ctx.lineWidth=3*s;ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+2*s,y-22*s,x+7*s,y-42*s);ctx.stroke();
  const tx=x+7*s,ty=y-42*s;ctx.lineWidth=2.4*s;
  [[-22,6],[-16,-6],[-4,-10],[10,-8],[20,2],[24,10]].forEach(([dx,dy])=>{ctx.beginPath();ctx.moveTo(tx,ty);ctx.quadraticCurveTo(tx+dx*s*.6,ty+dy*s-8*s,tx+dx*s,ty+dy*s+6*s);ctx.stroke()});
}
function sunPos(){
  const p=(mode==='play'||mode==='paused')?Math.min(1,dist/C.target):.5;
  return{p,x:90+p*780,y:HZ+70-Math.sin(p*Math.PI)*190};
}
function drawSky(){
  let g=ctx.createLinearGradient(0,0,0,HZ);g.addColorStop(0,'#0d0221');g.addColorStop(.6,'#2b0a4f');g.addColorStop(1,'#82206f');
  ctx.fillStyle=g;ctx.fillRect(0,0,W0,HZ);
  for(const s of stars){ctx.globalAlpha=.4+.6*Math.abs(Math.sin(t*1.5+s.p));circ(s.x,s.y,s.r,'#fff')}
  ctx.globalAlpha=1;
  const sp=sunPos(),cx=sp.x,cy=sp.y,r=128,p=sp.p;
  g=ctx.createRadialGradient(cx,cy,r*.6,cx,cy,r*2);g.addColorStop(0,`rgba(255,${Math.round(120-60*p)},140,.38)`);g.addColorStop(1,'rgba(255,90,140,0)');
  ctx.fillStyle=g;ctx.fillRect(0,0,W0,HZ);
  ctx.save();ctx.beginPath();ctx.rect(0,0,W0,HZ);ctx.clip();
  ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.clip();
  g=ctx.createLinearGradient(0,cy-r,0,cy+r);
  g.addColorStop(0,p<.5?'#ffe74c':'#ffc24c');g.addColorStop(.45,p<.5?'#ffa04a':'#ff7a3d');g.addColorStop(1,'#ff2e93');
  ctx.fillStyle=g;ctx.fillRect(cx-r,cy-r,r*2,r*2);
  ctx.fillStyle='#3d0d5c';
  for(let i=0;i<8;i++){const y=cy+4+i*15+((t*8)%15);ctx.fillRect(cx-r,y,r*2,1.2+i*.95)}
  ctx.restore();
  const off=-((scroll*.03)%W0);
  for(let k=0;k<2;k++){
    const x0=off+k*W0,pts=[x0,HZ,x0+80,HZ-30,x0+170,HZ-18,x0+262,HZ-74,x0+298,HZ-96,x0+330,HZ-96,x0+380,HZ-56,x0+470,HZ-24,x0+600,HZ-42,x0+720,HZ-14,x0+850,HZ-36,x0+W0,HZ];
    poly(pts,'#1c0838');
    ctx.strokeStyle='rgba(255,46,147,.6)';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(pts[0],pts[1]);for(let i=2;i<pts.length;i+=2)ctx.lineTo(pts[i],pts[i+1]);ctx.stroke();
    palm(x0+140,HZ-24,.7);palm(x0+180,HZ-18,.55);palm(x0+560,HZ-37,.7);palm(x0+780,HZ-20,.6);
  }
}
function drawOcean(){
  let g=ctx.createLinearGradient(0,HZ,0,H0);g.addColorStop(0,'#3d0f66');g.addColorStop(1,'#12032a');
  ctx.fillStyle=g;ctx.fillRect(0,HZ,W0,H0-HZ);
  for(let i=0;i<6;i++){ctx.globalAlpha=.25+.2*Math.sin(t*3+i);ctx.fillStyle='#ff8a3d';const w=120-i*14,sx=sunPos().x;ctx.fillRect(sx-w/2+Math.sin(t+i)*6,HZ+6+i*9,w,2)}
  ctx.globalAlpha=1;ctx.lineWidth=1;
  ctx.strokeStyle='rgba(34,224,255,.35)';
  const f=(scroll*.004)%1;
  for(let k=0;k<14;k++){const p=(k+f)/14,y=HZ+(H0-HZ)*p*p;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W0,y);ctx.stroke()}
  ctx.strokeStyle='rgba(255,46,147,.3)';
  const o=(scroll*1.2)%120;
  for(let i=-14;i<=14;i++){const xb=480+i*120-o;ctx.beginPath();ctx.moveTo(480+(xb-480)*.06,HZ);ctx.lineTo(xb,H0);ctx.stroke()}
}
function drawWave(){
  ctx.beginPath();ctx.moveTo(0,H0);for(let x=0;x<=W0;x+=16)ctx.lineTo(x,waterY(x));ctx.lineTo(W0,H0);ctx.closePath();
  const g=ctx.createLinearGradient(0,WATER-10,0,H0);g.addColorStop(0,'rgba(34,224,255,.88)');g.addColorStop(.45,'rgba(90,26,143,.93)');g.addColorStop(1,'rgba(18,3,42,.98)');
  ctx.fillStyle=g;ctx.fill();
  ctx.lineWidth=1;ctx.strokeStyle='rgba(166,255,58,.16)';
  [22,48,84,128].forEach(d=>{ctx.beginPath();ctx.moveTo(0,WATER+d);ctx.lineTo(W0,WATER+d);ctx.stroke()});
  ctx.strokeStyle='rgba(255,46,147,.18)';
  const o=scroll%60;for(let x=-o;x<W0+60;x+=60){ctx.beginPath();ctx.moveTo(x,WATER+12);ctx.lineTo(x-50,H0);ctx.stroke()}
  ctx.beginPath();for(let x=0;x<=W0;x+=16)ctx.lineTo(x,waterY(x));ctx.strokeStyle='#e9ffff';ctx.lineWidth=3;ctx.stroke();
  ctx.beginPath();for(let x=0;x<=W0;x+=16)ctx.lineTo(x,waterY(x)+6);ctx.strokeStyle='rgba(166,255,58,.7)';ctx.lineWidth=1.5;ctx.stroke();
}
function drawCurl(){
  const b=Math.sin(t*2)*6;
  const g=ctx.createLinearGradient(0,110,0,WATER+40);g.addColorStop(0,'#8af6ff');g.addColorStop(.45,'#18b8e6');g.addColorStop(1,'#3a1a8a');
  ctx.beginPath();ctx.moveTo(-10,140+b);
  ctx.bezierCurveTo(40,92+b,130,92+b,176,150+b);ctx.bezierCurveTo(192,174+b,170,192+b,148,182+b);
  ctx.bezierCurveTo(118,170+b,104,204,112,252);ctx.bezierCurveTo(118,312,150,362,212,waterY(212));ctx.lineTo(-10,waterY(0)+2);ctx.closePath();
  ctx.fillStyle=g;ctx.fill();
  ctx.beginPath();ctx.moveTo(148,182+b);ctx.bezierCurveTo(118,170+b,104,204,112,252);ctx.bezierCurveTo(118,312,150,362,202,WATER+4);
  ctx.lineTo(120,WATER+4);ctx.bezierCurveTo(70,330,70,230,148,182+b);ctx.fillStyle='rgba(13,2,33,.3)';ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,.35)';ctx.lineWidth=1.5;
  for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(10+i*18,170+i*40);ctx.quadraticCurveTo(70+i*10,220+i*40,90+i*20,320+i*20);ctx.stroke()}
  ctx.beginPath();ctx.moveTo(-10,140+b);ctx.bezierCurveTo(40,92+b,130,92+b,176,150+b);ctx.bezierCurveTo(192,174+b,170,192+b,148,182+b);
  ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.stroke();
  for(let i=0;i<8;i++){const a=(t*1.3+i*.7)%1;circ(150+a*60+Math.sin(i)*10,150+b-a*30+i*3,2.2*(1-a)+.5,'rgba(255,255,255,'+(1-a)+')')}
}
function drawBird(o){
  const cx=o.x+o.w/2,wy=waterY(cx)+Math.sin(t*3+o.seed)*2;
  ctx.strokeStyle='rgba(255,255,255,.55)';ctx.lineWidth=1.5;ctx.beginPath();ctx.ellipse(cx,wy,26,4,0,0,Math.PI*2);ctx.stroke();
  poly([cx-16,wy-12,cx-28,wy-17,cx-20,wy-5],'#3b3355');
  ell(cx-2,wy-9,17,9,'#f4f1ff');ell(cx-6,wy-13,12,5,'#9aa3c7',-.2);
  circ(cx+13,wy-20,7,'#f4f1ff');poly([cx+19,wy-22,cx+29,wy-19,cx+19,wy-17],'#ffb13b');circ(cx+15,wy-22,1.5,'#111');
}
function drawShark(o){
  const cx=o.x+o.w/2,wy=waterY(cx);
  ctx.fillStyle='#4a5670';ctx.beginPath();ctx.ellipse(cx,wy,34,7,0,Math.PI,0);ctx.fill();
  poly([cx-34,wy-2,cx-44,wy-16,cx-40,wy-1],'#4a5670');
  ctx.fillStyle='#5d6b88';ctx.beginPath();ctx.moveTo(cx-14,wy-2);ctx.quadraticCurveTo(cx-2,wy-30,cx+10,wy-46);ctx.quadraticCurveTo(cx+8,wy-18,cx+22,wy-2);ctx.fill();
  ctx.strokeStyle='#9fb0d6';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cx-14,wy-2);ctx.quadraticCurveTo(cx-2,wy-30,cx+10,wy-46);ctx.stroke();
  ctx.strokeStyle='rgba(255,255,255,.7)';ctx.lineWidth=1.5;ctx.beginPath();ctx.ellipse(cx,wy+1,42,5,0,0,Math.PI*2);ctx.stroke();
}
function drawPanga(o){
  const x=o.x,wy=waterY(x+o.w/2)+Math.sin(t*2+o.seed)*1.5,fx=x+74,b=wy-28,skin='#b06a3b';
  line(fx-16,b-24,x-14,wy-88,'#3d2418',2);line(x-14,wy-88,x-22,wy,'rgba(255,255,255,.55)',1);
  line(fx-4,b,fx-3,b-16,'#2a2a44',5);line(fx+4,b,fx+4,b-16,'#2a2a44',5);
  ctx.fillStyle='#ffe74c';ctx.fillRect(fx-8,b-34,16,20);
  ctx.lineCap='round';line(fx-6,b-30,fx-16,b-24,skin,4);
  circ(fx,b-40,6,skin);ell(fx,b-44,14,3.5,'#e8c35a');ctx.fillStyle='#e8c35a';ctx.beginPath();ctx.ellipse(fx,b-46,7,5,0,Math.PI,0);ctx.fill();
  poly([x,wy-26,x+o.w,wy-32,x+o.w-16,wy+3,x+12,wy+3],'#f2f2ff');
  poly([x+4,wy-16,x+o.w-4,wy-21,x+o.w-9,wy-12,x+7,wy-9],'#22e0ff');
  line(x,wy-26,x+o.w,wy-32,'#ff2e93',3);
}
function drawRail(o){
  const y=o.top;ctx.lineCap='round';
  const pw=y<WATER-100?3:5;for(let px=o.x+12;px<o.x+o.w;px+=Math.max(120,(o.w-24)/Math.ceil((o.w-24)/240)))line(px,y,px,WATER+10,'#7a1e74',pw);line(o.x+o.w-12,y,o.x+o.w-12,WATER+10,'#7a1e74',pw);
  line(o.x,y,o.x+o.w,y,'rgba(255,46,147,.35)',13);line(o.x,y,o.x+o.w,y,'#ff5fb0',5);line(o.x+4,y-1.5,o.x+o.w-4,y-1.5,'#ffd1ea',1.5);
}
function drawPier(o){
  const y=o.top;
  ctx.fillStyle='#3a2016';for(let px=o.x+10;px<o.x+o.w-5;px+=72)ctx.fillRect(px,y+14,11,H0-y);
  for(let px=o.x+40;px<o.x+o.w-20;px+=170){line(px,y,px,y-46,'#2a1440',3);circ(px,y-48,5,'#ff7ac0');ctx.globalAlpha=.25;circ(px,y-48,14,'#ff2e93');ctx.globalAlpha=1}
  ctx.fillStyle='#6e4128';ctx.fillRect(o.x,y,o.w,14);ctx.fillStyle='#c7864a';ctx.fillRect(o.x,y,o.w,4);
  ctx.strokeStyle='rgba(0,0,0,.3)';ctx.lineWidth=1;for(let px=o.x+24;px<o.x+o.w;px+=24){ctx.beginPath();ctx.moveTo(px,y+4);ctx.lineTo(px,y+14);ctx.stroke()}
}
function drawJerson(x,y,rot,grab,alpha,spin=0){
  const skin='#b06a3b';
  ctx.save();ctx.globalAlpha=alpha;ctx.translate(x,y-34);ctx.rotate(rot*Math.PI/180);if(spin){const k=Math.cos(spin*Math.PI/180);ctx.scale(Math.abs(k)<.12?(k<0?-.12:.12):k,1)}ctx.translate(0,34);
  ctx.lineCap='round';ctx.lineJoin='round';
  const c=grab?12:2+Math.sin(t*5)*1.5;
  ctx.save();ctx.rotate(-.04);
  const g=ctx.createLinearGradient(-50,0,56,0);g.addColorStop(0,'#a6ff3a');g.addColorStop(1,'#e8ff4d');
  ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(-48,-5);ctx.quadraticCurveTo(-50,-11,-36,-11);ctx.lineTo(30,-11);ctx.quadraticCurveTo(54,-10,56,-5);
  ctx.quadraticCurveTo(52,0,30,0);ctx.lineTo(-36,0);ctx.quadraticCurveTo(-50,0,-48,-5);ctx.fill();
  ctx.strokeStyle='#ff2e93';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(-30,-6);ctx.lineTo(-6,-8);ctx.lineTo(2,-3.5);ctx.lineTo(30,-7);ctx.stroke();
  poly([-38,0,-31,8,-26,0],'#1b0a33');
  ctx.restore();
  const hy=-40+c,kb=[-17,-25+c*.6],kf=[18,-26+c*.6];
  line(-16,-11,kb[0],kb[1],skin,7);line(16,-11,kf[0],kf[1],skin,7);
  line(-5,hy,kb[0],kb[1],'#ff2e93',12);line(6,hy,kf[0],kf[1],'#ff2e93',12);
  circ(-10,hy+8,2,'#ffe74c');circ(12,hy+9,2,'#a6ff3a');circ(2,hy+3,1.8,'#ffe74c');
  poly([-10,hy+2,11,hy+2,14,-62+c,-6,-64+c],'#16101c');
  ctx.strokeStyle='#22e0ff';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(4,-52+c,3,0,Math.PI*2);ctx.stroke();
  if(grab){ctx.strokeStyle=skin;ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(11,-60+c);ctx.lineTo(21,-40+c);ctx.lineTo(23,-13);ctx.stroke();
    ctx.beginPath();ctx.moveTo(-5,-60+c);ctx.lineTo(-20,-58+c);ctx.lineTo(-30,-66+c);ctx.stroke();circ(23,-13,3.5,skin);circ(-30,-66+c,3.5,skin)}
  else{ctx.strokeStyle=skin;ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(11,-60+c);ctx.lineTo(25,-55+c);ctx.lineTo(36,-60+c);ctx.stroke();
    ctx.beginPath();ctx.moveTo(-5,-60+c);ctx.lineTo(-19,-50+c);ctx.lineTo(-30,-44+c);ctx.stroke();circ(36,-60+c,3.5,skin);circ(-30,-44+c,3.5,skin)}
  const hx=5,hd=-76+c;
  [[-9,-6],[-3,-10],[4,-11],[10,-8],[-11,1],[-9,7],[-12,-3]].forEach(([a,b2])=>circ(hx+a,hd+b2,5.6,'#24130a'));
  circ(hx,hd,10.5,skin);
  [[-2,-10],[5,-11],[-7,-8]].forEach(([a,b2])=>circ(hx+a,hd+b2,4.6,'#24130a'));
  circ(hx-4,hd+1,2.5,'#99582f');
  ctx.fillStyle='#0a0a0a';ctx.fillRect(hx-1,hd-8,7,4);ctx.fillRect(hx+7,hd-8,7,4);ctx.fillRect(hx+5,hd-7,3,1.5);
  ctx.fillStyle='#a6ff3a';ctx.fillRect(hx+1,hd-7.5,2,1.2);
  circ(hx+7,hd-1,1.4,'#1a0d06');ell(hx+7,hd+3,3.6,1.3,'#24130a');
  ctx.strokeStyle='#1a0d06';ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(hx+6,hd+4,3.2,.15*Math.PI,.85*Math.PI);ctx.stroke();
  ctx.restore();
}
function drawHUD(){
  txt(Math.floor(score).toLocaleString(),22,34,32,'#ff2e93','left');
  txt('BEST '+Math.max(best,Math.floor(score)).toLocaleString(),24,62,17,'#ffffff','left','Teko',false);
  for(let i=0;i<3;i++){ctx.globalAlpha=i<lives?1:.2;ell(36+i*30,84,12,4,'#a6ff3a',-.15);ctx.globalAlpha=1}
  const s=story(level);
  txt(levelName(level).toUpperCase()+'  ·  '+s.place.toUpperCase(),480,24,22,'#ffffff','center','Teko',false);
  const bw=260,p=Math.min(1,dist/C.target);
  ctx.fillStyle='rgba(255,255,255,.15)';ctx.fillRect(480-bw/2,40,bw,8);
  const g=ctx.createLinearGradient(480-bw/2,0,480+bw/2,0);g.addColorStop(0,'#8cff2e');g.addColorStop(1,'#ffe74c');
  ctx.fillStyle=g;ctx.fillRect(480-bw/2,40,bw*p,8);
  circ(480-bw/2+bw*p,44,6,'#ff2e93');
  if(P.chain&&P.chain.names.length&&P.state!=='ride'){const n=P.chain.names,m=Math.min(10,n.length);
    txt('COMBO'+(m>1?' x'+m:'')+': '+n.slice(-4).join(' + '),480,72,20,'#22e0ff','center','Teko',false)}
  if(tip){const a=Math.min(1,tip.life*2);ctx.globalAlpha=a;ctx.font="22px Teko, sans-serif";const w=ctx.measureText(tip.t).width+40;
    ctx.fillStyle='rgba(13,2,33,.82)';ctx.beginPath();ctx.roundRect(480-w/2,92,w,36,18);ctx.fill();ctx.strokeStyle='#a6ff3a';ctx.lineWidth=2;ctx.stroke();
    txt(tip.t,480,111,22,'#a6ff3a','center','Teko',false);ctx.globalAlpha=1}
}
function render(){
  ctx.setTransform(scaleF,0,0,scaleF,0,0);
  if(shake>0)ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);
  drawSky();drawOcean();
  const playing=mode==='play'||mode==='paused';
  if(callout&&playing){const a=Math.min(.9,callout.life*2.5),k=1+Math.max(0,callout.life-1.05)*2.4;
    ctx.save();ctx.globalAlpha=a;ctx.translate(640,300);ctx.rotate(-.08);ctx.scale(k,k);
    txt(callout.t,0,0,callout.big?72:58,callout.big?'#ffe74c':'#a6ff3a');ctx.restore()}
  if(playing)for(const o of objs){if(o.type==='pier')drawPier(o);else if(o.type==='rail')drawRail(o)}
  drawWave();
  if(playing)for(const o of objs){if(o.type==='bird')drawBird(o);else if(o.type==='shark')drawShark(o);else if(o.type==='panga')drawPanga(o)}
  drawCurl();
  const blink=P.inv>0&&Math.floor(t*12)%2===0;
  drawJerson(SX,P.y,-P.flip,mode==='play'&&P.state==='air'&&inp.grab,blink?.35:1,P.spin);
  for(const p of parts){ctx.globalAlpha=Math.max(0,p.life/p.max);circ(p.x,p.y,p.r,p.c)}
  ctx.globalAlpha=1;
  for(const p of pops){ctx.globalAlpha=Math.min(1,p.life*1.5);txt(p.text,p.x,p.y,26,p.color);ctx.globalAlpha=1}
  if(playing)drawHUD();
}
let last=performance.now();
function loop(now){
  const dt=Math.min(.033,(now-last)/1000);last=now;
  if(mode==='play')update(dt);else if(mode!=='paused')idle(dt);
  render();requestAnimationFrame(loop);
}
const startLoop=()=>requestAnimationFrame(loop);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(startLoop,startLoop);else startLoop();

}
