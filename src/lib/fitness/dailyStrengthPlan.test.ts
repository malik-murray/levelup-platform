import { draftDailyStrength } from './dailyStrengthPlan';
import type { ExerciseWithRelations } from './types';
const row=(slug:string,equipment:string,difficulty:'beginner'|'intermediate'='beginner')=>({slug,name:slug,is_published:true,category:'strength',equipment:{slug:equipment},difficulty} as ExerciseWithRelations);
const catalog=[row('leg-press','machine'),row('incline-dumbbell-press','dumbbell','intermediate'),row('push-up','bodyweight'),row('seated-cable-row','cable'),row('leg-curl','machine'),row('dead-bug','bodyweight'),row('lateral-raise','dumbbell'),row('walking-lunge','bodyweight'),row('reverse-fly','dumbbell'),row('dumbbell-curl','dumbbell')];
test('a 60-minute gym plan uses six distinct published exercises with conservative sets',()=>{
    const plan=draftDailyStrength(catalog,'gym',60,'intermediate');
    expect(plan.map(x=>x.exercise.slug)).toEqual(['leg-press','incline-dumbbell-press','seated-cable-row','leg-curl','dead-bug','lateral-raise']);
    expect(plan.every(x=>x.sets===3)).toBe(true);
});
test('short and beginner workouts have fewer sets and respect difficulty',()=>{
    const plan=draftDailyStrength(catalog,'gym',20,'beginner');
    expect(plan.map(x=>x.exercise.slug)).toEqual(['leg-press','push-up','seated-cable-row']);
    expect(plan.every(x=>x.sets===2)).toBe(true);
});
test('home never silently uses gym equipment',()=>{
    expect(draftDailyStrength(catalog,'home',60,'intermediate').every(x=>x.exercise.equipment?.slug==='bodyweight')).toBe(true);
});
test('home dumbbell plan only uses bodyweight and dumbbells',()=>{
    const plan=draftDailyStrength(catalog,'home_dumbbells',60,'intermediate');
    expect(plan.length).toBe(6);
    expect(plan.every(x=>['bodyweight','dumbbell'].includes(x.exercise.equipment?.slug??''))).toBe(true);
});
test('unpublished or missing exercise and invalid duration fail rather than guessing',()=>{
    expect(()=>draftDailyStrength(catalog.filter(x=>x.slug!=='leg-press'),'gym',60,'intermediate')).toThrow();
    expect(()=>draftDailyStrength(catalog,'gym',0,'beginner')).toThrow();
    expect(()=>draftDailyStrength(catalog.map(x=>({...x,is_published:false})),'home',30,'beginner')).toThrow();
});
