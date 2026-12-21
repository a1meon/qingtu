import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {importCanvasImages} from '../engine/canvas-import.mjs';
import {removeProjectImage} from '../engine/stitch-reset.mjs';
import {reorderCanvas} from '../engine/canvas-order.mjs';
import {rememberCanvasLayout,restoreImportedLayout,switchCanvasLayout,validateLayoutStates} from '../engine/canvas-layout-state.mjs';
import {calculateLayout} from '../engine/stitch-layout.mjs';
import {DEFAULT_CANVAS} from '../engine/canvas-limits.mjs';
import {ImageService} from '../engine/service.mjs';
import {StitchService} from '../engine/stitch-service.mjs';

const blank=(height=100)=>({id:'drop',canvasMode:'fixed',heightLocked:true,canvasSizing:'content',
 canvas:{width:Math.floor(height*2.4),height},layout:'horizontal',grid:{rows:2,columns:2},
 images:[],initialOrder:[],positions:{},edits:{},export:{format:'png',longEdge:5999,targetBytes:10000000}});
const tile=(id,width=90,height=50)=>({id,assetId:id,name:id+'.png',width,height,bytes:100});
const tiles=['a','b','c','d','e'].map(id=>tile(id));
const drop=(project,items)=>items.reduce((p,item)=>importCanvasImages(p,[item]),project);
function checkLayout(project,width,rows){
 validateLayoutStates(project);
 const layout=calculateLayout(project);
 assert.deepEqual([layout.width,layout.height],[width,100],project.layout+' canvas');
 const groups=Map.groupBy(layout.rects,rect=>rect.y);
 assert.deepEqual([...groups.values()].map(group=>group.length),rows,project.layout+' rows');
 assert.deepEqual(project.initialOrder,project.images.map(image=>image.id));
}

test('preselecting a layout before a drop gives the same canvas and poses as switching after import',()=>{
 const items=tiles.slice(0,3);
 for(const [mode,width,rows] of [['horizontal',240,[3]],['grid',120,[2,1]],['vertical',60,[1,1,1]]]){
  const empty=switchCanvasLayout(blank(),mode);
  const switched=switchCanvasLayout(importCanvasImages(blank(),items),mode);
  checkLayout(switched,width,rows);
  for(const p of [drop(empty,items),importCanvasImages(empty,items)]){
   checkLayout(p,width,rows);
   assert.deepEqual(p.positions,switched.positions);
   assert.deepEqual(p.importSizes,switched.importSizes);
  }
 }
});

test('appending in any active layout refreshes previously visited layouts, including after saving',()=>{
 for(const active of ['grid','vertical','horizontal','free']){
  let p=drop(blank(),tiles.slice(0,3));
  for(const mode of ['grid','vertical',active])p=switchCanvasLayout(p,mode);
  p=JSON.parse(JSON.stringify(drop(p,[tiles[3]])));
  for(const [mode,width,rows] of [['grid',180,[2,2]],['vertical',45,[1,1,1,1]],['horizontal',240,[4]],['grid',180,[2,2]]]){
   p=switchCanvasLayout(p,mode);
   checkLayout(p,width,rows);
  }
 }
});

test('a partial grid accepts a single original and retains the requested rows as more files arrive',()=>{
 let p=switchCanvasLayout({...blank(),canvas:DEFAULT_CANVAS,grid:{rows:3,columns:2}},'grid');
 p=importCanvasImages(p,[tile('a',180,100)],{useSourceSize:true});
 checkLayout(p,180,[1]);
 p=drop(p,[tiles[1]]);
 checkLayout(p,90,[1,1]);
 p=drop(p,tiles.slice(2,5));
 checkLayout(p,90,[2,2,1]);
});

test('manual dimensions stay fixed while grid and column imports fit inside them',()=>{
 const empty={...blank(),canvasSizing:'manual',canvas:{width:200,height:100}};
 let p=drop(switchCanvasLayout(empty,'vertical'),tiles.slice(0,3));
 checkLayout(p,200,[1,1,1]);
 assert.equal(p.positions.a.x,70);
 p=drop(switchCanvasLayout(p,'grid'),[tiles[3]]);
 checkLayout(p,200,[2,2]);
 assert.equal(p.positions.a.x,10);
 p=switchCanvasLayout(p,'vertical');
 checkLayout(p,200,[1,1,1,1]);
 assert.equal(p.positions.a.x,77.5);
});

test('reopening or switching back repairs only the untouched row saved by v0.5.7',()=>{
 const row=drop(blank(),tiles.slice(0,3));
 for(const mode of ['grid','vertical']){
  const old=rememberCanvasLayout({...row,layout:mode});
  const fixed=switchCanvasLayout(row,mode);
  const restored=restoreImportedLayout(old);
  assert.deepEqual(restored.positions,fixed.positions);
  assert.deepEqual(restored.canvas,fixed.canvas);
  assert.equal(restoreImportedLayout(restored),restored);
  const back=switchCanvasLayout(switchCanvasLayout(old,'horizontal'),mode);
  assert.deepEqual(back.positions,fixed.positions);
  assert.deepEqual(back.canvas,fixed.canvas);
  for(const changed of [{...old,canvasSizing:'manual'},{...old,positions:{...row.positions,b:{...row.positions.b,x:10}}}]){
   assert.equal(restoreImportedLayout(changed),changed);
  }
  const first=switchCanvasLayout(drop(blank(),tiles.slice(0,2)),mode);
  const appended={...old,positions:{...first.positions,c:{...row.positions.c,x:first.positions.a.width}}};
  assert.deepEqual(restoreImportedLayout(appended).positions,fixed.positions);
 }
});

test('dropping files keeps an edited layer relative to its slot, including in a remembered layout',()=>{
 for(const mode of ['grid','vertical']){
  const p=switchCanvasLayout(drop(blank(),tiles.slice(0,3)),mode);
  const a=p.positions.a;
  const edited={...p,positions:{...p.positions,a:{...a,x:a.width/8,width:a.width/2}}};
  const target=switchCanvasLayout(drop(blank(),tiles.slice(0,4)),mode).positions;
  for(const active of [edited,switchCanvasLayout(edited,'horizontal')]){
   const next=switchCanvasLayout(drop(active,[tiles[3]]),mode);
   assert.deepEqual(next.positions.a,{...target.a,x:target.a.width/8,width:target.a.width/2});
   assert.deepEqual(next.positions.d,target.d);
  }
 }
});

test('a remembered grid keeps its own visual order on append after a swap elsewhere',()=>{
 const original=switchCanvasLayout(drop(blank(),tiles.slice(0,3)),'grid');
 const other=reorderCanvas(switchCanvasLayout(original,'vertical'),'a','c');
 const grid=switchCanvasLayout(drop(other,[tiles[3]]),'grid');
 assert.deepEqual(grid.positions,switchCanvasLayout(drop(blank(),tiles.slice(0,4)),'grid').positions);
 assert.deepEqual(grid.initialOrder,['a','b','c','d']);
});

test('shrinking a grid to one tile and adding more never strands the grid with empty rows',()=>{
 const p=drop(switchCanvasLayout(blank(),'grid'),tiles.slice(0,2));
 const one=rememberCanvasLayout(removeProjectImage(p,'b'));
 const back=switchCanvasLayout(switchCanvasLayout(one,'horizontal'),'grid');
 assert.deepEqual(calculateLayout(back).rects.map(r=>r.id),['a']);
 assert.deepEqual(back.canvas,{width:90,height:50});
 const two=drop(back,[tiles[1]]);
 assert.equal(two.grid.rows,2);
 assert.equal(two.positions.b.x,0);
 assert.equal(two.positions.b.y,25);
 const five=drop(two,tiles.slice(2));
 assert.deepEqual([five.grid.rows,five.grid.columns],[3,2]);
 assert.deepEqual(calculateLayout(five).rects.map(r=>r.y===0),[true,true,false,false,false]);
 const four=removeProjectImage(five,'e');
 assert.deepEqual(four.grid,{rows:2,columns:2});
 assert.equal(new Set(calculateLayout(four).rects.map(r=>r.y)).size,2);
});

async function checkOpaquePng(project,width,height){
 const buffers=new Map();
 for(const image of project.images){
  const buffer=await sharp({create:{width:image.width,height:image.height,channels:3,background:'red'}}).png().toBuffer();
  buffers.set(image.assetId,buffer);
 }
 const images=new ImageService(),service=new StitchService({validate(){},readAsset:async id=>buffers.get(id)},images);
 const result=await service.render({...project,images:project.images.map(i=>({...i,bytes:buffers.get(i.assetId).length}))});
 const {data,info}=await sharp(images.result(result.token).output.buffer).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.deepEqual([info.width,info.height],[width,height]);
 for(let y=0;y<height;y++){
  for(const x of [0,width-1])assert.equal(data[(y*width+x)*4+3],255,'transparent edge at '+x+','+y);
 }
 for(let i=3;i<data.length;i+=4)assert.equal(data[i],255,'transparent pixel '+((i-3)/4));
}

test('PNG rows sharing a half-pixel edge have no transparent strip or interior seam',async()=>{
 // The first row ends at 24.499999999999996, the second at 24.5.
 const p=importCanvasImages(blank(35),[tile('a',2,3),tile('b',15,9),tile('c',3,3)]);
 await checkOpaquePng(switchCanvasLayout(p,'grid'),25,35);
});

test('automatic canvases export tightly after dropping images and switching all three layouts',async()=>{
 let p=drop(switchCanvasLayout(blank(),'vertical'),tiles.slice(0,3));
 for(const [mode,width] of [['vertical',60],['horizontal',240],['grid',120],['vertical',60]]){
  p=switchCanvasLayout(p,mode);
  await checkOpaquePng(p,width,100);
 }
});
