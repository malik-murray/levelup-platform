import type { ExerciseWithRelations } from './types';
import type { GeneratedWorkoutItem } from './workoutGenerator';
import type { DailyVenue } from './dailyCoach';
import type { FitnessTrainingLevel } from './profile';

type Slot = { slugs: string[]; reps: string; rest: number };
const gym: Slot[] = [
    {slugs:['leg-press'], reps:'8–12 reps', rest:90},
    {slugs:['incline-dumbbell-press','push-up'], reps:'8–12 reps', rest:90},
    {slugs:['seated-cable-row','lat-pulldown'], reps:'8–12 reps', rest:90},
    {slugs:['leg-curl'], reps:'10–12 reps', rest:75},
    {slugs:['dead-bug'], reps:'6–10 reps per side', rest:45},
    {slugs:['lateral-raise'], reps:'10–15 reps', rest:60},
];
const home: Slot[] = [
    {slugs:['walking-lunge'], reps:'6–10 reps per side', rest:60},
    {slugs:['push-up'], reps:'6–12 reps', rest:60},
    {slugs:['dead-bug'], reps:'6–10 reps per side', rest:45},
];
const homeDumbbells: Slot[] = [
    {slugs:['walking-lunge'], reps:'6–10 reps per side', rest:60},
    {slugs:['push-up'], reps:'6–12 reps', rest:60},
    {slugs:['reverse-fly'], reps:'10–15 reps', rest:60},
    {slugs:['dead-bug'], reps:'6–10 reps per side', rest:45},
    {slugs:['dumbbell-curl'], reps:'10–12 reps', rest:60},
    {slugs:['lateral-raise'], reps:'10–15 reps', rest:60},
];
const rank = {beginner:0, intermediate:1, advanced:2, all_levels:0};
/** Stable, published-catalog-only conservative starter sessions. Never assumes a weight. */
export function draftDailyStrength(catalog: ExerciseWithRelations[], venue: DailyVenue, minutes: number, level: FitnessTrainingLevel): GeneratedWorkoutItem[] {
    if (!Number.isInteger(minutes) || minutes < 15 || minutes > 60) throw new Error('Choose 15–60 minutes.');
    const slots = venue === 'gym' ? gym : venue === 'home_dumbbells' ? homeDumbbells : home;
    const count = Math.min(slots.length, minutes >= 55 ? 6 : minutes >= 40 ? 5 : minutes >= 25 ? 4 : 3);
    const sets = minutes >= 40 ? 3 : 2;
    const bySlug = new Map(catalog.map(ex => [ex.slug,ex]));
    const chosen = slots.slice(0,count).map(slot=>{
        const exercise=slot.slugs.map(slug=>bySlug.get(slug)).find(ex=>ex && ex.is_published && ex.category==='strength' && rank[ex.difficulty]<=rank[level] && (venue==='gym' || ex.equipment?.slug==='bodyweight' || (venue==='home_dumbbells' && ex.equipment?.slug==='dumbbell')));
        if (!exercise) throw new Error('A required exercise is unavailable in the published catalog. Choose a reviewed plan manually.');
        return {exercise, category:'strength' as const, sets, repRange:slot.reps, restSeconds:slot.rest, note:'Comfortable, controlled effort; leave 2–3 reps in reserve. Skip any movement you cannot perform comfortably.'};
    });
    return chosen;
}
