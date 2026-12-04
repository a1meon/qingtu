import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {singleImageProject} from '../engine/single-image.mjs';
import {splitProjectImage} from '../engine/stitch-split.mjs';
import {ImageService} from '../engine/service.mjs';
import {StitchService} from '../engine/stitch-service.mjs';
import {ProjectStore} from '../engine/project-store.mjs';

const pixels=(width,height)=>{const data=Buffer.alloc(width*height*4);for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4;data[i]=x*2;data[i+1]=y*2;data[i+2]=(x+y)%256;data[i+3]=255;}return data;};

test('saving one picture renders only that piece at its own resolution with its source window',async()=>{
 const data=pixels(120,100),source=await sharp(data,{raw:{width:120,height:100,channels:4}}).png().toBuffer();
 const item={id:'image',assetId:'c'.repeat(64),width:120,height:100,bytes:source.length,name:'pattern.png'};
 const base={id:'p',name:'拼图',canvasMode:'fixed',canvas:{width:60,height:50},images:[item],initialOrder:['image'],positions:{image:{x:0,y:0,width:60,height:50}},edits:{},layout:'free',export:{format:'png',targetBytes:1000000}};
 const split={...splitProjectImage(base,'image','x',40,['left','right']),importSizes:{left:{width:20,height:50},right:{width:40,height:50}},thumbnail:'data:image/png;base64,AA=='};
 const single=singleImageProject(split,'right');
 new ProjectStore('/nonexistent-qingtu-store').validate(single);
 assert.deepEqual(single.initialOrder,['right']);assert.deepEqual(single.importSizes,{right:{width:40,height:50}});assert.equal(single.thumbnail,undefined);
 assert.deepEqual(single.images.map(i=>i.id),['right']);
 assert.deepEqual(single.canvas,{width:80,height:100});
 assert.deepEqual(single.positions,{right:{x:0,y:0,width:80,height:100}});
 assert.equal(single.name,'pattern');assert.equal(split.images.length,2);
 const images=new ImageService(),service=new StitchService({validate:()=>{},readAsset:async()=>source},images);
 const result=await service.render(single),out=await sharp(images.result(result.token).output.buffer).raw().toBuffer({resolveWithObject:true});
 assert.equal(out.info.width,80);assert.equal(out.info.height,100);
 const expected=await sharp(data,{raw:{width:120,height:100,channels:4}}).extract({left:40,top:0,width:80,height:100}).raw().toBuffer();
 assert.ok(out.data.equals(expected));
});

test('auto layouts use the cropped source size and unnamed pictures fall back to the canvas name',()=>{
 const item={id:'a',assetId:'d'.repeat(64),width:400,height:300,bytes:10};
 const project={id:'p',name:'旅行',layout:'horizontal',images:[{id:'z',assetId:'e'.repeat(64),width:10,height:10,bytes:1},item],edits:{a:{edges:{left:100,right:0,top:0,bottom:0}}}};
 const single=singleImageProject(project,'a');
 assert.deepEqual(single.canvas,{width:300,height:300});assert.equal(single.name,'旅行-2');assert.deepEqual(Object.keys(single.edits),['a']);
 assert.throws(()=>singleImageProject(project,'missing'),/图片已移除/);
});
