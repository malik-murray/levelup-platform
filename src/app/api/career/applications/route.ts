import {NextRequest,NextResponse} from 'next/server';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import {readApplications} from '@/lib/levelupos/career-applications-server';
import {fields,validateApplication} from '@/lib/levelupos/career-applications';
export const dynamic='force-dynamic';
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function auth(r:NextRequest){const a=await getAuthenticatedUser(r);if(!a||await resolveAccessTierForUser(a.user,a.supabase)!=='full')return null;return a;}
export async function GET(r:NextRequest){try{const a=await auth(r);if(!a)return json({error:'Sign in with full access.'},401);return json(await readApplications(a.supabase,a.user.id));}catch{return json({error:'Application tracker unavailable.'},503);}}
export async function POST(r:NextRequest){
 try{
 const origin=r.headers.get('origin');if(origin&&origin!==r.nextUrl.origin)return json({error:'Cross-origin request denied.'},403);
 if(r.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return json({error:'Expected JSON.'},415);
 const a=await auth(r);if(!a)return json({error:'Sign in with full access.'},401);
 const raw=await r.text();if(raw.length>12000)return json({error:'Request too large.'},413);
 let x;try{x=JSON.parse(raw);}catch{return json({error:'Invalid JSON.'},400);}
 let edit;try{edit=validateApplication(x);}catch(e){return json({error:e instanceof Error?e.message:'Invalid application.'},400);}
 const id=x.id,version=x.version;
 if(id!==null&&(typeof id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||!Number.isSafeInteger(version)||version<0))return json({error:'Invalid application version.'},400);
 const q=id?a.supabase.from('levelupos_career_applications').update(edit).eq('user_id',a.user.id).eq('id',id).eq('version',version):a.supabase.from('levelupos_career_applications').insert(edit);
 const saved=await q.select(fields).maybeSingle();
 if(saved.error?.code==='23505')return json({error:'This job or announcement is already tracked. Open the existing application.'},409);
 if(saved.error||!saved.data)return json({error:'Could not save. This record may have changed; refresh and try again.'},409);
 return json({application:saved.data});
 }catch{return json({error:'Application tracker unavailable.'},503);}
}
