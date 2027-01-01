import { dailyCoachDecision, type DailyCoachInput } from './dailyCoach';
const base:DailyCoachInput={readiness:'ready',activity:'strength',venue:'gym',minutes:60,profile:{injuries_limitations:null,session_duration_minutes:45},hasScheduledWorkout:true,hasInProgressSession:false,trainedToday:false,reviewedPlan:false};
test('gym session draft and scheduled start are available after a ready check-in',()=>expect(dailyCoachDecision(base)).toMatchObject({allowScheduledStart:true,allowStrengthDraft:true}));
test('unanswered, symptoms, low readiness and completed training never generate new workouts',()=>{
    for(const patch of [{readiness:'unanswered'},{readiness:'symptoms'},{readiness:'low'},{trainedToday:true},{hasInProgressSession:true},{trainedToday:null},{activity:'basketball'},{activity:'recovery'}] as Partial<DailyCoachInput>[]) expect(dailyCoachDecision({...base,...patch})).toMatchObject({allowScheduledStart:false,allowStrengthDraft:false});
});
test('short time prompts a draft, not the scheduled workout',()=>expect(dailyCoachDecision({...base,minutes:20})).toMatchObject({allowScheduledStart:false,allowStrengthDraft:true}));
test('off-schedule strength is explicitly available, not an automatic schedule edit',()=>expect(dailyCoachDecision({...base,hasScheduledWorkout:false})).toMatchObject({allowScheduledStart:false,allowStrengthDraft:true}));
test('profile restriction blocks generation even after a saved plan is reviewed',()=>{
    const limited={...base,profile:{...base.profile,injuries_limitations:'synthetic limitation'}};
    expect(dailyCoachDecision(limited)).toMatchObject({allowScheduledStart:false,allowStrengthDraft:false,needsPlanReview:true});
    expect(dailyCoachDecision({...limited,reviewedPlan:true})).toMatchObject({allowScheduledStart:true,allowStrengthDraft:false});
});
