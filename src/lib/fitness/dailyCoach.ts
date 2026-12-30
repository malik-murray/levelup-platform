import type { FitnessUserProfile } from './profile';
import { hasUnreviewedLimitations } from './localPlanOptions';

export type DailyReadiness = 'unanswered' | 'ready' | 'low' | 'symptoms';
export type DailyActivity = 'strength' | 'basketball' | 'recovery';
export type DailyVenue = 'gym' | 'home' | 'home_dumbbells';
export type DailyCoachInput = {
    readiness: DailyReadiness;
    minutes: number;
    activity: DailyActivity;
    venue: DailyVenue;
    profile: Pick<FitnessUserProfile, 'injuries_limitations' | 'session_duration_minutes'>;
    hasScheduledWorkout: boolean;
    hasInProgressSession: boolean;
    trainedToday: boolean | null;
    reviewedPlan: boolean;
};
export type DailyCoachDecision = {
    title: string;
    detail: string;
    allowScheduledStart: boolean;
    allowStrengthDraft: boolean;
    needsPlanReview: boolean;
};

/** Guidance only; never changes the schedule or calls a model. */
export function dailyCoachDecision(input: DailyCoachInput): DailyCoachDecision {
    const blocked = (title: string, detail: string, needsPlanReview = false): DailyCoachDecision =>
        ({ title, detail, allowScheduledStart: false, allowStrengthDraft: false, needsPlanReview });
    if (input.readiness === 'symptoms') return blocked('Pause training', 'Do not push through new or worsening symptoms. Seek appropriate medical advice before resuming; log only activity already completed.');
    if (input.readiness === 'unanswered') return blocked('Check in to plan your day', 'Choose your readiness and available time.');
    if (input.hasInProgressSession) return blocked('Unfinished workout', 'Review your existing session rather than starting another. Stop if you feel unwell.');
    if (input.trainedToday === true) return blocked('Training logged today', 'Review your progress and recover. There is no need for another session just to fill the schedule.');
    if (input.trainedToday === null) return blocked('Training history could not be verified', 'Review your workout history before starting another session. Refresh this page to retry.');
    if (input.readiness === 'low' || input.activity === 'recovery') return blocked('Recovery day', 'Rest or select comfortable, familiar movement within your current ability. Record completed mobility and recovery in your wellness journal.');
    if (input.activity === 'basketball') return blocked('Basketball day', 'Keep time for a gradual warm-up and recovery. Record minutes played in your wellness journal; do not add strength training just to fill the schedule.');
    const limited = hasUnreviewedLimitations(input.profile.injuries_limitations);
    const scheduledFits = input.hasScheduledWorkout && input.minutes >= input.profile.session_duration_minutes;
    if (limited && !input.reviewedPlan) return blocked('Review your saved workout first', 'Your profile lists restrictions. Automatic exercise selection is paused; review your saved plan against your current restrictions and appropriate clearance.', scheduledFits);
    if (limited) return { title: 'Reviewed saved workout', detail: 'Automatic generation remains paused. Only follow a reviewed, suitable plan within your current restrictions.', allowScheduledStart: scheduledFits, allowStrengthDraft: false, needsPlanReview: scheduledFits };
    return {
        title: scheduledFits ? 'Ready for your scheduled workout' : 'Build a strength session for today',
        detail: scheduledFits ? 'Review your saved workout or draft a one-off alternative. Neither changes your program automatically.' : 'Preview a one-off gym or equipment-free home session within your available time. Your scheduled program stays intact.',
        allowScheduledStart: scheduledFits,
        allowStrengthDraft: Number.isInteger(input.minutes) && input.minutes >= 15 && input.minutes <= 60,
        needsPlanReview: false,
    };
}
