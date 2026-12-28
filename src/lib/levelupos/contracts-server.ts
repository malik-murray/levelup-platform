import type {SupabaseClient} from '@supabase/supabase-js';
import {parseContractOpportunity,parseContractRun,summarizeContracts,type ContractOpportunity,type ContractRun} from './contracts';
const fields='contract_key,notice_id,title,buyer,jurisdiction,category,notice_type,availability,source_status,eligibility,published_value,deadline,deadline_details,source_url,checked_at,fit_score,reason,requirements,blockers,next_step,review_status';
export async function readContracts(supabase:SupabaseClient,userId:string):Promise<{opportunities:ContractOpportunity[];latest:ContractRun|null;total:number}>{
 const [rows,run]=await Promise.all([
  supabase.from('levelupos_contract_opportunities').select(fields,{count:'exact'}).eq('user_id',userId).order('fit_score',{ascending:false}).order('contract_key').limit(100),
  supabase.from('levelupos_contract_runs').select('run_date,checked_at,status,reviewed,added,refreshed,rejected,unresolved,coverage').eq('user_id',userId).order('run_date',{ascending:false}).limit(1).maybeSingle()
 ]);
 if(rows.error||run.error)throw new Error('Contract feed unavailable.');
 const opportunities=(rows.data??[]).map(parseContractOpportunity),latest=parseContractRun(run.data);
 if(opportunities.some(x=>!x)||(run.data&&!latest))throw new Error('Invalid contract feed.');
 return {opportunities:opportunities as ContractOpportunity[],latest,total:rows.count??opportunities.length};
}
export async function readContractPreview(supabase:SupabaseClient,userId:string){
 const {opportunities,latest,total}=await readContracts(supabase,userId);
 return summarizeContracts(opportunities,latest,total);
}
