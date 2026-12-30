export type LocalPlanProfile = { training_level?: unknown; session_duration_minutes?: unknown; injuries_limitations?: unknown; equipment_access?: unknown; goals?: unknown };
type LocalOptions = { difficulty: 'beginner' | 'intermediate' | 'advanced'; count: number; equipmentSlugs: string[]; muscleSlugs: string[] };
export function localPlanOptions(profile: LocalPlanProfile): { options: LocalOptions } | { error: string } {
    // Free text medical limitations cannot safely be interpreted by the catalog.
    if (typeof profile.injuries_limitations === 'string' && !/^(|none|no injuries|no limitations|n\/a|not applicable)$/i.test(profile.injuries_limitations.trim())) {
        return {error:'Review your injury or limitation with a qualified professional before using automatic plan generation. Select a suitable workout manually.'};
    }
    if (profile.injuries_limitations != null && typeof profile.injuries_limitations !== 'string') return {error:'Invalid limitation information.'};
    const level = profile.training_level;
    const difficulty = level === 'advanced' || level === 'intermediate' ? level : 'beginner';
    const minutes = typeof profile.session_duration_minutes === 'number' && Number.isFinite(profile.session_duration_minutes) ? profile.session_duration_minutes : 30;
    const equipment = Array.isArray(profile.equipment_access) ? profile.equipment_access.filter((v): v is string => typeof v === 'string').map(v => v.trim().toLowerCase().replace(/\s+/g,'-')).filter(Boolean) : [];
    // Empty equipment must never mean unrestricted access.
    const equipmentSlugs = [...new Set(['bodyweight', ...equipment])];
    return {options:{difficulty,count:Math.min(6,Math.max(4,Math.floor(minutes/8))),equipmentSlugs,muscleSlugs:[]}};
}
