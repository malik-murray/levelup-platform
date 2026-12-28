import type {SupabaseClient} from '@supabase/supabase-js';
import {fields,type Application} from './career-applications';
export async function readApplications(db:SupabaseClient,userId:string,limit=200){
 const r=await db.from('levelupos_career_applications').select(fields,{count:'exact'}).eq('user_id',userId).order('updated_at',{ascending:false}).limit(limit);
 if(r.error)throw Error('Application tracker unavailable.');
 return {applications:(r.data??[]) as Application[],total:r.count??r.data?.length??0};
}
