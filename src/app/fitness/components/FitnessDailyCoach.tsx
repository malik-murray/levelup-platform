'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { supabase } from '@auth/supabaseClient';
import { getPublishedExercises } from '@/lib/fitness/exercises';
import { getFitnessUserProfileForUser, type FitnessUserProfile } from '@/lib/fitness/profile';
import { createWorkoutPlanFromGeneratedPlan, getWorkoutPlanWithItems, listWorkoutPlansForUser } from '@/lib/fitness/workoutPlans';
import { dailyCoachDecision, type DailyActivity, type DailyReadiness, type DailyVenue } from '@/lib/fitness/dailyCoach';
import { draftDailyStrength } from '@/lib/fitness/dailyStrengthPlan';
import { hasUnreviewedLimitations } from '@/lib/fitness/localPlanOptions';
import FitnessWellnessJournal from './FitnessWellnessJournal';
import type { GeneratedWorkoutItem } from '@/lib/fitness/workoutGenerator';

type Props = {
    profile: FitnessUserProfile;
    hasScheduledWorkout: boolean;
    hasInProgressSession: boolean;
    trainedToday: boolean | null;
    children: (scheduledStartAllowed: boolean) => ReactNode;
};
const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};
const action = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-black hover:bg-amber-300 disabled:opacity-50';
const field = 'w-full min-h-11 rounded-lg border border-zinc-600 bg-zinc-900 p-2 text-sm text-white';

export default function FitnessDailyCoach({ profile, hasScheduledWorkout, hasInProgressSession, trainedToday, children }: Props) {
    const [readiness,setReadiness] = useState<DailyReadiness>('unanswered');
    const [activity,setActivity] = useState<DailyActivity>('strength');
    const [venue,setVenue] = useState<DailyVenue>(profile.equipment_access.includes('full_gym')?'gym':profile.equipment_access.includes('dumbbells')?'home_dumbbells':'home');
    const [minutes,setMinutes] = useState(Math.max(15,Math.min(60,profile.session_duration_minutes)));
    const [reviewedPlan,setReviewedPlan] = useState(false);
    const [draft,setDraft] = useState<{items:GeneratedWorkoutItem[]; key:string}|null>(null);
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState('');
    const [savedId,setSavedId] = useState<string|null>(null);
    const decision=dailyCoachDecision({readiness,activity,venue,minutes,profile,hasScheduledWorkout,hasInProgressSession,trainedToday,reviewedPlan});
    const key = `${today()}:${venue}:${minutes}:${readiness}:${activity}:${profile.updated_at}`;
    const activeDraft = decision.allowStrengthDraft && draft?.key===key ? draft.items : null;
    const reset=()=>{setReviewedPlan(false);setDraft(null);setError('');setSavedId(null);};
    async function generate() {
        if (busy || !decision.allowStrengthDraft) return;
        setBusy(true);setError('');setDraft(null);setSavedId(null);
        try {
            const {data:{user}}=await supabase.auth.getUser();
            if(!user || user.id!==profile.user_id) throw new Error('Sign in again to review a session.');
            const latest=await getFitnessUserProfileForUser(user.id,supabase);
            if(!latest || latest.updated_at!==profile.updated_at || hasUnreviewedLimitations(latest.injuries_limitations)) throw new Error('Review your current training profile before generating a workout.');
            const catalog=await getPublishedExercises(supabase);
            setDraft({items:draftDailyStrength(catalog,venue,minutes,latest.training_level),key});
        } catch(e) { setError(e instanceof Error?e.message:'Could not load the exercise catalog.'); }
        finally {setBusy(false);}
    }
    async function save() {
        if(busy || !activeDraft || !decision.allowStrengthDraft) return;
        setBusy(true);setError('');
        try {
            const {data:{user}}=await supabase.auth.getUser();
            if(!user || user.id!==profile.user_id) throw new Error('Sign in again to save your session.');
            const latest=await getFitnessUserProfileForUser(user.id,supabase);
            if(!latest || latest.updated_at!==profile.updated_at || hasUnreviewedLimitations(latest.injuries_limitations)) throw new Error('Your profile needs review. Refresh before saving a workout.');
            const name=`Daily coach · ${venue==='home_dumbbells'?'home dumbbells':venue} · ${minutes} min · ${today()}`;
            const existing=(await listWorkoutPlansForUser(user.id,supabase)).find(p=>p.name===name);
            if(existing){
                const saved=await getWorkoutPlanWithItems(existing.id,supabase);
                if(!saved?.items.length) throw new Error('A previous save is incomplete. Review it in Plans before retrying.');
                setSavedId(existing.id);
                return;
            }
            const plan=await createWorkoutPlanFromGeneratedPlan({
                userId:user.id, name, difficulty:latest.training_level, items:activeDraft,
                description:`One-off ${minutes}-minute strength session. Start with a gradual warm-up, allow rest between sets and finish with an easy cool-down. This does not replace your active program.`,
                muscleSlugs:[...new Set(activeDraft.map(i=>i.exercise.primary_muscle_group?.slug).filter((s):s is string=>!!s))],
            },supabase);
            setSavedId(plan.id);
        } catch(e) { setError(e instanceof Error?e.message:'Could not save your workout.'); }
        finally {setBusy(false);}
    }

    return <div className="space-y-3">
        <section className="rounded-xl border border-amber-500/40 bg-zinc-950 p-4 space-y-4">
            <header className="flex flex-wrap justify-between gap-2">
                <div><h2 className="font-semibold text-white">Fitness coach</h2><p className="mt-1 text-xs text-zinc-400">Today&apos;s check-in · local recommendations</p></div>
                <Link href="/fitness/settings/profile" className="text-sm text-amber-300 hover:underline">Training profile</Link>
            </header>
            <fieldset disabled={busy} className="space-y-3">
                <legend className="text-sm font-medium text-zinc-200 mb-2">How do you feel?</legend>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {([['ready','Ready'],['low','Low energy'],['symptoms','New or worsening symptoms']] as const).map(([value,label])=>
                        <button key={value} type="button" aria-pressed={readiness===value} onClick={()=>{reset();setReadiness(value);}}
                            className={`min-h-11 rounded-lg border px-2 py-2 text-xs font-medium ${readiness===value?'border-amber-400 bg-amber-400 text-black':'border-zinc-700 text-zinc-200 hover:border-amber-400'}`}>{label}</button>)}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="text-xs text-zinc-400">Activity<select value={activity} className={field} onChange={e=>{reset();setActivity(e.target.value as DailyActivity)}}><option value="strength">Strength</option><option value="basketball">Basketball</option><option value="recovery">Recovery</option></select></label>
                    <label className="text-xs text-zinc-400">Equipment<select value={venue} className={field} onChange={e=>{reset();setVenue(e.target.value as DailyVenue)}}><option value="gym">Gym</option><option value="home">Home (bodyweight)</option><option value="home_dumbbells">Home (dumbbells)</option></select></label>
                    <label className="text-xs text-zinc-400">Time (minutes)<input type="number" min={15} max={60} step={5} value={minutes} className={field} onChange={e=>{reset();setMinutes(Number(e.target.value));}}/></label>
                </div>
            </fieldset>
            <div aria-live="polite" className="rounded-lg bg-zinc-900 p-3">
                <p className="font-medium text-white">{decision.title}</p><p className="mt-1 text-sm text-zinc-300">{decision.detail}</p>
                {decision.needsPlanReview&&<label className="flex items-start gap-2 text-xs text-zinc-200 mt-3"><input type="checkbox" checked={reviewedPlan} onChange={e=>setReviewedPlan(e.target.checked)}/>I reviewed my saved workout against current restrictions and appropriate clearance.</label>}
            </div>
            {decision.allowStrengthDraft && !activeDraft && <button className={action} onClick={()=>void generate()} disabled={busy}> {busy?'Loading catalog…':'Preview today’s strength session'} </button>}
            {activeDraft && <div className="space-y-2">
                <h3 className="text-sm font-semibold text-white">Your {minutes}-minute session</h3>
                <p className="text-xs text-zinc-400">Warm up gradually, include rest, and cool down. Keep repetitions controlled and finish with time to spare.</p>
                {venue!=='gym'&&<p className="text-xs text-zinc-400">Home option; not a complete replacement for gym pulling exercises.</p>}
                <ul className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 px-3">
                    {activeDraft.map(item=><li key={item.exercise.slug} className="py-2 text-sm"><p className="font-medium text-white">{item.exercise.name}</p><p className="text-xs text-zinc-400">{item.sets} sets · {item.repRange} · {item.restSeconds}s rest</p></li>)}
                </ul>
                {savedId ? <Link href={`/fitness/plans/${savedId}`} className={action}>Open saved workout</Link> : <button className={action} disabled={busy} onClick={()=>void save()}>{busy?'Saving…':'Save workout for review'}</button>}
                <p className="text-xs text-zinc-400">Saving creates a normal workout plan; it does not change your training schedule or mark anything complete.</p>
            </div>}
            {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
            <div className="grid grid-cols-2 gap-2 text-xs">
                <Link className="rounded-lg border border-zinc-700 p-3 text-amber-300" href="/fitness/metrics?date=today">Sleep, water &amp; weight</Link>
                <Link className="rounded-lg border border-zinc-700 p-3 text-amber-300" href="/fitness/meals?add=true">Log nutrition</Link>
                <Link className="rounded-lg border border-zinc-700 p-3 text-amber-300" href="/fitness/workouts">Quick log exercises</Link>
                <Link className="rounded-lg border border-zinc-700 p-3 text-amber-300" href="/fitness/progress">Training progress</Link>
            </div>
            <p className="text-xs text-zinc-500">Check-in choices are temporary; saved plans and activity/metric logs are stored in your account.</p>
        </section>
        {children(decision.allowScheduledStart)}
        <FitnessWellnessJournal userId={profile.user_id} strengthTarget={profile.days_per_week}/>
    </div>;
}
