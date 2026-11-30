// 苹果便签 state: the todo list and whether the note is unrolled. Shared
// through localStorage, so the desktop widget and the in-app preview agree.
export const NOTE_KEY='qingtu.note.v1';
// No practical cap: the strip scrolls. The bound only guards storage.
export const MAX_TODOS=500;
export const MAX_TEXT=14;

export function cleanText(value){
 return String(value??'').replace(/\s+/g,' ').trim().slice(0,MAX_TEXT);
}

export function normalizeNote(value){
 const items=Array.isArray(value?.items)?value.items:[];
 const seen=new Set();
 return {
  open:value?.open===true,
  items:items.map(item=>({id:String(item?.id||''),text:cleanText(item?.text),done:item?.done===true}))
   .filter(item=>item.id&&item.text&&!seen.has(item.id)&&seen.add(item.id)).slice(0,MAX_TODOS)
 };
}

export function loadNote(){
 try{return normalizeNote(JSON.parse(localStorage.getItem(NOTE_KEY)||'null'));}
 catch{return normalizeNote(null);}
}

export function saveNote(note){
 try{localStorage.setItem(NOTE_KEY,JSON.stringify(normalizeNote(note)));}catch{}
}

let counter=0;
export function todoId(){return Date.now().toString(36)+'-'+(counter++).toString(36);}

export function noteDate(date=new Date()){return `${date.getMonth()+1}月${date.getDate()}日`;}
