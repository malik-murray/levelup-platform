import type { SupabaseClient } from '@supabase/supabase-js';
import type { FitnessEquipmentAccess, FitnessUserProfile } from './profile';
import {
    generateCardioBlock,
    generateStretchCooldown,
    generateWorkoutPlanFromCatalog,
    type GeneratedWorkoutItem,
    type WorkoutDifficulty,
} from './workoutGenerator';
import {
    addWorkoutPlanItem,
    createWorkoutPlanFromGeneratedPlan,
    getWorkoutPlanWithItems,
    listWorkoutPlansForUser,
    type WorkoutPlanWithItems,
} from './workoutPlans';
import { activateProgramForUser } from './programEngine';
import { getPublishedExercises } from './exercises';
import { resolveEquipmentSlugsForAccess } from './equipmentMapping';
import { EQUIPMENT_OPTIONS } from './profileFormOptions';
import { hasUnreviewedLimitations } from './localPlanOptions';

function mapTrainingLevelToDifficulty(level: FitnessUserProfile['training_level']): WorkoutDifficulty {
    if (level === 'advanced') return 'advanced';
    if (level === 'intermediate') return 'intermediate';
    return 'beginner';
}

function pickMusclesFromProfile(profile: FitnessUserProfile): string[] {
    const set = new Set<string>();

    // Baseline: full-body fundamentals.
    ['quads', 'glutes', 'chest', 'upper-back', 'core'].forEach((m) => set.add(m));

    if (profile.goals.includes('strength')) {
        ['hamstrings', 'shoulders'].forEach((m) => set.add(m));
    }
    if (profile.goals.includes('muscle_gain')) {
        ['lats', 'biceps', 'triceps'].forEach((m) => set.add(m));
    }
    if (profile.goals.includes('better_cardio') || profile.goals.includes('muscle_endurance')) {
        ['calves', 'core'].forEach((m) => set.add(m));
    }
    if (profile.goals.includes('fat_loss')) {
        ['quads', 'hamstrings', 'core'].forEach((m) => set.add(m));
    }

    // Fewer weekly days -> prioritize core full-body essentials.
    if (profile.days_per_week <= 2) {
        return ['quads', 'glutes', 'chest', 'upper-back', 'core'];
    }

    return [...set];
}

function pickExerciseCount(profile: FitnessUserProfile): number {
    if (profile.session_duration_minutes <= 35) return 4;
    if (profile.session_duration_minutes <= 50) return 5;
    return 6;
}

function buildPlanName(profile: FitnessUserProfile): string {
    const level = profile.training_level.charAt(0).toUpperCase() + profile.training_level.slice(1);
    return `${level} Personalized Starter Plan`;
}

/** Short label for an equipment set, used to suffix regenerated plan names so variants don't collide. */
function buildEquipmentLabel(equipmentAccess: FitnessEquipmentAccess[]): string {
    if (equipmentAccess.length === 1) {
        const label = EQUIPMENT_OPTIONS.find((o) => o.value === equipmentAccess[0])?.label;
        if (label) return label;
    }
    const labels = equipmentAccess
        .map((value) => EQUIPMENT_OPTIONS.find((o) => o.value === value)?.label)
        .filter((label): label is string => Boolean(label));
    if (labels.length === 0) return 'Custom equipment';
    if (labels.length <= 2) return labels.join(' + ');
    return `${labels.slice(0, 2).join(' + ')} + more`;
}

function buildPlanDescription(profile: FitnessUserProfile): string {
    const goalLabels = profile.goals
        .map((g) =>
            ({
                fat_loss: 'fat loss',
                muscle_gain: 'muscle gain',
                strength: 'strength',
                general_fitness: 'general fitness',
                better_cardio: 'better cardio',
                muscle_endurance: 'muscle endurance',
            }[g])
        )
        .join(', ');
    return `Auto-generated from onboarding profile: ${profile.days_per_week} days/week, ${profile.session_duration_minutes} min/session, goals: ${goalLabels}.`;
}

/**
 * Generates a single tailored starter plan from onboarding profile.
 * Deterministic rules only; no AI, unless AI items are supplied and no equipment
 * override is requested (see below).
 */
export async function generatePersonalizedStarterPlanForUser(
    userId: string,
    profile: FitnessUserProfile,
    options?: {
        aiItems?: Array<{ exercise_slug: string; sets: number; rep_range: string; rest_seconds: number; note?: string | null }>;
        /** Regenerate for a different equipment context (e.g. home vs. gym) instead of the profile's saved equipment. */
        equipmentOverride?: FitnessEquipmentAccess[];
    },
    supabase?: SupabaseClient
): Promise<WorkoutPlanWithItems> {
    // The catalog fallback must enforce the same restrictions as the local API.
    if (hasUnreviewedLimitations(profile.injuries_limitations)) {
        throw new Error('Automatic workout generation is paused for your current limitations. Review your training profile and choose a suitable plan manually.');
    }
    const isEquipmentRegeneration = options?.equipmentOverride !== undefined;
    const equipmentAccess = options?.equipmentOverride ?? profile.equipment_access;
    const equipmentSlugs = resolveEquipmentSlugsForAccess(equipmentAccess);
    const planName = isEquipmentRegeneration
        ? `${buildPlanName(profile)} — ${buildEquipmentLabel(equipmentAccess)}`
        : buildPlanName(profile);

    if (!isEquipmentRegeneration) {
        // Idempotent for repeated onboarding-completion CTA clicks (no equipment override).
        const existingPlans = await listWorkoutPlansForUser(userId, supabase);
        const existingStarter = existingPlans.find((p) => p.name === planName);
        if (existingStarter) {
            await activateProgramForUser({
                userId,
                planId: existingStarter.id,
                trainingWeekdays: profile.training_weekdays,
                trainingLevel: profile.training_level,
                supabase,
            });
            return {
                ...existingStarter,
                items: [],
            };
        }
    }

    const difficulty = mapTrainingLevelToDifficulty(profile.training_level);
    const muscleSlugs = pickMusclesFromProfile(profile);
    const count = pickExerciseCount(profile);
    let generatedItems: GeneratedWorkoutItem[] = [];
    // Explicit equipment regeneration always uses the catalog path so the equipment
    // filter applies — AI-suggested items bypass that filter entirely.
    const aiItems = isEquipmentRegeneration ? [] : options?.aiItems ?? [];
    if (aiItems.length > 0) {
        const exercises = await getPublishedExercises(supabase);
        const bySlug = new Map(exercises.map((ex) => [ex.slug, ex]));
        generatedItems = aiItems
            .map((item): GeneratedWorkoutItem | null => {
                const exercise = bySlug.get(item.exercise_slug);
                if (!exercise) return null;
                const row: GeneratedWorkoutItem = {
                    exercise,
                    sets: Math.min(6, Math.max(2, item.sets)),
                    repRange: item.rep_range,
                    restSeconds: Math.min(180, Math.max(30, item.rest_seconds)),
                };
                if (item.note != null && item.note !== '') {
                    row.note = item.note;
                }
                return row;
            })
            .filter((item): item is GeneratedWorkoutItem => item !== null);
    }
    if (generatedItems.length === 0) {
        generatedItems = await generateWorkoutPlanFromCatalog(
            {
                muscleSlugs,
                equipmentSlugs,
                difficulty,
                count,
                publishedOnly: true,
            },
            supabase,
            difficulty,
            true
        );
    }

    if (generatedItems.length === 0) {
        throw new Error('Could not generate a plan from your profile yet. Try updating equipment or goals.');
    }

    const dayCount = Math.min(7, Math.max(1, profile.days_per_week));
    const created = await createWorkoutPlanFromGeneratedPlan(
        {
            userId,
            name: planName,
            description: buildPlanDescription(profile),
            muscleSlugs,
            difficulty,
            items: generatedItems,
            dayCount,
        },
        supabase
    );

    await addCardioAndStretchBlocks(created.id, profile, dayCount, equipmentSlugs, supabase);

    await activateProgramForUser({
        userId,
        planId: created.id,
        trainingWeekdays: profile.training_weekdays,
        trainingLevel: profile.training_level,
        supabase,
    });

    const withExtras = await getWorkoutPlanWithItems(created.id, supabase);
    return withExtras ?? created;
}

/**
 * Adds a cardio block (if the profile's goals/training style call for it) and a stretch
 * cooldown to every day of a newly generated plan. Additive only — does not touch the
 * resistance-training item generation above.
 */
async function addCardioAndStretchBlocks(
    planId: string,
    profile: FitnessUserProfile,
    dayCount: number,
    equipmentSlugs: string[] | undefined,
    supabase?: SupabaseClient
): Promise<void> {
    const wantsCardio =
        profile.goals.includes('better_cardio') || profile.preferred_training_style === 'cardio_focused';

    if (wantsCardio) {
        const cardioBlock = await generateCardioBlock({
            sessionDurationMinutes: profile.session_duration_minutes,
            equipmentSlugs,
            supabase,
        });
        if (cardioBlock) {
            await addWorkoutPlanItem(
                planId,
                {
                    exerciseSlug: cardioBlock.exercise.slug,
                    day_index: dayCount,
                    category: 'cardio',
                    target_duration_seconds: cardioBlock.durationSeconds,
                    cardio_type: cardioBlock.cardioType,
                },
                supabase
            );
        }
    }

    const stretchItems = await generateStretchCooldown({ supabase, count: 2, equipmentSlugs });
    for (let day = 1; day <= dayCount; day++) {
        for (const stretchItem of stretchItems) {
            await addWorkoutPlanItem(
                planId,
                {
                    exerciseSlug: stretchItem.exercise.slug,
                    day_index: day,
                    category: 'stretch',
                    target_duration_seconds: stretchItem.durationSeconds,
                    target_rounds: stretchItem.rounds,
                },
                supabase
            );
        }
    }
}
