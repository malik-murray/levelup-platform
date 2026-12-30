'use client';
import Link from 'next/link';
import {useEffect,useId,useRef,useState} from 'react';
import AgentCharacter from './AgentCharacter';
import {AGENT_CHARACTERS,characterForPath,characterQuestion} from '@/lib/levelupos/agent-characters';

// Reuses the globally authenticated Chief launcher. This is a navigation surface,
// not a new chat endpoint, agent runtime, permission grant or live status indicator.
export default function AgentCompanion({path,onChief}:{path:string;onChief:()=>void}) {
  const id=characterForPath(path);
  const current=id && id!=='chief'?AGENT_CHARACTERS[id]:null;
  const [open,setOpen]=useState(false);
  const region=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const panelId=useId();
  useEffect(()=>{
    if(!open)return;
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus();}};
    const outside=(e:PointerEvent)=>{if(!region.current?.contains(e.target as Node))setOpen(false);};
    document.addEventListener('keydown',key);document.addEventListener('pointerdown',outside);
    return()=>{document.removeEventListener('keydown',key);document.removeEventListener('pointerdown',outside);};
  },[open]);
  const ask=id?characterQuestion(id):null;
  const raised=path==='/fitness'||path.startsWith('/fitness/');
  return <div ref={region} className={'fixed right-3 z-[60] flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2 '+(raised?'bottom-[calc(5rem+env(safe-area-inset-bottom,0px))]':'bottom-[max(1rem,env(safe-area-inset-bottom))]')}>
    {open&&id&&current&&<section id={panelId} aria-label={current.role} className="w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-600/60 bg-[#142033] p-3 text-slate-100 shadow-2xl">
      <div className="flex items-center gap-3"><AgentCharacter id={id} size={60}/><div className="min-w-0 flex-1"><p className="text-lg font-bold">{current.name}</p><p className="text-xs text-slate-300">{current.role}</p></div><button type="button" aria-label="Close companion" onClick={()=>{setOpen(false);trigger.current?.focus();}} className="min-h-11 min-w-11 rounded-lg text-xl hover:bg-white/10">×</button></div>
      <p className="my-3 text-sm text-slate-300">{current.description}</p>
      <div className="grid gap-2">
        <Link href={current.href} onClick={()=>setOpen(false)} className="flex min-h-11 items-center justify-center rounded-xl bg-amber-400 px-3 text-sm font-bold text-slate-950">Open workspace</Link>
        {ask&&<Link href={ask} onClick={()=>setOpen(false)} className="flex min-h-11 items-center justify-center rounded-xl border border-slate-500 px-3 text-sm font-semibold">Ask {current.name}</Link>}
      </div>
    </section>}
    <div className="flex items-center gap-1.5 rounded-full border border-slate-500/60 bg-[#111c2c] p-1 shadow-xl">
      {id&&current&&<button ref={trigger} type="button" onClick={()=>setOpen(v=>!v)} aria-expanded={open} aria-controls={open?panelId:undefined} aria-label={'Open '+current.role+' companion'} className="flex min-h-12 items-center gap-1.5 rounded-full pr-2 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-amber-300"><AgentCharacter id={id} size={42}/><span>{current.name}</span></button>}
      <button type="button" aria-label="Talk to Chief of Staff" title="Start a hands-free conversation with Chief" onClick={()=>{setOpen(false);onChief();}} className={'flex min-h-12 items-center gap-1 rounded-full bg-amber-400 pr-2 text-sm font-bold text-slate-950 focus-visible:ring-2 focus-visible:ring-white '+(current?'pl-0':'pl-0 pr-3')}><AgentCharacter id="chief" size={42}/><span>Chief</span></button>
    </div>
  </div>;
}
