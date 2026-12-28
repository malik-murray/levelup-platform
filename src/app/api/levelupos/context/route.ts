import {NextRequest,NextResponse} from 'next/server';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import {CONTEXT_FIELDS,validScope} from '@/lib/levelupos/agent-context';
export const dynamic='force-dynamic';
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function PATCH(request:NextRequest) {
    try {
        const auth=await getAuthenticatedUser(request);
        if(!auth)return json({error:'Sign in required.'},401);
        if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')return json({error:'Full access required.'},403);
        const b=await request.json();
        if(!validScope(b?.scope)||!['save','accept','dismiss'].includes(b?.action))return json({error:'Invalid context action.'},400);
        const {data:current,error:readError}=await auth.supabase.from('levelupos_agent_context').select(CONTEXT_FIELDS).eq('user_id',auth.user.id).eq('scope',b.scope).maybeSingle();
        if(readError)return json({error:'Context unavailable.'},503);
        if((current?.updated_at??null)!==b.expectedUpdatedAt)return json({error:'Context changed. Refresh before editing.'},409);
        const stamp=new Date().toISOString();
        if(b.action==='dismiss'){
            if(!current?.suggested_at||current.suggested_at!==b.expectedSuggestedAt)return json({error:'Suggestion changed. Refresh to review.'},409);
            const {data,error}=await auth.supabase.from('levelupos_agent_context').update({suggested_notes:null,suggested_at:null,updated_at:stamp}).eq('user_id',auth.user.id).eq('scope',b.scope).eq('updated_at',current.updated_at).eq('suggested_at',current.suggested_at).select(CONTEXT_FIELDS).maybeSingle();
            return error||!data?json({error:'Unable to dismiss. Refresh to retry.'},409):json(data);
        }
        if(typeof b.notes!=='string'||b.notes.length>4000||typeof b.enabled!=='boolean')return json({error:'Notes must be at most 4,000 characters.'},400);
        if(b.action==='accept'&&(!current?.suggested_at||current.suggested_at!==b.expectedSuggestedAt))return json({error:'Suggestion changed. Refresh to review.'},409);
        const fields={notes:b.notes.trim(),enabled:b.enabled,origin:'user',updated_at:stamp,...(b.action==='accept'||!b.enabled?{suggested_notes:null,suggested_at:null}:{})};
        if(!current){
            const {data,error}=await auth.supabase.from('levelupos_agent_context').insert({user_id:auth.user.id,scope:b.scope,...fields}).select(CONTEXT_FIELDS).maybeSingle();
            return error||!data?json({error:'Unable to save. Refresh to retry.'},409):json(data);
        }
        let update=auth.supabase.from('levelupos_agent_context').update(fields).eq('user_id',auth.user.id).eq('scope',b.scope).eq('updated_at',current.updated_at);
        if(b.action==='accept')update=update.eq('suggested_at',current.suggested_at);
        const {data,error}=await update.select(CONTEXT_FIELDS).maybeSingle();
        return error||!data?json({error:'Unable to save. Refresh to retry.'},409):json(data);
    } catch{return json({error:'Context unavailable.'},503);}
}
