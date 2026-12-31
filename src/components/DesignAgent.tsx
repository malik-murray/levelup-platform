'use client';
import AgentCharacter from './AgentCharacter';

import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {inspect, rules, appScreen, screenRoute, historyLimit, viewBucket, type Report, type Rule} from './designAudit';

type Entry = Report & {previous?:number};
const button='min-h-11 rounded-xl border border-white/20 px-3 text-sm font-semibold hover:bg-white/10';
const id=(r:Report)=>r.screen+' · '+viewBucket(r.width);
function currentScreen(path:string) {
  if(path!=='/dashboard') return appScreen(path);
  const tab=document.querySelector('[data-design-tab][aria-pressed=true]')?.getAttribute('data-design-tab');
  return 'Dashboard · '+(['Agents','Plan','Tools'].includes(tab||'')?tab:'Plan');
}

export default function DesignAgent({owner,path}:{owner:string;path:string}) {
  const key='design-review-v1:'+owner;
  const [slot,setSlot]=useState<HTMLElement|null>(null);
  const [history,setHistory]=useState<Entry[]>([]);
  const [selected,select]=useState('');
  const [notice,setNotice]=useState('');
  const [brief,setBrief]=useState('');
  useEffect(()=>{
    if(!appScreen(path)) return;
    let timer=0, clearMark=()=>{};
    let entries:Entry[]=[];
      const readSaved=()=>{
      try {
        const saved=JSON.parse(localStorage.getItem(key)||'[]');
        if(Array.isArray(saved)) {const seen=new Set<string>();entries=saved.filter(r=>r && typeof r.screen==='string' && Number.isFinite(r.width) && Array.isArray(r.findings) && r.findings.every((f:{rule:Rule})=>f && Object.hasOwn(rules,f.rule))).filter(r=>{const k=id(r);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,historyLimit);}
    } catch { setNotice('Storage unavailable. Results may disappear when you leave.'); }
    };
    const reset=()=>{entries=[];};
    window.addEventListener("design-clear",reset);
    const scan=()=>{
      if(document.hidden || document.querySelector('[data-design-review][open]')) return;
      const screen=currentScreen(path);if(!screen)return;
      const {report,targets}=inspect(screen);
      readSaved();
      const old=entries.find(r=>id(r)===id(report));
      const changed=old && JSON.stringify(old.findings)!==JSON.stringify(report.findings);
      entries=[{...report,previous:changed?old.findings.length:old?.previous},...entries.filter(r=>id(r)!==id(report))].slice(0,historyLimit);
      setHistory(entries);
      try { localStorage.setItem(key,JSON.stringify(entries)); } catch { setNotice('This scan could not be saved.'); }
      const rule=new URLSearchParams(location.hash.slice(1)).get('design') as Rule;
      const node=targets.get(rule);
      if(node && location.hash.startsWith('#design=')) {
        window.history.replaceState(null,'',location.pathname+location.search);
        node.scrollIntoView({block:'center'});
        const animation=node.animate([{outline:'3px solid #ffb000'},{outline:'3px solid #ffb000'}],4000);
        clearMark=()=>animation.cancel();
      }
    };
    const schedule=()=>{
      setSlot(document.getElementById('design-agent'));
      window.clearTimeout(timer);
      timer=window.setTimeout(scan,850);
    };
    const observer=new MutationObserver(records=>{
      if(records.some(r=>r.target instanceof Element && (r.target.matches('[data-design-review]') || !r.target.closest('#design-agent')))) schedule();
    });
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden','aria-pressed','aria-expanded']});
    window.addEventListener('resize',schedule);
    window.addEventListener('hashchange',schedule);
    document.addEventListener('visibilitychange',schedule);
    const initial=window.requestAnimationFrame(()=>{readSaved();setHistory(entries);schedule();});
    return ()=>{
      window.cancelAnimationFrame(initial);
      observer.disconnect();
      window.removeEventListener("design-clear",reset);
      window.clearTimeout(timer);
      clearMark();
      window.removeEventListener('resize',schedule);
      window.removeEventListener('hashchange',schedule);
      document.removeEventListener('visibilitychange',schedule);
    };
  },[key,path]);

  if(!slot || path!=='/dashboard') return null;
  const entry=history.find(r=>id(r)===selected) || history.find(r=>r.findings.length) || history[0];
  const route=entry?screenRoute(entry.screen):undefined;
  return createPortal(<details data-design-review className="mb-4 rounded-2xl border border-white/10 bg-[#0d1421] text-slate-100"
    onToggle={()=>{setBrief('');}}>
    <summary className="cursor-pointer px-4 py-3 font-semibold text-[#ffe066]"><span className="inline-flex items-center gap-2"><AgentCharacter id="design" size={34}/>Design &amp; UX</span>
      <span className="ml-2 text-xs font-normal text-slate-300">{history.length} saved views</span>
    </summary>
    <div className="grid min-w-0 gap-3 px-4 pb-4 text-sm">
      <p className="text-slate-300">Visit any supported app page, including Finance, to scan it. The most recent view per screen and screen-size class stays in this browser. These checks flag possible issues for review.</p>
      <a className="text-xs font-medium underline underline-offset-4" href="https://github.com/malik-murray/levelup-platform/actions/workflows/levelup-qa.yml" target="_blank" rel="noopener noreferrer"><span className="inline-flex items-center gap-2"><AgentCharacter id="reliability" size={32}/>Automated mobile &amp; desktop QA reports</span></a>
      {notice && <p role="status">{notice}</p>}
      {entry ? <>
        <select aria-label="Reviewed view" className="min-h-11 w-full min-w-0 rounded-xl border border-white/20 bg-slate-900 px-2"
          value={id(entry)} onChange={e=>{select(e.target.value);setBrief('');}}>
          {history.map(r=><option key={id(r)} value={id(r)}>{id(r)} · {r.width}×{r.height} · {r.findings.length} flags</option>)}
        </select>
        <p className="text-xs text-slate-300">{new Date(entry.at).toLocaleString()} · {entry.pages} screens tall · {entry.findings.length} flags
          {entry.previous!==undefined && ' (previously '+entry.previous+')'}</p>
        {!entry.findings.length && <p>No flags. Try the main task with one hand and again using only the keyboard.</p>}
        {entry.findings.map(({rule,evidence},i)=>{
          const [severity,title,fix,test]=rules[rule];
          return <details key={id(entry)+rule} open={i===0} className="border-t border-white/10">
            <summary className="cursor-pointer py-3 font-semibold"><span className="mr-2 text-[#ffe066]">{severity}</span>{title}</summary>
            <p className="text-slate-300">{evidence}</p>
            <p className="my-2">{fix}</p>
            <p className="text-slate-300">Check · {test}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {route && <a href={route+(['structure','depth'].includes(rule)?'':'#design='+rule)} className={button+' inline-flex items-center'}>Review page</a>}
              <button type="button" className={button} onClick={()=>setBrief([id(entry),title,evidence,fix,test,'Preserve existing actions. Test mobile and desktop. Ask before merging or deploying.'].join('\n'))}>Prepare fix brief</button>
            </div>
          </details>;
        })}
        {brief && <label>Fix brief · select to copy<textarea className="mt-2 w-full rounded-xl bg-black/40 p-3" readOnly rows={7} onFocus={e=>e.target.select()} value={brief}/></label>}
        <details><summary className="cursor-pointer py-3 font-semibold">Check the overall feel</summary>
          <p>Start fresh. Can you name the next action in five seconds? Finish it, go back and check whether your place was preserved. Look for jumps, missing feedback and inconsistent spacing.</p>
        </details>
        <button className={button} type="button" onClick={()=>{
          try { localStorage.removeItem(key); window.dispatchEvent(new Event('design-clear')); setHistory([]); select(''); setBrief(''); } catch {setNotice('Could not clear saved scans.');}
        }}>Clear saved scans</button>
      </> : <p>Close this panel for a moment to scan the dashboard.</p>}
    </div>
  </details>,slot);
}


