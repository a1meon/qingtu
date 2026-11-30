import {useCallback,useEffect,useRef,useState} from 'react';

// A tiny damped spring. Returns the animated value and kick(velocity) for
// bounces; the frame loop runs only while the spring is moving.
export function useSpring(target,stiffness=170,damping=15){
 const [value,setValue]=useState(target);
 const state=useRef({x:target,v:0,t:target,raf:0,last:0});
 const run=useCallback(()=>{
  const s=state.current;
  if(s.raf)return;
  s.last=performance.now();
  const step=now=>{
   const dt=Math.min(.034,(now-s.last)/1000);s.last=now;
   s.v+=(stiffness*(s.t-s.x)-damping*s.v)*dt;s.x+=s.v*dt;
   if(Math.abs(s.v)<.002&&Math.abs(s.t-s.x)<.001){s.x=s.t;s.v=0;s.raf=0;setValue(s.x);return;}
   setValue(s.x);s.raf=requestAnimationFrame(step);
  };
  s.raf=requestAnimationFrame(step);
 },[stiffness,damping]);
 useEffect(()=>{state.current.t=target;run();},[target,run]);
 useEffect(()=>()=>{cancelAnimationFrame(state.current.raf);state.current.raf=0;},[]);
 const kick=useCallback(velocity=>{state.current.v+=velocity;run();},[run]);
 return [value,kick];
}
