'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useCallback,useEffect,useRef,useState} from 'react';
import {CHIEF_OPEN,ChiefRequestError,sendChief} from '@/lib/levelupos/chief-client';
import {help,resolveFollowup,type ConversationContext} from '@/lib/levelupos/chief';

type Rec={lang:string;continuous:boolean;interimResults:boolean;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onerror:((e:{error:string})=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void;abort:()=>void};
type VoiceWindow=Window&{SpeechRecognition?:new()=>Rec;webkitSpeechRecognition?:new()=>Rec};
type Turn={role:'You'|'Chief';text:string};
const controls='min-h-11 rounded-xl border border-amber-500/40 px-3 py-2 text-sm font-semibold hover:bg-amber-500/10 disabled:opacity-40';
function Mic({className='h-5 w-5'}:{className?:string}){return <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6"/></svg>;}
type Phase='idle'|'listening'|'thinking'|'speaking'|'waiting';
const stoppedWords=/^(?:stop|pause|end)(?: (?:voice|the conversation|conversation|listening|session|voice session))?$|^(?:goodbye|bye chief|that's all|that’s all)$/i;
function Conversation(){
 const dialog=useRef<HTMLDialogElement|null>(null),input=useRef<HTMLTextAreaElement|null>(null),rec=useRef<Rec|null>(null),mounted=useRef(true);
 const [message,setMessage]=useState(''),[turns,setTurns]=useState<Turn[]>([]),[error,setError]=useState(''),[phase,setPhase]=useState<Phase>('idle'),[active,setActive]=useState(false),[busy,setBusy]=useState(false),[readAloud,setReadAloud]=useState(true);
 const session=useRef(false),readRef=useRef(true),lock=useRef(false),epoch=useRef(0),dialogEpoch=useRef(0),silence=useRef(0),context=useRef<ConversationContext>({});
 const pending=useRef<{text:string;id:string}|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),listenTimeout=useRef<ReturnType<typeof setTimeout>|null>(null),utterance=useRef<SpeechSynthesisUtterance|null>(null),scrollEnd=useRef<HTMLDivElement|null>(null);
 const cancelTimers=useCallback(()=>{if(timer.current!==null)clearTimeout(timer.current);if(listenTimeout.current!==null)clearTimeout(listenTimeout.current);timer.current=null;listenTimeout.current=null;},[]);
 const clearRecognition=useCallback(()=>{if(listenTimeout.current!==null)clearTimeout(listenTimeout.current);listenTimeout.current=null;const r=rec.current;rec.current=null;if(r){r.onresult=null;r.onerror=null;r.onend=null;try{r.abort();}catch{/* already ended */}}},[]);
 const clearSpeech=useCallback(()=>{const u=utterance.current;utterance.current=null;if(u){u.onend=null;u.onerror=null;}if(typeof window!=='undefined')window.speechSynthesis?.cancel();},[]);
 const stopVoice=useCallback((notice?:string)=>{++epoch.current;session.current=false;cancelTimers();clearRecognition();clearSpeech();if(mounted.current){setActive(false);setPhase('idle');if(notice)setError(notice);}},[cancelTimers,clearRecognition,clearSpeech]);
 useEffect(()=>{mounted.current=true;const pause=()=>{if(session.current||rec.current||utterance.current)stopVoice('Voice paused while the app was in the background. Tap Start conversation to resume.');};const hidden=()=>{if(document.hidden)pause();};document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',pause);return()=>{mounted.current=false;document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',pause);stopVoice();};},[stopVoice]);
 useEffect(()=>{if(dialog.current?.open)scrollEnd.current?.scrollIntoView({block:'nearest'});},[turns,phase]);
 function canContinue(generation:number){return mounted.current&&session.current&&epoch.current===generation&&!!dialog.current?.open&&!document.hidden;}
 function resume(generation:number){
  if(!canContinue(generation))return;setPhase('waiting');if(timer.current!==null)clearTimeout(timer.current);
  timer.current=setTimeout(()=>{timer.current=null;if(canContinue(generation))listen(true);},400);
 }
 function speak(reply:string,generation:number,spoken:boolean){
  if(!mounted.current||epoch.current!==generation||!dialog.current?.open||document.hidden)return;
  if(!readRef.current||!spoken||!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined'){if(session.current)resume(generation);else setPhase('idle');return;}
  clearSpeech();setPhase('speaking');
  try{
   const u=new SpeechSynthesisUtterance(reply);u.lang='en-US';utterance.current=u;
   const finish=()=>{if(utterance.current!==u)return;utterance.current=null;if(timer.current!==null)clearTimeout(timer.current);timer.current=null;if(canContinue(generation))resume(generation);else if(mounted.current&&epoch.current===generation)setPhase('idle');};
   u.onend=finish;u.onerror=finish;
   timer.current=setTimeout(()=>{if(utterance.current===u)stopVoice('Voice playback timed out. Tap Start conversation to resume.');},120000);
   window.speechSynthesis.speak(u);
  }catch{clearSpeech();if(timer.current!==null)clearTimeout(timer.current);timer.current=null;if(canContinue(generation))resume(generation);else setPhase('idle');}
 }
 async function send(text:string,spoken=false){
  const clean=text.trim();if(!clean||clean.length>1500||lock.current)return;
  if(spoken&&stoppedWords.test(clean.replace(/[.!?]+$/,''))){stopVoice();setMessage('');setTurns(t=>[...t,{role:'You' as const,text:clean},{role:'Chief' as const,text:'Voice session ended. Tap Start conversation whenever you’re ready.'}].slice(-30));return;}
  const generation=epoch.current,turnDialog=dialogEpoch.current;clearRecognition();clearSpeech();cancelTimers();lock.current=true;setBusy(true);setPhase('thinking');setError('');
  let reply='';let shouldSpeak=true;
  try{
   const resolved=resolveFollowup(clean,context.current);
   if('reply' in resolved){reply=resolved.reply;if(resolved.context)context.current=resolved.context;}
   else{
    if(!pending.current||pending.current.text!==resolved.message)pending.current={text:resolved.message,id:crypto.randomUUID()};
    const result=await sendChief({message:resolved.message},pending.current.id);reply=result.reply;pending.current=null;
    if(dialogEpoch.current===turnDialog)context.current=result.context??{};
   }
   if(!mounted.current||dialogEpoch.current!==turnDialog)return;
   setMessage('');setTurns(t=>[...t,{role:'You' as const,text:clean},{role:'Chief' as const,text:reply}].slice(-30));
  }catch(e){
   if(!mounted.current||dialogEpoch.current!==turnDialog)return;
   if(e instanceof ChiefRequestError&&e.status===400){pending.current=null;reply=e.message;setMessage('');setTurns(t=>[...t,{role:'You' as const,text:clean},{role:'Chief' as const,text:reply}].slice(-30));}
   else{shouldSpeak=false;stopVoice(e instanceof Error?e.message:'Unable to reach Chief.');setMessage(clean);}
  }finally{lock.current=false;if(mounted.current)setBusy(false);}
  if(shouldSpeak&&reply&&epoch.current===generation)speak(reply,generation,spoken||session.current);
 }
 function listen(handsFree:boolean){
  if(lock.current||rec.current||!dialog.current?.open||document.hidden)return;
  if(handsFree&&!session.current)return;
  const generation=epoch.current,w=window as VoiceWindow,Speech=w.SpeechRecognition||w.webkitSpeechRecognition;
  if(!Speech){stopVoice('Browser voice recognition is unavailable. Type instead, or use your phone keyboard’s microphone.');input.current?.focus();return;}
  try{
   clearSpeech();const r=new Speech();rec.current=r;r.lang='en-US';r.continuous=false;r.interimResults=false;
   r.onresult=e=>{
    if(rec.current!==r||epoch.current!==generation||!dialog.current?.open)return;
    const words=Array.from(e.results).map(x=>x[0]?.transcript??'').join(' ').trim();if(!words)return;
    clearRecognition();silence.current=0;setMessage(words);
    if(words.length>1500){stopVoice('That message was too long. Edit the transcript before sending.');return;}
    if(handsFree)void send(words,true);else setPhase('idle');
   };
   r.onerror=e=>{
    if(rec.current!==r||epoch.current!==generation)return;
    if(e.error==='no-speech'){clearRecognition();if(handsFree&&++silence.current<3)resume(generation);else stopVoice('Voice paused after silence. Tap Start conversation to resume.');return;}
    stopVoice(e.error==='not-allowed'||e.error==='service-not-allowed'?'Microphone permission denied or unavailable. Enable it in browser settings, or type your message.':'Voice recognition unavailable. Tap Start conversation to retry or type.');
   };
   r.onend=()=>{
    if(rec.current!==r||epoch.current!==generation)return;clearRecognition();
    if(handsFree&&++silence.current<3)resume(generation);else if(handsFree)stopVoice('Voice paused after silence. Tap Start conversation to resume.');else setPhase('idle');
   };
   r.start();setPhase('listening');setError('');
   listenTimeout.current=setTimeout(()=>{if(rec.current===r)stopVoice('Voice paused after 45 seconds without a response. Tap Start conversation to resume.');},45000);
  }catch{stopVoice('Microphone unavailable. Type your message instead.');}
 }
 function startConversation(){if(lock.current)return;stopVoice();session.current=true;silence.current=0;setActive(true);setError('');listen(true);}
 function show(start=false,prefill?:string){if(prefill){stopVoice();setMessage(prefill);}if(!dialog.current?.open)dialog.current?.showModal();if(start)startConversation();else input.current?.focus();}
 useEffect(()=>{const handler=(event:Event)=>{const detail=(event as CustomEvent<{message?:string}>).detail;show(false,detail?.message);};window.addEventListener(CHIEF_OPEN,handler);return()=>window.removeEventListener(CHIEF_OPEN,handler);});
 function close(){++dialogEpoch.current;stopVoice();context.current={};setMessage('');dialog.current?.close();}
 const voiceStatus=busy?'Chief is thinking…':phase==='listening'?'Listening…':phase==='thinking'?'Chief is thinking…':phase==='speaking'?'Chief is speaking…':phase==='waiting'?'Getting ready to listen…':'Voice or text · No paid AI API';
 return <>
  <button type="button" aria-label="Talk to Chief of Staff" title="Start a hands-free conversation with Chief" onClick={()=>show(true)} className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-[60] flex min-h-14 items-center gap-2 rounded-full border border-amber-300/80 bg-[#ffbc35] px-4 font-bold text-slate-950 shadow-[0_8px_30px_rgba(0,0,0,.4)] hover:bg-amber-300 focus-visible:ring-2 focus-visible:ring-white"><Mic className="h-6 w-6"/><span>Chief</span></button>
  <dialog ref={dialog} aria-labelledby="chief-voice-title" onCancel={event=>{event.preventDefault();close();}} onClose={()=>{stopVoice();context.current={};}} className="fixed inset-0 m-auto max-h-[min(94dvh,760px)] w-[min(96vw,540px)] max-w-none overflow-hidden rounded-3xl border border-amber-500/50 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/80 dark:bg-[#0d1421] dark:text-white">
   <div className="flex max-h-[min(94dvh,760px)] min-h-0 flex-col">
    <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-500/20 p-4">
     <div className="flex items-center gap-3"><span className={'rounded-2xl bg-amber-400 p-3 text-slate-950 '+(phase==='listening'?'ring-4 ring-amber-500/30':'')}><Mic/></span><div><h2 id="chief-voice-title" className="text-lg font-bold">Chief of Staff</h2><p role="status" className="text-xs text-slate-500 dark:text-slate-300">{voiceStatus}</p></div></div>
     <button type="button" aria-label="Close Chief of Staff" className={controls} onClick={close}>✕</button>
    </header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
     {!turns.length&&<div className="space-y-2"><p className="text-sm">Ask about your day, add or complete tasks, give an agent instructions, or queue research.</p><div className="flex flex-wrap gap-2">{['Brief me','What are my deadlines?','Agent status'].map(q=><button key={q} type="button" className={controls} disabled={busy||active||phase==='listening'} onClick={()=>void send(q)}>{q}</button>)}</div><p className="text-xs text-slate-500 dark:text-slate-400">Try “Remind me to review my resume.” Then say “tomorrow.”</p></div>}
     <div role="log" aria-live="polite" className="space-y-2">{turns.map((t,i)=><article key={i} className={'break-words rounded-2xl p-3 text-sm whitespace-pre-wrap '+(t.role==='You'?'ml-8 bg-amber-400/20':'mr-8 bg-slate-500/10')}><p className="mb-1 text-xs font-semibold">{t.role}</p>{t.text}</article>)}</div>
     {error&&<p role="alert" className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm">{error}</p>}
     <div ref={scrollEnd}/>
    </div>
    <form onSubmit={e=>{e.preventDefault();void send(message,true);}} className="shrink-0 space-y-2 border-t border-slate-500/20 p-4">
     {active?<div className="flex flex-col gap-2"><div className="rounded-xl bg-amber-500/10 p-3 text-xs"><strong>Hands-free conversation</strong><p>Chief listens again after each reply. Voice messages send automatically. Say “stop conversation” to end.</p></div><button type="button" onClick={()=>stopVoice()} className="min-h-12 rounded-xl bg-slate-800 px-4 font-bold text-white dark:bg-slate-200 dark:text-slate-900">End voice session</button></div>:<>
     <label htmlFor="chief-voice-input" className="sr-only">Your message to Chief</label>
     <textarea ref={input} id="chief-voice-input" value={message} onChange={e=>setMessage(e.target.value)} maxLength={1500} rows={2} placeholder="Tell Chief what to do…" className="min-h-16 w-full resize-y rounded-xl border border-slate-500/40 bg-transparent p-3 text-base" />
     <div className="flex items-center gap-2"><button type="button" disabled={busy} onClick={phase==='listening'?()=>stopVoice():startConversation} className={controls+' flex flex-1 items-center justify-center gap-2 bg-amber-400 text-slate-950'}><Mic/>{phase==='listening'?'Stop listening':'Start conversation'}</button><button type="submit" disabled={busy||phase==='listening'||!message.trim()} className="min-h-11 rounded-xl border border-amber-500/40 px-4 font-bold disabled:opacity-40">Send</button></div>
     <div className="flex items-center gap-2 text-xs"><button type="button" disabled={busy||phase==='listening'} className="underline disabled:opacity-40" onClick={()=>{stopVoice();listen(false);}}>Dictate then review</button><span className="opacity-60">No automatic send</span></div></>}
     <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs"><label className="flex min-h-8 items-center gap-2"><input type="checkbox" checked={readAloud} onChange={e=>{readRef.current=e.target.checked;setReadAloud(e.target.checked);if(!e.target.checked&&utterance.current){clearSpeech();if(timer.current!==null)clearTimeout(timer.current);timer.current=null;if(session.current)resume(epoch.current);else setPhase('idle');}}}/> Speak replies</label></div>
     <div className="flex flex-wrap justify-between gap-2 text-xs"><button type="button" className="underline" onClick={()=>setTurns(t=>[...t,{role:'Chief',text:help}])}>Command help</button><Link href="/levelupos/chief-of-staff" onClick={close} className="underline">Open daily plan</Link></div>
     <p className="text-[11px] text-slate-500 dark:text-slate-400">Speech uses your browser’s speech service; no paid AI API. Hands-free sends recognized speech immediately. Stop before discussing sensitive information. Browser support varies.</p>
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
