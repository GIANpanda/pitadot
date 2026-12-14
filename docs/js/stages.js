'use strict';
const S=16,TRAY_SIZE=72,C={"K":"#28213e","H":"#ff4d95","R":"#ff88b9","L":"#ffc2dc","W":"#fff9f3","Y":"#ffda39","O":"#ff952b","A":"#d85c24","B":"#43b7f3","U":"#2784d6","C":"#9bebfc","G":"#65d74c","N":"#269f49","E":"#f9d8ae","D":"#86502f","Q":"#ee4957","S":"#a876e7","V":"#424269"};
const LEVELS=[], PIXEL_ART=[];
const BASE_COLORS={...C};
/* Bulk stage-pack API. mode:'replace' starts at stage01, mode:'append' extends the current set.
Each imported stage is validated before any stage data is modified. */
let activePackId='preview';
const addedStageIds=new Set();
const STAGE_COLOR_KEYS='0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const isHexColor=v=>typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v);
/* A stage can use its own local palette: color keys may be reused between
stages without recoloring earlier stages. */

function appendStagePack(pack){
  if(!pack||!Array.isArray(pack.stages))throw new Error('Stage pack needs stages[]');
  const mode=pack.mode||'append';
  if(mode!=='append'&&mode!=='replace')throw new Error('Stage pack mode must be append or replace');
  if(mode==='replace'&&!pack.stages.length)throw new Error('Replacement pack cannot be empty');
  const incoming=[];
  for(const stage of pack.stages){
    const w=stage.width??stage.w,h=stage.height??stage.h;
    const rows=stage.rows??stage.pixels;
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||w>128||h>128)throw new Error('Invalid stage dimensions');
    if(!Array.isArray(rows)||rows.length!==h||rows.some(r=>typeof r!=='string'||r.length!==w))throw new Error('Stage row mismatch');
    const id=String(stage.id||('stage'+String((mode==='replace'?0:LEVELS.length)+incoming.length+1).padStart(2,'0')));
    if((mode==='append'&&(addedStageIds.has(id)||Array.from({length:LEVELS.length},(_,i)=>'stage'+String(i+1).padStart(2,'0')).includes(id)))||incoming.some(v=>v.id===id))throw new Error('Duplicate stage ID '+id);
    if(!isHexColor(stage.bg))throw new Error('Invalid stage bg');
    const palette=stage.palette||{};
    for(const [key,hex] of Object.entries(palette)){
      if(key.length!==1||key==='.'||!isHexColor(hex))throw new Error('Invalid color key');
    }
    if(rows.some(row=>[...row].some(c=>c!=='.'&&!BASE_COLORS[c]&&!palette[c])))throw new Error('Unknown color key');
    const decorations=stage.fixedPixels??stage.deco??[];
    if(!Array.isArray(decorations)||decorations.some(e=>!Array.isArray(e)||e.length<5||!Number.isInteger(e[0])||!Number.isInteger(e[1])||e[0]<0||e[1]<0||e[0]>=w||e[1]>=h||e.slice(2,5).some(v=>!Number.isInteger(v)||v<0||v>255)))throw new Error('Invalid fixedPixels');
    if(rows.join('').replaceAll('.','').length===0)throw new Error('Stage needs movable pixels');
    incoming.push({id,w,h,rows,bg:stage.bg,palette,name:stage.name||''});
  }
  if(mode==='replace'){
    LEVELS.length=0;
    PIXEL_ART.length=0;
    addedStageIds.clear();
    activePackId=String(pack.packId||'custom');
  }
  for(const st of incoming){
    LEVELS.push({id:st.id,name:st.name,w:st.w,h:st.h,bg:st.bg,palette:st.palette});
    PIXEL_ART.push(st.rows);
    addedStageIds.add(st.id)
  }
  return incoming.length;
}
/* Native-resolution RGBA PNG import: alpha 0 = fixed/empty background,
alpha 255 = movable gem. Semi-transparent pixels are rejected to avoid
accidental soft edges and mistaken puzzle cells. */

async function stageFromTransparentPNG(stage){
  const source=stage.image??stage.png;
  if(typeof source!=='string'||!source.trim())throw new Error('Stage PNG path is missing');
  const image=new Image();
  image.decoding='async';
  image.src=new URL(source,location.href).href;
  await image.decode();
  const w=image.naturalWidth,h=image.naturalHeight;
  if(w<2||h<2||w>128||h>128)throw new Error('Stage PNG dimensions must be between 2 and 128 pixels');
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  context.clearRect(0,0,w,h);
  context.drawImage(image,0,0);
  const pixels=context.getImageData(0,0,w,h).data;
  const colors=new Map(),palette={},rows=[];
  for(let y=0;y<h;y++){
    let row='';
    for(let x=0;x<w;x++){
      const at=(y*w+x)*4,alpha=pixels[at+3];
      if(alpha===0){row+='.';continue}
      if(alpha!==255)throw new Error('PNG alpha must be 0 or 255 at ('+x+','+y+'); got '+alpha);
      const rgb='#'+[pixels[at],pixels[at+1],pixels[at+2]].map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
      if(!colors.has(rgb)){
        const key=STAGE_COLOR_KEYS[colors.size];
        if(!key)throw new Error('PNG uses more than '+STAGE_COLOR_KEYS.length+' distinct colors; simplify the palette');
        colors.set(rgb,key);
        palette[key]=rgb;
      }
      row+=colors.get(rgb);
    }
    rows.push(row);
  }
  return {...stage,width:w,height:h,rows,palette,bg:stage.bg||'#EEF4FF'};
}

async function prepareStagePack(pack){
  if(!pack||!Array.isArray(pack.stages))throw new Error('Stage pack needs stages[]');
  return {...pack,stages:await Promise.all(pack.stages.map(s=>(s.image||s.png)?stageFromTransparentPNG(s):s))};
}

function loadPreview(){
  if(LEVELS.length)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='./js/preview.js';
    script.onload=resolve;
    script.onerror=()=>reject(new Error('Preview stages could not be loaded'));
    document.head.append(script);
  });
}

async function fetchStagePack(){
  if(/^https?:$/.test(location.protocol)){
    try{
      const response=await fetch('./stages.json',{cache:'no-cache'});
      if(response.ok){
        const pack=await prepareStagePack(await response.json());
        if(pack.mode!=='replace')await loadPreview();
        return appendStagePack(pack);
      }
    }catch(e){console.warn('Stage pack was not loaded:',e)}
  }
  await loadPreview();
  return 0;
}
window.PitadotStages={appendPack:appendStagePack,appendPNGPack:async pack=>appendStagePack(await prepareStagePack(pack)),count:()=>LEVELS.length,stage:(i)=>LEVELS[i],packId:()=>activePackId};
window.CrystalPixelStages=window.PitadotStages; // compatibility for older test scripts

function buildArt(k){
  const rows=PIXEL_ART[k];
  if(rows.length!==H||rows.some(row=>row.length!==W||[...row].some(c=>c!=='.'&&!C[c])))throw new Error('Invalid stage '+(k+1));
  art=rows.join('').split('').map(c=>c==='.'?null:c)
}
