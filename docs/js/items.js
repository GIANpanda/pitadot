'use strict';
// v0.27 power-item controller. All four powers share the normal board/tray state,
// a continuous multi-stone flight stream and the same move counter. This trial has no stock limits.
const COLOR_LABELS={K:'輪郭',H:'濃ピンク',R:'ピンク',L:'淡ピンク',W:'白',Y:'黄',O:'オレンジ',A:'赤茶',B:'水色',U:'青',C:'薄水色',G:'黄緑',N:'緑',E:'クリーム',D:'茶',Q:'赤',S:'紫',V:'紺'};
let powerMode=null,powerColor=null,powerTimer=0,powerMoved=0,chooseMode=null;
let lineAxis='row',swapFirst=null,chainSeen=new Set(),chainPrevious=null,chainCycles=0,hoverCell=null,hoverPoint=null,releaseColumn=null;
const STOCK_LIMIT={auto:Infinity,color:Infinity,magnet:Infinity};
let stock={...STOCK_LIMIT};
const AUTO_STONE_LIMIT=48,AUTO_MOTION_LIMIT=144,MANUAL_REPAIR_LIMIT=24,AREA_REPAIR_LIMIT=25,LINE_REPAIR_LIMIT=Infinity,COLOR_STONE_LIMIT=MANUAL_REPAIR_LIMIT,MAGNET_STONE_LIMIT=16;
let autoStones=0,autoMoved=0,autoActions=0;

function resetStocks(){
  stock={...STOCK_LIMIT};
  autoStones=0;
  autoMoved=0;
  autoActions=0;
  updateItemButtons()
}

function stockDot(id,kind){
  const b=$(id);
  if(!b)return;
  const el=b.querySelector('.item-stock');
  if(el)el.remove()
}

function updateItemButtons(){
  const ids=['itemColor','itemLine','itemArea','itemSwap'];
  for(const id of ids){
    const b=$(id);
    if(!b)continue;
    const kind=id==='itemColor'?'color':id==='itemMagnet'?'magnet':null;
    const noStock=kind&&stock[kind]<=0;
    b.disabled=done||!!powerMode||autoState==='running'||!!noStock;
    b.classList.toggle('exhausted',!!noStock)
  }
  $('autoStart').disabled=devAllRunning||done||!!powerMode||(stock.auto<=0&&autoState!=='running');
  $('autoStart').classList.toggle('exhausted',stock.auto<=0);
  for(const id of ids){
    const b=$(id);
    const mapped={itemColor:'color',itemLine:'line',itemArea:'area',itemSwap:'swap'}[id];
    if(!b)continue;
    b.classList.toggle('running',powerMode===mapped);
    b.classList.toggle('armed',chooseMode===mapped)
  }
  stockDot('autoStart','auto');
  stockDot('itemColor','color');
}

function alignPalette(){
  const pal=$('itemPalette');
  if(pal.hidden)return;
  const owner={color:'itemColor',line:'itemLine',area:'itemArea',swap:'itemSwap'}[chooseMode];
  const anchor=(owner&&$(owner))||$('itemBar');
  const gameRect=document.querySelector('.game').getBoundingClientRect();
  const anchorRect=anchor.getBoundingClientRect();
  const width=pal.offsetWidth||100;
  const pad=6;
  // Position in document coordinates relative to .game; clamp only at viewport edges.
  const center=anchorRect.left+anchorRect.width/2-gameRect.left;
  const maxLeft=Math.max(pad,Math.min(document.documentElement.clientWidth,gameRect.width)-width-pad);
  const x=Math.max(pad,Math.min(maxLeft,center-width/2));
  const y=Math.max(0,anchorRect.top-gameRect.top-pal.offsetHeight-5);
  pal.style.setProperty('left',x+'px','important');
  pal.style.setProperty('top',y+'px','important');
  pal.style.setProperty('--anchor-x',Math.max(10,Math.min(width-10,center-x))+'px');
}

function showPalette(){
  const pal=$('itemPalette');
  pal.hidden=false;
  requestAnimationFrame(alignPalette)
}
window.addEventListener('resize',()=>{if(!$('itemPalette').hidden)alignPalette()});

function markColumn(){
  for(let i=0;i<slots.length;i++)slots[i].classList.toggle('column-preview',chooseMode==='release'&&i<12)
}

function closePalette(){
  chooseMode=null;
  swapFirst=null;
  $('itemPalette').hidden=true;
  $('itemPalette').classList.remove('compact');
  $('paletteGrid').replaceChildren();
  hoverCell=null;
  hoverPoint=null;
  releaseColumn=null;
  markColumn();
  if(sel?.itemPreview)sel=null;
  updateItemButtons();
  requestPaint()
}

function stopPower(quiet=false){
  clearTimeout(powerTimer);
  powerTimer=0;
  const count=powerMoved,mode=powerMode;
  if(mode&&activeMotionAudit?.kind===mode)finishMotionAudit(count);
  powerMode=null;
  powerColor=null;
  powerMoved=0;
  updateItemButtons();
  if(!quiet&&mode){
    const completed={color:'マスを修復',magnet:'石を回収',release:'石を投入',line:'マスを修復',area:'マスを修復',swap:'石を移動'}[mode]||'対象を処理';
    setMsg(count?count+' '+completed:'配置できる石がありません')
  }
}

function chooseColors(mode){
  if(done||powerMode||autoState==='running'||stock[mode]<=0)return;
  if(chooseMode===mode){closePalette();return}
  closePalette();
  chooseMode=mode;
  $('itemPalette').classList.remove('compact');
  $('paletteTitle').textContent='';
  const counts=new Map();
  for(const i of cells){
    const c=board[i];
    if(c&&c!==target[i])counts.set(c,(counts.get(c)||0)+1)
  }
  if(mode==='color')for(const c of tray)if(c)counts.set(c,(counts.get(c)||0)+1);
  const ordered=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  $('paletteGrid').replaceChildren();
  for(const [c,count] of ordered){
    const b=document.createElement('button');
    b.className='palette-choice';
    b.type='button';
    b.setAttribute('aria-label',COLOR_LABELS[c]||c);
    const chip=document.createElement('b');
    chip.style.background=C[c];
    b.append(chip);
    b.onclick=()=>startPower(mode,c);
    $('paletteGrid').append(b)
  }
  if(ordered.length)showPalette();else closePalette();
}

function startPower(mode,color=null){
  if(done||powerMode||autoState==='running'||(stock[mode]!==undefined&&stock[mode]<=0))return false;
  if(!['color','magnet','release'].includes(mode))return false;
  if((mode==='color'||mode==='magnet')&&(!C[color]||(!cells.some(i=>board[i]===color&&board[i]!==target[i])&&(mode==='magnet'||!tray.includes(color))))){setMsg('対象の石がありません');return false}
  closePalette();
  sel=null;
  unlockSound();
  if(mode==='magnet'&&!tray.includes(null)){setMsg('トレーが満杯です');return false}
  if(mode==='release'&&!canRelease()){setMsg('トレーに今すぐ置ける石がありません');return false}
  if(stock[mode]!==undefined)stock[mode]--;
  powerMode=mode;
  powerColor=color;
  powerMoved=0;
  startMotionAudit(mode);
  setMsg({color:'指定色を正解位置へ配置中',magnet:'不正解の石を回収中',release:'トレー内の石を配置中'}[mode]);
  updateItemButtons();
  render();
  powerTimer=setTimeout(powerTick,40);
  return true
}

function canRelease(){
  return cells.some(i=>!board[i]&&tray.some((c,j)=>j<12&&c===target[i]))
}

function finishPower(){
  if(powerMode==='color'&&powerColor&&powerMoved<COLOR_STONE_LIMIT&&cells.some(i=>target[i]===powerColor&&board[i]!==powerColor)){stopPower(true);return}
  stopPower(false);
  render()
}
// v0.30: Item flights use the same continuous 22ms stream as a normal
// multi-stone transfer. Board swaps and tray transfers are planned first,
// then all stones fly in a single overlapped wave with no one-at-a-time waits.

function powerColorWave(c){
  const wanted=cells.filter(i=>target[i]===c&&board[i]!==c);
  if(!wanted.length)return false;
  const limit=Math.min(COLOR_STONE_LIMIT-powerMoved,wanted.length);
  const now=performance.now(),state={serial:0};
  const outgoing=new Set(),returned=[],protectedCells=new Set(wanted);
  let fixed=0;
  for(const dest of wanted){
    if(fixed>=limit||board[dest]===c)continue;
    protectedCells.delete(dest);
    // Use an incorrect board stone first. Do not break correctly placed stones.
    const src=choosePowerSource(c,dest);
    const traySrc=src===undefined?tray.findIndex((v,i)=>v===c&&!outgoing.has(i)):-1;
    if(src===undefined&&traySrc<0)continue;
    if(placePowerStone(src===undefined?'tray':'board',src===undefined?traySrc:src,dest,now,state,outgoing,returned,protectedCells))fixed++;
  }
  if(outgoing.size||returned.length){
    const kept=[];
    for(let i=0;i<TRAY_SIZE;i++)if(tray[i]&&!outgoing.has(i))kept.push(take('tray',i,tray[i]));
    packTray(kept.concat(returned),now,now+state.serial*STEP_MS+FLIGHT_MS+28);
  }
  moves+=fixed;
  powerMoved+=fixed;
  return fixed>0;
}

function powerMagnetStep(c){
  if(powerMoved>=MAGNET_STONE_LIMIT)return false;
  const i=cells.find(i=>board[i]===c&&board[i]!==target[i]);
  if(i===undefined)return false;
  const open=tray.map((v,j)=>v===null?j:-1).filter(j=>j>=0);
  if(!open.length)return false;
  sel={source:'board',ids:cluster(i).slice(0,MAGNET_STONE_LIMIT-powerMoved),color:c};
  const amount=Math.min(sel.ids.length,open.length);
  if(!amount)return false;
  const ok=transfer('tray',open);
  if(ok)powerMoved+=amount;
  return !!ok
}

function powerReleaseWave(){
  // Collect ALL colors and connected destination clusters before starting any
  // animation. Each color keeps its natural same-color destination grouping;
  // across colors the 22ms launches continue without a pause.
  const sources=new Map();
  for(let i=0;i<Math.min(12,TRAY_SIZE);i++)if(tray[i]){
    const c=tray[i];
    if(!sources.has(c))sources.set(c,[]);
    sources.get(c).push(i);
  }
  const assignments=[],reserved=new Set();
  let groupCount=0;
  while(true){
    let best=null;
    for(const [c,slots] of sources){
      if(!slots.length)continue;
      const seen=new Set();
      for(const i of cells){
        if(seen.has(i)||board[i]||target[i]!==c||reserved.has(i))continue;
        const group=destinations(i,c).filter(j=>!reserved.has(j));
        for(const j of group)seen.add(j);
        const num=Math.min(slots.length,group.length);
        if(num&&(!best||num>best.num))best={c,group,num};
      }
    }
    if(!best)break;
    const slots=sources.get(best.c);
    for(let j=0;j<best.num;j++){
      assignments.push({src:slots.shift(),to:best.group[j],c:best.c});
      reserved.add(best.group[j])
    }
    groupCount++;
  }
  if(!assignments.length)return false;
  const now=performance.now();
  const outgoing=new Set(assignments.map(a=>a.src));
  const stones=assignments.map(a=>take('tray',a.src,a.c));
  const retained=[];
  for(let i=0;i<TRAY_SIZE;i++)if(tray[i]&&!outgoing.has(i))retained.push(take('tray',i,tray[i]));
  for(const a of assignments)board[a.to]=a.c;
  // A single repack prevents repeated row-by-row tray shuffling.
  packTray(retained,now,now+assignments.length*STEP_MS+FLIGHT_MS+28);
  assignments.forEach((a,j)=>queueMove(stones[j],'board',a.to,now+j*STEP_MS,'flight'));
  moves+=groupCount;
  powerMoved+=assignments.length;
  return true;
}

function powerTick(){
  if($('settings').open)return;
  powerTimer=0;
  if(!powerMode)return;
  if(pending.size){powerTimer=setTimeout(powerTick,30);return}
  if(done){stopPower(true);return}
  if(powerMode==='color'){
    if(powerMoved>=COLOR_STONE_LIMIT){finishPower();return}
    if(!powerColorWave(powerColor)){finishPower();return}
    render();
    if(pending.size){
      if(flightFrame)cancelAnimationFrame(flightFrame);
      tickFlights(performance.now())
    }
  }else if(powerMode==='magnet'){
    if(powerMoved>=MAGNET_STONE_LIMIT){finishPower();return}
    if(!powerMagnetStep(powerColor)){finishPower();return}
  }else if(powerMode==='release'){
    // Exactly ONE original top row per activation. A tray repack must not turn
    // this into an unlimited multi-row release.
    if(powerMoved>0){finishPower();return}
    if(!powerReleaseWave()){finishPower();return}
    render();
    if(pending.size){
      if(flightFrame)cancelAnimationFrame(flightFrame);
      tickFlights(performance.now())
    }
  }else if(powerMode==='chain'){
    if(chainCycles>=3){finishPower();return}
    const c=chainNextColor();
    if(!c){finishPower();return}
    chainSeen.add(c);
    chainPrevious=c;
    chainCycles++;
    if(!powerColorWave(c)&&chainCycles===1){finishPower();return}
    render();
    if(pending.size){
      if(flightFrame)cancelAnimationFrame(flightFrame);
      tickFlights(performance.now())
    }
  }else if(['line','area','swap'].includes(powerMode)){
  finishPower();return;
  }
  powerTimer=setTimeout(powerTick,55)
}
// v0.31: Targeted power modes and rigid no-layout-shift popup.

function popupError(text){
  let e=$('paletteGrid').querySelector('.palette-error');
  if(!e){
    e=document.createElement('div');
    e.className='palette-error';
    e.style.gridColumn='1/-1';
    $('paletteGrid').append(e)
  }
  e.textContent=text
}

function openTargetMode(mode){
  if(done||powerMode||autoState==='running')return;
  if(chooseMode===mode){closePalette();render();return}
  closePalette();
  chooseMode=mode;
  sel=null;
  lineAxis='row';
  hoverCell=null;
  hoverPoint=null;
  $('itemPalette').classList.add('compact');
  $('paletteTitle').textContent='';
  $('paletteGrid').replaceChildren();
  if(mode==='line'){
    const opts=document.createElement('div');
    opts.className='mode-options';
    for(const [v,icon] of [['row','━'],['col','┃']]){
      const b=document.createElement('button');
      b.textContent=icon;
      b.title=v==='row'?tr('横1列','Row'):tr('縦1列','Column');
      b.setAttribute('aria-label',b.title);
      b.className=v===lineAxis?'active':'';
      b.onclick=()=>{
        lineAxis=v;
        for(const child of opts.children)child.classList.toggle('active',child===b);
        requestPaint()
      };
      opts.append(b)
    }
    $('paletteGrid').append(opts)
  }
  // Area repair and cluster shift do not need a floating panel. Their
  // affected cells appear on the board itself, tracking the pointer.
  if(mode==='line')showPalette();else $('itemPalette').hidden=true;
  updateItemButtons();
  render();
}
// Fix only chosen target cells. Every piece is taken from the actual board/tray,
// and displaced pieces exchange with the source or return to a tray slot.
// No stones are created/deleted; tray never grows beyond capacity.

function fixTargetCells(indices,mode='area'){
  const cap=mode==='line'?LINE_REPAIR_LIMIT:mode==='area'?AREA_REPAIR_LIMIT:MANUAL_REPAIR_LIMIT;
  const wanted=[...new Set(indices)].filter(i=>Number.isInteger(i)&&i>=0&&i<board.length&&target[i]&&board[i]!==target[i]).slice(0,cap);
  if(!wanted.length)return 0;
  const now=performance.now(),state={serial:0};
  const outgoing=new Set(),returned=[],protectedCells=new Set(wanted);
  let fixed=0;
  for(const dest of wanted){
    protectedCells.delete(dest);
    const color=target[dest];
    if(board[dest]===color)continue;
    let src=choosePowerSource(color,dest,new Set(wanted));
    if(src===undefined)src=choosePowerSource(color,dest);
    const t=src===undefined?tray.findIndex((v,i)=>v===color&&!outgoing.has(i)):-1;
    if(src===undefined&&t<0)continue;
    if(placePowerStone(src===undefined?'tray':'board',src===undefined?t:src,dest,now,state,outgoing,returned,protectedCells))fixed++;
  }
  if(outgoing.size||returned.length){
    const retained=[];
    for(let i=0;i<TRAY_SIZE;i++)if(tray[i]&&!outgoing.has(i))retained.push(take('tray',i,tray[i]));
    packTray(retained.concat(returned),now,now+state.serial*STEP_MS+FLIGHT_MS+28);
  }
  moves+=fixed;
  powerMoved+=fixed;
  return fixed;
}

function swapClusters(a,b){
  if(!a.length||a.length!==b.length||board[a[0]]===board[b[0]])return 0;
  const c1=board[a[0]],c2=board[b[0]],now=performance.now();
  const stonesA=a.map(i=>take('board',i,c1)),stonesB=b.map(i=>take('board',i,c2));
  for(let j=0;j<a.length;j++){board[a[j]]=c2;board[b[j]]=c1}
  for(let j=0;j<a.length;j++){
    queueMove(stonesA[j],'board',b[j],now+j*STEP_MS,'flight');
    queueMove(stonesB[j],'board',a[j],now+j*STEP_MS+STEP_MS*.45,'flight');
  }
  moves++;
  powerMoved+=a.length*2;
  return a.length*2;
}
// When a repaired tile is occupied, choose the donor stone so its vacated
// slot is near the DISPLACED stone's color cluster. This matters most on the
// fully occupied starting board, where the donor vacancy may be the only blank.

function choosePowerSource(color,dest,avoid=new Set()){
  const wantedDisplaced=board[dest];
  const choices=cells.filter(i=>i!==dest&&board[i]===color&&board[i]!==target[i]&&!avoid.has(i));
  if(!choices.length)return undefined;
  const peers=wantedDisplaced?cells.filter(i=>i!==dest&&board[i]===wantedDisplaced&&board[i]!==target[i]):[];
  const rank=i=>{
    const same=peers.length?neighbors(i).filter(j=>j!==dest&&board[j]===wantedDisplaced).length:0;
    const near=peers.length?Math.min(...peers.map(j=>boardDistance(j,i))):0;
    return same*10000-near*20-boardDistance(dest,i)*.4;
  };
  choices.sort((a,b)=>rank(b)-rank(a)||a-b);
  return choices[0];
}
// Never scatter displaced gems across remote same-color target cells.
// First use an EMPTY, still-incorrect cell next to existing stones of the same
// color. Only when no empty incorrect cells exist may a chain exchange occur.

function relocationSite(color,from,visited,protectedCells,emptyOnly=true){
  const fx=from%W,fy=Math.floor(from/W);
  const options=cells.filter(i=>!visited.has(i)&&!protectedCells.has(i)&&board[i]!==target[i]&&
  (emptyOnly?board[i]===null:board[i]!==null));
  if(!options.length)return undefined;
  const score=i=>{
    const a=neighbors(i),x=i%W,y=Math.floor(i/W);
    const adjacentSame=a.filter(j=>board[j]===color).length;
    const adjacentWrongSame=a.filter(j=>board[j]===color&&board[j]!==target[j]).length;
    const nearFutureGroup=a.filter(j=>target[j]===color).length;
    const vacancyNeighbor=a.filter(j=>board[j]===null&&target[j]).length;
    const matchingTarget=target[i]===color?1:0;
    const distance=Math.hypot(x-fx,y-fy);
    // Lexicographic prioritization, not arbitrary long-distance color-matching:
    // real adjacent groups > matching color target > distance to the source.
    return adjacentSame*10000+adjacentWrongSame*1100+matchingTarget*250+
    nearFutureGroup*65+vacancyNeighbor*2-distance*4;
  };
  options.sort((a,b)=>score(b)-score(a)||a-b);
  return options[0];
}

function routeDisplaced(displaced,oldSite,vacated,now,state,returned,protectedCells=new Set()){
  let carry=displaced,here=oldSite;
  const visited=new Set([oldSite]);
  let hops=0;
  while(carry){
    carry.displaced=true;
    // A flight to a free incorrect cell is preferred even if its target color is
    // different. This eliminates most of the visually chaotic swap cascades.
    const empty=relocationSite(carry.color,here,visited,protectedCells,true);
    if(empty!==undefined){
      board[empty]=carry.color;
      queueMove(carry,'board',empty,now+state.serial++*STEP_MS,'flight');
      return;
    }
    if(vacated!==null&&board[vacated]===null&&target[vacated]){
      board[vacated]=carry.color;
      queueMove(carry,'board',vacated,now+state.serial++*STEP_MS,'flight');
      return;
    }
    // Exceptional case: no uncorrect empty cell (such as a full board with a
    // tray-origin stone). Exchange only with another INCORRECT stone.
    if(hops>=5)break;
    const next=relocationSite(carry.color,here,visited,protectedCells,false);
    if(next===undefined)break;
    const other=take('board',next,board[next]);
    other.displaced=true;
    board[next]=carry.color;
    queueMove(carry,'board',next,now+state.serial++*STEP_MS,'flight');
    visited.add(next);
    here=next;
    carry=other;
    hops++;
  }
  // The tray is used only when there is no legal blank incorrect cell; if the
  // triggering stone came from the tray, its vacated slot provides capacity.
  carry.displaced=true;
  carry.order=state.serial++;
  returned.push(carry);
}

function placePowerStone(kind,src,dest,now,state,outgoingTray,returned,protectedCells=new Set()){
  const color=kind==='board'?board[src]:tray[src];
  if(!color||target[dest]!==color||board[dest]===color)return false;
  const moving=take(kind,src,color);
  const old=board[dest],displaced=old?take('board',dest,old):null;
  if(kind==='board')board[src]=null;else outgoingTray.add(src);
  board[dest]=color;
  queueMove(moving,'board',dest,now+state.serial++*STEP_MS,'flight');
  if(displaced)routeDisplaced(displaced,dest,kind==='board'?src:null,now,state,returned,protectedCells);
  return true;
}
const SHIFT_LIMIT=MANUAL_REPAIR_LIMIT;

function shiftPlanFor(i){
  const raw=cluster(i);
  if(!raw.length)return {sources:[],targets:[]};
  const color=board[i],sources=raw.slice(0,SHIFT_LIMIT);
  const available=cells.filter(j=>target[j]===color&&board[j]!==color);
  const seen=new Set(),groups=[];
  for(const j of available){
    if(seen.has(j))continue;
    const region=[j];
    seen.add(j);
    for(let z=0;z<region.length;z++)for(const k of neighbors(region[z]))if(!seen.has(k)&&target[k]===color&&board[k]!==color){seen.add(k);region.push(k)}
    groups.push(region);
  }
  const cx=sources.reduce((sum,j)=>sum+j%W,0)/sources.length;
  const cy=sources.reduce((sum,j)=>sum+Math.floor(j/W),0)/sources.length;
  const dist=j=>Math.hypot(j%W-cx,Math.floor(j/W)-cy);
  groups.sort((a,b)=>dist(a[0])-dist(b[0])||b.length-a.length);
  const targets=groups.flat().slice(0,sources.length);
  // Pair each repaired destination with a donor vacancy near the color of its
  // displaced piece rather than pairing distant clusters by array index.
  const remaining=sources.slice();
  const paired=[];
  for(const dest of targets){
    const displaced=board[dest];
    const peers=cells.filter(i=>i!==dest&&displaced&&board[i]===displaced&&board[i]!==target[i]);
    const rank=i=>neighbors(i).filter(j=>j!==dest&&board[j]===displaced).length*10000-(peers.length?Math.min(...peers.map(j=>boardDistance(i,j)))*20:0)-boardDistance(i,dest)*.4;
    remaining.sort((a,b)=>rank(b)-rank(a)||a-b);
    paired.push(remaining.shift());
  }
  return {sources:paired,targets};
}

function shiftCluster(sourceIds){
  if(!sourceIds.length)return 0;
  const {sources,targets}=shiftPlanFor(sourceIds[0]);
  if(!sources.length)return 0;
  const now=performance.now(),state={serial:0};
  const returned=[],outgoing=new Set(),protectedCells=new Set([...sources,...targets]),sourceColor=board[sourceIds[0]];
  let moved=0;
  for(let j=0;j<sources.length;j++){
    const src=sources[j],dest=targets[j];
    if(board[src]!==sourceColor||board[dest]===target[dest])continue;
    protectedCells.delete(src);
    protectedCells.delete(dest);
    if(placePowerStone('board',src,dest,now,state,outgoing,returned,protectedCells))moved++;
  }
  // A board-origin power must never create extra tray stones.
  if(returned.length){
    const kept=[];
    for(let j=0;j<TRAY_SIZE;j++)if(tray[j])kept.push(take('tray',j,tray[j]));
    packTray(kept.concat(returned),now,now+state.serial*STEP_MS+FLIGHT_MS+28)
  }
  if(moved){moves++;powerMoved+=moved}
  return moved;
}

function beginTargetPower(mode,fn,initColor=null){
  if(done||powerMode||autoState==='running')return false;
  closePalette();
  sel=null;
  unlockSound();
  powerMode=mode;
  powerColor=initColor;
  powerMoved=0;
  startMotionAudit(mode);
  chainSeen.clear();
  chainPrevious=initColor;
  chainCycles=0;
  let count=0;
  if(fn)count=fn();
  if(fn&&!count){
    finishMotionAudit(0);
    powerMode=null;
    powerColor=null;
    updateItemButtons();
    setMsg('この場所には配置を直せる石がありません');
    render();
    return false
  }
  setMsg(mode==='chain'?'色の連鎖を開始':mode==='line'?'1列を修復中':mode==='area'?'5×5エリアを修復中':'まとまりを交換中');
  updateItemButtons();
  render();
  if(pending.size){
    if(flightFrame)cancelAnimationFrame(flightFrame);
    tickFlights(performance.now())
  }
  powerTimer=setTimeout(powerTick,Math.max(40,mode==='chain'?40:65));
  return true;
}

function chainNextColor(){
  if(!chainCycles)return chainPrevious;
  if(!chainPrevious)return null;
  const weights=new Map();
  for(const i of cells)if(target[i]===chainPrevious&&board[i]===chainPrevious){
    for(const j of neighbors(i)){
      const c=target[j];
      if(c&&c!==chainPrevious&&!chainSeen.has(c)&&board[j]!==c)weights.set(c,(weights.get(c)||0)+1)
    }
  }
  return [...weights].sort((a,b)=>b[1]-a[1])[0]?.[0]||null;
}

function chooseTargetPoint(x,y){
  const mode=chooseMode;
  if(!['line','area'].includes(mode))return;
  const footprint=powerFootprint(mode,x,y);
  if(footprint.length)beginTargetPower(mode,()=>fixTargetCells(footprint,mode));
  else{closePalette();requestPaint()}
}

function chooseTargetCell(i){
  const mode=chooseMode;
  if(!['line','area','swap'].includes(mode))return;
  if(mode==='line'||mode==='area'){chooseTargetPoint(i%W,Math.floor(i/W));return}
  if(!target[i]){closePalette();requestPaint();return}
  const part=cluster(i);
  if(!part.length){closePalette();return}
  beginTargetPower('swap',()=>shiftCluster(part));
}
$('itemColor').onclick=()=>chooseColors('color');
// Magnet removed from visible tool set; internal routine retained for regression testing.
// Tray Release removed from visible tool set.
$('itemLine').onclick=()=>openTargetMode('line');
$('itemArea').onclick=()=>openTargetMode('area');
$('itemSwap').onclick=()=>openTargetMode('swap');
$('paletteClose').onclick=closePalette;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('itemPalette').hidden)closePalette()});
