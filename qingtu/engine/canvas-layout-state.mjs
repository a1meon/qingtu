import {rotatePoseAround} from './image-rotation.mjs';
import {arrangeImages,arrangeContentImages,appendFixedImages,gridForImages,validGridSize} from './canvas-fixed.mjs';
import {imagesInSlots} from './canvas-order.mjs';
import {imageGeometry} from './stitch-edits.mjs';
import {fitCanvasToContent} from './canvas-fit.mjs';
import {fitHeightCanvas} from './canvas-height.mjs';

const modes=['horizontal','grid','vertical','free'];
const validPose=p=>p&&['x','y','width','height'].every(key=>Number.isFinite(p[key])&&Math.abs(p[key])<=Number.MAX_SAFE_INTEGER/4)&&p.width>0&&p.height>0;
// Store complete-source rectangles, so a later global crop/reset can retain
// each layout's centre and source scale without reviving an obsolete crop.
function fullPose(project,image){
 const p=project.positions[image.id],source=imageGeometry(image,project.edits?.[image.id]);
 if(source.width===image.width&&source.height===image.height)return {x:p.x,y:p.y,width:p.width,height:p.height};
 const width=p.width*image.width/source.width,height=p.height*image.height/source.height;
 return {x:p.x+(p.width-width)/2,y:p.y+(p.height-height)/2,width,height};
}
function visiblePose(project,image,p){
 const source=imageGeometry(image,project.edits?.[image.id]),width=p.width*source.width/image.width,height=p.height*source.height/image.height;
 if(source.width===image.width&&source.height===image.height)return {x:p.x,y:p.y,width:p.width,height:p.height};
 return {x:p.x+(p.width-width)/2,y:p.y+(p.height-height)/2,width,height};
}
function restore(project,state){
 const present=project.images.filter(image=>state[image.id]),missing=project.images.filter(image=>!state[image.id]);
 const positions=Object.fromEntries(present.map(image=>[image.id,visiblePose(project,image,state[image.id])]));
 const next=appendFixedImages({...project,images:present,positions},missing).positions;
 if(project.heightLocked){let right=present.length?Math.max(...present.map(image=>positions[image.id].x+positions[image.id].width)):0;for(const image of missing){const source=imageGeometry(image,project.edits?.[image.id]),height=project.canvas.height,width=height*source.width/source.height;next[image.id]={x:right,y:0,width,height};right+=width;}}
 return next;
}
export function rememberCanvasLayout(project){
 if(project.canvasMode!=='fixed')return project;
 if(!project.images.length)return {...project,layoutStates:{},layoutCanvases:{}};
 const layoutStates={};
 for(const mode of modes){
  const state=project.layoutStates?.[mode];if(!state)continue;
  const positions=restore(project,state),withPositions={...project,positions};
  layoutStates[mode]=Object.fromEntries(project.images.map(image=>[image.id,state[image.id]||fullPose(withPositions,image)]));
 }
 layoutStates[project.layout]=Object.fromEntries(project.images.map(image=>[image.id,fullPose(project,image)]));
 return {...project,layoutStates,layoutCanvases:{...project.layoutCanvases,[project.layout]:{...project.canvas,sizing:project.canvasSizing||'manual',longEdge:project.export?.longEdge??Math.max(project.canvas.width,project.canvas.height)}}};
}
function arrangeLayout(project,type){
 const grid=type==='grid'&&project.heightLocked?gridForImages(project.grid,project.images.length):project.grid;
 try{
  return project.canvasSizing==='content'?arrangeContentImages(project,type,grid):arrangeImages(project,type,grid);
 }catch(error){
  if(type!=='grid'||!error.message.includes('行列'))throw error;
  return {...project,layout:type};
 }
}
function layoutFrame(project,mode,{previous=false}={}){
 const saved=mode!==project.layout&&(previous||project.canvasSizing!=='manual')&&project.layoutCanvases?.[mode];
 if(!saved)return {...project,layout:mode};
 return {...project,layout:mode,canvas:{width:saved.width,height:saved.height},canvasSizing:saved.sizing,
  export:{...project.export,longEdge:saved.longEdge??Math.max(saved.width,saved.height)}};
}

const samePose=(a,b)=>['x','y','width','height'].every(key=>Math.abs(a[key]-b[key])<1e-7);
// v0.5.7 could save a column/grid as a row, or append a full-height row
// to its right. Only repair untouched imports, never an intentional transform.
function hasMisplacedImports(project){
 const {images,layout,canvas,positions}=project;
 if(!project.heightLocked||project.canvasSizing!=='content'||images.length<2||
    !(layout==='vertical'||layout==='grid'&&project.grid?.rows>1)||
    images.some(i=>i.source||i.rotation||i.angle||project.edits?.[i.id]))return false;
 let start=images.length;
 while(start>0){
  const id=images[start-1].id,p=positions[id],size=project.importSizes?.[id];
  if(!size||!p||p.y!==0||p.height!==canvas.height||p.width!==size.width||p.height!==size.height)break;
  start--;
 }
 if(start===images.length)return false;
 const prefix=images.slice(0,start);
 if(start){
  const expected=arrangeLayout({...project,images:prefix},layout);
  if(!prefix.every(i=>samePose(positions[i.id],expected.positions[i.id])))return false;
 }
 let right=Math.max(0,...prefix.map(i=>positions[i.id].x+positions[i.id].width));
 for(const image of images.slice(start)){
  const p=positions[image.id];
  if(Math.abs(p.x-right)>1e-7)return false;
  right+=p.width;
 }
 return true;
}
export function restoreImportedLayout(project){
 return hasMisplacedImports(project)?rememberCanvasLayout(arrangeLayout(project,project.layout)):project;
}
export function switchCanvasLayout(project,type){
 if(!modes.includes(type))throw new Error('布局类型无效');
 if(type===project.layout)return project;
 const remembered=rememberCanvasLayout(project),state=remembered.layoutStates?.[type];
 if(!state)return rememberCanvasLayout(arrangeLayout(remembered,type));
 const frame=layoutFrame(remembered,type);
 return restoreImportedLayout(rememberCanvasLayout({...frame,positions:restore(frame,state)}));
}

// When a grid/column changes shape, carry any manual offset and stretch
// relative to the old slot into its new slot. Untouched slots stay gapless.
function arrangeWithImports(base,previous){
 const {layout,images}=base,count=previous.images.length;
 if(!count)return arrangeLayout(base,layout);
 const old=layoutFrame(previous,layout,{previous:true});
 old.positions=layout===previous.layout?previous.positions:restore(old,previous.layoutStates[layout]);
 if(hasMisplacedImports(old))return arrangeLayout(base,layout);
 if(layout==='grid'){
  old.grid=gridForImages(old.grid,count);
  if(!validGridSize(old.grid?.rows,old.grid?.columns))return arrangeLayout(base,layout);
 }
 const ordered=imagesInSlots(old);
 const next=arrangeLayout({...base,images:[...ordered,...images.slice(count)]},layout);
 const before=arrangeLayout({...old,images:ordered},layout);
 for(const {id} of ordered){
  const pose=old.positions[id],slot=before.positions[id],target=next.positions[id];
  if(samePose(pose,slot))continue;
  const sx=target.width/slot.width,sy=target.height/slot.height;
  next.positions[id]={x:target.x+(pose.x-slot.x)*sx,y:target.y+(pose.y-slot.y)*sy,width:pose.width*sx,height:pose.height*sy};
 }
 return fitHeightCanvas({...next,images});
}

// Refit each visited layout in its own frame on import. Ordinary switches
// above restore the saved transforms without arranging them again.
export function fitImportedCanvas(project,previous={images:[]}){
 if(!project.heightLocked&&project.canvasSizing==='manual')return rememberCanvasLayout(project);
 const layoutStates={},layoutCanvases={};
 let active,grid=project.grid;
 for(const mode of modes){
  const current=mode===project.layout,state=project.layoutStates?.[mode];
  if(!current&&!state)continue;
  const base=layoutFrame(project,mode);
  let next;
  if(project.heightLocked&&(mode==='grid'||mode==='vertical')){
   next=arrangeWithImports(base,previous);
   if(mode==='grid')grid=next.grid;
  }else{
   const source=current?base:{...base,positions:restore(base,state)};
   if(project.heightLocked)next=fitHeightCanvas(source,{reflow:current&&mode==='horizontal'});
   else next=source.canvasSizing==='manual'?source:fitCanvasToContent(source);
  }
  if(current)active=next;
  layoutStates[mode]=Object.fromEntries(next.images.map(image=>[image.id,fullPose(next,image)]));
  layoutCanvases[mode]={...next.canvas,sizing:next.canvasSizing||'manual',longEdge:next.export?.longEdge??Math.max(next.canvas.width,next.canvas.height)};
 }
 return {...active,grid,layoutStates,layoutCanvases};
}
export function splitLayoutStates(states,id,ids,axis,fraction,angle=0){
 if(!states)return states;
 return Object.fromEntries(Object.entries(states).map(([mode,state])=>{
  const p=state[id];if(!p)return [mode,state];
  const next={...state};delete next[id];
  next[ids[0]]={...p,width:axis==='x'?p.width*fraction:p.width,height:axis==='y'?p.height*fraction:p.height};
  next[ids[1]]={x:p.x+(axis==='x'?p.width*fraction:0),y:p.y+(axis==='y'?p.height*fraction:0),width:axis==='x'?p.width*(1-fraction):p.width,height:axis==='y'?p.height*(1-fraction):p.height};
  if(angle)for(const child of ids)next[child]=rotatePoseAround(next[child],p,angle);
  return [mode,next];
 }));
}
export function removeLayoutImageStates(states,id){return states&&Object.fromEntries(Object.entries(states).map(([mode,state])=>[mode,Object.fromEntries(Object.entries(state).filter(([key])=>key!==id))]));}
export function validateLayoutStates(project){
 if(project.heightLocked!==undefined&&typeof project.heightLocked!=='boolean')throw new Error('画布高度设置无效');
 if(project.canvasSizing!==undefined&&!['content','manual'].includes(project.canvasSizing))throw new Error('画布尺寸模式无效');
 if(project.layoutCanvases!==undefined){
  if(!project.layoutCanvases||typeof project.layoutCanvases!=='object'||Array.isArray(project.layoutCanvases))throw new Error('布局画布数据无效');
  for(const [mode,canvas] of Object.entries(project.layoutCanvases))if(!modes.includes(mode)||!canvas||![canvas.width,canvas.height].every(Number.isFinite)||!['content','manual'].includes(canvas.sizing)||canvas.longEdge!==undefined&&!Number.isFinite(canvas.longEdge))throw new Error('布局画布数据无效');
 }
 if(project.layoutStates===undefined)return;
 const states=project.layoutStates,ids=new Set(project.images.map(image=>image.id));
 if(!states||typeof states!=='object'||Array.isArray(states))throw new Error('布局记忆数据无效');
 for(const [mode,state] of Object.entries(states)){
  if(!modes.includes(mode)||!state||typeof state!=='object'||Array.isArray(state)||Object.entries(state).some(([id,pose])=>!ids.has(id)||!validPose(pose)))throw new Error('布局记忆数据无效');
 }
}
