'use strict';

function poly(g,pts,fill){
  g.beginPath();
  pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
  g.closePath();
  g.fillStyle=fill;
  g.fill()
}

function gem(g,x,y,c,correct,selected,ink=C[c],density=1){
  const z=correct?S-2.5:S-5,k=z*.22,a=x+(S-z)/2,b=y+(S-z)/2-(selected?2:0);
  g.save();
  g.translate(a,b);
  const pts=[[k,0],[z-k,0],[z,k],[z,z-k],[z-k,z],[k,z],[0,z-k],[0,k]];
  if(!correct){g.shadowColor='#17203980';g.shadowBlur=1.5*density;g.shadowOffsetY=1.2*density}
  poly(g,pts,ink);
  g.shadowBlur=0;
  g.shadowOffsetY=0;
  const grad=g.createLinearGradient(0,0,z,z);
  grad.addColorStop(0,'#ffffff44');
  grad.addColorStop(.52,'#ffffff00');
  grad.addColorStop(1,'#101b3433');
  poly(g,pts,grad);
  poly(g,[[k,0],[z-k,0],[z*.76,z*.23],[z*.24,z*.23],[0,k]],'#ffffff88');
  poly(g,[[0,k],[z*.24,z*.23],[z*.24,z*.76],[0,z-k]],'#ffffff33');
  poly(g,[[z-k,0],[z,k],[z,z-k],[z*.76,z*.76],[z*.76,z*.23]],'#10213d36');
  poly(g,[[0,z-k],[z*.24,z*.76],[z*.76,z*.76],[z,z-k],[z-k,z],[k,z]],'#10172955');
  g.strokeStyle='#ffffff64';
  g.lineWidth=.42;
  g.strokeRect(z*.24,z*.23,z*.52,z*.53);
  g.fillStyle='#ffffffb0';
  g.fillRect(k+.4,1,z*.30,.65);
  if(selected){
    g.beginPath();
    pts.forEach(([px,py],i)=>i?g.lineTo(px,py):g.moveTo(px,py));
    g.closePath();
    g.strokeStyle='#fff';
    g.lineWidth=1.8;
    g.stroke()
  }
  g.restore()
}
const boardGemCache=new Map();
const detailCanvas=document.createElement('canvas');
detailCanvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;margin:0;pointer-events:none';
detailCanvas.setAttribute('aria-hidden','true');
cv.parentNode.append(detailCanvas);
const detailContext=detailCanvas.getContext('2d');
const landingGlints=new Map();
let wave=null,feedbackFrame=0;

function refreshFeedback(){
  if(feedbackFrame)return;
  feedbackFrame=requestAnimationFrame(()=>{
    feedbackFrame=0;
    const now=performance.now();
    if(wave && (wave.selection!==sel || now>=wave.end))wave=null;
    for(const [i,start] of landingGlints)if(now-start>=190)landingGlints.delete(i);
    paint();
    if(wave||landingGlints.size)refreshFeedback();
  });
}

function startWave(origin,columns){
  vibrateOnce();
  const start=performance.now(),selection=sel,arrival=new Map();
  const distance=i=>Math.hypot(i%columns-origin%columns,Math.floor(i/columns)-Math.floor(origin/columns));
  let radius=1;
  for(const i of selection.ids)radius=Math.max(radius,distance(i));
  const step=Math.min(18,130/radius);
  for(const i of selection.ids)arrival.set(i,start+distance(i)*step);
  wave={selection,arrival,end:start+radius*step+16};
  refreshFeedback();
}

function selectionVisible(i){
  return !wave || wave.selection!==sel || performance.now()>=(wave.arrival.get(i)??0);
}

function drawGlints(g){
  const now=performance.now();
  for(const [i,start] of landingGlints){
    const t=Math.min(1,(now-start)/190);
    if(t<0||board[i]!==target[i]||pending.has(key('board',i)))continue;
    const size=S*.32*Math.sin(Math.PI*t);
    const x=(i%W+.72)*S,y=(Math.floor(i/W)+.28)*S;
    g.save();
    g.translate(x,y);
    g.globalAlpha=1-t*t;
    poly(g,[[0,-size],[size*.23,-size*.22],[size,0],[size*.23,size*.22],[0,size],[-size*.23,size*.22],[-size,0],[-size*.23,-size*.22]],'#fff');
    g.restore();
  }
}

function prepareBoardSurface(){
  const width=view.clientWidth,height=view.clientHeight;
  const density=Math.min(window.devicePixelRatio||1,4,Math.sqrt(6000000/Math.max(1,width*height)));
  const w=Math.max(1,Math.round(width*density)),h=Math.max(1,Math.round(height*density));
  if(detailCanvas.width!==w||detailCanvas.height!==h){detailCanvas.width=w;detailCanvas.height=h}
  boardScale=density*baseW*zoom/(W*S);
  const g=detailContext;
  g.setTransform(1,0,0,1,0,0);
  g.clearRect(0,0,w,h);
  g.setTransform(density*baseW*zoom/(W*S),0,0,density*baseH*zoom/(H*S),panX*density,panY*density);
  return g;
}

let boardScale=1;
// Cache only a bounded number of resolution-specific sprites; draw extreme zoom directly.
function drawBoardGem(g,x,y,color,correct,selected,scale=boardScale,ink=C[color]){
  if(scale>8){gem(g,x,y,color,correct,selected,ink,scale);return}
  const density=scale<=1?1:scale<=2?2:scale<=4?4:8;
  const cacheKey=ink+'|'+density+'|'+Number(correct)+'|'+Number(!!selected);
  let sprite=boardGemCache.get(cacheKey);
  if(!sprite){
    sprite=document.createElement('canvas');
    sprite.width=sprite.height=(S+8)*density;
    const brush=sprite.getContext('2d');
    brush.scale(density,density);
    gem(brush,4,4,color,correct,selected,ink,density);
    if(boardGemCache.size>=96)boardGemCache.delete(boardGemCache.keys().next().value);
    boardGemCache.set(cacheKey,sprite);
  }
  g.drawImage(sprite,x-4,y-4,S+8,S+8);
}

function draw(g,preview=false){
  if(g===ctx)g=prepareBoardSurface();
  const palette=preview?originalColors:C;
  const scale=preview?tv.width/(W*S):boardScale;
  if(preview){
    g.setTransform(scale,0,0,scale,0,0);
    g.clearRect(0,0,W*S,H*S);
  }
  const cellWidth=baseW*zoom/W, cellHeight=baseH*zoom/H;
  const left=-panX/cellWidth-1,top=-panY/cellHeight-1,right=(view.clientWidth-panX)/cellWidth+1,bottom=(view.clientHeight-panY)/cellHeight+1;
  // Cells are sorted by row. Skip offscreen rows entirely at higher zoom.
  const firstRow=preview?0:Math.max(0,Math.ceil(top));
  const lastRow=preview?H-1:Math.min(H-1,Math.floor(bottom));
  const selected=!preview&&sel?.source==='board'?new Set(sel.ids):null;
  for(let k=rowStart[firstRow]??cells.length;k<(rowStart[lastRow+1]??0);k++){
    const i=cells[k];
    if(!preview&&(i%W<left||i%W>right))continue;
    let x=i%W*S,y=Math.floor(i/W)*S,t=target[i],c=preview?t:board[i];
    g.fillStyle=palette[t];
    g.fillRect(x+.5,y+.5,S-1,S-1);
    g.fillStyle='#17243922';
    g.fillRect(x+1,y+1,S-2,S-2);
    g.strokeStyle='#ffffff68';
    g.lineWidth=.7;
    g.strokeRect(x+.8,y+.8,S-1.6,S-1.6);
    if(c&&(preview||!pending.has(key('board',i)))){
      drawBoardGem(g,x,y,c,c===t,selected?.has(i)&&selectionVisible(i),scale,palette[c]);
      if(!preview&&c===t&&completionWaves.has(c))drawCompletionRim(g,i,x,y,completionWaves.get(c));
    }else{
      g.fillStyle=palette[t];
      g.fillRect(x+3,y+3,S-6,S-6);
      g.strokeStyle='#ffffff88';
      g.lineWidth=1;
      g.strokeRect(x+3,y+3,S-6,S-6);
    }
  }
  if(!preview){
    drawNearFinish(g);
    drawPowerPreview(g);

    drawGlints(g)
  }
}
const slots=[];
for(let i=0;i<TRAY_SIZE;i++){
  const b=document.createElement('button');
  b.className='slot';
  b.onclick=()=>clickTray(i);
  const j=document.createElement('span');
  j.className='jewel';
  b.append(j);
  $('tray').append(b);
  slots.push(b)
}
const slotColors=[];

function paint(){
  draw(ctx);
  paintTray();
}

function paintTray(){
  const selected=sel?.source==='tray'?new Set(sel.ids):null;
  for(let i=0;i<TRAY_SIZE;i++){
    const c=tray[i],b=slots[i],j=b.firstElementChild;
    const locked=i>=trayCapacity;
    if(b.disabled!==locked)b.disabled=locked;
    const classes='slot'+(locked?' locked':'')+(selected?.has(i)&&selectionVisible(i)?' selected':'')+
    (chooseMode==='release'&&i%12===releaseColumn?' column-preview':'');
    if(b.className!==classes)b.className=classes;
    const hidden=!c||pending.has(key('tray',i));
    if(j.hidden!==hidden)j.hidden=hidden;
    const color=locked?'locked':c?C[c]:null;
    if(slotColors[i]===color)continue;
    slotColors[i]=color;
    b.setAttribute('aria-label',(locked?tr('未開放 ','Locked '):c?tr('宝石 ','Gem '):tr('空き ','Empty '))+(i+1));
    if(c)j.style.setProperty('--c',color);
  }
}
let paintFrame=0;

function requestPaint(){
  if(!paintFrame)paintFrame=requestAnimationFrame(()=>{paintFrame=0;paint();checkWin()})
}
let trayInitialized=false;
const completedColors=new Set(),completionWaves=new Map(),lastLandings=new Map();
const WAVE_TRAVEL=400,RIM_DURATION=240;
let fxFrame=0,confettiFrame=0;
const clearedLevels=new Set();

function clearEffects(){
  wave=null;
  landingGlints.clear();
  cancelAnimationFrame(feedbackFrame);
  feedbackFrame=0;
  finalGlowSince=null;
  completedColors.clear();
  trayInitialized=false;
  for(let i=TRAY_START;i<TRAY_SIZE;i++)slots[i].removeAttribute('data-reveal');
  completionWaves.clear();
  lastLandings.clear();
  if(fxFrame)cancelAnimationFrame(fxFrame);
  fxFrame=0;
  stopConfetti()
}

function colorComplete(){
  for(const [c,matches] of cellsByColor){
    const complete=matches.every(i=>board[i]===c);
    if(!complete){completedColors.delete(c);continue}
    if(completedColors.has(c)||matches.some(i=>pending.has(key('board',i))))continue;
    completedColors.add(c);
    if(trayInitialized){
      const origin=lastLandings.get(c)?.i??matches[0];
      const distances=new Map();
      let farthest=0;
      for(const i of matches){
        const distance=Math.hypot(i%W-origin%W,Math.floor(i/W)-Math.floor(origin/W));
        distances.set(i,distance);
        farthest=Math.max(farthest,distance);
      }
      const step=farthest?Math.min(48,WAVE_TRAVEL/farthest):0;
      completionWaves.set(c,{
        step,distances,duration:farthest*step+RIM_DURATION,
        elapsed:0,lastFrame:performance.now()
      });
      if(!fxFrame)fxFrame=requestAnimationFrame(tickCompletionEffects);
    }
  }
  const expanded=capacityForColors(completedColors.size);
  if(expanded>trayCapacity){
    const previous=trayCapacity;
    trayCapacity=expanded;
    paintTray();
    if(trayInitialized){
      for(let i=previous;i<expanded;i++){
        slots[i].style.setProperty('--reveal-delay',(WAVE_TRAVEL-85+((i-previous)%TRAY_STEP)*28)+'ms');
        slots[i].setAttribute('data-reveal','');
      }
    }
  }
  trayInitialized=true;
}

function tickCompletionEffects(now){
  fxFrame=0;
  for(const [color,effect] of completionWaves){
    // A slow frame should not jump over the whole light pulse.
    effect.elapsed+=Math.max(0,Math.min(50,now-effect.lastFrame));
    effect.lastFrame=now;
    if(effect.elapsed>=effect.duration)completionWaves.delete(color);
  }
  draw(ctx);
  if(completionWaves.size||needFinalGlow())fxFrame=requestAnimationFrame(tickCompletionEffects)
}

function powerFootprint(mode,x,y){
  // Preview precisely the same cells that will be repaired on activation.
  // Lines have no cap, area repairs can fill all 25 cells of a 5×5 region.
  // Sort from the tap outward so the visible effect grows around the cursor.
  if(mode==='line'||mode==='area'){
    const d=j=>Math.hypot(j%W-x,Math.floor(j/W)-y);
    const inRange=j=>mode==='line'?(lineAxis==='row'?Math.floor(j/W)===y:j%W===x):
    Math.abs(j%W-x)<=2&&Math.abs(Math.floor(j/W)-y)<=2;
    return cells.filter(j=>inRange(j)&&board[j]!==target[j])
    .sort((a,b)=>d(a)-d(b)||a-b).slice(0,mode==='line'?LINE_REPAIR_LIMIT:AREA_REPAIR_LIMIT);
  }
  if(mode==='swap')return x>=0&&x<W&&y>=0&&y<H?shiftPlanFor(idx(x,y)).sources:[];
  return [];
}

function drawPowerPreview(g){
  if(!hoverPoint||!['line','area','swap'].includes(chooseMode))return;
  const {x,y}=hoverPoint, list=powerFootprint(chooseMode,x,y);
  if(!list.length)return;
  g.save();
  for(const j of list){
    const bx=j%W*S,by=Math.floor(j/W)*S;
    // Preview exactly the cells affected on the puzzle board.
    g.fillStyle='rgba(50,230,201,.30)';
    g.fillRect(bx+.7,by+.7,S-1.4,S-1.4);
    g.strokeStyle='rgba(15,82,105,.94)';
    g.lineWidth=1.45;
    g.strokeRect(bx+1.3,by+1.3,S-2.6,S-2.6)
  }
  if(chooseMode==='line'||chooseMode==='area'){
    const minX=Math.min(...list.map(j=>j%W)),maxX=Math.max(...list.map(j=>j%W)),minY=Math.min(...list.map(j=>Math.floor(j/W))),maxY=Math.max(...list.map(j=>Math.floor(j/W)));
    g.strokeStyle='rgba(17,74,118,.95)';
    g.lineWidth=2.25;
    g.strokeRect(minX*S+1,minY*S+1,(maxX-minX+1)*S-2,(maxY-minY+1)*S-2);
  }
  g.restore();
}

function drawCompletionRim(g,i,x,y,effect){
  const t=(effect.elapsed-effect.distances.get(i)*effect.step)/RIM_DURATION;
  if(!(t>0&&t<1))return;
  const low=1.5,high=S-low,cut=S*.23;
  g.save();
  g.translate(x,y);
  g.globalAlpha=Math.sin(Math.PI*t)*(gentleMotion.matches ? .8 : 1);
  g.beginPath();
  g.moveTo(cut,low);g.lineTo(S-cut,low);g.lineTo(high,cut);g.lineTo(high,S-cut);
  g.lineTo(S-cut,high);g.lineTo(cut,high);g.lineTo(low,S-cut);g.lineTo(low,cut);
  g.closePath();
  g.strokeStyle='#77458b';g.lineWidth=2.8;g.stroke();
  g.strokeStyle='#fff8ea';g.lineWidth=1.6;g.stroke();
  g.restore();
}
const FINAL_GLOW_AT=8;
// Start the near-finish pulse from completely invisible (opacity 0).
// Reinitialize the cycle whenever the board enters/leaves the final-eight state.
let finalGlowSince=null;

function finalMissing(limit=Infinity){
  let missing=0;
  for(const i of cells)if(board[i]!==target[i]&&++missing>limit)break;
  return missing;
}

function needFinalGlow(){
  const m=finalMissing(FINAL_GLOW_AT),active=!done&&m>0&&m<=FINAL_GLOW_AT&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(active){if(finalGlowSince===null)finalGlowSince=performance.now()}
  else finalGlowSince=null;
  return active;
}

function finalGlowOpacity(now=performance.now()){
  if(!needFinalGlow())return 0;
  const period=3400;
  const phase=((now-finalGlowSince)%period)/period;
  // 0 -> 1 -> 0; neither an always-on outline nor an immediate reveal.
  return Math.sin(Math.PI*phase)**2;
}

function drawNearFinish(g){
  const pulse=finalGlowOpacity();
  if(pulse<=0)return;
  g.save();
  g.globalAlpha=pulse;
  for(const i of cells){
    if(board[i]===target[i])continue;
    const x=(i%W)*S,y=Math.floor(i/W)*S;
    const hex=C[target[i]].slice(1),r=parseInt(hex.slice(0,2),16),gg=parseInt(hex.slice(2,4),16),b=parseInt(hex.slice(4,6),16);
    const light=(.2126*r+.7152*gg+.0722*b)>153;
    // Contrasting borders remain readable on bright cells, but disappear fully
    // at the beginning and end of each gradual 3.4s pulse.
    g.fillStyle=light?'rgba(43,22,75,0.14)':'rgba(255,255,245,0.11)';
    g.fillRect(x+1.1,y+1.1,S-2.2,S-2.2);
    g.lineWidth=1.85;
    g.strokeStyle='rgba(29,18,57,0.70)';
    g.strokeRect(x+1.05,y+1.05,S-2.1,S-2.1);
    g.lineWidth=1.05;
    g.strokeStyle=light?'rgba(255,252,252,0.67)':'rgba(255,242,159,0.75)';
    g.strokeRect(x+3.15,y+3.15,S-6.3,S-6.3);
  }
  g.restore();
}
const celebration=document.createElement('canvas');
celebration.className='confetti';
celebration.hidden=true;
document.body.append(celebration);
const cc=celebration.getContext('2d');

function stopConfetti(){
  if(confettiFrame)cancelAnimationFrame(confettiFrame);
  confettiFrame=0;
  celebration.hidden=true
}

function celebrate(){
  stopConfetti();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  celebration.hidden=false;
  const d=devicePixelRatio||1,w=innerWidth,h=innerHeight;
  celebration.width=w*d;
  celebration.height=h*d;
  cc.setTransform(d,0,0,d,0,0);
  const start=performance.now(),colors=['#f4ca39','#62bac9','#ec9cac','#8472b2','#fff9ed','#a7d36b'];
  const parts=Array.from({length:155},(_,i)=>({x:w/2+(Math.random()-.5)*w*.45,y:h*.36+(Math.random()-.5)*80,vx:(Math.random()-.5)*w*.95,vy:-130-Math.random()*420,r:3+Math.random()*5,angle:Math.random()*6,spin:(Math.random()-.5)*8,c:colors[i%colors.length]}));
  function frame(now){
    const t=(now-start)/1000;
    cc.clearRect(0,0,w,h);
    if(t>3.1){stopConfetti();return}
    for(const p of parts){
      cc.save();
      cc.translate(p.x+p.vx*t,p.y+p.vy*t+240*t*t);
      cc.rotate(p.angle+p.spin*t);
      cc.globalAlpha=Math.min(1,(3.1-t)*1.2);
      cc.fillStyle=p.c;
      cc.fillRect(-p.r,-p.r/2,p.r*2,p.r);
      cc.restore()
    }
    confettiFrame=requestAnimationFrame(frame)
  }
  confettiFrame=requestAnimationFrame(frame)
}

function hideModal(){
  $('modal').classList.remove('show');
  $('modal').querySelector('.panel').classList.remove('win');
  $('next').hidden=true;
  $('wininfo').hidden=true;
  stopConfetti()
}

function checkWin(){
  colorComplete();
  if(done&&pending.size===0&&winWaiting){
    vibrateOnce(28);
    stopAuto();
    winWaiting=false;
    resetZoom();
    setMsg('');
    $('modalTitle').textContent=clearedLevels.size===LEVELS.length?'ALL CLEAR!':'CLEAR!';
    $('wininfo').textContent='stage'+String(level+1).padStart(2,'0');
    $('wininfo').hidden=true;
    $('next').hidden=replaying||level===LEVELS.length-1;
    const factor=Math.min(6,Math.max(1,Math.ceil(1024/(S*Math.max(W,H)))));
    tv.width=W*S*factor;
    tv.height=H*S*factor;
    draw(tc,true);
    $('modal').querySelector('.panel').classList.add('win');
    $('modal').classList.add('show');
    celebrate();
    if(devAllRunning)queueDeveloperNext()
  }
}

function render(){
  paint();
  let count=cells.length-finalMissing();
  let p=Math.floor(count/cells.length*100);
  $('pct').textContent=p+'%';
  $('bar').style.width=p+'%';
  $('moves').textContent=moves+' 手';
  if(count===cells.length&&!done){done=true;sel=null;winWaiting=true;}
  $('reset').disabled=done;
  $('autoStart').disabled=done||!!powerMode;
  updateItemButtons();
  checkpoint();
  if(needFinalGlow()&&!fxFrame)fxFrame=requestAnimationFrame(tickCompletionEffects);
  checkWin()
}
// The logical board is updated immediately; each moving stone has its own visual timeline.
// Queued stones stay visible at their departure position until their individual start time.

function position(source,i,correct=false,rect=null){
  if(source==='board'){
    const r=rect||cv.getBoundingClientRect(),w=r.width/W,h=r.height/H;
    return {x:r.left+(i%W+.5)*w,y:r.top+(Math.floor(i/W)+.5)*h,size:Math.min(w,h)*(correct?13.5/16:11/16)}
  }
  const r=slots[i].getBoundingClientRect();
  return{x:r.left+r.width/2,y:r.top+r.height/2,size:Math.min(r.width,r.height)*.8}
}
const pending=new Map(),key=(source,i)=>source+':'+i;
// Flight audit counts individual scheduled stones, separately from tiles repaired.
// Tray repacking is a slide (not a newly corrected tile). UI numbers refer to
// DIRECT effects; displaced and repacked stones are audited independently.
let activeMotionAudit=null,lastMotionAudit=null;
const motionAudits=[];

function startMotionAudit(kind){
  activeMotionAudit={kind,direct:0,flight:0,slide:0,displaced:0,events:[],started:performance.now()};
  return activeMotionAudit
}

function finishMotionAudit(direct){
  if(!activeMotionAudit)return;
  activeMotionAudit.direct=direct;
  activeMotionAudit.queued=activeMotionAudit.flight+activeMotionAudit.slide;
  lastMotionAudit={...activeMotionAudit,events:activeMotionAudit.events.slice()};
  motionAudits.push(lastMotionAudit);
  if(motionAudits.length>60)motionAudits.shift();
  activeMotionAudit=null;
  updateAuditTooltip(lastMotionAudit)
}
// Audit data is kept for internal testing only; tooltips show only an item description.

function updateAuditTooltip(a){return;}

function accountMove(stone,dest,i,kind){
  if(!activeMotionAudit)return;
  activeMotionAudit[kind==='slide'?'slide':'flight']++;
  if(stone.displaced)activeMotionAudit.displaced++;
  activeMotionAudit.events.push({color:stone.color,from:stone.from.source+':'+stone.from.i,to:dest+':'+i,kind,displaced:!!stone.displaced})
}
// Keep the stagger distinct as individual stones travel faster.
let STEP_MS,FLIGHT_MS,SLIDE_MS;
function setMotionSpeed(rate=1){
  STEP_MS=32/rate;
  FLIGHT_MS=200/rate;
  SLIDE_MS=180/rate;
}
setMotionSpeed();
let winWaiting=false,soundEnabled=true,audio=null,flightFrame=0;
const motion=document.createElement('canvas');
motion.style.cssText='position:fixed;inset:0;width:100%;height:100%;max-width:none;margin:0;pointer-events:none;z-index:7';
motion.setAttribute('aria-hidden','true');
document.body.append(motion);
const mc=motion.getContext('2d');

function unlockSound(){
  if(!soundEnabled)return;
  try{
    if(!audio){
      const A=window.AudioContext||window.webkitAudioContext;
      if(A)audio=new A()
    }
    if(audio?.state==='suspended')audio.resume().catch(()=>{});
  }catch(e){}
}

function pop(){
  if(!soundEnabled||!audio||audio.state!=='running')return;
  try{
    const t=audio.currentTime,osc=audio.createOscillator(),gain=audio.createGain();
    osc.type='sine';
    osc.frequency.setValueAtTime(850+Math.random()*90,t);
    osc.frequency.exponentialRampToValueAtTime(390,t+.047);
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.exponentialRampToValueAtTime(.065*prefs.volume/100,t+.004);
    gain.gain.exponentialRampToValueAtTime(.0001,t+.052);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(t);
    osc.stop(t+.057);
  }catch(e){}
}

function clearMotion(){
  const width=motion.clientWidth,height=motion.clientHeight;
  const d=Math.min(2,window.devicePixelRatio||1,Math.sqrt(4000000/Math.max(1,width*height)));
  const w=Math.round(width*d),h=Math.round(height*d);
  if(motion.width!==w||motion.height!==h){motion.width=w;motion.height=h}
  mc.setTransform(d,0,0,d,0,0);
  mc.clearRect(0,0,width,height)
}

function cancelFlights(){
  motionClockStart=null;
  lastFlightFrame=null;
  pending.clear();
  if(flightFrame)cancelAnimationFrame(flightFrame);
  flightFrame=0;
  motion.width=motion.height=1;
  winWaiting=false
}

function loc(source,i,color){return {source,i,correct:source==='board'&&target[i]===color}}



function take(source,i,color){
  const k=key(source,i),r=pending.get(k);
  pending.delete(k);
  return {color,from:loc(source,i,color),record:r||{color,jobs:[]}}
}

function queueMove(stone,dest,i,start,kind){
  const r=stone.record,to=loc(dest,i,stone.color),last=r.jobs[r.jobs.length-1];
  if(!pending.size&&!flightFrame)motionClockStart??=performance.now();
  start=Math.max(start,last?.end??start);
  r.jobs.push({from:last?last.to:stone.from,to,start,end:start+(kind==='slide'?SLIDE_MS:FLIGHT_MS),kind});
  accountMove(stone,dest,i,kind);
  pending.set(key(dest,i),r)
}

function movingGem(p,color,correct){
  const z=correct?S-2.5:S-5,scale=p.size/z;
  mc.save();
  mc.translate(p.x-S*scale/2,p.y-S*scale/2);
  mc.scale(scale,scale);
  drawBoardGem(mc,0,0,color,correct,false,scale*Math.min(2,window.devicePixelRatio||1));
  mc.restore()
}
const gentleMotion=matchMedia('(prefers-reduced-motion: reduce)');
let motionClockStart=null, lastFlightFrame=null;

function tickFlights(now){
  if(motionClockStart!==null){
    lastFlightFrame=now;
    const delay=Math.max(0,now-motionClockStart);
    for(const record of pending.values())for(const job of record.jobs){job.start+=delay;job.end+=delay}
    motionClockStart=null;
  }
  if(lastFlightFrame!==null && now-lastFlightFrame>50){
    const extra=now-lastFlightFrame-50;
    for(const record of pending.values())for(const job of record.jobs){
    if(job.start<now){job.start+=extra;job.end+=extra}
    }
  }
  lastFlightFrame=now;
  flightFrame=0;
  clearMotion();
  let changed=false;
  const boardRect=cv.getBoundingClientRect(),clip=view.getBoundingClientRect();
  const pos=l=>position(l.source,l.i,l.correct,boardRect);
  for(const [id,r] of pending){
    while(r.jobs.length&&now>=r.jobs[0].end){
      const j=r.jobs.shift();
      if(j.kind==='flight'){
        pop();
        if(j.to.source==='board'&&j.to.correct){
          if(j.end>=(lastLandings.get(r.color)?.end??-Infinity))lastLandings.set(r.color,{i:j.to.i,end:j.end});
          landingGlints.set(j.to.i,now);
          refreshFeedback();
        }
      }
    }
    if(!r.jobs.length){pending.delete(id);changed=true;continue}
    const j=r.jobs[0],a=pos(j.from),b=now<=j.start?a:pos(j.to),t=Math.max(0,Math.min(1,(now-j.start)/(j.end-j.start))),u=t*t*(3-2*t);
    mc.save();
    if(t===0&&j.from.source==='board'){
      const v=clip;
      mc.beginPath();
      mc.rect(v.left,v.top,v.width,v.height);
      mc.clip()
    }
    const lift=j.kind==='flight'&&!gentleMotion.matches?1+.06*4*t*(1-t):1;
    movingGem({x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,size:(a.size+(b.size-a.size)*u)*lift},r.color,t<1?j.from.correct:j.to.correct);
    mc.restore()
  }
  if(changed){paint();checkWin()}
  if(pending.size)flightFrame=requestAnimationFrame(tickFlights)
}
// Keep existing color blocks in first-appearance order. New colors append; same colors join their block.
