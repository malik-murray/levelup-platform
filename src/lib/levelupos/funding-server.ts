import type { SupabaseClient } from '@supabase/supabase-js';
import { parseFundingOpportunity,parseFundingRun,summarizeFunding,type FundingOpportunity,type FundingRun } from './funding';
const fields='program_key,title,sponsor,category,funding_type,availability,eligibility,award_description,deadline,source_url,checked_at,fit_score,reason,requirements,blockers,next_step,review_status';
export async function readFunding(supabase:SupabaseClient,userId:string):Promise<{opportunities:FundingOpportunity[];latest:FundingRun|null;total:number}> {
    const [rows,run]=await Promise.all([
        supabase.from('levelupos_funding_opportunities').select(fields,{count:'exact'}).eq('user_id',userId).order('fit_score',{ascending:false}).order('program_key').limit(100),
        supabase.from('levelupos_funding_runs').select('run_date,checked_at,status,reviewed,added,refreshed,rejected,unresolved,coverage').eq('user_id',userId).order('run_date',{ascending:false}).limit(1).maybeSingle()
    ]);
    if(rows.error||run.error)throw new Error('Funding feed unavailable.');
    const opportunities=(rows.data??[]).map(parseFundingOpportunity);
    const latest=parseFundingRun(run.data);
    if(opportunities.some(x=>!x)||(run.data&&!latest))throw new Error('Invalid funding feed.');
    return {opportunities:opportunities as FundingOpportunity[],latest,total:rows.count??opportunities.length};
}
export async function readFundingPreview(supabase:SupabaseClient,userId:string) {
    const {opportunities,latest,total}=await readFunding(supabase,userId);
    return summarizeFunding(opportunities,latest,total);
}
