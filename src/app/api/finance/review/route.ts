import {NextRequest,NextResponse} from 'next/server';
import {getAuthenticatedUser,getServiceRoleSupabase} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import {reviewInbox,reviewSummary,validateReviewEdit} from '@/lib/finance/transaction-review';
import {learnMerchantMappingFromUserCategory} from '@/lib/financial-concierge/categoryEngine';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function auth(request:NextRequest){const a=await getAuthenticatedUser(request);if(!a)return {a:null,error:json({error:'Sign in required.'},401)};if(await resolveAccessTierForUser(a.user,a.supabase)!=='full')return {a:null,error:json({error:'Full access required.'},403)};return {a,error:null};}
export async function GET(request:NextRequest){try{const {a,error}=await auth(request);if(!a)return error;return json(request.nextUrl.searchParams.get('summary')==='1'?await reviewSummary(a.supabase):await reviewInbox(a.supabase,a.user.id));}catch{return json({error:'Transaction review unavailable. Try again later.'},503);}}
export async function POST(request:NextRequest){
 try{
  const origin=request.headers.get('origin');if(origin&&origin!==request.nextUrl.origin)return json({error:'Cross-origin requests not allowed.'},403);
  if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return json({error:'Expected JSON.'},415);
  const {a,error}=await auth(request);if(!a)return error;
  const raw=await request.text();if(raw.length>8000)return json({error:'Request too large.'},413);
  const input=JSON.parse(raw);
  let edit;try{edit=validateReviewEdit(input);}catch(e){return json({error:e instanceof Error?e.message:'Invalid review.'},400);}
  const db=a.supabase,user=a.user.id;
  const prior=await db.from('levelupos_transaction_review').select('source_name,source_note,pending').eq('user_id',user).eq('id',edit.id).maybeSingle();
  if(prior.error)return json({error:'Review unavailable.'},503);
  if(prior.data?.pending&&edit.confirm)return json({error:'This bank charge is still pending. Save your edits and confirm after it posts.'},409);
  const r=await getServiceRoleSupabase().rpc('levelupos_confirm_transaction_review',{p_owner:user,p_id:edit.id,p_version:edit.version,p_name:edit.name,p_note:edit.note,p_category:edit.category_id,p_transfer:edit.is_transfer,p_confirm:edit.confirm});
  if(r.error)return json({error:'Review could not be saved. Check the category and refresh; the bank may have updated or removed this transaction.'},409);
  if(edit.confirm&&edit.category_id&&!edit.is_transfer&&prior.data){
   try{await learnMerchantMappingFromUserCategory(db,{userId:user,categoryId:edit.category_id,name:prior.data.source_name,note:prior.data.source_note});}catch{/* Ledger confirmation is already atomic. */}
  }
  let inbox=null;try{inbox=await reviewInbox(db,user);}catch{}
  return json({status:r.data,inbox});
 }catch{return json({error:'Review request failed. Refresh before retrying.'},503);}
}
