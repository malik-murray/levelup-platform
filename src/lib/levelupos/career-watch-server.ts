import type { SupabaseClient } from '@supabase/supabase-js';
import { CAREER_SOURCE, parseCareerDigest, parseCareerOpportunity, type CareerWatch } from './career-watch';

/** Caller supplies a verified user-scoped Supabase session. Never use service role for UI reads. */
export async function readCareerWatch(supabase: SupabaseClient, userId: string, limit = 20): Promise<CareerWatch> {
    const [digest, opportunities] = await Promise.all([
        supabase.from('career_digests').select('run_date,items')
            .eq('user_id', userId).eq('items->>source', CAREER_SOURCE)
            .order('run_date', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('career_opportunities').select('usajobs_id,job,analysis,score,status,deadline', { count: 'exact' })
            .eq('user_id', userId).eq('job->>source', CAREER_SOURCE)
            .gte('deadline', new Date().toISOString()).not('status', 'in', '(denied,rejected,withdrawn)')
            .order('score', { ascending: false, nullsFirst: false }).order('deadline', { ascending: true }).order('usajobs_id')
            .limit(limit),
    ]);
    if (digest.error || opportunities.error) throw new Error('Career watch unavailable.');
    const jobs = (opportunities.data ?? []).flatMap(row => {
        const job = parseCareerOpportunity(row);
        return job ? [job] : [];
    });
    // A malformed row is not a qualified job. Counts refer to loaded validated rows
    // unless the whole returned result is valid, in which case total is the DB count.
    return { latest: parseCareerDigest(digest.data), jobs,
        total: jobs.length === (opportunities.data ?? []).length ? opportunities.count ?? jobs.length : jobs.length };
}
