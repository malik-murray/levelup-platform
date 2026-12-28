import {NextRequest,NextResponse} from 'next/server';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import {readBusiness,saveBusiness} from '@/lib/levelupos/business-server';
import {parseMutation,uuid} from '@/lib/levelupos/business';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const json=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
async function authorize(req:NextRequest){const a=await getAuthenticatedUser(req);return a&&await resolveAccessTierForUser(a.user,a.supabase)==='full'?a:null;}
export async function GET(req:NextRequest){try{const a=await authorize(req);if(!a)return json({error:'Sign in with full access.'},403);return json(await readBusiness(a.supabase,a.user.id));}catch{return json({error:'Business records are unavailable. Refresh to retry.'},503);}}
export async function POST(req:NextRequest){
 try{const origin=req.headers.get('origin');if(origin&&origin!==req.nextUrl.origin)return json({error:'Cross-origin request denied.'},403);if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return json({error:'Expected JSON.'},415);
 const a=await authorize(req);if(!a)return json({error:'Sign in with full access.'},403);
 if(!req.body)return json({error:'Missing request.'},400);const reader=req.body.getReader(),decoder=new TextDecoder();let size=0,body='';try{for(;;){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>16000){await reader.cancel();return json({error:'Request too large.'},413);}body+=decoder.decode(x.value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}
 const x=JSON.parse(body);if(typeof x.requestId!=='string'||!uuid.test(x.requestId))return json({error:'Invalid request ID.'},400);return json({row:await saveBusiness(a.supabase,a.user.id,parseMutation(x.mutation),x.requestId)});
 }catch(e){return json({error:e instanceof Error?e.message:'Unable to save. Refresh before retrying.'},400);}
}
