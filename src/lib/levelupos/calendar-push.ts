import type {SupabaseClient} from '@supabase/supabase-js';
import {validDevice} from '@/lib/push/agentPush';
import {isWebPushConfigured,sendWebPushNotification,type WebPushSubscriptionJson} from '@/lib/push/webPushServer';
export async function calendarPush(db:SupabaseClient,userId:string,body:string,tag?:string){
 if(!isWebPushConfigured())return 'skipped';
 const [agent,general]=await Promise.all([
  db.from('agent_push_devices').select('subscription').eq('user_id',userId),
  db.from('user_push_subscriptions').select('push_subscription').eq('user_id',userId).eq('platform','web')
 ]);
 const devices=new Map<string,WebPushSubscriptionJson>();
 for(const raw of [...(agent.data??[]).map(x=>x.subscription),...(general.data??[]).map(x=>x.push_subscription)]){const sub=raw as WebPushSubscriptionJson;if(sub?.endpoint&&validDevice(sub))devices.set(sub.endpoint,sub);}
 if(!devices.size)return agent.error&&general.error?'failed':'skipped';
 const results=await Promise.all([...devices.values()].map(sub=>sendWebPushNotification(sub,{title:'LevelUp · Calendar reminder',body,data:{kind:'calendar',url:'/levelupos/calendar',...(tag?{tag}:{})}}).catch(()=>({ok:false}))));
 return results.some(x=>x.ok)?'sent':'failed';
}
