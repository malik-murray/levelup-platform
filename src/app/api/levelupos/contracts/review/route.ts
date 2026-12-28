import { NextRequest,NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { REVIEW_STATES,validContractKey,type ReviewStatus } from '@/lib/levelupos/contracts';
export const dynamic='force-dynamic';
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function PATCH(request:NextRequest) {
    try {
        const auth=await getAuthenticatedUser(request);
        if(!auth)return json({error:'Sign in required.'},401);
        if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')return json({error:'Full access required.'},403);
        const body=await request.json();
        if(!validContractKey(body?.contract_key)||!REVIEW_STATES.includes(body?.review_status as ReviewStatus))return json({error:'Invalid review action.'},400);
        const {data,error}=await auth.supabase.from('levelupos_contract_opportunities').update({review_status:body.review_status}).eq('user_id',auth.user.id).eq('contract_key',body.contract_key).select('contract_key,review_status').maybeSingle();
        if(error)return json({error:'Unable to save review.'},503);
        if(!data)return json({error:'Opportunity unavailable.'},404);
        return json(data);
    } catch {return json({error:'Unable to save review.'},503);}
}
