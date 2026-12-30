export type LocalPlanProfile = { training_level?: unknown; session_duration_minutes?: unknown; injuries_limitations?: unknown; equipment_access?: unknown; goals?: unknown };
type LocalOptions = { difficulty: 'beginner' | 'intermediate' | 'advanced'; count: number; equipmentSlugs: string[]; muscleSlugs: string[] };
/** Only explicit no-limitation answers permit automatic generation. */
export function hasUnreviewedLimitations(value: unknown): boolean {
    return value != null && (typeof value !== 'string' || !/^(|none|no injuries|no limitations|n\/a|not applicable)$/i.test(value.trim()));
}
export function localPlanOptions(profile: LocalPlanProfile): { options: LocalOptions } | { error: string } {
    // Free text medical limitations cannot safely be interpreted by the catalog.
    if (hasUnreviewedLimitations(profile.injuries_limitations)) {
        return {error:'Review your injury or limitation with a qualified professional before using automatic plan generation. Select a suitable workout manually.'};
    }
    const level = profile.training_level;
    const difficulty = level === 'advanced' || level === 'intermediate' ? level : 'beginner';
    const minutes = typeof profile.session_duration_minutes === 'number' && Number.isFinite(profile.session_duration_minutes) ? profile.session_duration_minutes : 30;
    const equipment = Array.isArray(profile.equipment_access) ? profile.equipment_access.filter((v): v is string => typeof v === 'string').map(v => v.trim().toLowerCase().replace(/\s+/g,'-')).filter(Boolean) : [];
    // Empty equipment must never mean unrestricted access.
    const equipmentSlugs = [...new Set(['bodyweight', ...equipment])];
    return {options:{difficulty,count:Math.min(6,Math.max(4,Math.floor(minutes/8))),equipmentSlugs,muscleSlugs:[]}};
}
