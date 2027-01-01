'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getAuthenticatedUser, getServiceRoleSupabase } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { approvalPatch, DEV_SETTINGS, DEV_TASKS, TASK_FIELDS, VALID_UUID, type DevelopmentTask } from '@/lib/levelupos/development-agent';
const PAGE='/levelupos/development';
const value=(data:FormData,key:string)=>String(data.get(key)??'').trim();
export async function developmentAction(data:FormData) {
  const inCenter=value(data,'center')==='1';
  const resultPath=(result:string)=>inCenter?'/levelupos/chief-of-staff?view=work&result='+result:PAGE+'?result='+result;
  const auth=await getAuthenticatedUser();
  if(!auth) redirect('/login');
  if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full') redirect('/upgrade?app=levelupos');
  // Explicitly provisioned owner only. Clients have read grants but never direct writes.
  const userId=auth.user.id;
  const {data:settings,error:settingsError}=await auth.supabase.from(DEV_SETTINGS).select('enabled,updated_at').eq('user_id',userId).maybeSingle();
  if(!settings || settingsError) redirect(resultPath('unavailable'));
  const db=getServiceRoleSupabase();
  const action=value(data,'action');
  const now=new Date().toISOString();
  let result='invalid';
  if(action==='enable'||action==='pause'){
    const expected=value(data,'settings_version');
    const {data:changed,error}=await db.from(DEV_SETTINGS).update({enabled:action==='enable',updated_at:now})
      .eq('user_id',userId).eq('updated_at',expected).select('user_id').maybeSingle();
    result=error?'error':changed?'saved':'stale';
  } else if(action==='request'){
    const title=value(data,'title'),description=value(data,'description'),requestId=value(data,'request_id');
    if(title.length>0&&title.length<=180&&description.length>0&&description.length<=6000&&VALID_UUID.test(requestId)){
      const {error}=await db.from(DEV_TASKS).upsert({user_id:userId,dedupe_key:'request:'+requestId,title,description,status:'requested'},
        {onConflict:'user_id,dedupe_key',ignoreDuplicates:true});
      result=error?'error':'saved';
    }
  } else {
    const id=value(data,'id'),revision=Number(value(data,'revision'));
    if(VALID_UUID.test(id)&&Number.isSafeInteger(revision)&&revision>0){
      const {data:row,error}=await auth.supabase.from(DEV_TASKS).select(TASK_FIELDS).eq('user_id',userId).eq('id',id).maybeSingle();
      if(error) result='error';
      else if(row) {
        const task=row as unknown as DevelopmentTask;
        const patch=task.updated_at===value(data,'task_version')?approvalPatch(task,action,revision,value(data,'head_sha'),value(data,'response'),now):null;
        if(patch){
          // Compare-and-set all review-sensitive values, not only the task ID.
          let mutation=db.from(DEV_TASKS).update(patch).eq('user_id',userId).eq('id',id)
            .eq('revision',revision).eq('status',task.status).eq('updated_at',task.updated_at);
          if(action==='merge') mutation=mutation.eq('head_sha',task.head_sha!).eq('tests_passed',true);
          const {data:changed,error:writeError}=await mutation.select('id').maybeSingle();
          result=writeError?'error':changed?'saved':'stale';
        } else result='stale';
      }
    }
  }
  revalidatePath(PAGE);
  revalidatePath('/levelupos/chief-of-staff');
  redirect(resultPath(result));
}

