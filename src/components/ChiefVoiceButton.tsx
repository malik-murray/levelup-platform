'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useCallback,useEffect,useRef,useState} from 'react';
import {CHIEF_OPEN,sendChief} from '@/lib/levelupos/chief-client';
import {help} from '@/lib/levelupos/chief';

type Rec={lang:string;continuous:boolean;interimResults:boolean;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onerror:((e:{error:string})=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void;abort:()=>void};
type VoiceWindow=Window&{SpeechRecognition?:new()=>Rec;webkitSpeechRecognition?:new()=>Rec};
type Turn={role:'You'|'Chief';text:string};
const controls='min-h-11 rounded-xl border border-amber-500/40 px-3 py-2 text-sm font-semibold hover:bg-amber-500/10 disabled:opacity-40';
function Mic({className='h-5 w-5'}:{className?:string}){return <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6"/></svg>;}
function Conversation(){
 const dialog=useRef<HTMLDialogElement|null>(null),input=useRef<HTMLTextAreaElement|null>(null),rec=useRef<Rec|null>(null),mounted=useRef(true);
 const [message,setMessage]=useState(''),[turns,setTurns]=useState<Turn[]>([]),[error,setError]=useState(''),[listening,setListening]=useState(false),[busy,setBusy]=useState(false);
 const [readAloud,setReadAloud]=useState(true),[autoSend,setAutoSend]=useState(false);
 const readRef=useRef(true),autoRef=useRef(false),lock=useRef(false),stopRef=useRef(false),pending=useRef<{text:string;id:string}|null>(null),epoch=useRef(0);
 const stopAudio=useCallback(()=>{stopRef.current=true;rec.current?.abort();rec.current=null;if(typeof window!=='undefined')window.speechSynthesis?.cancel();setListening(false);},[]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stopRef.current=true;rec.current?.abort();if(typeof window!=='undefined')window.speechSynthesis?.cancel();};},[]);
 async function send(text:string,spoken=false){
  const clean=text.trim();if(!clean||clean.length>1500||lock.current)return;
  lock.current=true;const turnEpoch=epoch.current;setBusy(true);setError('');
  if(!pending.current||pending.current.text!==clean)pending.current={text:clean,id:crypto.randomUUID()};
  try{
   const result=await sendChief({message:clean},pending.current.id);
   if(!mounted.current)return;
   pending.current=null;setMessage('');
   setTurns(t=>[...t,{role:'You' as const,text:clean},{role:'Chief' as const,text:result.reply}].slice(-30));
   if(turnEpoch===epoch.current&&dialog.current?.open&&readRef.current&&spoken&&'speechSynthesis' in window){try{window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(result.reply);u.lang='en-US';window.speechSynthesis.speak(u);}catch{/* text reply still available */}}
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Unable to reach Chief.');}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 function listen(){
  if(lock.current)return;
  if(rec.current){rec.current.stop();return;}
  const w=window as VoiceWindow,Speech=w.SpeechRecognition||w.webkitSpeechRecognition;
  if(!Speech){setError('Browser voice recognition is unavailable. Type instead, or use your phone keyboard’s microphone.');input.current?.focus();return;}
  try{
   window.speechSynthesis?.cancel();const r=new Speech();rec.current=r;stopRef.current=false;r.lang='en-US';r.continuous=false;r.interimResults=false;
   r.onresult=e=>{if(stopRef.current||!dialog.current?.open)return;const words=Array.from(e.results).map(x=>x[0]?.transcript??'').join(' ').trim();if(words){setMessage(words);if(autoRef.current)void send(words,true);}};
   r.onerror=e=>{if(!stopRef.current)setError(e.error==='not-allowed'?'Microphone permission denied. Enable it in browser settings or type your message.':'Voice recognition unavailable. Try again or type.');};
   r.onend=()=>{if(rec.current===r)rec.current=null;if(mounted.current)setListening(false);};
   r.start();setListening(true);setError('');
  }catch{rec.current=null;setListening(false);setError('Microphone unavailable. Type your message instead.');}
 }
 function show(start=false,prefill?:string){if(prefill)setMessage(prefill);if(!dialog.current?.open)dialog.current?.showModal();if(start)listen();else input.current?.focus();}
 useEffect(()=>{const handler=(event:Event)=>{const detail=(event as CustomEvent<{message?:string}>).detail;show(false,detail?.message);};window.addEventListener(CHIEF_OPEN,handler);return()=>window.removeEventListener(CHIEF_OPEN,handler);});
 function close(){++epoch.current;stopAudio();dialog.current?.close();}
 return <>
  <button type="button" aria-label="Talk to Chief of Staff" title="Talk to Chief of Staff" onClick={()=>show(true)} className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-[60] flex min-h-14 items-center gap-2 rounded-full border border-amber-300/80 bg-[#ffbc35] px-4 font-bold text-slate-950 shadow-[0_8px_30px_rgba(0,0,0,.4)] hover:bg-amber-300 focus-visible:ring-2 focus-visible:ring-white">
   <Mic className="h-6 w-6"/><span>Chief</span>
  </button>
  <dialog ref={dialog} aria-labelledby="chief-voice-title" onCancel={event=>{event.preventDefault();close();}} onClose={()=>{++epoch.current;stopAudio();}} className="fixed inset-0 m-auto max-h-[min(94dvh,760px)] w-[min(96vw,540px)] max-w-none overflow-hidden rounded-3xl border border-amber-500/50 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/80 dark:bg-[#0d1421] dark:text-white">
   <div className="flex max-h-[min(94dvh,760px)] min-h-0 flex-col">
    <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-500/20 p-4">
     <div className="flex items-center gap-3"><span className="rounded-2xl bg-amber-400 p-3 text-slate-950"><Mic/></span><div><h2 id="chief-voice-title" className="text-lg font-bold">Chief of Staff</h2><p className="text-xs text-slate-500 dark:text-slate-300">{listening?'Listening…':busy?'Updating your app…':'Voice or text · No paid AI API'}</p></div></div>
     <button type="button" aria-label="Close Chief of Staff" className={controls} onClick={close}>✕</button>
    </header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
     {!turns.length&&<div className="space-y-2"><p className="text-sm">Ask about your day, add or complete tasks, give an agent instructions, or queue research.</p><div className="flex flex-wrap gap-2">{['Brief me','What are my deadlines?','Agent status'].map(q=><button key={q} type="button" className={controls} disabled={busy||listening} onClick={()=>void send(q)}>{q}</button>)}</div><p className="text-xs text-slate-500 dark:text-slate-400">Try “Remind me to review my resume by tomorrow”.</p></div>}
     <div role="log" aria-live="polite" className="space-y-2">{turns.map((t,i)=><article key={i} className={'break-words rounded-2xl p-3 text-sm whitespace-pre-wrap '+(t.role==='You'?'ml-8 bg-amber-400/20':'mr-8 bg-slate-500/10')}><p className="mb-1 text-xs font-semibold">{t.role}</p>{t.text}</article>)}</div>
     {error&&<p role="alert" className="rounded-xl border border-rose-400/50 bg-rose-500/10 p-3 text-sm">{error}</p>}
    </div>
    <form onSubmit={e=>{e.preventDefault();void send(message,true);}} className="shrink-0 space-y-2 border-t border-slate-500/20 p-4">
     <label htmlFor="chief-voice-input" className="sr-only">Your message to Chief</label>
     <textarea ref={input} id="chief-voice-input" value={message} onChange={e=>setMessage(e.target.value)} maxLength={1500} rows={2} placeholder="Tell Chief what to do…" className="min-h-16 w-full resize-y rounded-xl border border-slate-500/40 bg-transparent p-3 text-base" />
     <div className="flex items-center gap-2"><button type="button" disabled={busy} onClick={listen} aria-label={listening?'Stop listening':'Start listening'} className={controls+' flex flex-1 items-center justify-center gap-2 '+(listening?'bg-rose-500/20':'')}><Mic/>{listening?'Stop':'Talk'}</button><button type="submit" disabled={busy||listening||!message.trim()} className="min-h-11 flex-1 rounded-xl bg-amber-400 px-4 font-bold text-slate-950 disabled:opacity-40">Send</button></div>
     <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs"><label className="flex min-h-8 items-center gap-2"><input type="checkbox" checked={readAloud} onChange={e=>{readRef.current=e.target.checked;setReadAloud(e.target.checked);if(!e.target.checked)window.speechSynthesis?.cancel();}}/> Speak replies</label><label className="flex min-h-8 items-center gap-2"><input type="checkbox" checked={autoSend} onChange={e=>{autoRef.current=e.target.checked;setAutoSend(e.target.checked);}}/> Auto-send voice</label></div>
     <div className="flex flex-wrap justify-between gap-2 text-xs"><button type="button" className="underline" onClick={()=>setTurns(t=>[...t,{role:'Chief',text:help}])}>Command help</button><Link href="/levelupos/chief-of-staff" onClick={close} className="underline">Open daily plan</Link></div>
     <p className="text-[11px] text-slate-500 dark:text-slate-400">Speech support depends on browser and may use its speech service. Review transcripts before sending, or opt in to auto-send. Never enter credentials.</p>
    </form>
   </div>
  </dialog>
 </>;
}
export default function ChiefVoiceButton(){
 const pathname=usePathname();
 const [owner,setOwner]=useState<string|null>(null);
 useEffect(()=>{
  let active=true;const controller=new AbortController();
  const check=async()=>{try{const res=await fetch('/api/access/me',{cache:'no-store',credentials:'include',signal:controller.signal});const a=await res.json();if(active)setOwner(res.ok&&a.tier==='full'&&typeof a.userId==='string'?a.userId:null);}catch{if(active)setOwner(null);}};
  void check();const focus=()=>void check();window.addEventListener('focus',focus);
  return()=>{active=false;controller.abort();window.removeEventListener('focus',focus);};
 },[pathname]);
 if(!owner||pathname?.startsWith('/guest')||pathname?.startsWith('/preview')||pathname==='/login')return null;
 return <Conversation key={owner}/>;
}
