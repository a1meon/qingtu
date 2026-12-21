import {setImageEdit} from './stitch-edits.mjs';
import {appendFreeImages} from './stitch-layout.mjs';
import {appendFixedImages,arrangeImages,arrangeContentImages,gridForImages} from './canvas-fixed.mjs';
import {removeLayoutImageStates} from './canvas-layout-state.mjs';
import {fitHeightCanvas} from './canvas-height.mjs';
import {removeImportSize} from './import-sizes.mjs';
import {rejoinSplitImages} from './split-origin.mjs';
import {resetFixedCanvas} from './canvas-reset.mjs';
import {clearImageColor} from './image-color.mjs';

export function validateImportOrder(project){
 if(project.initialOrder===undefined)return;
 const order=project.initialOrder,ids=project.images.map(image=>image.id);
 if(!Array.isArray(order)||order.length!==ids.length||new Set(order).size!==ids.length||order.some(id=>!ids.includes(id)))throw new Error('导入顺序数据无效');
}
// Empty/single-image projects have one possible relative order. Never infer a
// multi-image legacy order from filenames, timestamps or its edited sequence.
export function knownImportOrder(project){
 validateImportOrder(project);
 return project.initialOrder??(project.images.length<=1?project.images.map(image=>image.id):undefined);
}
export function recordImportOrder(project,order){
 const next={...project,initialOrder:[...order]};validateImportOrder(next);return next;
}
export function appendProjectImages(project,images){
 const order=knownImportOrder(project),next=project.canvasMode==='fixed'?appendFixedImages(project,images):project.layout==='free'?appendFreeImages(project,images):{...project,images:[...project.images,...images]};
 return order?{...next,initialOrder:[...order,...images.map(image=>image.id)]}:next;
}
// True when the images' boxes leave no empty space on the canvas (or in
// their bounding box where they reach past it). Split pieces tile their parent
// exactly, so this detects the gaps a deletion leaves in a split image, even
// when only one piece remains, without counting deliberate overlaps or resizes.
function coversWithoutGaps(project){
 const boxes=project.images.map(image=>project.positions?.[image.id]).filter(Boolean);
 if(!boxes.length)return true;
 const canvas=project.canvas||{};
 const x0=Math.min(0,...boxes.map(b=>b.x)),y0=Math.min(0,...boxes.map(b=>b.y));
 const x1=Math.max(canvas.width||0,...boxes.map(b=>b.x+b.width)),y1=Math.max(canvas.height||0,...boxes.map(b=>b.y+b.height));
 const area=boxes.reduce((sum,b)=>sum+b.width*b.height,0);
 return area>=(x1-x0)*(y1-y0)*.995;
}

// Other remembered layouts would reopen with a hole where the deleted picture
// was. Forget a structured layout that was gapless and would not be, so
// switching back arranges the remaining pictures afresh.
function forgetHoledLayouts(project,id,next){
 const states={...next.layoutStates},canvases=next.layoutCanvases&&{...next.layoutCanvases};
 let changed=false;
 for(const mode of ['horizontal','grid','vertical']){
  const state=project.layoutStates?.[mode];
  if(mode===project.layout||!state?.[id]||canvases?.[mode]?.sizing==='manual')continue;
  const canvas=canvases?.[mode]||{};
  if(coversWithoutGaps({images:project.images,positions:state,canvas})&&!coversWithoutGaps({images:next.images,positions:state,canvas})){
   delete states[mode];if(canvases)delete canvases[mode];changed=true;
  }
 }
 return changed?{...next,layoutStates:states,...(canvases?{layoutCanvases:canvases}:{})}:next;
}

export function removeProjectImage(project,id){
 const order=knownImportOrder(project),edits={...project.edits},positions={...project.positions};delete edits[id];delete positions[id];
 let next={...project,images:project.images.filter(image=>image.id!==id),edits,positions,...(project.importSizes?{importSizes:removeImportSize(project.importSizes,id)}:{}),...(project.layoutStates?{layoutStates:removeLayoutImageStates(project.layoutStates,id)}:{})};
 if(project.canvasMode==='fixed'&&project.layoutStates)next=forgetHoledLayouts(project,id,next);
 if(project.heightLocked&&(project.layout==='grid'||project.layoutStates?.grid)&&(project.grid?.preferredRows||project.grid?.rows>next.images.length)){
  next.grid=gridForImages(project.grid,next.images.length);
 }
 const removed=order?{...next,initialOrder:order.filter(item=>item!==id)}:next;
 const result=project.heightLocked&&project.layout==='horizontal'?fitHeightCanvas(removed):removed;
 // Deleting a piece of a split image would leave a hole in a structured
 // layout. When the canvas was gapless before and would not be after, the
 // remaining images are arranged again by the layout's own rules. Free layout
 // keeps every position, and gaps the user already made stay untouched.
 if(project.canvasMode==='fixed'&&['horizontal','grid','vertical'].includes(project.layout)&&result.images.length&&
    coversWithoutGaps(project)&&!coversWithoutGaps(result)){
  // A content-sized canvas shrinks to what remains: a row is only as tall as
  // its tallest remaining image (a column as wide as its widest), so the space
  // a deleted piece occupied goes away instead of being kept or refilled.
  let base=result;
  if(project.canvasSizing==='content'&&result.images.length===1){
   const only=result.images[0],box=result.positions[only.id];
   if(box){const width=Math.round(box.width),height=Math.round(box.height);
    if(width>=1&&height>=1)return {...result,canvas:{width,height},positions:{[only.id]:{x:0,y:0,width,height}}};}
  }
  if(project.canvasSizing==='content'&&project.layout!=='grid'){
   const boxes=result.images.map(image=>result.positions[image.id]).filter(Boolean);
   if(project.layout==='horizontal'){const height=Math.round(Math.max(...boxes.map(b=>b.height)));if(height>=1&&height<result.canvas.height)base={...result,canvas:{...result.canvas,height}};}
   else{const width=Math.round(Math.max(...boxes.map(b=>b.width)));if(width>=1&&width<result.canvas.width)base={...result,canvas:{...result.canvas,width}};}
  }
  const arrange=grid=>{
   const next=grid===base.grid?base:{...base,grid};
   return project.canvasSizing==='content'?arrangeContentImages(next,project.layout,grid):arrangeImages(next,project.layout,grid);
  };
  try{return arrange(base.grid);}
  catch{
   // A grid whose rows and columns no longer suit the remaining images takes
   // the nearest arrangement that holds them all.
   if(project.layout!=='grid')return result;
   const count=base.images.length,rows=Math.max(1,Math.min(base.grid?.rows||1,count));
   try{return arrange({...base.grid,rows,columns:Math.ceil(count/rows)});}catch{return result;}
  }
 }
 return result;
}
export function resetProject(project){
 const order=knownImportOrder(project);
 if(!order)throw new Error('缺少最初导入顺序，请先提供真实顺序');
 if(project.canvasMode==='fixed'){
  const joined=rejoinSplitImages({...project,images:project.images.map(clearImageColor)},order);
  return resetFixedCanvas(joined,joined.initialOrder?.map(id=>joined.images.find(image=>image.id===id))??joined.images);
 }
 let next=project;
 for(const image of project.images)if(project.edits?.[image.id])next=setImageEdit(next,image.id,{axis:'horizontal',amount:0});
 const reset={...next,images:order.map(id=>clearImageColor(project.images.find(image=>image.id===id))),initialOrder:[...order],edits:{}};
 return project.heightLocked&&project.layout==='horizontal'?fitHeightCanvas(reset):reset;
}
