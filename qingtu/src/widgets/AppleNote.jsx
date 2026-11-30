import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {useSpring} from './useSpring.js';
import {MAX_TODOS,cleanText,noteDate,todoId} from './apple-note-store.js';
import './apple-note.css';

// 苹果便签: a hand-drawn apple that unrolls a todo strip. Fixed colours (it
// floats over arbitrary desktops); geometry is in CSS pixels of a 320×410 box.
export const NOTE_WIDTH=320,NOTE_HEIGHT=410;
const CX=NOTE_WIDTH/2,TOP=70,ROW=24,PAD=9,CLOSED_MID=0,MIN_BAND=34,VISIBLE_ROWS=5;
// Apple proportions (after the reference drawing): shoulders on either side
// of a stem notch, widest about 42% down, then tapering to two soft lobes.
// The apple grows wider as it grows taller so it stays round; the strip sits
// across the widest part.
function geom(band){
 const H=192+band*.9,W=116+band*.24,top=TOP+H*.3+(1-Math.min(1,band/60))*(H*.42-band/2-H*.3);
 return {H,W,top,bottom:top+band,yb:TOP+H,dip:TOP+H*.07,hole:{x:CX-W*.55,y:TOP+H*.17}};
}

const mirror=([x,y])=>[2*CX-x,y];
const pt=([x,y])=>`${x.toFixed(1)} ${y.toFixed(1)}`;
function applePath({H,W,yb,dip}){
 const wide=TOP+H*.42,start=[CX,dip];
 const segs=[
  [[CX+W*.1,TOP+H*.005],[CX+W*.28,TOP],[CX+W*.5,TOP]],
  [[CX+W*.84,TOP],[CX+W,TOP+H*.17],[CX+W,wide]],
  [[CX+W,TOP+H*.72],[CX+W*.76,yb],[CX+W*.44,yb]],
  [[CX+W*.24,yb],[CX+W*.11,yb-H*.035],[CX,yb-H*.035]]
 ];
 let d=`M${pt(start)}`;
 for(const [a,b,c] of segs)d+=`C${pt(a)} ${pt(b)} ${pt(c)}`;
 for(let i=segs.length-1;i>=0;i--){
  const from=i?segs[i-1][2]:start,[a,b]=segs[i];
  d+=`C${pt(mirror(b))} ${pt(mirror(a))} ${pt(mirror(from))}`;
 }
 return d+'Z';
}

// x of the apple's right edge at height y (samples the side curves), so the
// scroll thumb can hug the outline.
function sideX(g,y){
 const {H,W,yb}=g,wide=TOP+H*.42;
 const curves=[[[CX+W*.5,TOP],[CX+W*.84,TOP],[CX+W,TOP+H*.17],[CX+W,wide]],[[CX+W,wide],[CX+W,TOP+H*.72],[CX+W*.76,yb],[CX+W*.44,yb]]];
 let last=null;
 for(const [p0,p1,p2,p3] of curves)for(let i=0;i<=24;i++){
  const t=i/24,u=1-t,b=[u*u*u,3*u*u*t,3*u*t*t,t*t*t];
  const x=b[0]*p0[0]+b[1]*p1[0]+b[2]*p2[0]+b[3]*p3[0],py=b[0]*p0[1]+b[1]*p1[1]+b[2]*p2[1]+b[3]*p3[1];
  if(last&&py>=y&&last[1]<=y){const k=(y-last[1])/((py-last[1])||1);return last[0]+(x-last[0])*k;}
  last=[x,py];
 }
 return CX+W;
}

function Checkbox({state}){
 return <svg className="note-check" viewBox="0 0 12 12" aria-hidden="true">
  <rect x="1" y="1" width="10" height="10" fill="#fbf0c8" stroke="#3a2b1f" strokeWidth="1.6"/>
  {state==='done'&&<path className="note-tick" d="M3 6.2 5.2 8.4 9.4 3.4" fill="none" stroke="#3a2b1f" strokeWidth="1.7" strokeLinecap="square"/>}
  {state==='delete'&&<path className="note-cross" d="M3.4 3.4 8.6 8.6M8.6 3.4 3.4 8.6" fill="none" stroke="#3a2b1f" strokeWidth="1.6"/>}
 </svg>;
}

export function AppleNote({note,onNote,drag,preview=false,menuItems=[],onPlay}){
 const uid=useId().replace(/[^a-zA-Z0-9]/g,'');
 const [deleting,setDeleting]=useState(false),[editing,setEditing]=useState(null),[eating,setEating]=useState(null);
 const [sparks,setSparks]=useState([]),[peek,setPeek]=useState(false),[menu,setMenu]=useState(null),[eye,setEye]=useState({x:0,y:0});
 const [today,setToday]=useState(()=>noteDate());
 const [scroll,setScroll]=useState({top:0,height:0,client:0}),thumbDrag=useRef(null);
 const [lift,setLiftState]=useState(null),liftRef=useRef(null),itemsRef=useRef(note.items);
 itemsRef.current=note.items;
 const setLift=value=>{liftRef.current=value;setLiftState(value);};
 const root=useRef(null),gesture=useRef(null),menuRef=useRef(null),inputRef=useRef(null),listRef=useRef(null);
 const items=note.items,open=note.open&&!preview;
 const canAdd=items.length<MAX_TODOS&&!deleting;
 const rows=items.length+(canAdd||editing?.id==='new'?1:0);
 // Beyond six and a half rows the strip stops growing and scrolls.
 const bandHeight=Math.max(MIN_BAND,PAD*2+Math.min(VISIBLE_ROWS,Math.max(1,rows))*ROW);
 const [mid]=useSpring(open?bandHeight:CLOSED_MID,150,15);
 const midRef=useRef(mid);midRef.current=mid;
 const [roll]=useSpring(open?1:0,open?120:260,open?13:24);
 const [squash,kickSquash]=useSpring(0,320,11);
 const [stem,kickStem]=useSpring(0,220,6);
 const [hop,kickHop]=useSpring(0,260,13);
 const [worm]=useSpring(deleting&&open?1:0,200,13);
 const pending=items.filter(item=>!item.done).length;
 const allDone=items.length>0&&!pending;
 const [bang,kickBang]=useSpring(!open&&pending?1:0,240,12);
 const g=geom(mid),{W,yb}=g,SIDE=g.top,E=g.bottom,HOLE=g.hole,FX=CX+W*.38;
 const path=applePath(g);
 const bandShown=Math.max(0,mid*roll);
 // A fresh clip id per shape: Chrome does not repaint a clip whose path changes.
 const clipId=`apple${uid}-${Math.round(mid*4)}-${Math.round(squash*20)}`;

 function measure(){
  const list=listRef.current;
  if(!list)return;
  const next={top:list.scrollTop,height:list.scrollHeight,client:list.clientHeight};
  setScroll(current=>current.top===next.top&&current.height===next.height&&current.client===next.client?current:next);
 }
 useLayoutEffect(measure);
 // Midnight rollover, an occasional peek of the face, and the "!" nudge.
 useEffect(()=>{const timer=setInterval(()=>setToday(noteDate()),60000);return ()=>clearInterval(timer);},[]);
 useEffect(()=>{
  if(!open||preview)return;
  let timer;
  const schedule=()=>{timer=setTimeout(()=>{setPeek(true);timer=setTimeout(()=>{setPeek(false);schedule();},420);},2600+Math.random()*3400);};
  schedule();
  return ()=>clearTimeout(timer);
 },[open,preview]);
 useEffect(()=>{
  if(open||!pending||preview)return;
  const timer=setInterval(()=>{kickBang(-6);kickStem(3);},4200);
  return ()=>clearInterval(timer);
 },[open,pending,preview,kickBang,kickStem]);
 useEffect(()=>{if(!open){setDeleting(false);setEditing(null);}},[open]);
 useEffect(()=>{if(!items.length)setDeleting(false);},[items.length]);
 useEffect(()=>{
  if(!editing)return;
  inputRef.current?.focus({preventScroll:true});
  if(editing.id==='new'){const list=listRef.current;if(list)list.scrollTop=list.scrollHeight;}
 },[editing?.id]);
 // Googly eyes follow the pointer (forwarded mouse-moves arrive even while
 // the desktop window lets clicks pass through).
 useEffect(()=>{
  if(!deleting)return;
  let frame=0;
  const move=event=>{
   if(frame)return;
   frame=requestAnimationFrame(()=>{
    frame=0;
    const box=root.current?.getBoundingClientRect();if(!box)return;
    const scale=box.width/NOTE_WIDTH;
    const hole=geom(midRef.current).hole;
    const dx=(event.clientX-box.left)/scale-hole.x,dy=(event.clientY-box.top)/scale-(hole.y-34),len=Math.hypot(dx,dy)||1;
    setEye({x:dx/len*1.8,y:dy/len*1.8});
   });
  };
  window.addEventListener('mousemove',move);
  return ()=>{window.removeEventListener('mousemove',move);cancelAnimationFrame(frame);};
 },[deleting]);
 useEffect(()=>{
  if(!menu)return;
  menuRef.current?.querySelector('button')?.focus({preventScroll:true});
  const close=()=>setMenu(null);
  const outside=event=>{if(!menuRef.current?.contains(event.target))close();};
  const escape=event=>{if(event.key==='Escape')close();};
  window.addEventListener('blur',close);
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('keydown',escape);
  return ()=>{window.removeEventListener('blur',close);document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);};
 },[menu]);

 function bounce(power=1){kickSquash(5*power);kickStem(9*power);kickHop(-170*power);}
 function update(next){onNote?.({...note,...next});}
 function toggleOpen(){
  setMenu(null);
  update({open:!note.open});
  bounce(note.open?.7:1);
 }
 function toggleDelete(){
  if(!items.length)return;
  setEditing(null);
  setDeleting(value=>!value);
  kickStem(-8);kickSquash(2.5);
 }
 function burst(index){
  const y=PAD+index*ROW+ROW/2-(listRef.current?.scrollTop||0),id=Date.now()+Math.random();
  setSparks(list=>[...list,{id,y}]);
  setTimeout(()=>setSparks(list=>list.filter(item=>item.id!==id)),700);
 }
 function check(item,index){
  const done=!item.done,next=items.map(entry=>entry.id===item.id?{...entry,done}:entry);
  update({items:next});
  if(done){
   burst(index);
   const finished=next.every(entry=>entry.done);
   bounce(finished?1.3:.45);
  }else kickSquash(-2);
 }
 function eat(item){
  if(eating)return;
  setEating(item.id);
  kickSquash(3);kickStem(6);
  setTimeout(()=>{
   setEating(null);
   onNote?.(current=>({...current,items:current.items.filter(entry=>entry.id!==item.id)}));
  },520);
 }
 function commitEdit(){
  const current=editing;
  if(!current)return;
  setEditing(null);
  const text=cleanText(current.text);
  if(current.id==='new'){
   if(!text)return;
   update({items:[...items,{id:todoId(),text,done:false}].slice(0,MAX_TODOS)});
   kickHop(-110);kickStem(5);
   if(items.length+1<MAX_TODOS)setTimeout(()=>setEditing({id:'new',text:''}),0);
   requestAnimationFrame(()=>{const list=listRef.current;if(list)list.scrollTop=list.scrollHeight;});
  }else if(text)update({items:items.map(entry=>entry.id===current.id?{...entry,text}:entry)});
 }

 // Reorder: drag a row's grip (or press ↑/↓ on it); rows swap as the lifted
 // one passes a neighbour's midpoint.
 function moveItem(id,delta){
  const reorder=list=>{
   const from=list.findIndex(item=>item.id===id),to=from+delta;
   if(from<0||to<0||to>=list.length)return list;
   const next=[...list],[item]=next.splice(from,1);next.splice(to,0,item);
   return next;
  };
  // Track the order right away so quick successive swaps see it.
  itemsRef.current=reorder(itemsRef.current);
  onNote?.(current=>({...current,items:reorder(current.items)}));
 }
 function scale(){const box=root.current?.getBoundingClientRect();return box?box.width/NOTE_WIDTH:1;}
 function gripDown(event,item){
  if(event.button!==0)return;
  event.stopPropagation();event.preventDefault();
  try{event.currentTarget.setPointerCapture(event.pointerId);}catch{}
  setLift({id:item.id,pointer:event.pointerId,y:event.clientY,dy:0,scroll:listRef.current?.scrollTop||0});
  kickStem(4);
 }
 function gripMove(event){
  const lift=liftRef.current,items=itemsRef.current;
  if(!lift||lift.pointer!==event.pointerId)return;
  event.stopPropagation();
  const list=listRef.current,box=list?.getBoundingClientRect();
  // Near the strip's edges the list scrolls under the lifted row.
  if(list&&box){
   if(event.clientY<box.top+14)list.scrollTop-=6;
   else if(event.clientY>box.bottom-14)list.scrollTop+=6;
  }
  const scrolled=(list?.scrollTop||0)-lift.scroll;
  let dy=(event.clientY-lift.y)/scale()+scrolled,y=lift.y;
  const index=items.findIndex(item=>item.id===lift.id);
  if(dy>ROW/2&&index<items.length-1){moveItem(lift.id,1);y+=ROW*scale();dy-=ROW;}
  else if(dy<-ROW/2&&index>0){moveItem(lift.id,-1);y-=ROW*scale();dy+=ROW;}
  setLift({...lift,y,dy});
 }
 function gripUp(event){
  const lift=liftRef.current;
  if(!lift||lift.pointer!==event.pointerId)return;
  event.stopPropagation();
  setLift(null);kickHop(-60);
 }

 // Press on the apple: a clear movement drags the desktop window, a click
 // unrolls / rolls up the note.
 function down(event){
  // The strip's text and controls take their own clicks (edit, tick,
  // reorder); only the drawn apple starts a drag or a roll.
  if(event.button!==0||event.target.closest('button,input,.note-menu,.note-band'))return;
  // Presses on the strip's scrollbar scroll; they never drag.
  if(event.target.classList?.contains('note-list')&&event.offsetX>=event.target.clientWidth)return;
  const part=event.target.closest('[data-part]')?.dataset.part;
  if(!part)return;
  event.preventDefault();
  root.current.setPointerCapture(event.pointerId);
  gesture.current={id:event.pointerId,x:event.screenX,y:event.screenY,part,moved:false};
  kickSquash(1.6);
 }
 function move(event){
  const current=gesture.current;
  if(current?.id!==event.pointerId)return;
  if(!(event.buttons&1)){end();return;}
  if(!current.moved){
   if(Math.hypot(event.screenX-current.x,event.screenY-current.y)<7)return;
   current.moved=true;
   if(drag){drag.drag('start');root.current.dataset.dragging='';}
  }
  drag?.drag('move');
 }
 function end(){
  const current=gesture.current;
  gesture.current=null;
  if(current?.moved&&drag){drag.drag('end');delete root.current.dataset.dragging;kickSquash(-3);}
  return current;
 }
 function up(event){
  if(gesture.current?.id!==event.pointerId)return;
  const current=end();
  if(!current||current.moved)return;
  if(preview){bounce(.8);onPlay?.();return;}
  if(current.part==='spot'){toggleDelete();return;}
  if(current.part==='worm'){setDeleting(false);kickStem(-6);return;}
  if(current.part==='band')return;
  if(deleting){setDeleting(false);return;}
  toggleOpen();
 }
 useEffect(()=>drag?.onDragCancel?.(()=>{gesture.current=null;delete root.current?.dataset.dragging;}),[drag]);

 const s=squash*.045,wobble=stem*1.6;
 const bodyTransform=`translate(0 ${hop*.06}) translate(${CX} ${yb-6}) scale(${1+s} ${1-s}) translate(${-CX} ${-(yb-6)})`;
 const menuList=[
  {label:note.open?'收起便签':'展开便签',run:toggleOpen,show:!preview},
  {label:deleting?'完成删除':'删除待办',run:()=>{if(!note.open)update({open:true});toggleDelete();},show:!preview&&items.length>0},
  {label:'清除已完成',run:()=>{update({items:items.filter(item=>!item.done)});kickSquash(2);},show:!preview&&items.some(item=>item.done)},
  ...menuItems.map(item=>({...item,show:true}))
 ].filter(item=>item.show);

 return <div ref={root} className="apple-note" data-preview={preview||undefined} data-deleting={deleting||undefined}
  onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={end}
  onContextMenu={event=>{
   if(preview||!event.target.closest('[data-hit]'))return;
   event.preventDefault();end();
   const box=root.current.getBoundingClientRect();
   setMenu({left:Math.max(6,Math.min(event.clientX-box.left,NOTE_WIDTH-150)),top:Math.max(6,Math.min(event.clientY-box.top,NOTE_HEIGHT-40*menuList.length-10))});
  }}>
  <svg className="note-svg" viewBox={`0 0 ${NOTE_WIDTH} ${NOTE_HEIGHT}`} width={NOTE_WIDTH} height={NOTE_HEIGHT} aria-hidden="true">
   <defs>
    <filter id={`rough${uid}`} x="-10%" y="-10%" width="120%" height="120%">
     <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="4" result="noise"/>
     <feDisplacementMap in="SourceGraphic" in2="noise" scale="4" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id={`grain${uid}`} x="0" y="0" width="100%" height="100%">
     <feTurbulence type="fractalNoise" baseFrequency="1.7" numOctaves="1" seed="9" result="noise"/>
     <feColorMatrix in="noise" type="matrix" values="0 0 0 0 .1  0 0 0 0 .03  0 0 0 0 .02  0 0 0 -.7 .4" result="speck"/>
     <feComposite in="speck" in2="SourceGraphic" operator="in" result="grain"/>
     <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="grain"/></feMerge>
    </filter>
    <clipPath id={clipId} key={clipId}><path d={path}/></clipPath>
    <clipPath id={`hole${uid}`}><rect x="-40" y="-90" width="80" height="92"/></clipPath>
   </defs>
   <g className="note-sway" style={{transformOrigin:`${CX}px ${yb}px`}}>
    <g transform={bodyTransform}>
     <g data-part="stem" data-hit="" transform={`translate(0 ${g.dip-TOP-14}) rotate(${wobble} ${CX+1} ${TOP+14})`}>
      <path d={`M${CX-3} ${TOP+16} C${CX} ${TOP+2} ${CX+9} ${TOP-14} ${CX+19} ${TOP-27} L${CX+27} ${TOP-21} C${CX+17} ${TOP-8} ${CX+8} ${TOP+4} ${CX+6} ${TOP+17} Z`}
       fill="#5e9a8b" stroke="#1d1611" strokeWidth="2.6" strokeLinejoin="round" filter={`url(#rough${uid})`}/>
     </g>
     <path d={path} fill="#bd3c27" filter={`url(#grain${uid})`} data-part="body" data-hit=""/>
     {bandShown>.5&&<g clipPath={`url(#${clipId})`}>
      <rect x={CX-W-12} y={SIDE} width={W*2+24} height={bandShown} fill="#f6e3aa" filter={`url(#grain${uid})`} data-part="band" data-hit=""/>
      <g filter={`url(#rough${uid})`} stroke="#1d1611" strokeWidth="2.6" fill="none">
       <path d={`M${CX-W-12} ${SIDE}H${CX+W+12}`}/>
       <path d={`M${CX-W-12} ${SIDE+bandShown}H${CX+W+12}`}/>
      </g>
     </g>}
     <path d={path} fill="none" stroke="#1d1611" strokeWidth="3.4" strokeLinejoin="round" filter={`url(#rough${uid})`} pointerEvents="none"/>
     {open&&roll>.4&&<ellipse data-part="spot" data-hit="" className="note-spot" cx={HOLE.x} cy={HOLE.y} rx={deleting?11:13} ry={deleting?7:8}
      transform={`rotate(-32 ${HOLE.x} ${HOLE.y})`} fill={deleting?'#5b170d':'#922a1a'} opacity={Math.min(1,(roll-.4)*2.5)}>
      <title>{items.length?'让小虫来吃掉待办':''}</title>
     </ellipse>}
     {worm>.02&&<g transform={`translate(${HOLE.x} ${HOLE.y})`} clipPath={`url(#hole${uid})`}>
      <g transform={`translate(0 ${(1-worm)*58})`}>
       <g className="note-worm" data-part="worm" data-hit="" data-chomp={eating?'':undefined}>
        <path d="M-2 10 C-4 -6 0 -18 4 -27" fill="none" stroke="#1d1611" strokeWidth="13" strokeLinecap="round"/>
        <path d="M-2 10 C-4 -6 0 -18 4 -27" fill="none" stroke="#8fbf9c" strokeWidth="9" strokeLinecap="round"/>
        <path d="M-6 -4h7M-5 -13h7M-2 -21h6" stroke="#2d4a39" strokeWidth="1.5"/>
        <g className="note-worm-head">
         <circle cx="-1" cy="-33" r="5.4" fill="#fff" stroke="#1d1611" strokeWidth="1.7"/>
         <circle cx="9" cy="-32" r="5.4" fill="#fff" stroke="#1d1611" strokeWidth="1.7"/>
         <circle cx={-1+eye.x} cy={-33+eye.y} r="2.3" fill="#1d1611"/>
         <circle cx={9+eye.x} cy={-32+eye.y} r="2.3" fill="#1d1611"/>
         <path className="note-worm-mouth" d="M1 -24 q3 3 6 0" fill="none" stroke="#1d1611" strokeWidth="1.5" strokeLinecap="round"/>
        </g>
       </g>
      </g>
     </g>}
     {open&&roll>.6&&<g className="note-face" stroke="#4a130b" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity={Math.min(1,(roll-.6)*2.5)}>
      {allDone?<><path d={`M${FX} ${E+30}l3 -3 3 3`}/><path d={`M${FX+14} ${E+30}l3 -3 3 3`}/></>
       :peek?<><circle cx={FX+3} cy={E+28} r="1.3" fill="#4a130b" stroke="none"/><circle cx={FX+17} cy={E+28} r="1.3" fill="#4a130b" stroke="none"/></>
       :<><path d={`M${FX} ${E+28}h5`}/><path d={`M${FX+14} ${E+28}h5`}/></>}
      <path d={allDone?`M${FX+6} ${E+36}q3.5 3 7 0`:`M${FX+7} ${E+37}h5`}/>
     </g>}
     {bang>.02&&<text className="note-bang" x={CX} y={TOP+g.H*.45+12} textAnchor="middle"
      transform={`translate(${CX} ${TOP+g.H*.45}) scale(${Math.max(0,bang)}) translate(${-CX} ${-(TOP+g.H*.45)})`}>!</text>}
    </g>
   </g>
  </svg>
  {open&&<>
   <time className="note-date" style={{right:NOTE_WIDTH-(CX+W*.74),top:SIDE-22+hop*.06,opacity:Math.min(1,roll*1.6)}} dateTime={new Date().toISOString().slice(0,10)}>{today}</time>
   <div className="note-band" data-hit="" data-part="band" style={{left:CX-W,width:W*2,top:SIDE+hop*.06,height:bandShown}}>
    <ol ref={listRef} className="note-list" onScroll={measure} style={{height:bandShown,opacity:Math.min(1,Math.max(0,(roll-.35)*2))}} aria-label="待办">
     {items.map((item,index)=><li key={item.id} className="note-row" data-done={item.done||undefined} data-eating={eating===item.id||undefined}
      data-lifted={lift?.id===item.id||undefined} style={{'--i':Math.min(index,8),...(lift?.id===item.id&&{transform:`translateY(${lift.dy}px) rotate(-1.5deg)`})}}>
      <button type="button" className="note-box" disabled={!!eating}
       aria-label={deleting?`删除：${item.text}`:item.done?`标为未完成：${item.text}`:`完成：${item.text}`}
       onClick={()=>deleting?eat(item):check(item,index)}>
       <Checkbox state={deleting?'delete':item.done?'done':'todo'}/>
      </button>
      {editing?.id===item.id?<input ref={inputRef} className="note-input" value={editing.text} maxLength={20} aria-label="编辑待办"
        onChange={event=>setEditing({...editing,text:event.target.value})} onBlur={commitEdit}
        onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing)commitEdit();if(event.key==='Escape')setEditing(null);}}/>
       :<span className="note-text" title={deleting?item.text:`${item.text}（点击编辑）`} onClick={()=>{if(!deleting&&!lift)setEditing({id:item.id,text:item.text});}}>{item.text}</span>}
      {!deleting&&items.length>1&&editing?.id!==item.id&&<button type="button" className="note-grip" aria-label={`调整顺序：${item.text}，按上下方向键移动`} title="拖动调整顺序"
       onPointerDown={event=>gripDown(event,item)} onPointerMove={gripMove} onPointerUp={gripUp} onPointerCancel={gripUp}
       onKeyDown={event=>{if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();moveItem(item.id,event.key==='ArrowUp'?-1:1);}}}>
       <svg viewBox="0 0 8 12" aria-hidden="true"><path d="M1 1h2v2H1zM5 1h2v2H5zM1 5h2v2H1zM5 5h2v2H5zM1 9h2v2H1zM5 9h2v2H5z"/></svg>
      </button>}
     </li>)}
     {editing?.id==='new'?<li className="note-row note-new">
      <span className="note-plus" aria-hidden="true">+</span>
      <input ref={inputRef} className="note-input" value={editing.text} maxLength={20} placeholder="写点什么…" aria-label="新待办"
       onChange={event=>setEditing({...editing,text:event.target.value})} onBlur={commitEdit}
       onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing)commitEdit();if(event.key==='Escape')setEditing(null);}}/>
     </li>:canAdd&&<li className="note-row note-new">
      <button type="button" className="note-add" onClick={()=>setEditing({id:'new',text:''})}>
       <span className="note-plus" aria-hidden="true">+</span>{items.length?'再加一条':'添加待办'}
      </button>
     </li>}
    </ol>
    {scroll.height>scroll.client+1&&bandShown>40&&(()=>{
     // A sketched thumb hugging the apple's right edge, like a second pencil line.
     const track=bandShown-16,len=Math.max(22,track*scroll.client/scroll.height);
     const at=8+(track-len)*Math.min(1,scroll.top/Math.max(1,scroll.height-scroll.client));
     const line=(from,to)=>{let d='';for(let y=from;y<=to+.1;y+=3){const x=sideX(g,SIDE+Math.min(y,to))-(CX-W)-11;d+=(d?'L':'M')+x.toFixed(1)+' '+Math.min(y,to).toFixed(1);}return d;};
     const grab=event=>{
      if(event.button!==0)return;
      event.stopPropagation();event.preventDefault();
      try{event.currentTarget.setPointerCapture(event.pointerId);}catch{}
      thumbDrag.current={id:event.pointerId,y:event.clientY,top:listRef.current?.scrollTop||0,ratio:(scroll.height-scroll.client)/Math.max(1,track-len)};
     };
     const slide=event=>{
      const drag=thumbDrag.current;
      if(drag?.id!==event.pointerId||!listRef.current)return;
      listRef.current.scrollTop=drag.top+(event.clientY-drag.y)/scale()*drag.ratio;
     };
     const release=event=>{if(thumbDrag.current?.id===event.pointerId)thumbDrag.current=null;};
     return <svg className="note-scroll" width={W*2} height={bandShown} aria-hidden="true">
      <filter id={`scrollRough${uid}`} filterUnits="userSpaceOnUse" x="-20" y="-20" width={W*2+40} height={bandShown+40}>
       <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="4" result="noise"/>
       <feDisplacementMap in="SourceGraphic" in2="noise" scale="3" xChannelSelector="R" yChannelSelector="G"/>
      </filter>
      <path d={line(8,8+track)} className="note-scroll-track"/>
      <g className="note-scroll-thumb" onPointerDown={grab} onPointerMove={slide} onPointerUp={release} onPointerCancel={release}>
       <path d={line(at,at+len)} className="note-scroll-hit"/>
       <path d={line(at,at+len)} className="note-scroll-ink" filter={`url(#scrollRough${uid})`}/>
      </g>
     </svg>;
    })()}
    {sparks.map(spark=><span key={spark.id} className="note-sparks" style={{top:spark.y}} aria-hidden="true">
     {[0,1,2,3,4,5].map(n=><i key={n} style={{'--a':`${n*60+15}deg`}}/>)}
    </span>)}
   </div>
  </>}
  {!preview&&<button type="button" className="note-sr" onClick={toggleOpen}>{note.open?'收起便签':'展开便签'}</button>}
  {menu&&<div ref={menuRef} className="note-menu" role="menu" aria-label="便签菜单" data-hit="" style={menu}>
   {menuList.map(item=><button key={item.label} type="button" role="menuitem" onClick={()=>{setMenu(null);item.run();}}>{item.label}</button>)}
  </div>}
 </div>;
}
