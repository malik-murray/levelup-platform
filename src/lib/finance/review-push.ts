import type {SupabaseClient} from '@supabase/supabase-js';
import {validDevice} from '@/lib/push/agentPush';
import {isWebPushConfigured,sendWebPushNotification,type WebPushSubscriptionJson} from '@/lib/push/webPushServer';
type Job={id:string;user_id:string;version:number};
export async function sendReviewPush(db:SupabaseClient,userId:string,count:number){
 if(!isWebPushConfigured())return false;
 const [agent,general]=await Promise.all([db.from('agent_push_devices').select('subscription').eq('user_id',userId),db.from('user_push_subscriptions').select('push_subscription').eq('user_id',userId).eq('platform','web')]);
 const devices=new Map<string,WebPushSubscriptionJson>();
 for(const raw of [...(agent.data??[]).map(x=>x.subscription),...(general.data??[]).map(x=>x.push_subscription)]){
  const sub=raw as WebPushSubscriptionJson;if(sub?.endpoint&&validDevice(sub))devices.set(sub.endpoint,sub);
 }
 const results=await Promise.all([...devices.values()].map(async sub=>{
  const result=await sendWebPushNotification(sub,{title:'LevelUp · Review transaction'+(count===1?'':'s'),body:count===1?'A bank transaction needs your review.':'Review '+count+' bank transactions before saving.',data:{kind:'transaction_review',url:'/finance/review'}}).catch(()=>({ok:false as const,statusCode:undefined}));
  if(!result.ok&&(result.statusCode===404||result.statusCode===410)){
   await Promise.all([db.from('agent_push_devices').delete().eq('user_id',userId).eq('endpoint',sub.endpoint),db.from('user_push_subscriptions').delete().eq('user_id',userId).eq('token',sub.endpoint)]);
  }
  return result.ok;
 }));
 return results.some(Boolean);
}
export async function drainReviewNotifications(db:SupabaseClient,userId?:string){
 // No calls to paid AI, SMS or paid messaging providers.
 if(!isWebPushConfigured())return 0;
 const r=await db.rpc('levelupos_claim_transaction_review_notifications',{p_owner:userId??null});
 if(r.error)throw Error('Finance notification queue unavailable.');
 const groups=new Map<string,Job[]>();
 for(const row of (r.data??[]) as Job[]){groups.set(row.user_id,[...(groups.get(row.user_id)??[]),row]);}
 let sent=0;
 for(const [owner,jobs] of groups){
  // Recheck claimed rows: a user may have already approved or the bank removed them.
  const still=await db.from('levelupos_transaction_review').select('id,version').eq('user_id',owner).in('id',jobs.map(j=>j.id)).is('removed_at',null);
  if(still.error)continue;
  const valid=jobs.filter(j=>still.data?.some(x=>x.id===j.id&&x.version===j.version));
  if(!valid.length)continue;
  if(await sendReviewPush(db,owner,valid.length)){
   sent+=valid.length;
   await Promise.all(valid.map(j=>db.from('levelupos_transaction_review').update({notified_at:new Date().toISOString()}).eq('id',j.id).eq('version',j.version).eq('user_id',owner)));
  }
 }
 return sent;
}
