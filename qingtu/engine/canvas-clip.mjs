// Adjacent edges can reach the same half pixel through different sums.
// Use the same tie break for the canvas, both sides of a seam and both renderers.
export const roundPixelEdge=value=>Math.round(value+1e-9);
export function rasterRectangle(rect){
 const x=roundPixelEdge(rect.x),y=roundPixelEdge(rect.y);
 return {...rect,x,y,width:Math.max(1,roundPixelEdge(rect.x+rect.width)-x),height:Math.max(1,roundPixelEdge(rect.y+rect.height)-y)};
}

// Intersect a raster image with a fixed canvas without changing its transform.
// Source offsets are in the resized image, not in the original file.
export function clipRectangle(rect,canvas){
 const {x,y,width,height}=rect;
 if(![x,y,width,height,canvas.width,canvas.height].every(Number.isSafeInteger)||width<1||height<1||canvas.width<1||canvas.height<1)throw new Error('画布或图片坐标无效');
 const left=Math.max(0,x),top=Math.max(0,y),right=Math.min(canvas.width,x+width),bottom=Math.min(canvas.height,y+height);
 if(right<=left||bottom<=top)return null;
 return {left,top,width:right-left,height:bottom-top,sourceLeft:left-x,sourceTop:top-y};
}
