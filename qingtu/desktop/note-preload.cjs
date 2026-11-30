const {contextBridge,ipcRenderer}=require('electron');

contextBridge.exposeInMainWorld('qingtuNote',{
 kind:()=>ipcRenderer.invoke('qingtu:note-kind'),
 exit:()=>ipcRenderer.invoke('qingtu:note-exit'),
 drag:(phase,x,y)=>ipcRenderer.send('qingtu:note-drag',phase,x,y),
 interactive:value=>ipcRenderer.send('qingtu:note-interactive',value===true),
 onDragCancel:callback=>{
  const handler=()=>callback();
  ipcRenderer.on('qingtu:note-drag-cancel',handler);
  return ()=>ipcRenderer.removeListener('qingtu:note-drag-cancel',handler);
 },
 onKind:callback=>{
  const handler=(_event,kind)=>callback(kind);
  ipcRenderer.on('qingtu:note-kind',handler);
  return ()=>ipcRenderer.removeListener('qingtu:note-kind',handler);
 }
});
