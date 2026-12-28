'use client';
import {useState} from 'react';
import {AGENT_SCOPES,SCOPE_LABELS,type AgentContext} from '@/lib/levelupos/agent-context';
function Editor({initial}:{initial:AgentContext}) {
    const [current,setCurrent]=useState(initial);
    const [notes,setNotes]=useState(initial.notes);
    const [enabled,setEnabled]=useState(initial.enabled);
    const [busy,setBusy]=useState(false);
    const [message,setMessage]=useState('');
    const [reviewing,setReviewing]=useState(false);
    async function save(action:'save'|'accept'|'dismiss') {
        setBusy(true);setMessage('');
        try {
            const response=await fetch('/api/levelupos/context',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope:initial.scope,action,notes,enabled,expectedUpdatedAt:current.updated_at,expectedSuggestedAt:current.suggested_at}),cache:'no-store'});
            const data=await response.json();
            if(!response.ok)throw new Error(data.error||'Unable to save.');
            setCurrent(data);if(action!=='dismiss'){setNotes(data.notes);setEnabled(data.enabled);}
            setReviewing(false);setMessage(action==='dismiss'?'Suggestion dismissed.':'Context saved.');
        }catch(e){setMessage(e instanceof Error?e.message:'Unable to save.');}finally{setBusy(false);}
    }
    const changed=notes!==current.notes||enabled!==current.enabled;
    return <article className="rounded-2xl border border-slate-500/35 p-4 sm:p-5">
        <div className="flex flex-wrap justify-between gap-2"><h2 className="text-lg font-bold">{SCOPE_LABELS[initial.scope]}</h2><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Use this context</label></div>
        <p className="mt-1 text-xs text-slate-400">{current.origin==='chatgpt_summary'?'Initial summary from relevant ChatGPT conversations; review and edit.':'Your saved preferences.'}{current.updated_at?' · Updated '+new Date(current.updated_at).toLocaleDateString('en-US'):''}</p>
        <label className="mt-3 block text-sm">Goals &amp; preferences<textarea rows={6} maxLength={4000} className="mt-2 w-full rounded-lg border border-slate-500/50 bg-transparent px-3 py-2 text-sm" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Goals, project facts or preferences for this agent" /></label>
        <p className="mt-1 text-xs text-slate-400">{notes.length}/4000 · Do not enter passwords, identifiers, private financial numbers or unrelated personal details.</p>
        {current.suggested_notes&&enabled&&<div className="mt-3 rounded-xl border border-amber-500/35 p-3">
            <h3 className="font-semibold text-sm">Suggested update from ChatGPT context</h3><p className="mt-2 whitespace-pre-wrap text-sm">{current.suggested_notes}</p>
            <div className="mt-2 flex flex-wrap gap-2">
                <button disabled={busy||reviewing||notes.length+current.suggested_notes.length+2>4000} type="button" className="rounded-lg border border-amber-500/50 px-3 py-2 text-sm disabled:opacity-50" onClick={()=>{setNotes(n=>n.trim()?n+'\n\n'+current.suggested_notes:current.suggested_notes!);setReviewing(true);}}>Add to editor</button>
                <button disabled={busy} type="button" className="rounded-lg border border-slate-500/50 px-3 py-2 text-sm" onClick={()=>void save('dismiss')}>Dismiss suggestion</button>
            </div>
            {reviewing&&<p className="mt-2 text-xs">Review and edit the combined notes, then Save and approve suggested update.</p>}
        </div>}
        <div className="mt-3 flex items-center gap-3"><button type="button" disabled={busy||(!changed&&!reviewing)} onClick={()=>void save(reviewing?'accept':'save')} className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">{busy?'Saving…':reviewing?'Save and approve update':'Save context'}</button><p role="status" className="text-sm text-slate-400">{message}</p></div>
    </article>;
}
export default function ContextEditor({initial}:{initial:AgentContext[]}){return <div className="grid gap-4 lg:grid-cols-2">{AGENT_SCOPES.map(scope=>{const row=initial.find(r=>r.scope===scope);return row?<Editor key={scope} initial={row}/>:null;})}</div>;}
