'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@auth/supabaseClient';
import { wellnessDay, wellnessTotals, parseWellnessMinutes } from '@/lib/fitness/wellnessJournal';

type JournalRow = {
    log_date:string;
    basketball_minutes:number|null;
    mobility_minutes:number|null;
    recovery_minutes:number|null;
    supplement_notes:string|null;
    recovery_notes:string|null;
};
type Fields = {basketball:string;mobility:string;recovery:string;supplements:string;notes:string};
const blank:Fields={basketball:'',mobility:'',recovery:'',supplements:'',notes:''};
const inputClass='min-h-11 w-full rounded-lg border border-zinc-700 bg-zinc-900 p-2 text-sm text-zinc-100';
function fields(row?:JournalRow):Fields{
    return row?{basketball:row.basketball_minutes?.toString()??'',mobility:row.mobility_minutes?.toString()??'',recovery:row.recovery_minutes?.toString()??'',supplements:row.supplement_notes??'',notes:row.recovery_notes??''}:blank;
}
export default function FitnessWellnessJournal({userId,strengthTarget}:{userId:string;strengthTarget:number}){
    const [date,setDate]=useState(()=>wellnessDay());
    const [strengthCount,setStrengthCount]=useState<number|null>(null);
    const [rows,setRows]=useState<JournalRow[]>([]);
    const [values,setValues]=useState<Fields>(blank);
    const [loading,setLoading]=useState(true);
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState('');
    const [saved,setSaved]=useState(false);
    const [available,setAvailable]=useState(false);
    useEffect(()=>{
        let cancelled=false;
        async function load(){
            setLoading(true);setAvailable(false);setError('');setSaved(false);
            try{
                const {data:{user}}=await supabase.auth.getUser();
                if(!user||user.id!==userId)throw new Error('Sign in again to view your journal.');
                const start=new Date();start.setDate(start.getDate()-6);
                const result=await supabase.from('fitness_daily_wellness_logs').select('log_date,basketball_minutes,mobility_minutes,recovery_minutes,supplement_notes,recovery_notes').eq('user_id',user.id).gte('log_date',wellnessDay(start)).lte('log_date',wellnessDay()).order('log_date',{ascending:false});
                if(result.error)throw new Error('Daily journal is unavailable. Existing workout, meal and metric logs remain accessible.');
                const first=new Date(start);first.setHours(0,0,0,0);
                const end=new Date();end.setDate(end.getDate()+1);end.setHours(0,0,0,0);
                const strength=await supabase.from('fitness_workout_sessions').select('id,fitness_workout_session_items!inner(category)',{head:true,count:'exact'}).eq('user_id',user.id).eq('status','completed').eq('fitness_workout_session_items.category','strength').gte('started_at',first.toISOString()).lt('started_at',end.toISOString());
                if(cancelled)return;
                setStrengthCount(strength.error?null:strength.count);
                const data=(result.data??[]) as JournalRow[];
                setRows(data);setValues(fields(data.find(row=>row.log_date===date)));setAvailable(true);
            } catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Journal unavailable.');}
            finally{if(!cancelled)setLoading(false);}
        }
        void load();return()=>{cancelled=true;};
    },[userId,date]);
    const assign=(key:keyof Fields,value:string)=>{setSaved(false);setValues(v=>({...v,[key]:value}));};
    async function save(e:React.FormEvent){
        e.preventDefault();if(busy||loading||!available)return;
        setBusy(true);setError('');setSaved(false);
        try{
            const {data:{user}}=await supabase.auth.getUser();
            if(!user||user.id!==userId)throw new Error('Sign in again to save your journal.');
            const row:JournalRow={log_date:date,basketball_minutes:parseWellnessMinutes(values.basketball),mobility_minutes:parseWellnessMinutes(values.mobility),recovery_minutes:parseWellnessMinutes(values.recovery),supplement_notes:values.supplements.trim()||null,recovery_notes:values.notes.trim()||null};
            const result=await supabase.from('fitness_daily_wellness_logs').upsert({...row,user_id:user.id,updated_at:new Date().toISOString()},{onConflict:'user_id,log_date'}).select('log_date,basketball_minutes,mobility_minutes,recovery_minutes,supplement_notes,recovery_notes').single();
            if(result.error||!result.data)throw new Error('Unable to save journal. Your input is still here; try again.');
            setRows(previous=>[result.data as JournalRow,...previous.filter(item=>item.log_date!==date)]);setSaved(true);
        }catch(e){setError(e instanceof Error?e.message:'Unable to save journal.');}finally{setBusy(false);}
    }
    const previous=new Date();previous.setDate(previous.getDate()-6);
    const totals=wellnessTotals(rows);
    return <section className="rounded-xl border border-zinc-700 bg-zinc-950 p-4 space-y-3">
        <h2 className="font-semibold text-white">Wellness journal</h2>
        {loading?<p role="status" className="text-sm text-zinc-400">Loading journal…</p>:available&&<>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded-lg bg-zinc-900 p-2"><p className="text-lg font-semibold text-white">{strengthCount===null?'—':`${strengthCount}/${strengthTarget}`}</p><p className="text-zinc-400">Strength sessions</p></div>
                <div className="rounded-lg bg-zinc-900 p-2"><p className="text-lg font-semibold text-white">{totals.basketballDays}</p><p className="text-zinc-400">Basketball days</p></div>
                <div className="rounded-lg bg-zinc-900 p-2"><p className="text-lg font-semibold text-white">{totals.mobilityMinutes}</p><p className="text-zinc-400">Mobility min</p></div>
                <div className="rounded-lg bg-zinc-900 p-2"><p className="text-lg font-semibold text-white">{totals.recoveryMinutes}</p><p className="text-zinc-400">Recovery min</p></div>
            </div>
            <p className="text-xs text-zinc-500">Last 7 days · recorded activity only</p>
            <form className="space-y-3" onSubmit={save}>
                <label className="block text-xs text-zinc-400">Journal date<input className={inputClass} type="date" value={date} min={wellnessDay(previous)} max={wellnessDay()} disabled={busy} required onChange={e=>{if(e.target.value)setDate(e.target.value)}}/></label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {([['basketball','Basketball (min)'],['mobility','Mobility (min)'],['recovery','Recovery (min)']] as const).map(([id,label])=><label key={id} className="text-xs text-zinc-400">{label}<input className={inputClass} type="number" min="0" max="1440" step="1" value={values[id]} onChange={e=>assign(id,e.target.value)} disabled={busy}/></label>)}
                </div>
                <label className="block text-xs text-zinc-400">Vitamins &amp; supplements taken<textarea className={inputClass} rows={2} maxLength={1000} value={values.supplements} onChange={e=>assign('supplements',e.target.value)} disabled={busy}/></label>
                <label className="block text-xs text-zinc-400">Recovery notes<textarea className={inputClass} rows={2} maxLength={1000} value={values.notes} onChange={e=>assign('notes',e.target.value)} disabled={busy}/></label>
                <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">{busy?'Saving…':'Save journal'}</button>
                {saved&&<p role="status" className="text-sm text-emerald-300">Saved to your account.</p>}
                <p className="text-xs text-zinc-500">Record completed activity only. This journal does not prescribe supplements or mark strength training complete.</p>
            </form>
        </>}
        {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
    </section>;
}