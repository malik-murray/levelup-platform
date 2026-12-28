import {NextRequest,NextResponse} from 'next/server';
import {getServiceRoleSupabase} from '@/lib/auth/getAuthenticatedUser';
import {authorizeCronRequest} from '@/lib/cron/authorizeCronRequest';
import {config,connection,conversations,DELIVERIES} from '@/lib/levelupos/gmail-server';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(req:NextRequest){
 if(!authorizeCronRequest(req))return NextResponse.json({error:'Unauthorized'},{status:401});
 const c=config();if(!c||process.env.LEVELUPOS_GMAIL_SYNC_ENABLED!=='true')return NextResponse.json({enabled:false});
 try{
  const db=getServiceRoleSupabase();if(!await connection(db,c))return NextResponse.json({connected:false});
  const list=await db.from(DELIVERIES).select('id,prospect_id').eq('user_id',c.owner).in('status',['sent','sent_review']).order('last_checked_at',{ascending:true,nullsFirst:true}).limit(4);
  if(list.error)throw Error();
  let checked=0,failed=0;
  for(const id of new Set((list.data??[]).map(r=>r.prospect_id))){
   try{await conversations(db,c,id);checked++;}catch{failed++;}
   await db.from(DELIVERIES).update({last_checked_at:new Date().toISOString()}).eq('user_id',c.owner).eq('prospect_id',id);
  }
  return NextResponse.json({checked,failed});
 }catch{return NextResponse.json({error:'Gmail sync unavailable'},{status:503});}
}
