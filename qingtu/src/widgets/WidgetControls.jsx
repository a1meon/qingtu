import {useEffect,useId,useRef,useState} from 'react';
import {Power,Toolbox,WarningCircle} from '@phosphor-icons/react';
import catalog from '../../desktop/widget-catalog.json';
import {AppleNote} from './AppleNote.jsx';
import {useNoteState} from './useNoteState.js';
import '../toys/toys.css';

const native=window.qingtu;

// Rail button for desktop widgets (above the desk toys). The panel lists the
// widgets; the power button floats the chosen one on the desktop.
export function WidgetControls(){
 const [state,setState]=useState({enabled:false,kind:catalog[0].id}),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [note]=useNoteState();
 const region=useRef(null),trigger=useRef(null),panelId=useId();
 useEffect(()=>{
  if(!native?.noteState)return;
  let active=true,received=false;
  const stop=native.onNoteState(next=>{received=true;setState(next);});
  native.noteState().then(current=>{if(active&&!received)setState(current);},()=>{if(active)setError('无法读取桌面工具状态');});
  return ()=>{active=false;stop();};
 },[]);
 useEffect(()=>{
  if(!open)return;
  const outside=event=>{if(!region.current?.contains(event.target))setOpen(false);};
  const escape=event=>{if(event.key==='Escape'){event.preventDefault();setOpen(false);trigger.current?.focus();}};
  document.addEventListener('pointerdown',outside);
  document.addEventListener('keydown',escape);
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[open]);
 async function toggle(){
  if(!native?.setNote||busy)return;
  setError('');setBusy(true);
  try{setState(await native.setNote({...state,enabled:!state.enabled}));}
  catch{setError('无法打开桌面工具，请重试');}
  finally{setBusy(false);}
 }
 const pending=note.items.filter(item=>!item.done).length;
 return <div className="toy-nav-item widget-nav-item" ref={region}>
  <button ref={trigger} type="button" className={`tool-button toy-launcher ${open?'selected':''}`}
   aria-label="桌面工具" aria-expanded={open} aria-controls={open?panelId:undefined} title="桌面工具"
   onClick={()=>setOpen(value=>!value)}>
   <Toolbox size={27} weight="duotone" aria-hidden="true"/>
   {state.enabled&&<span className="toy-active-dot" aria-hidden="true"/>}
  </button>
  {open&&<section className="toy-panel widget-panel" id={panelId} aria-label="桌面工具">
   {catalog.map(({id,name})=><div key={id} className="widget-card" data-tool={id}>
    <div className="widget-preview"><AppleNote note={note} preview/></div>
    <div className="widget-meta">
     <span className="widget-name">{name}</span>
     <span className="widget-hint">{note.items.length?`${pending} 条待办`:'桌面待办'}</span>
    </div>
    <button type="button" className="toy-power-button widget-power" aria-label={`桌面悬浮${name}`} aria-pressed={state.enabled}
     title={native?.setNote?(state.enabled?'收起桌面便签':'在桌面上悬浮便签'):'桌面版可启用悬浮'} disabled={!native?.setNote||busy}
     onClick={toggle}><Power size={15} weight="bold" aria-hidden="true"/></button>
   </div>)}
   {error&&<span className="toy-error" role="alert" title={error}>
    <WarningCircle size={18} aria-hidden="true"/><span className="sr-only">{error}</span>
   </span>}
  </section>}
 </div>;
}
