import {NextRequest,NextResponse} from 'next/server';
import {getAuthenticatedUser,getServiceRoleSupabase} from '@/lib/auth/getAuthenticatedUser';
import {config,connection,disconnect,sendApproved,conversations,GmailError,DELIVERIES} from '@/lib/levelupos/gmail-server';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
const json=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(e:unknown)=>e instanceof GmailError?json({error:e.message},e.status):json({error:'Gmail operation unavailable. No automatic resend.'},503);
async function auth(req:NextRequest){
 const c=config(),a=await getAuthenticatedUser(req);if(!a)throw new GmailError('Sign in first.',401);
 if(!c)return null;if(a.user.id!==c.owner)throw new GmailError('Gmail is not enabled for this account.',403);
 return {c,db:getServiceRoleSupabase()};
}
export async function GET(req:NextRequest){
 try{const a=await auth(req);if(!a)return json({configured:false,connected:false});
 const r=await connection(a.db,a.c);
 const d=await a.db.from(DELIVERIES).select('status',{count:'exact',head:true}).eq('user_id',a.c.owner).in('status',['reserved','uncertain','sent_review']);
 if(d.error)throw new GmailError('Gmail storage unavailable.',503);
 return json({configured:true,connected:!!r,email:a.c.email,review:d.count??0});}catch(e){return fail(e);}
}
export async function POST(req:NextRequest){
 try{
 if(req.headers.get('origin')!==req.nextUrl.origin||req.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'Invalid request origin or content type.'},403);
 const a=await auth(req);if(!a)return json({error:'Gmail configuration is missing.'},503);
 const reader=req.body?.getReader();if(!reader)return json({error:'Missing request.'},400);let n=0,s='';const decoder=new TextDecoder();try{while(true){const r=await reader.read();if(r.done)break;n+=r.value.length;if(n>2048){await reader.cancel();return json({error:'Request too large.'},413);}s+=decoder.decode(r.value,{stream:true});}s+=decoder.decode();}finally{reader.releaseLock();}
 const x=JSON.parse(s);if(x.kind==='disconnect'){await disconnect(a.db,a.c);return json({connected:false});}
 if(typeof x.id!=='string'||!(/^[a-f0-9-]{36}$/i.test(x.id)))return json({error:'Invalid prospect.'},400);
 // The only send action requires a separate explicit UI confirmation with the saved version.
 if(x.kind==='send'&&x.expectedSender!==undefined&&x.expectedSender!==a.c.email)return json({error:'Business sender changed. Refresh before sending.'},409);
 if(x.kind==='send'&&x.confirm===true&&Number.isSafeInteger(x.version)&&x.version>=0)return json(await sendApproved(a.db,a.c,x.id,x.version));
 if(x.kind==='conversations')return json(await conversations(a.db,a.c,x.id));
 return json({error:'Invalid action.'},400);
 }catch(e){return fail(e);}
}
