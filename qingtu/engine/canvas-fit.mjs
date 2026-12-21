import {MAX_EDGE,MAX_RATIO} from './canvas-limits.mjs';
import {fitHeightCanvas} from './canvas-height.mjs';
import {roundPixelEdge} from './canvas-clip.mjs';

function contentBounds(project){
 const poses=project.images.map(image=>project.positions[image.id]);
 if(poses.some(p=>!p||![p.x,p.y,p.width,p.height].every(Number.isFinite)||p.width<=0||p.height<=0))throw new Error('图片位置或尺寸无效');
 const left=Math.min(...poses.map(p=>p.x)),top=Math.min(...poses.map(p=>p.y));
 const width=Math.max(...poses.map(p=>p.x+p.width))-left,height=Math.max(...poses.map(p=>p.y+p.height))-top;
 return {left,top,width,height};
}
function fitted(project,{left,top,width,height},scale){
 const ratio=Math.max(width,height)/Math.min(width,height);
 const canvas={width:Math.max(1,roundPixelEdge(width*scale)),height:Math.max(1,roundPixelEdge(height*scale))};
 // Correct legal boundary rounding only. Illegal content stays intact for
 // normal validation; never hide it by padding, stretching or cropping.
 if(ratio<=MAX_RATIO+1e-12&&Math.max(canvas.width,canvas.height)/Math.min(canvas.width,canvas.height)>MAX_RATIO){if(width>=height)canvas.height=Math.ceil(canvas.width/MAX_RATIO);else canvas.width=Math.ceil(canvas.height/MAX_RATIO);}
 const positions=Object.fromEntries(project.images.map(image=>{const p=project.positions[image.id];return [image.id,{x:(p.x-left)*scale,y:(p.y-top)*scale,width:p.width*scale,height:p.height*scale}];}));
 return {...project,canvas,canvasSizing:'content',positions};
}

// Imports/automatic arrangements normalize resolution; live gestures never do.
export function fitCanvasToContent(project){
 if(!project.images.length)return project;
 if(project.heightLocked){
  const bounds=contentBounds(project),scale=project.canvas.height/bounds.height;
  const positions=Object.fromEntries(project.images.map(image=>{const p=project.positions[image.id];return [image.id,{x:(p.x-bounds.left)*scale,y:(p.y-bounds.top)*scale,width:p.width*scale,height:p.height*scale}];}));
  return fitHeightCanvas({...project,positions});
 }
 const bounds=contentBounds(project),{width,height}=bounds;
 const requested=Number(project.export?.longEdge??MAX_EDGE);
 if(!Number.isInteger(requested)||requested<1||requested>MAX_EDGE)throw new Error('画布长边须为 1–5999 像素');
 const ratio=Math.max(width,height)/Math.min(width,height),exact=Math.abs(ratio-MAX_RATIO)<1e-10&&requested>=5;
 const longEdge=exact?Math.floor(requested/5)*5:requested,scale=longEdge/Math.max(width,height);
 return fitted(project,bounds,scale);
}

// Rebound only after a committed resize, preserving the user's actual image
// sizes. Scaling back up to the requested long edge would undo a shrink.
export function fitCanvasAfterResize(project){
 if(project.heightLocked)return fitHeightCanvas(project);
 if(project.canvasMode!=='fixed'||project.canvasSizing!=='content'||!project.images.length)return project;
 return fitted(project,contentBounds(project),1);
}
