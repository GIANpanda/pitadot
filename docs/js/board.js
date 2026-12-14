'use strict';
let level=0,W=24,H=26,n=W*H,art=[],target=[],cells=[],initial=[],board=[],tray=[],sel=null,moves=0,done=false;
const idx=(x,y)=>y*W+x;
const cellsByColor=new Map();
const rowStart=[];
const cv=document.querySelector('#board'),tv=document.querySelector('#target'),ctx=cv.getContext('2d'),tc=tv.getContext('2d');
const $=id=>document.getElementById(id);

// Separate nearby colors only in the play palette. Keep stage data and save keys intact.
let originalColors={};
function playPalette(source,keys){
  const output={...source};
  const rgb=keys.map(key=>source[key].slice(1).match(/../g).map(v=>parseInt(v,16)));
  const adjusted=rgb.map(v=>v.slice());
  // Push close pairs apart along their own color axis. Limit the drift per channel.
  for(let pass=0;pass<6;pass++){
    for(let i=0;i<rgb.length;i++)for(let j=0;j<i;j++){
      const delta=adjusted[i].map((v,k)=>v-adjusted[j][k]);
      const distance=Math.hypot(...delta);
      if(!distance||distance>=74)continue;
      for(let k=0;k<3;k++){
        const shift=delta[k]*(74-distance)/(2*distance);
        for(const id of [i,j]){
          const base=rgb[id][k],next=adjusted[id][k]+(id===i?shift:-shift);
          adjusted[id][k]=Math.max(0,base-28,Math.min(255,base+28,next));
        }
      }
    }
  }
  keys.forEach((key,i)=>{
    output[key]='#'+adjusted[i].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
  });
  return output;
}

function configure(k,redraw=true,snap=null){
  if(!Number.isInteger(k)||k<0||k>=LEVELS.length)throw new Error("Invalid stage index");
  closePalette();
  stopAuto();
  stopPower(true);
  level=k;
  boardGemCache.clear();
  ({w:W,h:H}=LEVELS[k]);
  n=W*H;
  for(const key of Object.keys(C))delete C[key];
  originalColors={...BASE_COLORS,...LEVELS[k].palette};
  Object.assign(C,originalColors);
  buildArt(k);
  target=art.slice();
  cells=target.map((c,i)=>c?i:-1).filter(i=>i>=0);
  let cursor=0;
  rowStart.length=H+1;
  for(let y=0;y<=H;y++){
    while(cursor<cells.length&&cells[cursor]<y*W)cursor++;
    rowStart[y]=cursor;
  }
  cellsByColor.clear();
  for(const i of cells){
    const color=target[i];
    if(!cellsByColor.has(color))cellsByColor.set(color,[]);
    cellsByColor.get(color).push(i);
  }
  Object.assign(C,playPalette(originalColors,[...cellsByColor.keys()]));
  // cv is a transparent hit area. Only allocate the result surface on completion.
  cv.width=cv.height=1;
  tv.width=tv.height=1;
  initial=null;
  $('level').textContent='stage'+String(k+1).padStart(2,'0');
  $('foot').textContent=W+'×'+H+' マス';
  $('boardview').style.aspectRatio=W+'/'+H;
  cv.style.background=LEVELS[k].bg;
  tv.style.background=LEVELS[k].bg;
  $('boardview').style.maxWidth=k===0?'380px':k===1?'430px':'490px';
  $('training').textContent=k===0?'石をタップ → トレーへ移動 → 同じ色の空きマスへ配置':'';
  resetZoom();
  fresh(redraw,snap);
}

function setMsg(t){$('msg').textContent=t}

function shuffle(a){
  for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
  return a
}

function groupedScramble(){
  // Separate background, facet colors, and solid black outlines; preserve groups when shuffling.
  // A cyclic shift of at least the largest color count guarantees no matching cells
  // whenever no color accounts for more than half of the board.
  const adjacent=new Array(n),projection=new Float64Array(n);
  for(const i of cells)adjacent[i]=neighbors(i);
  const colors=[...cellsByColor.keys()],groups=new Map(),counts=new Map();
  for(const color of colors){
    const remaining=new Set(cellsByColor.get(color)), components=[];
    counts.set(color,remaining.size);
    while(remaining.size){
      const seed=remaining.values().next().value,part=[seed];
      remaining.delete(seed);
      for(let k=0;k<part.length;k++)for(const j of adjacent[part[k]])if(remaining.has(j)){remaining.delete(j);part.push(j)}
      components.push(part);
    }
    components.sort((a,b)=>b.length-a.length);
    groups.set(color,components);
  }
  const total=cells.length,max=Math.max(...counts.values());
  let best=null,bestScore=-Infinity;
  for(let trial=0;trial<64;trial++){
    const order=shuffle(colors.slice()), slots=[];
    for(const color of order){
      for(const component of groups.get(color)){
        // Flood fill within a target region from a corner; any split follows its shape.
        const angle=Math.random()*Math.PI*2,ax=Math.cos(angle),ay=Math.sin(angle);
        for(const i of component)projection[i]=(i%W)*ax+Math.floor(i/W)*ay;
        const seed=component.reduce((a,b)=>projection[a]<projection[b]?a:b);
        const unseen=new Set(component),queue=[seed];
        unseen.delete(seed);
        for(let k=0;k<queue.length&&unseen.size;k++){
          const next=[];
          for(const j of adjacent[queue[k]])if(unseen.delete(j))next.push(j);
          if(next.length>1)next.sort((a,b)=>projection[a]-projection[b]);
          queue.push(...next);
        }
        slots.push(...queue);
      }
    }
    const shift=max<=total/2?max+Math.floor(Math.random()*(total-2*max+1)):max;
    const out=Array(n).fill(null);
    for(let k=0;k<total;k++)out[slots[k]]=target[slots[(k+shift)%total]];
    let score=0;
    for(const i of cells){
      if(out[i]===target[i])score-=10000;
      for(const j of adjacent[i])if(j>i&&out[i]===out[j])score+=target[i]===target[j]?3:1;
    }
    if(score>bestScore){bestScore=score;best=out;}
  }
  return best;
}

const TRAY_START=36;
let trayCapacity=TRAY_START;
const TRAY_STEP=6;
function capacityForColors(count){
  return Math.min(TRAY_SIZE,TRAY_START+count*TRAY_STEP);
}

// A packed legacy tray can exceed the new limit. Return only the excess to
// vacant board cells, preferring matching holes. Never overwrite a stone.
function restoreTray(saved){
  const restored=saved.slice(0,TRAY_SIZE);
  const extra=saved.slice(TRAY_SIZE).filter(Boolean);
  const holes=cells.filter(i=>board[i]===null);
  if(extra.length>holes.length)return null;
  const unmatched=[];
  for(const color of extra){
    const at=holes.findIndex(i=>target[i]===color);
    if(at<0)unmatched.push(color);
    else board[holes.splice(at,1)[0]]=color;
  }
  for(const color of unmatched)board[holes.shift()]=color;
  return restored;
}

function openTraySlots(){
  const ids=[];
  for(let i=0;i<trayCapacity;i++)if(!tray[i])ids.push(i);
  return ids;
}

function fresh(redraw=true,snap=null){
  closePalette();
  stopAuto();
  stopPower(true);
  resetStocks();
  cancelFlights();
  clearEffects();
  sel=null;
  moves=0;
  let restored=false;
  if(snap&&snap.key===stageKeys[level]&&Array.isArray(snap.board)&&snap.board.length===n&&
     Array.isArray(snap.tray)&&[TRAY_SIZE,72].includes(snap.tray.length)){
    board=snap.board.slice();
    tray=restoreTray(snap.tray);
    restored=!!tray&&integrity().ok;
    if(restored&&Number.isSafeInteger(snap.moves))moves=snap.moves;
  }
  if(!restored){
    // Resumed games only need a new scramble if the player requests a reset.
    initial??=groupedScramble();
    board=initial.slice();
    tray=Array(TRAY_SIZE).fill(null);
  }
  // Round up only when a legacy save already occupies extra groups.
  const used=tray.filter(Boolean).length;
  trayCapacity=Math.max(TRAY_START,Math.ceil(used/TRAY_STEP)*TRAY_STEP);
  if(restored&&snap.tray.length===TRAY_SIZE&&Number.isInteger(snap.trayCapacity)){
    trayCapacity=Math.max(trayCapacity,Math.min(TRAY_SIZE,Math.floor(snap.trayCapacity/TRAY_STEP)*TRAY_STEP));
  }
  done=false;
  hideModal();
  setMsg('');
  if(redraw)render()
}

function neighbors(i){
  let x=i%W,y=Math.floor(i/W),a=[];
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    if(!dx&&!dy)continue;
    let xx=x+dx,yy=y+dy;
    if(xx>=0&&xx<W&&yy>=0&&yy<H)a.push(idx(xx,yy))
  }
  return a
}// Flood-fill connected incorrect stones of the same color, then prioritize the clicked underlying color.

function cluster(i){
  const c=board[i],t=target[i],a=[i],seen=new Set(a);
  if(!c||c===t)return [];
  for(let k=0;k<a.length;k++)for(const j of neighbors(a[k]))if(!seen.has(j)&&board[j]===c&&board[j]!==target[j]){seen.add(j);a.push(j)}
  return a.filter(j=>target[j]===t).concat(a.filter(j=>target[j]!==t))
}

function boardDistance(a,b){return Math.hypot(a%W-b%W,Math.floor(a/W)-Math.floor(b/W))}

function destinations(i,color){
  if(board[i]||target[i]!==color)return [];
  const q=[i],seen=new Set(q);
  for(let k=0;k<q.length;k++)for(const j of neighbors(q[k]).sort((a,b)=>boardDistance(a,i)-boardDistance(b,i)||a-b))if(!seen.has(j)&&!board[j]&&target[j]===color){seen.add(j);q.push(j)}
  return q
}

function selectBoard(i){
  if(!board[i]||board[i]===target[i]){sel=null;return}
  sel={source:'board',ids:cluster(i),color:board[i]};
  setMsg('')
}

function selectTrayColor(i){
  const c=tray[i],a=position('tray',i);
  const distance=j=>{const b=position('tray',j);return Math.hypot(a.x-b.x,a.y-b.y)};
  sel={source:'tray',ids:tray.map((v,j)=>v===c?j:-1).filter(j=>j>=0).sort((j,k)=>distance(j)-distance(k)||Math.abs(j-i)-Math.abs(k-i)||j-k),color:c,multi:false};
  setMsg('')
}

function selectTrayAll(){
  sel={source:'tray',ids:tray.map((v,j)=>v?j:-1).filter(j=>j>=0),color:null,multi:true};
  setMsg('')
}

function packTray(entries,now,slideStart=now){
  const groups=new Map(),mapping=new Map();
  for(const e of entries){
    if(!groups.has(e.color))groups.set(e.color,[]);
    groups.get(e.color).push(e)
  }
  const packed=[...groups.values()].flat(),hasShifts=packed.some((e,i)=>e.from.source==='tray'&&e.from.i!==i);
  tray=Array(TRAY_SIZE).fill(null);
  for(let i=0;i<packed.length;i++){
    const e=packed[i];
    tray[i]=e.color;
    if(e.from.source==='tray'){
      mapping.set(e.from.i,i);
      if(e.from.i===i){if(e.record.jobs.length)pending.set(key('tray',i),e.record)}else queueMove(e,'tray',i,slideStart,'slide')
    }else queueMove(e,'tray',i,now+e.order*STEP_MS+(hasShifts?SLIDE_MS-FLIGHT_MS+10:0),'flight')
  }
  return mapping
}

function transfer(dest,ids){
  if(!sel||!ids.length){setMsg('移動先に空きがありません');return false}
  const source=sel.source,allColors=source==='tray'&&sel.multi;
  const color=allColors&&dest==='board'?target[ids[0]]:sel.color;
  const eligible=allColors?sel.ids.filter(i=>tray[i]===color):sel.ids;
  const k=Math.min(eligible.length,ids.length);
  if(!k){setMsg('その色の石はトレーにありません');return false}
  // Do not move a stale selection, overwrite another piece, or exceed tray capacity.
  const chosenCheck=eligible.slice(0,k);
  const available=source==='board'?board:tray;
  const validSource=chosenCheck.every(i=>Number.isInteger(i)&&i>=0&&i<available.length&&available[i]===color);
  const validDestination=ids.slice(0,k).every((i,j)=>Number.isInteger(i)&&i>=0&&i<(dest==='board'?board.length:trayCapacity)&&(!ids.slice(0,j).includes(i))&&(dest==='board'?target[i]===color&&board[i]===null:tray[i]===null));
  const capacityOK=dest!=='tray'||tray.filter(Boolean).length+k<=trayCapacity;
  if(!validSource||!validDestination||!capacityOK){sel=null;setMsg('移動状態を確認してください');render();return false}
  unlockSound();
  const now=performance.now(),
  chosen=eligible.slice(0,k),chosenSet=new Set(chosen),
  remaining=sel.ids.filter(i=>!chosenSet.has(i)),
  moving=chosen.map((i,order)=>({...take(source,i,color),order}));
  // Clear and repack the tray atomically, maintaining continuous animations and color blocks.
  let map=null;
  if(source==='tray'||dest==='tray'){
    const retained=[];
    for(let i=0;i<TRAY_SIZE;i++)if(tray[i]&&!(source==='tray'&&chosenSet.has(i)))retained.push(take('tray',i,tray[i]));
    const slideStart=source==='tray'?Math.max(...moving.map(e=>Math.max(now+e.order*STEP_MS,e.record.jobs.at(-1)?.end??now)))+28:now;
    map=packTray(dest==='tray'?retained.concat(moving):retained,now,slideStart);
  }
  if(source==='board')for(const i of chosen)board[i]=null;
  if(dest==='board')for(let j=0;j<k;j++){
    const i=ids[j];
    board[i]=color;
    queueMove(moving[j],'board',i,now+j*STEP_MS,'flight');
  }
  moves++;
  const rest=source==='tray'?remaining.map(i=>map.get(i)).filter(i=>i!==undefined):remaining;
  sel=rest.length?(allColors?{source:'tray',ids:rest,color:null,multi:true}:{...sel,ids:rest}):null;
  setMsg('');
  render();
  if(flightFrame)cancelAnimationFrame(flightFrame);
  tickFlights(performance.now())
  return true;
}

function clickBoard(i){
  if(['chain','line','area','swap'].includes(chooseMode)){chooseTargetCell(i);return}
  if((autoState==='running'&&!autoInternal)||powerMode)return;
  if(done)return;
  // Any tap that cannot accept a tray stone dismisses the tray selection,
  // including occupied, fixed/background, or unavailable-color cells.
  if(!target[i]){
    if(sel?.source==='tray'){sel=null;setMsg('');render()}
    return;
  }
  if(sel?.source==='tray'&&sel.multi){
    if(!board[i]){
      const color=target[i],ids=destinations(i,color);
      if(ids.length&&sel.ids.some(j=>tray[j]===color)){transfer('board',ids);return}
    }
    sel=null;
    setMsg('');
    render();
    return;
  }
  if(sel&&!board[i]&&target[i]===sel.color){
    const ids=destinations(i,sel.color);
    if(ids.length){transfer('board',ids);return}
  }
  if(sel?.source==='tray'){sel=null;setMsg('');render();return}
  if(sel?.source==='board'&&sel.ids.includes(i)){sel=null;setMsg('')}
  else if(board[i]&&board[i]!==target[i]){selectBoard(i);startWave(i,W)}
  else if(!board[i])setMsg('');
  else{sel=null;setMsg('正しい位置の宝石は固定されています')}
  render()
}

function clickTray(i){
  if(i>=trayCapacity)return;
  if((autoState==='running'&&!autoInternal)||powerMode)return;
  if(done)return;
  if(!tray[i]&&sel?.source==='board'){
    const ids=openTraySlots();
    transfer('tray',ids);
    return
  }
  if(tray[i]){
    if(sel?.source==='tray'&&sel.multi){sel=null;setMsg('')}
    else {selectTrayAll();startWave(i,12)}
  }else if(sel?.source!=='tray'){sel=null;setMsg('')}
  render()
}
$('tray').addEventListener('click',e=>{
  if(powerMode)return;
  if(e.target===$('tray')&&sel?.source==='board'){const i=tray.indexOf(null);if(i>=0)clickTray(i)}
});
