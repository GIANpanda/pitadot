'use strict';
// Compare complete legal solution paths; retain the shortest among the tested strategies.

function solvePath(target,board,tray,W,H,capacity=72){
  const active=target.map((c,i)=>c?i:-1).filter(i=>i>=0), adj=target.map((_,i)=>{
    let a=[],x=i%W,y=i/W|0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if((dx||dy)&&x+dx>=0&&x+dx<W&&y+dy>=0&&y+dy<H)a.push((y+dy)*W+x+dx);
    return a
  });
  function run(mode,limit){
    let b=board.slice(),t=tray.filter(Boolean),path=[],remaining=active.filter(i=>b[i]!==target[i]).length;
    function flood(i,ok,seen){
      let a=[i];
      seen.add(i);
      let dist=k=>Math.hypot(k%W-i%W,(k/W|0)-(i/W|0));
      for(let j=0;j<a.length;j++)for(let k of (b[i]?adj[a[j]]:adj[a[j]].slice().sort((x,y)=>dist(x)-dist(y)||x-y)))if(!seen.has(k)&&ok(k)){seen.add(k);a.push(k)}
      return a
    }
    while(remaining>0&&path.length<limit){
      let hs=new Map(),ss=new Map(),seen=new Set();
      for(let i of active){
        if(b[i]||seen.has(i))continue;
        let c=target[i],a=flood(i,j=>!b[j]&&target[j]===c,seen);
        if(!hs.has(c))hs.set(c,[]);
        hs.get(c).push(a)
      }
      seen=new Set();
      for(let i of active){
        let c=b[i];
        if(!c||c===target[i]||seen.has(i))continue;
        let a=flood(i,j=>b[j]===c&&target[j]!==c,seen);
        a=a.filter(j=>target[j]===target[i]).concat(a.filter(j=>target[j]!==target[i]));
        if(!ss.has(c))ss.set(c,[]);
        ss.get(c).push(a)
      }
      let best=null;
      function offer(from,a,to,d,c){
        let k=Math.min(a.length,d.length);
        if(!k)return;
        let sourceDone=k===a.length,destDone=k===d.length,score;
        if(to==='b'){
          score=10000+k*(mode===2?1:4)+(sourceDone?(mode===1?12:2):0)+(destDone?(mode===1?10:2):0)+(from==='t'?(mode===0?3:mode===3?16:0):0);
          if(from==='b'&&mode===2)score+=8;
          if(mode===4)score=10000+k+(from==='t'?5000:0);
        }
        else{
          let demand=0,counts=new Map();
          for(let i of a.slice(0,k))counts.set(target[i],(counts.get(target[i])||0)+1);
          for(let [v,n] of counts){
            let available=(ss.get(v)||[]).reduce((m,g)=>Math.max(m,g.length),0);
            available=Math.max(available,t.filter(z=>z===v).length);
            demand+=Math.min(available,n)
          }
          score=k*(mode===1?1:4)+demand*(mode===2?6:2)+(sourceDone?3:0)-(t.includes(c)?0:mode===3?8:0);
          if(mode===4)score=k
        }
        if(mode>=5){
          const variant=mode-5;
          if(to==='b'){
            const weight=[11,2,7,5,12,3,8][variant];
            score=10000+k*weight+(sourceDone?[18,3,9,14,7,2,15][variant]:0)
            +(destDone?[3,17,11,2,18,12,5][variant]:0)
            +(from==='t'?[9,0,14,6,12,3,16][variant]:0)
            +((a[0]*29+d[0]*17+variant*7)%113)*.00001;
          }else{
            score=k*[2,4,1,8,3,9,5][variant]+[...new Set(a.slice(0,k).map(i=>target[i]))].reduce((z,v)=>z+Math.min(k,t.filter(x=>x===v).length+(ss.get(v)||[]).reduce((m,g)=>Math.max(m,g.length),0)),0)*[8,2,11,3,7,4,9][variant]
            +(sourceDone?4:0)+(t.includes(c)?3:0);
            if(mode>=9){
              // A tray move may open an entire useful destination region. Compare it
              // with direct moves instead of waiting until direct moves are impossible.
              let useful=0;
              for(const i of a.slice(0,k))if(t.includes(target[i])||ss.has(target[i]))useful++;
              if(useful>=2&&useful>=Math.ceil(k*.5))score+=10010+useful*[7,11,14][(mode-9)%3];
            }
          }
        }
        if(!best||score>best.score)best={from,a,to,d,c,k,score};
      }
      for(let [c,groups] of hs){
        let ta=t.map((v,i)=>v===c?i:-1).filter(i=>i>=0);
        for(let d of groups){
          if(ta.length)offer('t',ta,'b',d,c);
          for(let a of ss.get(c)||[])offer('b',a,'b',d,c)
        }
      }
      if((!best||mode>=9)&&t.length<capacity){
        let d=Array.from({length:capacity-t.length},(_,i)=>i);
        for(let [c,groups] of ss)for(let a of groups)offer('b',a,'t',d,c)
      }
      if(!best)return null;
      let {from,a,to,d,c,k}=best;
      path.push({from:from==='b'?'board':'tray',i:a[0],color:c,to:to==='b'?'board':'tray',j:to==='b'?d[0]:t.length});
      if(from==='b')for(let i of a.slice(0,k))b[i]=null;else{let set=new Set(a.slice(0,k));t=t.filter((_,i)=>!set.has(i))}
      if(to==='b'){for(let i of d.slice(0,k))b[i]=c;remaining-=k}else{
        t.push(...Array(k).fill(c));
        let groups=new Map();
        for(let v of t){if(!groups.has(v))groups.set(v,[]);groups.get(v).push(v)}
        t=[...groups.values()].flat()
      }
    }
    return remaining===0?path:null
  }
  let best=null;
  for(let mode=0;mode<12;mode++){
    let p=run(mode,best?best.length:active.length*3+1);
    if(p&&(!best||p.length<best.length))best=p
  }
  return best;
}
let devAllRunning=false,devTransitionTimer=0,devRunEpoch=0;

function updateDevButton(){
  const b=$('devAutoAll');
  b.textContent=devAllRunning?tr('開発者オートを停止','Stop autoplay'):tr('開発者オート ×4','Autoplay ×4');
  b.classList.toggle('running',devAllRunning);
  b.setAttribute('aria-pressed',String(devAllRunning));
  b.title=prefs.language==='en'?b.textContent:devAllRunning?'開発者：全ステージ自動（4倍速）を停止':'開発者：現在の盤面から個数制限なしで自動プレイ（4倍速）'
}

function stopDevAll(){
  devAllRunning=false;
  devRunEpoch++;
  clearTimeout(devTransitionTimer);
  devTransitionTimer=0;
  stopAuto();
  updateDevButton()
}

function startDevAuto(){
  if(!devAllRunning||done)return;
  closePalette();
  unlockSound();
  autoStones=0;
  autoMoved=0;
  autoActions=0;
  autoState='running';
  route=[];
  autoRecovery=0;
  startMotionAudit('auto');
  autoUI();
  autoTimer=setTimeout(autoTick,30)
}

function queueDeveloperNext(){
  if(!devAllRunning)return;
  const epoch=devRunEpoch;
  clearTimeout(devTransitionTimer);
  devTransitionTimer=setTimeout(()=>{
    if(!devAllRunning||epoch!==devRunEpoch)return;
    if(replaying||level>=LEVELS.length-1){stopDevAll();return}
    configure(level+1);
    if(devAllRunning)startDevAuto();
  },250);
}
let autoState='idle',autoTimer=0,autoInternal=false,autoPlan=null,route=[],autoRecovery=0;

function autoUI(){
  const isRunning=autoState==='running'&&!devAllRunning;
  $('autoStart').setAttribute('aria-pressed',String(isRunning));
  $('autoStart').setAttribute('aria-label',isRunning?tr('オートプレイを停止','Stop autoplay'):tr('オートプレイを開始','Autoplay'));
  $('autoStart').title=tr('オート：1回最大48マスを正解配置。再度押すと停止','Autoplay up to 48 tiles. Tap again to stop.');
  $('autoStart').classList.toggle('running',isRunning);
  updateItemButtons()
}

function speed(){return devAllRunning?4:1}

function stopAuto(){
  if(activeMotionAudit?.kind==='auto')finishMotionAudit(autoStones);
  autoRecovery=0;
  clearTimeout(autoTimer);
  autoTimer=0;
  autoPlan=null;
  route=[];
  autoState='idle';
  STEP_MS=32;
  FLIGHT_MS=235;
  SLIDE_MS=180;
  autoUI();
  if(lastMotionAudit?.kind==='auto')updateAuditTooltip(lastMotionAudit)
}

function chooseAuto(){
  if(!route.length)route=solvePath(target,board,tray,W,H,TRAY_SIZE)||[];
  return route.shift()||null
}

function performAuto(p){
  if(p.from==='board'){
    if(board[p.i]!==p.color||board[p.i]===target[p.i])return false;
    selectBoard(p.i)
  }
  else{
    const i=tray.indexOf(p.color);
    if(i<0)return false;
    selectTrayColor(i)
  }
  if(!sel?.ids.length||sel.color!==p.color)return false;
  const remainingMotion=devAllRunning?Infinity:AUTO_MOTION_LIMIT-autoMoved;
  const remainingRepairs=devAllRunning?Infinity:AUTO_STONE_LIMIT-autoStones;
  const perAction=p.to==='tray'?Math.min(16,remainingMotion):Math.min(devAllRunning?48:remainingRepairs,remainingMotion);
  sel.ids=sel.ids.slice(0,Math.max(0,perAction));
  if(!sel.ids.length)return false;
  const ids=p.to==='board'?destinations(p.j,p.color):tray.map((v,i)=>v?-1:i).filter(i=>i>=0);
  const before=sel.ids.length,k=Math.min(before,ids.length);
  const correctBefore=cells.filter(i=>board[i]===target[i]).length;
  const ok=transfer(p.to,ids)===true;
  if(ok){
    autoMoved+=k;
    const correctAfter=cells.filter(i=>board[i]===target[i]).length;
    autoStones+=Math.max(0,correctAfter-correctBefore);
    autoActions++;
    if(k<before||p.to==='tray'||k===perAction)route=[];
  }
  return ok;
}

function autoTick(){
  if($('settings').open)return;
  if(autoState!=='running')return;
  if(done){stopAuto();return}
  if(!devAllRunning&&(autoStones>=AUTO_STONE_LIMIT||autoActions>=36||autoMoved>=AUTO_MOTION_LIMIT)){stopAuto();sel=null;render();return}
  if(pending.size){autoTimer=setTimeout(autoTick,35);return}
  const p=chooseAuto();
  if(!p){
    stopAuto();
    if(devAllRunning)stopDevAll();
    setMsg('オートの進行先が見つかりません');
    return
  }
  autoPlan=p;
  if(p.from==='board'){if(board[p.i]===p.color)selectBoard(p.i);else sel=null}else{
    const i=tray.indexOf(p.color);
    if(i>=0)selectTrayColor(i);else sel=null
  }
  render();
  setMsg('オートプレイ中');
  autoTimer=setTimeout(()=>{
    if(autoState!=='running'||autoPlan!==p)return;
    let v=speed();
    STEP_MS=32/v;
    FLIGHT_MS=235/v;
    SLIDE_MS=180/v;
    autoInternal=true;
    let ok=false;
    try{ok=performAuto(p)}catch(err){console.error('Auto move:',err)}finally{autoInternal=false;STEP_MS=32;FLIGHT_MS=235;SLIDE_MS=180}
    if(!ok){
      route=[];
      sel=null;
      autoRecovery++;
      if(autoRecovery>2){
        stopAuto();
        if(devAllRunning)stopDevAll();
        setMsg('オートを継続できません。手動操作またはリセットをお試しください');
        return
      }
    }
    else autoRecovery=0;
    if(autoState==='running')autoTimer=setTimeout(autoTick,Math.max(35,180/v));
  },Math.max(50,220/speed()))
}
$('autoStart').onclick=()=>{
  if(devAllRunning||powerMode)return;
  if(autoState==='running'){stopAuto();sel=null;render();setMsg('');return}
  if(done||stock.auto<=0)return;
  closePalette();
  unlockSound();
  stock.auto--;
  autoStones=0;
  autoMoved=0;
  autoActions=0;
  autoState='running';
  startMotionAudit('auto');
  autoUI();
  setMsg('オート手順を計算中');
  autoTimer=setTimeout(autoTick,30)
};
