import type {SupabaseClient} from '@supabase/supabase-js';
export async function readWorkRegistry(db:SupabaseClient,userId:string) {
 const [work,locks]=await Promise.all([
  db.from('levelupos_work_registry').select('id,title,agent,status,priority,pr_number,next_action,depends_on,updated_at',{count:'exact'}).eq('user_id',userId).not('status','in','(completed,cancelled)').order('priority').order('updated_at',{ascending:false}).limit(50),
  db.from('levelupos_work_leases').select('work_id,resource,expires_at,heartbeat_at',{count:'exact'}).eq('user_id',userId).order('expires_at').limit(100)
 ]);

 return {work,locks,now:Date.now()};
}
