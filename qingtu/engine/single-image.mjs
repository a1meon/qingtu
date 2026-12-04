import {imageGeometry} from './stitch-edits.mjs';
import {fitExportDimensions} from './canvas-limits.mjs';
import {nameOrDefault,sourceStem} from './output-name.mjs';

// A canvas holding only one of the project's pictures, with its crop, rotation
// and colour edits, sized to the picture's own resolution. Used by 「保存此图」.
export function singleImageProject(project,id){
 const index=project.images.findIndex(image=>image.id===id);
 if(index<0)throw new Error('图片已移除');
 const image=project.images[index],edit=project.edits?.[id];
 const source=imageGeometry(image,edit);
 const placed=project.canvasMode==='fixed'?project.positions?.[id]:null;
 const box=placed&&placed.width>0&&placed.height>0?placed:source;
 const scale=Math.max(source.width,source.height)/Math.max(box.width,box.height);
 const {width,height}=fitExportDimensions(Math.max(1,Math.round(box.width*scale)),Math.max(1,Math.round(box.height*scale)));
 const name=sourceStem(image.name,`${nameOrDefault(project.name)}-${index+1}`);
 // Per-picture records must name only pictures on the canvas (see ProjectStore.validate).
 const {grid,layoutStates,importSizes,thumbnail,...rest}=project;
 return {...rest,name,initialOrder:[id],...(importSizes?.[id]?{importSizes:{[id]:importSizes[id]}}:{}),canvasMode:'fixed',heightLocked:true,layout:'free',canvasSizing:'content',images:[image],edits:edit?{[id]:edit}:{},
  canvas:{width,height},sourceCanvas:{width,height},positions:{[id]:{x:0,y:0,width,height}}};
}
