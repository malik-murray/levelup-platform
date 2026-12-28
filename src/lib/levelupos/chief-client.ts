'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {Brief,ConversationContext} from './chief';
export const CHIEF_CHANGED='levelup-chief-changed';
export const CHIEF_OPEN='levelup-chief-open';
export type ChiefPayload={message:string}|{review:string}|{restore:string};
export function openChief(message?:string){window.dispatchEvent(new CustomEvent(CHIEF_OPEN,{detail:{message}}));}
export class ChiefRequestError extends Error{constructor(message:string,public readonly status:number){super(message);}}
export async function sendChief(payload:ChiefPayload,requestId:string):Promise<{reply:string;brief:Brief|null;context?:ConversationContext}>{
 const res=await fetch('/api/levelupos/chief-of-staff',{method:'POST',credentials:'include',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,requestId})});
 const data=await res.json();if(!res.ok)throw new ChiefRequestError(data.error??'Chief request failed.',res.status);
 window.dispatchEvent(new Event(CHIEF_CHANGED));return data;
}
export function useChief(enabled=true){
 const [brief,setBrief]=useState<Brief|null>(null),[error,setError]=useState(''),[actionError,setActionError]=useState(''),[busy,setBusy]=useState(false);
 const revision=useRef(0),locked=useRef(false),pending=useRef<{key:string;id:string}|null>(null);
 const refresh=useCallback(async()=>{
  if(!enabled||locked.current)return;const seq=++revision.current;
  try{const res=await fetch('/api/levelupos/chief-of-staff',{cache:'no-store',credentials:'include'});const data=await res.json();if(!res.ok)throw new Error(data.error??'Chief briefing unavailable.');if(seq===revision.current){setBrief(data);setError('');}}
  catch(e){if(seq===revision.current){setError(e instanceof Error?e.message:'Chief briefing unavailable.');}}
 },[enabled]);
 useEffect(()=>{if(!enabled)return;void refresh();const tick=()=>{if(!document.hidden)void refresh();},timer=window.setInterval(tick,60000);window.addEventListener('focus',tick);window.addEventListener(CHIEF_CHANGED,tick);
  return()=>{++revision.current;window.clearInterval(timer);window.removeEventListener('focus',tick);window.removeEventListener(CHIEF_CHANGED,tick);};
 },[enabled,refresh]);
 const mutate=useCallback(async(payload:ChiefPayload)=>{
  if(locked.current)return null;locked.current=true;++revision.current;setBusy(true);setActionError('');const key=JSON.stringify(payload);
  if(!pending.current||pending.current.key!==key)pending.current={key,id:crypto.randomUUID()};
  try{const data=await sendChief(payload,pending.current.id);pending.current=null;if(data.brief)setBrief(data.brief);return data.reply;}
  catch(e){setActionError(e instanceof Error?e.message:'Request failed.');return null;}
  finally{locked.current=false;setBusy(false);void refresh();}
 },[refresh]);
 return {brief,error:actionError||error,busy,refresh,mutate};
}
