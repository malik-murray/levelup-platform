import {NextRequest,NextResponse} from 'next/server';
import {getAuthenticatedUser,getServiceRoleSupabase} from '@/lib/auth/getAuthenticatedUser';
import {config,connect,verifyState,COOKIE} from '@/lib/levelupos/gmail-server';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
 const c=config(),a=await getAuthenticatedUser(req);
 const target=new URL('/levelupos/sales',req.nextUrl.origin);
 let success=false;
 try{
  if(!c||!a||a.user.id!==c.owner||req.nextUrl.origin!==new URL(c.redirect).origin||req.nextUrl.pathname!==new URL(c.redirect).pathname)throw Error();
  const code=req.nextUrl.searchParams.get('code'),state=req.nextUrl.searchParams.get('state'),cookie=req.cookies.get(COOKIE)?.value;
  if(!code||!state||!cookie)throw Error();
  await connect(getServiceRoleSupabase(),c,a.user.id,code,verifyState(c,a.user.id,cookie,state));success=true;
 }catch{/* Never expose provider errors, tokens, state or credentials. */}
 target.searchParams.set('gmail',success?'connected':'error');
 const r=NextResponse.redirect(target);r.headers.set('Cache-Control','private, no-store');r.headers.set('Referrer-Policy','no-referrer');
 r.cookies.set(COOKIE,'',{path:req.nextUrl.pathname,maxAge:0,httpOnly:true,sameSite:'lax',secure:req.nextUrl.protocol==='https:'});return r;
}
