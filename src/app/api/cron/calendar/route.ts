import {NextRequest,NextResponse} from 'next/server';
import {getServiceRoleSupabase} from '@/lib/auth/getAuthenticatedUser';
import {authorizeCronRequest} from '@/lib/cron/authorizeCronRequest';
import {syncSource} from '@/lib/levelupos/calendar-server';
import {calendarPush} from '@/lib/levelupos/calendar-push';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(request:NextRequest){
 if(!authorizeCronRequest(request))return NextResponse.json({error:'Unauthorized'}, {status:401});
 try{
  const db=getServiceRoleSupabase();const sync=await db.from('levelupos_calendar_sources').select('id,user_id').lte('next_sync_at',new Date().toISOString()).order('next_sync_at').limit(4);
  const syncResults=await Promise.allSettled((sync.data??[]).map(row=>syncSource(db,row.user_id,row.id)));
  const due=await db.rpc('levelupos_calendar_due');if(due.error)throw Error('Calendar queue unavailable');
  let sent=0,failed=0,skipped=0;
  const rows=(due.data??[]) as {event_id:string;user_id:string;starts_at:string;fire_at:string;minutes:number}[];
  for(let i=0;i<rows.length;i+=10)await Promise.all(rows.slice(i,i+10).map(async row=>{
   // Recheck before delivery in case the appointment was canceled or moved after the claim.
   const current=await db.from('levelupos_calendar_events').select('starts_at,reminder_minutes').eq('user_id',row.user_id).eq('id',row.event_id).maybeSingle();
   let status:'sent'|'failed'|'skipped'='skipped';
   if(current.error)status='failed';
   else if(current.data&&Date.parse(current.data.starts_at)===Date.parse(row.starts_at)&&current.data.reminder_minutes.includes(row.minutes)&&Date.parse(row.starts_at)>Date.now()){
    const remaining=Math.max(1,Math.ceil((Date.parse(row.starts_at)-Date.now())/60000));status=await calendarPush(db,row.user_id,'An event starts in '+remaining+' minute'+(remaining===1?'':'s')+'. Open Calendar for details.',row.event_id+'-'+row.fire_at).catch(()=> 'failed' as const);
   }
   if(status==='sent')sent++;else if(status==='failed')failed++;else skipped++;
   await db.from('levelupos_calendar_deliveries').update({status}).eq('event_id',row.event_id).eq('fire_at',row.fire_at);
  }));
  return NextResponse.json({synced:syncResults.filter(r=>r.status==='fulfilled').length,syncFailed:syncResults.filter(r=>r.status==='rejected').length,sent,failed,skipped});
 }catch{return NextResponse.json({error:'Calendar job failed'}, {status:503});}
}
