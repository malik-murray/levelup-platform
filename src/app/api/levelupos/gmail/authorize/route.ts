import {NextRequest,NextResponse} from 'next/server';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {config,startOauth,COOKIE} from '@/lib/levelupos/gmail-server';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:NextRequest){
 const a=await getAuthenticatedUser(req),c=config();
 if(!c||!a||a.user.id!==c.owner||req.headers.get('origin')!==new URL(c.redirect).origin||req.nextUrl.origin!==new URL(c.redirect).origin)return NextResponse.json({error:'Gmail setup or authorization missing.'},{status:403});
 const result=startOauth(c,a.user.id);
 const r=NextResponse.json({url:result.url},{headers:{'Cache-Control':'private, no-store'}});
 r.cookies.set(COOKIE,result.cookie,{httpOnly:true,secure:new URL(c.redirect).protocol==='https:',sameSite:'lax',path:'/api/levelupos/gmail/callback',maxAge:600});return r;
}
