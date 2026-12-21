const {app}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {createSmoke}=require('./portrait-smoke-helpers.cjs');
(async()=>{
 const s=await createSmoke('qingtu-drop-canvas-','drop-canvas',{createCanvas:false});
 const sharp=(await import('sharp')).default;
 const originals=await Promise.all([['red',64,64],['blue',64,64],['green',32,64]].map(async([background,width,height],i)=>({name:`drop-${i+1}.png`,bytes:await sharp({create:{width,height,channels:3,background}}).png().toBuffer()})));
 const drop=async(items,{internal=false,repeat=false}={})=>s.js(`(()=>{const transfer=new DataTransfer();for(const item of ${JSON.stringify(items.map(item=>({name:item.name,bytes:item.bytes.toString('base64')})))})transfer.items.add(new File([Uint8Array.from(atob(item.bytes),c=>c.charCodeAt(0))],item.name,{type:'image/png'}));if(${internal})transfer.setData('application/x-qingtu-preview','1');const target=document.querySelector('.app');target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));if(${repeat})target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));})()`);
 await drop([]);await drop(originals.slice(0,1),{internal:true});assert.equal((await s.store.list()).length,0,'empty and internal preview drops never create a canvas');
 await drop(originals.slice(0,2),{repeat:true});
 await s.wait("document.querySelectorAll('.stitch-layer').length===2");await s.ready();
 let p=await s.load();const owner=p.id;assert.equal(p.name,'drop-1','first imported filename names the image');assert.equal((await s.store.list()).length,1,'a repeated drop during import does not create another canvas');assert.deepEqual(p.images.map(i=>i.name),originals.slice(0,2).map(i=>i.name));
 await s.click('[aria-label=解锁画布宽高比例]');
 await s.edit('#stitch-width',240);await s.edit('#stitch-height',120);await s.ready();await drop(originals.slice(2));await s.wait("document.querySelectorAll('.stitch-layer').length===3");await s.ready();p=await s.load();assert.equal(p.id,owner);assert.equal((await s.store.list()).length,1);assert.deepEqual(p.canvas,{width:240,height:120},'appending a drop preserves the manually entered canvas size');
 for(let i=0;i<originals.length;i++)assert.ok((await s.store.readAsset(p.images[i].assetId)).equals(originals[i].bytes));
 await s.click('[aria-label="设置优化裁剪"]');await s.wait("!!document.querySelector('.optimization-image-buttons')");assert.deepEqual(await s.js("[...document.querySelectorAll('.optimization-image-buttons button')].map(b=>b.textContent)"),['1','2','3']);assert.equal(await s.js("document.querySelector('[aria-label=\"第 2 张特殊裁剪\"]').getAttribute('aria-pressed')"),'true');await s.capture('auto-created-canvas.png');await s.click('[aria-label="设置优化裁剪"]');
 const loaded=new Promise(resolve=>s.win.webContents.once('did-finish-load',resolve));s.win.webContents.reload();await loaded;await s.wait("!!document.querySelector('[aria-label=\"图像编辑\"]')");await s.click('[aria-label="图像编辑"]');await s.ready();assert.equal((await s.load()).id,owner);assert.equal((await s.load()).images.length,3);
 await choosePreset('21:9');
 const wide=await s.load();
 for(const pose of Object.values(wide.positions)){assert.equal(pose.y,0);assert.equal(pose.height,2571);}
 const zoomControls='.module-content:not([hidden]) .canvas-viewport-controls';
 await s.click(zoomControls+' [aria-label="放大视图"]');
 assert.equal(await s.js(`document.querySelector('${zoomControls} output').textContent`),'125%');
 await choosePreset('原图比例');
 assert.equal(await s.js(`document.querySelector('${zoomControls} output').textContent`),'100%');
 const restored=await s.load();
 assert.deepEqual(restored.images.map(image=>image.id),p.images.map(image=>image.id));
 const output=await s.save('automatic-drop-canvas');
 const row=await sharp(output.file).extract({left:0,top:Math.floor(output.height/2),width:output.width,height:1}).ensureAlpha().raw().toBuffer();
 const bands=[];
 for(let x=0;x<output.width;x++){
  const rgba=row.readUInt32BE(4*x);
  if(bands.at(-1)!==rgba)bands.push(rgba);
 }
 assert.deepEqual(bands,[0xff0000ff,0x0000ffff,0x008000ff],'the exported PNG contains all three complete colour bands with no transparent seams');
 await s.click('[aria-label="新建图像"]');
 await s.wait("document.querySelector('.stitch-create-empty .import-button')?.textContent==='添加图片'");
 assert.equal((await s.store.list()).length,1,'the chooser creates no placeholder project');
 const panorama=await sharp({create:{width:5101,height:211,channels:3,background:'#65a788'}}).png().toBuffer();
 await drop([{bytes:panorama,name:'second.v2.PNG'}]);
 await s.wait("document.querySelectorAll('.stitch-layer').length===1");await s.ready();
 const direct=await s.load();assert.deepEqual(direct.canvas,{width:5101,height:211});
 assert.deepEqual(direct.positions[direct.images[0].id],{x:0,y:0,width:5101,height:211});
 assert.equal(await s.js("document.querySelector('#canvas-preset').textContent"),'原图比例');
 assert.equal(await s.js("document.querySelector('[aria-label=解锁画布宽高比例]').getAttribute('aria-pressed')"),'true');
 await s.edit('#stitch-width',2550);await s.ready();
 const custom=(await s.load()).canvas;assert.deepEqual(custom,{width:2550,height:106});
 async function choosePreset(label){
  await s.click('#canvas-preset');
  await s.js(`[...document.querySelectorAll('#canvas-preset-list [role=option]')].find(el=>el.querySelector('span').textContent===${JSON.stringify(label)}).click()`);
  await s.wait(`document.querySelector('#canvas-preset').textContent===${JSON.stringify(label)}`);await s.ready();
 }
 await choosePreset('2.4:1');await choosePreset('自定义');assert.deepEqual((await s.load()).canvas,custom);
 await choosePreset('原图比例');assert.deepEqual((await s.load()).canvas,direct.canvas);
 const exported=await s.save('original-panorama');assert.deepEqual(await fs.readFile(exported.file),panorama);
 assert.equal((await s.load()).name,'second.v2');assert.equal((await s.store.load(owner)).images.length,3);
 assert.equal((await s.store.list()).length,2,'import from the chooser creates a separate project');
 // External drops arrive one file at a time. The first file alone cannot fill
 // a 2-row grid, and the fourth changes a 2+1 grid into two equally tall rows.
 const colours=['#ff0000','#0000ff','#008000','#ffff00'];
 const tiles=await Promise.all(colours.map(async(background,i)=>({
  name:`tile-${i}.png`,bytes:await sharp({create:{width:90,height:50,channels:3,background}}).png().toBuffer()
 })));
 const selectLayout=async mode=>{
  await s.click(`[data-layout=${mode}]`);
  await s.wait(`document.querySelector('[data-layout=${mode}]').getAttribute('aria-pressed')==='true'&&document.querySelector('.save-status').textContent==='已自动保存'`);
 };
 async function checkLayout(mode,count,blank){
  await s.wait(`document.querySelectorAll('.stitch-layer').length===${count}`);await s.ready();
  const project=await s.load(),height=blank.canvas.height;
  assert.equal(project.id,blank.id);assert.equal(project.layout,mode);
  assert.deepEqual(project.images.map(i=>i.name),tiles.slice(0,count).map(t=>t.name));
  // At a fixed height, 90:50 tiles form a 6:5 or 9:5 grid. Horizontal
  // overflow keeps the existing 12:5 width cap.
  const ratio=mode==='horizontal'?2.4:mode==='vertical'?1.8/count:count===3?1.2:1.8;
  const width=Math.round(height*ratio);
  assert.deepEqual(project.canvas,{width,height},mode+' canvas matches the dropped tiles');
  const ui=await s.js(`({
   selected:document.querySelector('[data-layout][aria-pressed=true]').dataset.layout,
   width:Number(document.querySelector('#stitch-width').value),height:Number(document.querySelector('#stitch-height').value),
   rows:[...document.querySelectorAll('.stitch-layer')].map(el=>el.style.top)
  })`);
  const rows=mode==='horizontal'?[count]:mode==='vertical'?Array(count).fill(1):[2,count-2];
  assert.deepEqual([ui.selected,ui.width,ui.height],[mode,width,height]);
  assert.deepEqual([...new Set(ui.rows)].map(y=>ui.rows.filter(top=>top===y).length),rows,mode+' visible rows');
  const result=await s.stitching.render(project),saved=await s.service.save(result.token,s.root);
  const {data,info}=await sharp(saved.path).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width,info.height],[width,height]);
  for(let i=3;i<data.length;i+=4)if(data[i]!==255)assert.fail(`${mode} has transparent pixels at ${(i>>2)%width},${Math.floor((i>>2)/width)}`);
  for(const [index,image] of project.images.entries()){
   const box=project.positions[image.id];
   if(mode==='horizontal'&&box.x>=width)continue;
   const x=Math.floor((box.x+Math.min(width,box.x+box.width))/2),y=Math.floor(box.y+box.height/2);
   assert.equal(data.toString('hex',(y*width+x)*4,(y*width+x)*4+3),colours[index].slice(1),mode+' exported tile '+index);
  }
 }
 for(const first of ['grid','vertical']){
  const other=first==='grid'?'vertical':'grid';
  await s.createBlankCanvas();await selectLayout(first);
  const blank=await s.load();assert.equal(blank.layout,first);assert.equal(blank.images.length,0);
  await drop(tiles.slice(0,3));await checkLayout(first,3,blank);
  // Visit both modes before appending, then check the inactive layout too.
  await selectLayout(other);await s.ready();await selectLayout(first);await s.ready();
  await drop(tiles.slice(3));await checkLayout(first,4,blank);
  for(const mode of ['horizontal',other,first]){await selectLayout(mode);await checkLayout(mode,4,blank);}
 }
 await s.finish({passed:true,noCanvasDropCreatesOne:true,multipleDroppedOriginals:true,overlappingDropDoesNotDuplicate:true,laterDropAppends:true,internalAndEmptyIgnored:true,numberOnlyButtons:true,defaultSecondForThree:true,autosaveReopen:true,originalsUnchanged:true,preselectedLayouts:true,rememberedLayoutsAfterDrop:true,opaqueExports:true,output});
})().catch(error=>{console.error(error);app.exit(1);});
