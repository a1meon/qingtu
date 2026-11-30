import {useCallback,useEffect,useState} from 'react';
import {NOTE_KEY,loadNote,normalizeNote,saveNote} from './apple-note-store.js';

// The note's todos, saved on every change and kept in step with other
// windows (the in-app preview and the desktop widget share localStorage).
export function useNoteState(){
 const [note,setNote]=useState(loadNote);
 useEffect(()=>{
  const sync=event=>{if(event.key===NOTE_KEY)setNote(loadNote());};
  window.addEventListener('storage',sync);
  return ()=>window.removeEventListener('storage',sync);
 },[]);
 const update=useCallback(next=>setNote(current=>{
  const value=normalizeNote(typeof next==='function'?next(current):next);
  saveNote(value);
  return value;
 }),[]);
 return [note,update];
}
