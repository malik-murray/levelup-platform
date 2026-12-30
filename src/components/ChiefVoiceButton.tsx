'use client';
import Link from 'next/link';
import DesignAgent from './DesignAgent';
import {usePathname} from 'next/navigation';
import {useCallback,useEffect,useRef,useState} from 'react';
import {CHIEF_OPEN,ChiefRequestError,sendChief,getChiefMemory,updateChiefMemory} from '@/lib/levelupos/chief-client';
import {help,agentLinks,scopeLabel,type ConversationContext} from '@/lib/levelupos/chief';
import type {BusinessDraft} from '@/lib/levelupos/business';
import type {PriorityFlow} from '@/lib/levelupos/chief-priorities';
import {normalizeContext,riskyCredential,type MemorySnapshot} from '@/lib/levelupos/chief-memory';

type Rec={lang:string;continuous:boolean;interimResults:boolean;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>&{isFinal?:boolean}>;resultIndex?:number})=>void)|null;onerror:((e:{error:string})=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void;abort:()=>void};
type VoiceWindow=Window&{SpeechRecognition?:new()=>Rec;webkitSpeechRecognition?:new()=>Rec};
type Turn={role:'You'|'Chief';text:string;agent?:ConversationContext['agent']};
const controls='min-h-11 rounded-xl border border-amber-500/40 px-3 py-2 text-sm font-semibold hover:bg-amber-500/10 disabled:opacity-40';
function Mic({className='h-5 w-5'}:{className?:string}){return <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6"/></svg>;}
type Phase='idle'|'listening'|'thinking'|'speaking'|'waiting';
const stoppedWords=/^(?:stop|pause|end)(?: (?:voice|the conversation|conversation|listening|session|voice session))?$|^(?:goodbye|bye chief|that's all|that’s all)$/i;
function Conversation(){
 const dialog=useRef<HTMLDialogElement|null>(null),input=useRef<HTMLTextAreaElement|null>(null),rec=useRef<Rec|null>(null),mounted=useRef(true);
 const [message,setMessage]=useState(''),[turns,setTurns]=useState<Turn[]>([]),[error,setError]=useState(''),[phase,setPhase]=useState<Phase>('idle'),[active,setActive]=useState(false),[busy,setBusy]=useState(false),[readAloud,setReadAloud]=useState(true);
 const session=useRef(false),readRef=useRef(true),lock=useRef(false),epoch=useRef(0),dialogEpoch=useRef(0),silence=useRef(0),context=useRef<ConversationContext|undefined>(undefined);
 const [businessDraft,setBusinessDraft]=useState<BusinessDraft|null>(null);
 const [draft,setDraft]=useState<PriorityFlow|null>(null),[restored,setRestored]=useState(false);
 const [memory,setMemory]=useState<MemorySnapshot|null>(null),[memoryOpen,setMemoryOpen]=useState(false),[memoryBusy,setMemoryBusy]=useState(false),[confirmMemory,setConfirmMemory]=useState<string|null>(null),[memoryError,setMemoryError]=useState('');
 const memoryRevision=useRef(0);
 function applyContext(value:unknown){context.current=normalizeContext(value);setDraft(context.current.priorityFlow??null);setBusinessDraft(context.current.businessDraft??null);}
 function hydrate(snapshot:MemorySnapshot){
  setMemory(snapshot);
  // Saved history remains in Memory. Never render historical messages as a live exchange.
  if(snapshot.enabled&&snapshot.available){setRestored(snapshot.turns.length>0);applyContext(snapshot.turns[0]?.context);}
 }
 async function loadMemory(restore=false){const rev=++memoryRevision.current;try{const data=await getChiefMemory();if(!mounted.current||memoryRevision.current!==rev||!dialog.current?.open)return;if(restore)hydrate(data);else setMemory(data);setMemoryError(data.available?'':'Memory is temporarily unavailable.');}catch{if(mounted.current&&memoryRevision.current===rev)setMemoryError('Could not load memory.');}}
 async function controlMemory(action:string,enabled?:boolean,noteId?:string){
  if(memoryBusy||lock.current)return;setMemoryBusy(true);setMemoryError('');setConfirmMemory(null);const rev=++memoryRevision.current;
  try{const next=await updateChiefMemory(action,enabled,noteId);if(!mounted.current||!dialog.current?.open||rev!==memoryRevision.current)return;setMemory(next);if(action==='clear_history'||action==='clear_all'||(action==='toggle'&&enabled===false)){setTurns([]);setRestored(false);applyContext({});}if(!next.available)setMemoryError('Could not verify the new memory state.');}
  catch(e){if(mounted.current&&rev===memoryRevision.current)setMemoryError(e instanceof Error?e.message:'Unable to update memory.');}finally{if(mounted.current)setMemoryBusy(false);}
 }
 function openMemory(){stopVoice();setMemoryOpen(true);setConfirmMemory(null);void loadMemory();}
 const lastSpeech=useRef<{text:string;at:number}|null>(null);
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
   const finish=()=>{if(utterance.current!==u)return;lastSpeech.current={text:u.text,at:Date.now()};utterance.current=null;if(timer.current!==null)clearTimeout(timer.current);timer.current=null;if(canContinue(generation))resume(generation);else if(mounted.current&&epoch.current===generation)setPhase('idle');};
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
   ++memoryRevision.current;
   if(!pending.current||pending.current.text!==clean)pending.current={text:clean,id:crypto.randomUUID()};
   const result=await sendChief({message:clean,conversation:true,context:context.current},pending.current.id);reply=result.reply;pending.current=null;
   if(dialogEpoch.current===turnDialog){applyContext(result.context??{});if(result.memoryWarning)setMemoryError(result.memoryWarning);if(result.memoryEnabled!==undefined)setMemory(prev=>prev?{...prev,enabled:result.memoryEnabled!,available:result.memoryAvailable??prev.available}:null);}
   if(!mounted.current||dialogEpoch.current!==turnDialog)return;
   setMessage('');setTurns(t=>[...t,{role:'You' as const,text:riskyCredential(clean)?'[Sensitive message omitted]':clean},{role:'Chief' as const,text:reply,agent:normalizeContext(result.context).agent}].slice(-30));
  }catch(e){
   if(!mounted.current||dialogEpoch.current!==turnDialog)return;
   if(e instanceof ChiefRequestError&&e.status===400){pending.current=null;reply=e.message;setMessage('');setTurns(t=>[...t,{role:'You' as const,text:riskyCredential(clean)?'[Sensitive message omitted]':clean},{role:'Chief' as const,text:reply}].slice(-30));}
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
    const words=Array.from(e.results).slice(e.resultIndex??0).filter(x=>x.isFinal!==false).map(x=>x[0]?.transcript??'').join(' ').trim();if(!words)return;
    // Avoid replaying a long just-spoken Chief reply through the microphone. Short user confirmations are never filtered.
    const last=lastSpeech.current,normalized=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(),heard=normalized(words);
    if(handsFree&&last&&Date.now()-last.at<3500&&heard.split(' ').length>=9&&heard.length>=normalized(last.text).length*0.65&&normalized(last.text).includes(heard)){clearRecognition();resume(generation);return;}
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
 function show(start=false,prefill?:string){if(prefill){stopVoice();setMessage(prefill);}if(!dialog.current?.open){setTurns([]);setRestored(false);context.current=undefined;setDraft(null);setBusinessDraft(null);setMemoryOpen(false);setMemoryError('');setMemory(null);dialog.current?.showModal();void loadMemory(true);}if(start)startConversation();else input.current?.focus();}
 useEffect(()=>{const handler=(event:Event)=>{const detail=(event as CustomEvent<{message?:string}>).detail;show(false,detail?.message);};window.addEventListener(CHIEF_OPEN,handler);return()=>window.removeEventListener(CHIEF_OPEN,handler);});
 function close(){++dialogEpoch.current;++memoryRevision.current;stopVoice();applyContext({});setRestored(false);setMessage('');setTurns([]);setMemoryOpen(false);setConfirmMemory(null);dialog.current?.close();}
 const voiceStatus=busy?'Chief is thinking…':phase==='listening'?'Listening…':phase==='thinking'?'Chief is thinking…':phase==='speaking'?'Chief is speaking…':phase==='waiting'?'Getting ready to listen…':'Voice or text · No paid AI API';
 return <>
  <button type="button" aria-label="Talk to Chief of Staff" title="Start a hands-free conversation with Chief" onClick={()=>show(true)} className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-[60] flex min-h-14 items-center gap-2 rounded-full border border-amber-300/80 bg-[#ffbc35] px-4 font-bold text-slate-950 shadow-[0_8px_30px_rgba(0,0,0,.4)] hover:bg-amber-300 focus-visible:ring-2 focus-visible:ring-white"><Mic className="h-6 w-6"/><span>Chief</span></button>
  <dialog ref={dialog} aria-labelledby="chief-voice-title" onCancel={event=>{event.preventDefault();close();}} onClose={()=>{stopVoice();context.current=undefined;}} className="fixed inset-0 m-auto max-h-[min(94dvh,760px)] w-[min(96vw,540px)] max-w-none overflow-hidden rounded-3xl border border-amber-500/50 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/80 dark:bg-[#0d1421] dark:text-white">
   <div className="flex max-h-[min(94dvh,760px)] min-h-0 flex-col">
    <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-500/20 p-4">
     <div className="flex items-center gap-3"><span className={'rounded-2xl bg-amber-400 p-3 text-slate-950 '+(phase==='listening'?'ring-4 ring-amber-500/30':'')}><Mic/></span><div><h2 id="chief-voice-title" className="text-lg font-bold">Chief of Staff</h2><p role="status" className="text-xs text-slate-500 dark:text-slate-300">{voiceStatus}</p></div></div>
     <button type="button" aria-label="Close Chief of Staff" className={controls} onClick={close}>✕</button>
    </header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
     {memoryOpen?<section aria-label="Chief memory settings" className="space-y-3 text-sm">
      <div className="flex items-center justify-between gap-2"><h3 className="font-bold">Memory</h3><button type="button" className={controls} onClick={()=>{setMemoryOpen(false);setConfirmMemory(null);}}>Back to conversation</button></div>
      <p className="text-xs opacity-75">Private to your account and synced across devices. Chief keeps the latest 100 saved exchanges and up to 50 notes. Audio is not stored. Pausing memory stops new saving and recall; existing notes remain until you delete them.</p>
      {memoryError&&<p role="alert" className="text-amber-600 dark:text-amber-200">{memoryError}</p>}
      {!memory?<p>Loading memory…</p>:!memory.available?<p>Memory is unavailable; try again later.</p>:<>
       <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-500/30 p-3"><span><strong>Remember conversations</strong><span className="block text-xs opacity-75">{memory.enabled?'Memory is on':'Memory is paused'}</span></span><input aria-label="Remember conversations" type="checkbox" checked={memory.enabled} disabled={memoryBusy} onChange={e=>void controlMemory('toggle',e.target.checked)}/></label>
       <h4 className="font-semibold">Saved notes ({memory.notes.length}/50)</h4>
       {!memory.notes.length?<p className="text-xs opacity-75">Say “Remember that…” to add a lasting note.</p>:<ul className="divide-y divide-slate-500/20">{memory.notes.map(n=><li key={n.id} className="flex items-start gap-2 py-2"><p className="min-w-0 flex-1 break-words">{n.message}</p><button type="button" disabled={memoryBusy} className="min-h-10 text-xs underline" onClick={()=>setConfirmMemory('note:'+n.id)}>Forget</button></li>)}</ul>}
       <h4 className="font-semibold">Conversation history ({memory.turns.length}/100)</h4><p className="text-xs opacity-75">Past conversations are separate from the live session. Ask Chief what you discussed about a topic.</p>
       {memory.turns.length>0&&<><details className="rounded-xl border border-slate-500/30 p-3"><summary className="cursor-pointer font-semibold">Recent saved conversations</summary><div className="mt-3 space-y-3">{memory.turns.slice(0,15).map(t=><article key={t.id} className="break-words rounded-lg bg-slate-500/10 p-2 text-xs whitespace-pre-wrap"><p className="opacity-70">{new Date(t.created_at).toLocaleString('en-US',{timeZone:'America/New_York'})} ET</p><p className="font-semibold">You: {t.message}</p><p>Chief: {t.reply}</p></article>)}</div></details><button type="button" disabled={memoryBusy} className={controls} onClick={()=>setConfirmMemory('clear_history')}>Clear conversation history</button></>}
       <button type="button" disabled={memoryBusy} className={controls+' block text-rose-600 dark:text-rose-300'} onClick={()=>setConfirmMemory('clear_all')}>Clear all Chief memory</button>
       {confirmMemory&&<div role="alert" className="space-y-2 rounded-xl border border-rose-500/50 p-3"><p>{confirmMemory.startsWith('note:')?'Forget this saved note?':confirmMemory==='clear_history'?'Permanently delete your saved Chief conversation history?':'Permanently delete your saved Chief notes and conversation history?'} Your separate tasks and agent records will not be deleted.</p><div className="flex gap-2"><button type="button" className={controls+' bg-rose-600 text-white'} disabled={memoryBusy} onClick={()=>void controlMemory(confirmMemory.startsWith('note:')?'forget_note':confirmMemory,undefined,confirmMemory.startsWith('note:')?confirmMemory.slice(5):undefined)}>Confirm deletion</button><button type="button" className={controls} onClick={()=>setConfirmMemory(null)}>Cancel</button></div></div>}
      </>}
     </section>:<>
     {!turns.length&&<div className="space-y-2">{restored&&<p className="text-xs text-slate-500 dark:text-slate-400">New session · past conversations are available in Memory.</p>}{draft&&<p className="text-xs font-semibold text-amber-700 dark:text-amber-300">Resumed an unsaved priority draft. You can continue or cancel it.</p>}<p className="text-sm">Ask about your day, manage calendar events, update tasks, or delegate research.</p><div className="flex flex-wrap gap-2">{['Update my priorities','What’s on my calendar today?','Agent status'].map(q=><button key={q} type="button" className={controls} disabled={busy||active||phase==='listening'} onClick={()=>void send(q)}>{q}</button>)}</div><p className="text-xs text-slate-500 dark:text-slate-400">Try “Update my priorities.” Chief will ask what they are and read them back before saving.</p></div>}
     <div role="log" aria-live="polite" className="space-y-2">{turns.map((t,i)=><article key={i} className={'break-words rounded-2xl p-3 text-sm whitespace-pre-wrap '+(t.role==='You'?'ml-8 bg-amber-400/20':'mr-8 bg-slate-500/10')}><p className="mb-1 text-xs font-semibold">{t.role}</p>{t.text}{t.role==='Chief'&&t.agent&&<Link href={agentLinks[t.agent]} onClick={()=>close()} className="mt-2 block text-sm font-semibold underline underline-offset-4">Open {scopeLabel(t.agent)} ↗</Link>}</article>)}</div>
     {error&&<p role="alert" className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm">{error}</p>}
     {memoryError&&<p className="text-xs text-amber-600 dark:text-amber-200">{memoryError}</p>}
     <div ref={scrollEnd}/></>}
    </div>
    {!memoryOpen&&<form onSubmit={e=>{e.preventDefault();void send(message,true);}} className="shrink-0 space-y-2 border-t border-slate-500/20 p-4">
     {businessDraft&&<section aria-label="Unsaved business update" className="rounded-xl border border-amber-500/40 p-3 text-sm space-y-2"><strong>Business update · Not saved</strong><p className="max-h-28 overflow-auto break-words">{businessDraft.text}</p><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} className={controls+' bg-amber-400 text-slate-950'} onClick={()=>void send('Save it',active)}>Save business update</button><button type="button" disabled={busy} className={controls} onClick={()=>void send('Discard draft',active)}>Discard business update</button></div></section>}
     {draft?.mode==='confirm' &&<section aria-label="Unsaved priority draft" className="rounded-xl border border-amber-500/40 p-3 text-sm space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><strong>Draft · {draft.items.length} {draft.items.length===1?'priority':'priorities'}</strong><span className="text-xs opacity-70">Not saved</span></div><ul className="max-h-24 overflow-auto list-disc pl-4 text-xs">{draft.items.map((i,n)=><li key={n}>{i.title}{i.due?' · '+i.due:''}</li>)}</ul><div className="flex gap-2"><button type="button" disabled={busy} className={controls+' bg-amber-400 text-slate-950'} onClick={()=>void send('Save them',active)}>Save priorities</button><button type="button" disabled={busy} className={controls} onClick={()=>void send('Cancel',active)}>Discard draft</button></div></section>}
     {active?<div className="flex flex-col gap-2"><div className="rounded-xl bg-amber-500/10 p-3 text-xs"><strong>Hands-free conversation</strong><p>Chief listens after each reply. Task drafts stay unsaved until you confirm. Say “stop conversation” to pause the microphone.</p></div><button type="button" onClick={()=>stopVoice()} className="min-h-12 rounded-xl bg-slate-800 px-4 font-bold text-white dark:bg-slate-200 dark:text-slate-900">End voice session</button></div>:<>
     <label htmlFor="chief-voice-input" className="sr-only">Your message to Chief</label>
     <textarea ref={input} id="chief-voice-input" value={message} onChange={e=>setMessage(e.target.value)} maxLength={1500} rows={2} placeholder="Tell Chief what to do…" className="min-h-16 w-full resize-y rounded-xl border border-slate-500/40 bg-transparent p-3 text-base" />
     <div className="flex items-center gap-2"><button type="button" disabled={busy} onClick={phase==='listening'?()=>stopVoice():startConversation} className={controls+' flex flex-1 items-center justify-center gap-2 bg-amber-400 text-slate-950'}><Mic/>{phase==='listening'?'Stop listening':'Start conversation'}</button><button type="submit" disabled={busy||phase==='listening'||!message.trim()} className="min-h-11 rounded-xl border border-amber-500/40 px-4 font-bold disabled:opacity-40">Send</button></div>
     <div className="flex items-center gap-2 text-xs"><button type="button" disabled={busy||phase==='listening'} className="underline disabled:opacity-40" onClick={()=>{stopVoice();listen(false);}}>Dictate then review</button><span className="opacity-60">No automatic send</span></div></>}
     <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs"><label className="flex min-h-8 items-center gap-2"><input type="checkbox" checked={readAloud} onChange={e=>{readRef.current=e.target.checked;setReadAloud(e.target.checked);if(!e.target.checked&&utterance.current){clearSpeech();if(timer.current!==null)clearTimeout(timer.current);timer.current=null;if(session.current)resume(epoch.current);else setPhase('idle');}}}/> Speak replies</label></div>
     <div className="flex flex-wrap justify-between gap-2 text-xs"><button type="button" disabled={busy} className="underline" onClick={openMemory}>Memory{memory?.available?(memory.enabled?' · On':' · Paused'):''}</button><button type="button" className="underline" onClick={()=>setTurns(t=>[...t,{role:'Chief',text:help+'\nCalendar: “What’s on my calendar today?” “Am I free tomorrow at 3 PM?” “Schedule client call tomorrow at 2 PM for 30 minutes.” “Move event client call to Friday at 4 PM.” “Cancel event client call.” “Remind me 60 minutes before client call.”'}])}>Command help</button><Link href="/levelupos/chief-of-staff" onClick={close} className="underline">Open daily plan</Link><Link href="/levelupos/calendar" onClick={close} className="underline">Calendar</Link></div>
     <p className="text-[11px] text-slate-500 dark:text-slate-400">Hands-free sends recognized speech immediately. Memory saves recent text while on, not audio. Avoid credentials. Browser speech support varies; no paid AI API.</p>
    </form>}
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
 return <><Conversation key={owner}/><DesignAgent key={'design-'+owner} owner={owner} path={pathname ?? ''}/></>;
}
