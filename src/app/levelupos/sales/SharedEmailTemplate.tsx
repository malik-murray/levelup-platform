'use client';

import {useEffect,useState} from 'react';
import EmailPreview from './EmailPreview';

export type SharedEmailSource={title:string;body:string};
type Template={proof:string;offer:string;cta:string;signature:string;optout:string;use_shared_cta:boolean};
type Report={token?:string;eligible:number;changed:number;skipped:number;skipped_names:string[];samples?:{title:string;before:string;after:string}[];revision?:number};
type Saved={template:Template;revision:number;updated_at:string};
const endpoint='/api/levelupos/sales/shared-email';
const field='mt-1 block w-full min-w-0 rounded-lg border border-slate-500/50 bg-transparent p-2 text-base';
const button='min-h-11 rounded-lg border border-slate-500/50 px-3 py-2 text-sm font-semibold hover:border-amber-500 disabled:opacity-40';
const blank:Template={proof:'',offer:'',cta:'',signature:'',optout:'',use_shared_cta:false};
const sections=[['proof','Experience and credibility',4,1200],['offer','Founding-client offer',6,2000],['cta','Shared meeting request (optional)',2,600],['signature','Signature',3,600],['optout','Opt-out instruction',2,600]] as const;
async function request<T>(payload?:unknown):Promise<T>{
  const res=await fetch(endpoint,payload===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const data=await res.json();
  if(!res.ok)throw new Error(data.error||'Request failed');
  return data as T;
}
export default function SharedEmailTemplate({source,busy,setBusy,refresh}:{source:SharedEmailSource|null;busy:boolean;setBusy:(v:boolean)=>void;refresh:()=>Promise<void>}){
  const [open,setOpen]=useState(false);
  const [template,setTemplate]=useState<Template>(blank);
  const [saved,setSaved]=useState<Saved|null>(null);
  const [report,setReport]=useState<Report|null>(null);
  const [loading,setLoading]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    let cancelled=false;
    if(!open || source)return;
    setLoading(true);
    void request<{saved:Saved|null}>().then(r=>{
      if(cancelled)return;setSaved(r.saved);setTemplate(r.saved?.template??blank);setReport(null);setError('');
    }).catch(e=>{if(!cancelled)setError(e.message);}).finally(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[open,source]);
  useEffect(()=>{
    if(!source)return;
    let cancelled=false;
    setOpen(true);setLoading(true);setReport(null);setError('');setMessage('');
    void request<{template:Template}>({action:'extract',body:source.body}).then(r=>{
      if(cancelled)return;setTemplate(r.template);setMessage('Shared sections loaded from '+source.title+'. Review and preview before applying.');
    }).catch(e=>{if(!cancelled)setError(e.message);}).finally(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[source]);
  const update=(key:keyof Template,value:string|boolean)=>{setTemplate(old=>({...old,[key]:value}));setReport(null);setMessage('');};
  const complete=template.proof.trim()&&template.cta.trim()&&template.signature.trim()&&template.optout.trim();
  async function preview(){
    if(busy||loading||!complete)return;
    setLoading(true);setError('');setMessage('');setReport(null);
    try{setReport(await request<Report>({action:'preview',template}));}catch(e){setError(e instanceof Error?e.message:'Preview failed.');}finally{setLoading(false);}
  }
  async function apply(){
    if(busy||loading||!report?.token)return;
    setBusy(true);setLoading(true);setError('');setMessage('');
    try{
      const result=await request<Report>({action:'apply',template,token:report.token});
      setSaved({template,revision:result.revision??0,updated_at:new Date().toISOString()});setReport(null);
      setMessage('Updated '+result.changed+' unapproved prospect emails. '+(result.skipped?result.skipped+' need individual review. ':'')+'Saved for future prospects. Nothing sent.');
      await refresh();
    }catch(e){setReport(null);setError(e instanceof Error?e.message:'Could not confirm update. Reload before retrying.');}
    finally{setLoading(false);setBusy(false);}
  }
  return <details id="shared-email-template" open={open} onToggle={e=>setOpen(e.currentTarget.open)} className="my-4 rounded-2xl border border-amber-500/50 p-4">
    <summary className="cursor-pointer font-semibold">Shared email template {saved?.revision ? '· saved' : ''}</summary>
    <p className="my-2 text-sm">Update the common paragraphs across all unsent, unapproved prospects, including future leads. Personal introductions, solutions, subject lines and individual meeting requests stay intact unless you select a shared meeting request.</p>
    <p className="mb-3 text-xs text-slate-500">Use “Use shared paragraphs” from any draft to load its common sections. Save personal edits to that individual draft separately before a bulk update.</p>
    <fieldset disabled={loading||busy} className="min-w-0 space-y-3">
      {sections.map(([key,label,rows,max])=><label key={key} className="block text-sm">{label}
        <textarea className={field} rows={rows} maxLength={max} value={template[key]} onChange={e=>update(key,e.target.value)}/>
      </label>)}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={template.use_shared_cta} onChange={e=>update('use_shared_cta',e.target.checked)}/>Replace tailored meeting requests too</label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={()=>void preview()} disabled={!complete}>Preview all unapproved emails</button>
        {saved&&<button type="button" className={button} onClick={()=>{setTemplate(saved.template);setReport(null);setError('');setMessage('Saved template restored.');}}>Restore saved template</button>}
      </div>
      {report&&<div className="space-y-3 rounded-xl border border-slate-500/40 p-3 [overflow-wrap:anywhere]">
        <p className="font-semibold">{report.changed} of {report.eligible} unapproved prospects can be updated · {report.skipped} need review</p>
        {report.skipped>0&&<p className="text-sm">Could not safely identify shared sections for: {report.skipped_names.join(', ')}{report.skipped>report.skipped_names.length?' and more':''}. Their drafts will stay unchanged.</p>}
        {report.samples?.map(s=><details key={s.title} className="rounded-lg border border-slate-500/30 p-2">
          <summary className="cursor-pointer font-medium">{s.title} · before and after</summary>
          <p className="mt-2 text-xs font-semibold">Before</p><p className="whitespace-pre-wrap text-sm">{s.before}</p>
          <p className="mt-2 text-xs font-semibold">After</p><EmailPreview body={s.after} fallback/>
        </details>)}
        <p className="text-sm">Approved and contacted prospects are excluded. No emails will be sent.</p>
        <button className={button+' bg-amber-400 text-slate-950'} type="button" onClick={()=>void apply()}>Apply to {report.changed} drafts and future emails</button>
      </div>}
    </fieldset>
    {loading&&<p role="status">Working…</p>}
    {message&&<p role="status" className="mt-2 text-sm">{message}</p>}
    {error&&<p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-300">{error}</p>}
  </details>;
}
