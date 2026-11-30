import {useEffect} from 'react';
import {AppleNote} from './AppleNote.jsx';
import {useNoteState} from './useNoteState.js';
import '../toys/toys.css';

const native=window.qingtuNote;

// The floating 苹果便签 window. Like the desk toy, it takes mouse input only
// over the drawn apple; transparent space passes clicks to the desktop.
export default function DesktopNote(){
 const [note,setNote]=useNoteState();
 useEffect(()=>{
  if(!native.interactive)return;
  let current=null;
  const set=value=>{if(value!==current){current=value;native.interactive(value);}};
  const dragging=()=>document.querySelector('.apple-note[data-dragging]');
  const move=event=>set(!!dragging()||!!document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-hit],input:focus'));
  const leave=()=>{if(!dragging())set(false);};
  window.addEventListener('mousemove',move);
  document.addEventListener('mouseleave',leave);
  set(false);
  return ()=>{window.removeEventListener('mousemove',move);document.removeEventListener('mouseleave',leave);};
 },[]);
 return <main className="desktop-toy desktop-note" aria-label="苹果便签">
  <AppleNote note={note} onNote={setNote} drag={native}
   menuItems={[{label:'退出便签',run:()=>native.exit().catch(()=>{})}]}/>
 </main>;
}
