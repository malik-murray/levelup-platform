import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, getServiceRoleSupabase } from '@/lib/auth/getAuthenticatedUser';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = {'Cache-Control':'private, no-store'};
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers});

async function input(request:NextRequest):Promise<Record<string,unknown>> {
  if (!request.body) throw Error('Missing input');
  const reader=request.body.getReader(), decoder=new TextDecoder();
  let bytes=0, raw='';
  try {
    for (;;) {
      const chunk=await reader.read();
      if(chunk.done) break;
      bytes+=chunk.value.byteLength;
      if(bytes>24000){await reader.cancel();throw Error('Input too large');}
      raw+=decoder.decode(chunk.value,{stream:true});
    }
    raw+=decoder.decode();
  } finally {reader.releaseLock();}
  const parsed:unknown=JSON.parse(raw);
  if(!parsed || typeof parsed!=='object' || Array.isArray(parsed))throw Error('Invalid input');
  return parsed as Record<string,unknown>;
}
export async function GET(request:NextRequest) {
  const auth=await getAuthenticatedUser(request);
  if(!auth)return json({error:'Sign in to view your shared email template.'},401);
  const result=await auth.supabase.from('levelupos_sales_email_templates').select('template,revision,updated_at').eq('user_id',auth.user.id).maybeSingle();
  if(result.error)return json({error:'Shared email settings are temporarily unavailable.'},503);
  return json({saved:result.data});
}
export async function POST(request:NextRequest) {
  if(request.headers.get('origin') && request.headers.get('origin')!==request.nextUrl.origin)
    return json({error:'Cross-origin requests are not allowed.'},403);
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')
    return json({error:'Expected application/json.'},415);
  const auth=await getAuthenticatedUser(request);
  if(!auth)return json({error:'Sign in to update your shared email template.'},401);
  let body:Record<string,unknown>;
  try{body=await input(request);}catch{return json({error:'Invalid or oversized request.'},400);}
  if(body.action==='extract'){
    if(typeof body.body!=='string' || body.body.length>5000)return json({error:'Use an existing email draft.'},400);
    const prior=await auth.supabase.from('levelupos_sales_email_templates').select('template').eq('user_id',auth.user.id).maybeSingle();
    if(prior.error)return json({error:'Shared email settings are temporarily unavailable.'},503);
    const result=await auth.supabase.rpc('levelupos_sales_split_email',{p_body:body.body,p_previous:prior.data?.template??null,p_source:true});
    if(result.error || !result.data)return json({error:'Could not identify the shared sections safely. Edit the master template directly.'},400);
    const {proof,offer,cta,signature,optout}=result.data;
    return json({template:{proof,offer,cta,signature,optout,use_shared_cta:false}});
  }
  if(body.action!=='preview' && body.action!=='apply')return json({error:'Unknown action.'},400);
  if(!body.template || typeof body.template!=='object' || Array.isArray(body.template))return json({error:'Complete the shared paragraphs.'},400);
  const token=body.action==='apply'?body.token:null;
  if(body.action==='apply' && (typeof token!=='string' || !/^[0-9a-f]{32}$/.test(token)))return json({error:'Preview the update before applying.'},400);
  // The browser never supplies the owner. Service privileges are used only for
  // the tightly scoped transactional RPC after server-side authentication.
  const result=await getServiceRoleSupabase().rpc('levelupos_sales_shared_email',{
    p_owner:auth.user.id,p_template:body.template,p_expected_token:token,
  });
  if(result.error){
    if(result.error.code==='40001')return json({error:'Drafts changed since the preview. Preview again before applying.'},409);
    if(result.error.code==='22023')return json({error:'Check the shared paragraphs, limits and opt-out instruction.'},400);
    return json({error:'Unable to update shared emails. No bulk change was confirmed.'},503);
  }
  return json(result.data);
}
