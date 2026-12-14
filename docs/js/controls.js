'use strict';
const view=$('boardview');
let zoom=1,panX=0,panY=0,baseW=0,baseH=0;
const boardPlaceholder=document.createElement('div');
boardPlaceholder.id='boardPlaceholder';
view.before(boardPlaceholder);
const pointers=new Map();
let drag=null,gesture=false,spaceHeld=false;
// In the editor, zoom preserves the pixel under the cursor/fingers.  Keep the
// original board pixel scale after switching to full-screen canvas instead of
// refitting it to the viewport (the old behavior caused a visible jump).

function zoomExpanded(){return view.classList.contains('zoom-expanded')}

function boardBase(){
  const vw=view.clientWidth,vh=view.clientHeight;
  return Math.min(vw,vh*W/H)
}

function setZoomExpanded(expand){
  if(zoomExpanded()===expand)return;
  if(expand){
    const r=view.getBoundingClientRect(),br=cv.getBoundingClientRect();
    boardPlaceholder.style.width=r.width+'px';
    boardPlaceholder.style.height=r.height+'px';
    boardPlaceholder.style.margin='0 auto';
    boardPlaceholder.classList.add('active');
    if(!baseW){baseW=br.width/zoom;baseH=baseW*H/W}
    view.classList.add('zoom-expanded');
    document.body.classList.add('board-zoomed');
    const nr=view.getBoundingClientRect();
    panX=br.left-nr.left;
    panY=br.top-nr.top;
  }else{
    view.classList.remove('zoom-expanded');
    document.body.classList.remove('board-zoomed');
    boardPlaceholder.classList.remove('active');
  }
}

function clampPan(){
  const vw=view.clientWidth,vh=view.clientHeight,bw=baseW*zoom,bh=baseH*zoom;
  if(zoomExpanded()){
    // Free panning with a small visibility guard. Unlike the old centering
    // clamp, a board smaller than the viewport can be moved anywhere.
    const keepX=Math.min(vw*.27,bw*.35),keepY=Math.min(vh*.27,bh*.35);
    panX=Math.max(keepX-bw,Math.min(vw-keepX,panX));
    panY=Math.max(keepY-bh,Math.min(vh-keepY,panY));
  }else{
    panX=bw<=vw?(vw-bw)/2:Math.max(vw-bw,Math.min(0,panX));
    panY=bh<=vh?(vh-bh)/2:Math.max(vh-bh,Math.min(0,panY));
  }
}

function applyZoom(){
  if(!zoomExpanded()){baseW=boardBase();baseH=baseW*H/W}
  clampPan();
  cv.style.width=baseW*zoom+'px';
  cv.style.height=baseH*zoom+'px';
  cv.style.left=panX+'px';
  cv.style.top=panY+'px';
  requestPaint();
}

function zoomAt(z,x,y,fromX=x,fromY=y){
  z=Math.max(.45,Math.min(9,z));
  const before=view.getBoundingClientRect();
  const fromClientX=before.left+fromX,fromClientY=before.top+fromY;
  const toClientX=before.left+x,toClientY=before.top+y;
  const u=baseW?((fromClientX-before.left-panX)/(baseW*zoom)):.5;
  const v=baseH?((fromClientY-before.top-panY)/(baseH*zoom)):.5;
  if(!zoomExpanded())setZoomExpanded(true);
  const after=view.getBoundingClientRect();
  zoom=z;
  panX=toClientX-after.left-u*baseW*zoom;
  panY=toClientY-after.top-v*baseH*zoom;
  applyZoom();
}

function resetZoom(){zoom=1;setZoomExpanded(false);panX=panY=0;applyZoom()}

function centerZoom(f){zoomAt(zoom*f,view.clientWidth/2,view.clientHeight/2)}
$('zoomReset').onclick=resetZoom;
$('zoomExit').onclick=e=>{e.stopPropagation();resetZoom()};
view.addEventListener('wheel',e=>{
  e.preventDefault();
  const r=view.getBoundingClientRect();
  zoomAt(zoom*Math.exp(-e.deltaY*(e.deltaMode===1?.045:.0015)),e.clientX-r.left,e.clientY-r.top)
},{passive:false});
// PC: Space + drag or middle drag pans. Mobile: one-finger drag pans,
// two-finger pinch both zooms and pans. A short click/tap still places stones.
document.addEventListener('keydown',e=>{
  if(e.code==='Space'&&!e.repeat&&!(e.target instanceof HTMLInputElement)){spaceHeld=true;if(zoomExpanded())e.preventDefault()}
  if(e.key.toLowerCase()==='f'&&!e.ctrlKey&&!e.altKey){resetZoom()}
});
document.addEventListener('keyup',e=>{if(e.code==='Space')spaceHeld=false});
window.addEventListener('blur',()=>{spaceHeld=false});

function pointerPair(){
  const [a,b]=[...pointers.values()];
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
}

function positionToCell(clientX,clientY){
  const r=cv.getBoundingClientRect();
  return {x:Math.floor((clientX-r.left)/r.width*W),y:Math.floor((clientY-r.top)/r.height*H)}
}

function setPowerHover(clientX,clientY){
  if(!['line','area','swap'].includes(chooseMode))return;
  const q=positionToCell(clientX,clientY);
  // For line/area, allow taps just outside the puzzle's grid if the
  // effect footprint still intersects the grid itself.
  const allowed=chooseMode==='area'?2:chooseMode==='line'?1:0;
  if(hoverPoint?.x===q.x&&hoverPoint.y===q.y)return;
  hoverPoint=q.x>=-allowed&&q.x<W+allowed&&q.y>=-allowed&&q.y<H+allowed?q:null;
  hoverCell=q.x>=0&&q.x<W&&q.y>=0&&q.y<H?idx(q.x,q.y):null;
  requestPaint();
}
function targetingItem(){
  return chooseMode==='line'||chooseMode==='area';
}

function itemPoint(x,y){
  const hit=document.elementFromPoint(x,y);
  if(!hit||hit.closest('button,.item-bar,.item-palette,.tray,nav,header,dialog,#modal.show,#splash:not([hidden]),#developer'))return null;
  const rect=view.getBoundingClientRect(),boardRect=cv.getBoundingClientRect();
  const margin=chooseMode==='area'?2:1;
  const mx=margin*boardRect.width/W,my=margin*boardRect.height/H;
  if(x<rect.left-mx||x>=rect.right+mx||y<rect.top-my||y>=rect.bottom+my)return null;
  const q=positionToCell(x,y);
  return q.x>=-margin&&q.x<W+margin&&q.y>=-margin&&q.y<H+margin?q:null;
}

function clearItemPreview(){
  if(hoverPoint===null&&hoverCell===null)return;
  hoverPoint=null;
  hoverCell=null;
  requestPaint();
}

function beginPointer(e){
  if(e.target===$('zoomExit'))return;
  setPowerHover(e.clientX,e.clientY);
  if(e.pointerType==='mouse'&&e.button!==0&&e.button!==1&&e.button!==2)return;
  if(e.pointerType==='mouse')e.preventDefault();
  unlockSound();
  view.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===1){
    drag={x:e.clientX,y:e.clientY,px:panX,py:panY,button:e.button,item:targetingItem()&&e.button===0&&!spaceHeld?chooseMode:null};
    gesture=e.button!==0||spaceHeld
  }else{gesture=true;drag=null}
  if(gesture)view.classList.add('dragging');
}
view.addEventListener('pointerdown',beginPointer);
view.addEventListener('pointermove',e=>{
  if(targetingItem()&&!itemPoint(e.clientX,e.clientY))clearItemPreview();
  else setPowerHover(e.clientX,e.clientY);
  if(!pointers.has(e.pointerId))return;
  const old=pointers.size===2?pointerPair():null;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2){
    const next=pointerPair(),r=view.getBoundingClientRect();
    zoomAt(zoom*next.d/old.d,next.x-r.left,next.y-r.top,old.x-r.left,old.y-r.top);
    gesture=true;
    view.classList.add('dragging')
  }
  else if(pointers.size===1&&drag&&!drag.item){
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(dx,dy)>(e.pointerType==='touch'?10:5)||gesture){
      gesture=true;
      panX=drag.px+dx;
      panY=drag.py+dy;
      applyZoom();
      view.classList.add('dragging')
    }
  }
});

// Touch placement only. A direct hit wins. Keep board selection and deselection
// available when tapping movable stones, even next to an open destination.
function touchCell(i,x,y){
  if(!sel||chooseMode||powerMode||done)return i;
  if(i!==null&&sel.source==='board'&&board[i]&&board[i]!==target[i])return i;
  const colors=sel.multi?new Set(sel.ids.map(j=>tray[j])):null;
  const accepts=j=>target[j]&&!board[j]&&(colors?colors.has(target[j]):target[j]===sel.color);
  if(i!==null&&accepts(i))return i;

  const rect=cv.getBoundingClientRect(),w=rect.width/W,h=rect.height/H;
  if(!w||!h)return i;
  const px=x-rect.left,py=y-rect.top;
  // Measure from the cell edge in CSS pixels. Bound the reach on dense boards.
  const radius=Math.min(16,2*w,2*h);
  const left=Math.max(0,Math.floor((px-radius)/w));
  const right=Math.min(W-1,Math.floor((px+radius)/w));
  const top=Math.max(0,Math.floor((py-radius)/h));
  const bottom=Math.min(H-1,Math.floor((py+radius)/h));
  let best=i,nearest=Infinity;
  for(let row=top;row<=bottom;row++)for(let col=left;col<=right;col++){
    const j=idx(col,row);
    if(!accepts(j))continue;
    const dx=Math.abs(px-(col+.5)*w),dy=Math.abs(py-(row+.5)*h);
    if(Math.hypot(Math.max(0,dx-w/2),Math.max(0,dy-h/2))>radius)continue;
    const distance=dx*dx+dy*dy;
    if(distance<nearest){best=j;nearest=distance}
  }
  return best;
}

function endPointer(e,cancel=false){
  if(!pointers.has(e.pointerId))return;
  const touch=e.pointerType==='touch';
  const tap=!cancel&&!gesture&&pointers.size===1&&drag?.button===0&&
    Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<=(touch?10:5);
  const item=drag?.item;
  pointers.delete(e.pointerId);
  if(item){
    if(!cancel&&!gesture&&item===chooseMode&&!pointers.size){
      const point=itemPoint(e.clientX,e.clientY);
      if(point)chooseTargetPoint(point.x,point.y);
    }
    clearItemPreview();
  }else if(tap&&!targetingItem()){
    // Use contact position for touch taps to avoid jumping cells as the finger lifts.
    const q=touch?positionToCell(drag.x,drag.y):positionToCell(e.clientX,e.clientY);
    const v=view.getBoundingClientRect();
    if(e.clientX>=v.left&&e.clientX<v.right&&e.clientY>=v.top&&e.clientY<v.bottom){
      const i=q.x>=0&&q.x<W&&q.y>=0&&q.y<H?idx(q.x,q.y):null;
      const hit=touch?touchCell(i,drag.x,drag.y):i;
      if(hit!==null)clickBoard(hit);
    }
  }
  if(pointers.size===1){
    const p=[...pointers.values()][0];
    drag={x:p.x,y:p.y,px:panX,py:panY,button:0};
    gesture=true
  }
  else if(!pointers.size){drag=null;gesture=false;view.classList.remove('dragging')}
}
view.addEventListener('pointerleave',()=>{
  if(hoverPoint!==null&&!pointers.size){hoverCell=null;hoverPoint=null;requestPaint()}
});
view.addEventListener('pointerup',e=>endPointer(e));
view.addEventListener('pointercancel',e=>endPointer(e,true));
view.addEventListener('lostpointercapture',e=>endPointer(e,true));
document.addEventListener('selectstart', event => event.preventDefault());
document.addEventListener('contextmenu', event => event.preventDefault());
// Start near the board edge through the same capture and release path.
document.addEventListener('pointerdown',e=>{
  if(!targetingItem()||view.contains(e.target)||e.button!==0)return;
  if(itemPoint(e.clientX,e.clientY))beginPointer(e);
});
document.addEventListener('pointermove',e=>{
  if(!targetingItem()||view.contains(e.target))return;
  if(itemPoint(e.clientX,e.clientY))setPowerHover(e.clientX,e.clientY);
  else clearItemPreview();
});
new ResizeObserver(()=>{if(cells.length)applyZoom()}).observe(view);
// Sequential progression: stage buttons are intentionally absent.
$('devAutoAll').onclick=()=>{
  if($('developer').hidden)return;
  $('developer').open=false;
  if(devAllRunning){stopDevAll();sel=null;render();return}
  if($('splash')&&!$('splash').hidden)return;
  stopAuto();
  devAllRunning=true;
  devRunEpoch++;
  updateDevButton();
  stopPower(true);
  closePalette();
  sel=null;
  if(done)queueDeveloperNext();else startDevAuto();
};
$('next').onclick=()=>{
  if(done&&!replaying&&level<LEVELS.length-1){stopDevAll();playStage(level+1)}
};
$('reset').onclick=()=>{if(done)return;if(devAllRunning)stopDevAll();fresh()};
