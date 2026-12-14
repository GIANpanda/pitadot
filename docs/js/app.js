'use strict';
const STORAGE_KEY='pitadot_v1_stage_progress';

function progressKey(){
  return STORAGE_KEY+'__'+String(activePackId).replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,80)
}

function saveStageProgress(k){try{localStorage.setItem(progressKey(),String(k))}catch(e){}}

function loadStageProgress(){
  try{
    const x=Number(localStorage.getItem(progressKey()));
    return Number.isSafeInteger(x)?Math.max(0,Math.min(x,LEVELS.length-1)):0
  }catch(e){return 0}
}

function integrity(){
  const count=new Map(),expected=new Map();
  for(const i of cells){
    expected.set(target[i],(expected.get(target[i])||0)+1);
    if(board[i])count.set(board[i],(count.get(board[i])||0)+1)
  }
  for(const c of tray)if(c)count.set(c,(count.get(c)||0)+1);
  const problems=[];
  for(let i=0;i<board.length;i++)if(!target[i]&&board[i]!==null)problems.push('piece in background '+i);
  for(let i=0;i<tray.length;i++)if(!tray[i]&&tray.slice(i+1).some(Boolean)) {problems.push('tray gap '+i);break}
  if(tray.length!==TRAY_SIZE)problems.push('tray size');
  for(const [c,n] of expected)if(count.get(c)!==n)problems.push('color '+c+': '+count.get(c)+' / '+n);
  for(const c of count.keys())if(!expected.has(c))problems.push('unexpected '+c);
  if(sel?.ids.some(i=>i<0||i>=TRAY_SIZE)&&sel.source==='tray')problems.push('selection bounds');
  return {ok:!problems.length,problems,boardCount:board.filter(Boolean).length,trayCount:tray.filter(Boolean).length,pending:pending.size};
}
window.__cp27={
integrity,
inspect:()=>({board:board.slice(),tray:tray.slice(),target:target.slice(),sel:sel?{...sel}:null,mode:powerMode}),
status:()=>({level:level+1,trayCapacity,total:cells.length,correct:cells.filter(i=>board[i]===target[i]).length,tray:tray.filter(Boolean).length,moveCount:moves,done,pending:pending.size}),
setLevel:(k)=>configure(k),
developerAll:()=>$('devAutoAll').click(),
appendedStages:()=>LEVELS.length,
solve:()=>solvePath(target,board,tray,W,H,trayCapacity),
debugTray:()=>tray.filter(Boolean),
debugSelection:()=>sel?{source:sel.source,color:sel.color,multi:!!sel.multi,count:sel.ids.length}:null,
debugGlow:()=>({remaining:finalMissing(),active:needFinalGlow(),opacity:finalGlowOpacity()}),
openTargetMode:(mode)=>openTargetMode(mode),
fixTargets:(indices)=>beginTargetPower('area',()=>fixTargetCells(indices)),
swapPair:(a,b)=>beginTargetPower('swap',()=>shiftCluster(cluster(a))),
shiftPlan:(i)=>shiftPlanFor(i),
effectAt:(mode,x,y)=>{openTargetMode(mode);chooseTargetPoint(x,y)},
targetTap:(i)=>chooseTargetCell(i),
stockStatus:()=>({unlimited:true,autoStones,autoMoved,autoActions,colorLimit:COLOR_STONE_LIMIT,manualLimit:MANUAL_REPAIR_LIMIT,areaLimit:AREA_REPAIR_LIMIT,lineLimit:null,autoLimit:AUTO_STONE_LIMIT}),
releaseAt:(i)=>startPower('release'),
shiftAt:(i)=>{openTargetMode('swap');chooseTargetCell(i)},
getPreview:()=>({mode:chooseMode,cell:hoverCell,point:hoverPoint,axis:lineAxis}),
itemStatus:()=>({mode:powerMode,selectedColor:powerColor,moved:powerMoved,availableColors:[...new Set(cells.filter(i=>board[i]&&board[i]!==target[i]).map(i=>board[i]))],trayFree:tray.filter(x=>x===null).length}),
movementAudit:()=>({active:activeMotionAudit?{...activeMotionAudit,events:activeMotionAudit.events.slice()}:null,last:lastMotionAudit,history:motionAudits.slice()}),
limits:()=>({auto:AUTO_STONE_LIMIT,color:COLOR_STONE_LIMIT,shift:SHIFT_LIMIT,area:AREA_REPAIR_LIMIT,line:null,magnet:16,release:12}),
chooseColors:(mode)=>chooseColors(mode),
startPower:(mode,color)=>startPower(mode,color),
tapBoard:(i)=>clickBoard(i),
tapTray:(i)=>clickTray(i),
testSolve:()=>{
  const path=solvePath(target,board,tray,W,H,trayCapacity);
  return {found:!!path,moves:path?.length??null}
}
};
window.__cp26=window.__cp27;
window.__cp25=window.__cp27;
window.__cp24=window.__cp27;
window.__cp22=window.__cp27;
const touchIcon=document.createElement('link');
touchIcon.rel='apple-touch-icon';
touchIcon.href=$('brandIcon').href;
document.head.append(touchIcon);
let stageKeys=[],sessionActive=false,replaying=false,albumIndex=null;
let progress={cleared:[],current:null,finishedCount:0};
let lastSaved='';

function stageName(i){return 'stage'+String(i+1).padStart(2,'0')}

function stageKey(i){
  const stage=LEVELS[i];
  const pixels=JSON.stringify([PIXEL_ART[i],stage.palette||{}]);
  let hash=2166136261;
  for(let j=0;j<pixels.length;j++)hash=Math.imul(hash^pixels.charCodeAt(j),16777619);
  return (stage.id||stageName(i))+'-'+(hash>>>0).toString(36);
}

function writeProgress(){
  const json=JSON.stringify(progress);
  if(lastSaved===json)return;
  try{
    localStorage.setItem(progressKey()+'.album',json);
    lastSaved=json;
    $('saveWarning').hidden=true
  }catch(error){warnSave()}
}

function readProgress(){
  stageKeys=LEVELS.map((_,i)=>stageKey(i));
  let saved;
  try{saved=JSON.parse(localStorage.getItem(progressKey()+'.album'))}catch{}
  if(Array.isArray(saved?.cleared)){
    const identity=key=>key.slice(0,key.lastIndexOf('-'));
    const cleared=new Set(saved.cleared.filter(old=>typeof old==='string').map(identity));
    progress.cleared=stageKeys.filter(key=>cleared.has(identity(key)));
    progress.current=stageKeys.includes(saved.current?.key)?saved.current:null;
    progress.finishedCount=Number.isInteger(saved.finishedCount)?saved.finishedCount:0;
  }else{
  progress.cleared=stageKeys.slice(0,loadStageProgress());
  }
  const known=new Set(progress.cleared);
  for(let i=0;i<stageKeys.length;i++)if(known.has(stageKeys[i]))clearedLevels.add(i);
}

function checkpoint(){
  if(!sessionActive||replaying)return;
  const key=stageKeys[level];
  if(done){
    saveStageProgress(Math.min(level+1,LEVELS.length-1));
    if(!clearedLevels.has(level)){clearedLevels.add(level);progress.cleared.push(key)}
    progress.current=null;
    if(clearedLevels.size===LEVELS.length)progress.finishedCount=LEVELS.length;
  }else{
    progress.current={key,board:board.slice(),tray:tray.slice(),trayCapacity,moves};
  }
  writeProgress();
}

function nextCampaignStage(){
  const i=stageKeys.indexOf(progress.current?.key);
  return i>=0?i:stageKeys.findIndex((_,i)=>!clearedLevels.has(i));
}

function updateStart(){
  const next=nextCampaignStage();
  const label=prefs.language==='en'?(next<0?'View album':progress.current?'Continue':progress.finishedCount>0&&next>=progress.finishedCount?'Play new stages':progress.cleared.length?'Continue':'Start'):next<0?'作品帳を見る':progress.current?'つづきから':
  progress.finishedCount>0&&next>=progress.finishedCount?'新着ステージから遊ぶ':
  progress.cleared.length?'つづきから':'はじめる';
  $('startLabel').textContent=label;
  $('splashStart').setAttribute('aria-label',label);
  $('startAlbum').hidden=next<0;
}

function playStage(i,replay=false){
  sessionActive=false;
  replaying=replay;
  configure(i,false,replay?null:progress.current);
  sessionActive=true;
  $('splash').hidden=true;
  render();
  unlockSound();
}

function albumArt(i){
  const rows=PIXEL_ART[i],canvas=document.createElement('canvas');
  canvas.width=LEVELS[i].w;
  canvas.height=LEVELS[i].h;
  const g=canvas.getContext('2d'),colors={...BASE_COLORS,...LEVELS[i].palette};
  rows.forEach((row,y)=>{
    for(let x=0;x<row.length;x++)if(row[x]!=='.'){g.fillStyle=colors[row[x]];g.fillRect(x,y,1,1)}
  });
  return canvas;
}

const ALBUM_PAGE_SIZE=12;
let albumPage=0,albumOrder=[];
function albumDetail(i){
  const at=albumOrder.indexOf(i);
  if(at===-1)return;
  albumIndex=i;
  albumPage=Math.floor(i/ALBUM_PAGE_SIZE);
  $('albumTitle').textContent=stageName(i);
  $('albumBack').textContent=tr('一覧へ','Back');
  $('artFrame').replaceChildren(albumArt(i));
  $('artSize').textContent=LEVELS[i].w+' × '+LEVELS[i].h+' px';
  $('artPrev').disabled=at===0;
  $('artNext').disabled=at===albumOrder.length-1;
  $('albumSummary').hidden=$('albumPages').hidden=$('albumGrid').hidden=true;
  $('albumDetail').hidden=false;
  $('album').scrollTop=0;
}

function showGalleryGrid(page=albumPage){
  const grid=$('albumGrid'),total=stageKeys.length,pages=Math.ceil(total/ALBUM_PAGE_SIZE);
  albumIndex=null;
  albumPage=Math.min(pages-1,Math.max(0,page));
  $('albumTitle').textContent=tr('作品帳','Album');
  $('albumBack').textContent=tr('閉じる','Close');
  $('albumSummary').hidden=grid.hidden=false;
  $('albumDetail').hidden=true;
  $('albumCount').textContent=tr('完成 ','Completed ')+albumOrder.length+' / '+total;
  $('albumHint').textContent=albumOrder.length?tr('作品をタップして拡大','Tap to view'):tr('クリアすると絵が開きます','Clear a stage to reveal it');
  $('albumMeter').max=total;
  $('albumMeter').value=albumOrder.length;
  $('albumPages').hidden=pages<=1;
  $('pageNumber').textContent=(albumPage+1)+' / '+pages;
  $('pagePrev').disabled=albumPage===0;
  $('pageNext').disabled=albumPage===pages-1;
  const next=nextCampaignStage();
  grid.replaceChildren();
  const start=albumPage*ALBUM_PAGE_SIZE;
  for(let i=start;i<Math.min(start+ALBUM_PAGE_SIZE,total);i++){
    const card=document.createElement('button'),thumb=document.createElement('span');
    const cleared=clearedLevels.has(i),current=i===next&&!cleared;
    card.className='art-card'+(current?' current':'');
    thumb.className='art-thumb';
    card.disabled=!cleared&&!current;
    if(cleared)thumb.append(albumArt(i));
    else if(current)thumb.textContent=progress.current?tr('つづきから','Resume'):tr('遊ぶ','Play');
    else {
      thumb.classList.add('locked');
      card.setAttribute('aria-label',stageName(i)+tr(' 未開放',' Locked'));
    }
    card.append(thumb,stageName(i));
    grid.append(card);
    card.onclick=()=>{
      if(cleared)albumDetail(i);
      else if(current){$('album').close();playStage(i)}
    };
  }
  $('album').scrollTop=0;
}

function openAlbum(focus=null){
  albumOrder=[...clearedLevels].sort((a,b)=>a-b);
  for(const prefix of ['art','page']){
    $(prefix+'Prev').setAttribute('aria-label',tr('前へ','Previous'));
    $(prefix+'Next').setAttribute('aria-label',tr('次へ','Next'));
  }
  const start=focus??Math.max(0,nextCampaignStage());
  showGalleryGrid(Math.floor(start/ALBUM_PAGE_SIZE));
  if(focus!==null)albumDetail(focus);
  $('album').showModal();
}
$('artPrev').onclick=()=>albumDetail(albumOrder[albumOrder.indexOf(albumIndex)-1]);
$('artNext').onclick=()=>albumDetail(albumOrder[albumOrder.indexOf(albumIndex)+1]);
$('pagePrev').onclick=()=>showGalleryGrid(albumPage-1);
$('pageNext').onclick=()=>showGalleryGrid(albumPage+1);
$('startAlbum').onclick=()=>openAlbum();
$('winAlbum').onclick=()=>{showStart();openAlbum(level)};
$('albumBack').onclick=()=>{if(albumIndex===null)$('album').close();else showGalleryGrid()};
$('album').onclose=()=>{
  $('albumGrid').replaceChildren();
  $('artFrame').replaceChildren();
};
$('replay').onclick=()=>{
  if(albumIndex===null||!clearedLevels.has(albumIndex))return;
  $('album').close();
  playStage(albumIndex,true);
};

function showStart(){
  checkpoint();
  sessionActive=false;
  replaying=false;
  $('developer').open=false;
  stopDevAll();
  stopPower(true);
  closePalette();
  hideModal();
  resetZoom();
  updateStart();
  $('splash').hidden=false;
}
$('home').onclick=showStart;
$('close').onclick=showStart;
$('restartGame').onclick=()=>{
  if($('developer').hidden)return;
  $('developer').open=false;
  if(!confirm(tr('作品帳と進行をリセットしてstage01から始めますか？','Reset the album and progress and restart at stage01?')))return;
  stopDevAll();
  clearedLevels.clear();
  progress={cleared:[],current:null,finishedCount:0};
  saveStageProgress(0);
  writeProgress();
  playStage(0);
};
document.addEventListener('pointerdown',event=>{
  if($('developer').open&&!$('developer').contains(event.target))$('developer').open=false;
});
const prefs={volume:70,muted:false,vibration:true,theme:'system',language:'ja'};
const themeQuery=matchMedia('(prefers-color-scheme: dark)');
try{
  const stored=JSON.parse(localStorage.getItem('pitadot.settings.v1'));
  if(stored){
    if(Number.isFinite(stored.volume))prefs.volume=Math.max(0,Math.min(100,stored.volume));
    prefs.muted=stored.muted===true;
    prefs.vibration=stored.vibration!==false;
    if(['light','dark','system'].includes(stored.theme))prefs.theme=stored.theme;
    if(stored.language==='en')prefs.language='en';
  }
}catch{}

function tr(ja,en){return prefs.language==='en'?en:ja}

function warnSave(){
  $('saveWarning').textContent=tr('このブラウザに保存できません','Could not save in this browser');
  $('saveWarning').hidden=false;
}

function vibrateOnce(duration=12){
  if(prefs.vibration&&typeof navigator.vibrate==='function'){try{navigator.vibrate(duration)}catch{}}
}

function applyTheme(){
  document.documentElement.classList.toggle('dark',prefs.theme==='dark'||(prefs.theme==='system'&&themeQuery.matches));
}
themeQuery.addEventListener?.('change',applyTheme);

function updateAudio(){
  soundEnabled=!prefs.muted&&prefs.volume>0;
  $('volume').value=soundEnabled?prefs.volume:0;
  $('percent').textContent=$('volume').value+'%';
  $('waves').style.display=soundEnabled?'':'none';
  $('mute').setAttribute('aria-pressed',String(!soundEnabled));
}

function applyPreferences(){
  applyTheme();
  updateAudio();
  document.documentElement.lang=prefs.language;
  const canVibrate=typeof navigator.vibrate==='function';
  $('vibration').disabled=!canVibrate;
  $('vibration').checked=canVibrate&&prefs.vibration;
  $('language').value=prefs.language;
  const names={titleWord:['ぴたどっと','PitaDot'],albumLabel:['作品帳','Album'],settingsTitle:['設定','Settings'],volumeLabel:['効果音','Sound effects'],vibeLabel:['振動','Vibration'],themeLabel:['テーマ','Theme'],langLabel:['言語','Language'],restartGame:['最初から','Start over'],replay:['もう一度遊ぶ','Play again']};
  for(const [id,pair] of Object.entries(names))$(id).textContent=tr(...pair);
  if(!canVibrate)$('vibeLabel').textContent=tr('振動（非対応）','Vibration (unavailable)');
  const labels={home:['ホーム','Home'],startGear:['設定','Settings'],gameGear:['設定','Settings'],dismiss:['閉じる','Close'],mute:['ミュート','Mute'],close:['ホーム','Home'],winAlbum:['作品帳','Album'],next:['次のステージ','Next stage'],zoomReset:['拡縮リセット','Reset zoom'],reset:['リセット','Restart stage'],itemColor:['カラークリア（最大24個）','Clear color (24 tiles)'],itemLine:['ラインフィニッシュ','Clear a row or column'],itemArea:['エリアリペア（5×5）','Repair area (5×5)'],itemSwap:['シフト（最大24個）','Shift (24 tiles)']};
  for(const [id,pair] of Object.entries(labels)){
    const name=tr(...pair);
    $(id).setAttribute('aria-label',name);
    $(id).title=name;
  }
  const modes={light:['ライト','Light'],dark:['ダーク','Dark'],system:['端末','System']};
  for(const btn of $('themes').children){
    btn.textContent=tr(...modes[btn.dataset.mode]);
    btn.setAttribute('aria-pressed',String(btn.dataset.mode===prefs.theme));
  }
  updateDevButton();
  autoUI();
  if(stageKeys.length)updateStart();
}

function storePrefs(){
  try{
    localStorage.setItem('pitadot.settings.v1',JSON.stringify(prefs))
  }catch{warnSave()}
}
$('volume').oninput=e=>{
  prefs.volume=Number(e.target.value);
  prefs.muted=false;
  updateAudio();
  storePrefs()
};
$('volume').onchange=()=>{unlockSound();pop()};
$('mute').onclick=()=>{
  prefs.muted=soundEnabled;
  if(!prefs.volume)prefs.volume=70;
  updateAudio();
  storePrefs();
  unlockSound();
  pop();
};
$('vibration').onchange=e=>{prefs.vibration=e.target.checked;storePrefs();vibrateOnce(22)};
$('language').onchange=e=>{prefs.language=e.target.value;applyPreferences();storePrefs()};
for(const btn of $('themes').children)btn.onclick=()=>{prefs.theme=btn.dataset.mode;applyPreferences();storePrefs()};
let gearCount=0,gearTimer=0,gearSource=null,noticeTimer=0;
function cancelGearSequence(){
  clearTimeout(gearTimer);
  gearSource=null;
  gearCount=0;
}
function openSettings(){
  $('developer').open=false;
  clearTimeout(autoTimer);
  clearTimeout(powerTimer);
  if(autoPlan){route=[];autoPlan=null}
  $('settings').showModal();
}
function gearTap(event){
  const source=event?.currentTarget;
  if(!source||event.detail===0||!$('developer').hidden){
    cancelGearSequence();
    openSettings();
    return;
  }
  if(source!==gearSource)cancelGearSequence();
  gearSource=source;
  clearTimeout(gearTimer);
  if(++gearCount===5){
    cancelGearSequence();
    $('developer').hidden=false;
    const notice=$('devNotice');
    notice.textContent=tr('開発者モードを開放しました','Developer mode unlocked');
    notice.hidden=false;
    clearTimeout(noticeTimer);
    noticeTimer=setTimeout(()=>notice.hidden=true,2000);
    return;
  }
  gearTimer=setTimeout(()=>{
    const single=gearCount===1;
    cancelGearSequence();
    if(single)openSettings();
  },420);
}
$('gameGear').onclick=$('startGear').onclick=gearTap;
document.addEventListener('pointerdown',e=>{
  if(gearSource&&!gearSource.contains(e.target))cancelGearSequence();
},true);
window.addEventListener('blur',cancelGearSequence);
$('dismiss').onclick=()=>$('settings').close();
$('settings').onclick=e=>{
  if(e.target!==$('settings'))return;
  const r=e.target.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();
};
$('settings').onclose=()=>{
  if(autoState==='running')autoTimer=setTimeout(autoTick,50);
  if(powerMode)powerTimer=setTimeout(powerTick,50);
};

async function initializeGame(){
  applyPreferences();
  await fetchStagePack();
  readProgress();
  updateStart();
  $('startAlbum').disabled=false;
  $('splashStart').disabled=false;
}
$('splashStart').onclick=()=>{
  if($('splashStart').disabled)return;
  const i=nextCampaignStage();
  if(i<0)openAlbum();else playStage(i);
};
initializeGame().catch(error=>{
  console.error('Game initialization failed',error);
  $('splashStart').disabled=true
});
