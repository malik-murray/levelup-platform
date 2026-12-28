import type {SupabaseClient} from '@supabase/supabase-js';
import {getServiceRoleSupabase} from '@/lib/auth/getAuthenticatedUser';
import {localDateTime,localInstant,dateOffset,dayWindow,formatEvent,validateEvent,REMINDERS,type CalendarEvent,type CalendarSource,type EventInput} from './calendar';
import {fetchFeed,parseFeed,providerURL,openFeed,sealFeed} from './calendar-feeds';
export const eventFields='id,source_id,title,starts_at,ends_at,all_day,busy,reminder_minutes';
const sourceFields='id,label,provider,status,last_synced_at,next_sync_at';
export class CalendarError extends Error{constructor(message:string,public status=400){super(message);}}
export async function calendarSources(db:SupabaseClient,user:string){const r=await db.from('levelupos_calendar_sources').select(sourceFields).eq('user_id',user).order('label');if(r.error)throw new CalendarError('Calendars unavailable.',503);return r.data as CalendarSource[];}
export async function calendarEvents(db:SupabaseClient,user:string,start:string,end:string,limit=250,busy=false){
 let q=db.from('levelupos_calendar_events').select(eventFields).eq('user_id',user).lt('starts_at',end).gt('ends_at',start);
 if(busy)q=q.eq('busy',true);
 const r=await q.order('starts_at').limit(limit);if(r.error)throw new CalendarError('Calendar events unavailable.',503);return r.data as CalendarEvent[];
}
export function coverage(sources:CalendarSource[],end:string){return sources.some(s=>s.status!=='ready'||(s.provider!=='import'&&(!s.last_synced_at||Date.now()-Date.parse(s.last_synced_at)>30*60000))||Date.parse(end)>Date.parse(s.last_synced_at??'')+90*86400000);}
export async function calendarOverview(db:SupabaseClient,user:string){
 const day=localDateTime(new Date()).slice(0,10),[start]=dayWindow(day),end=dayWindow(dateOffset(day,89))[1];
 const [events,sources]=await Promise.all([calendarEvents(db,user,start,end,501),calendarSources(db,user)]);
 return {events:events.slice(0,500),truncated:events.length>500,sources,day,zone:'America/New_York',horizon:end};
}
async function findLocal(db:SupabaseClient,user:string,id:string){
 const r=await db.from('levelupos_calendar_events').select(eventFields).eq('user_id',user).eq('id',id).maybeSingle();
 if(r.error||!r.data)throw new CalendarError('Event not found.',404);if(r.data.source_id)throw new CalendarError('This is a read-only external calendar event. Edit it in the original calendar.',409);return r.data as CalendarEvent;
}
export async function saveCalendarEvent(db:SupabaseClient,user:string,id:string,value:unknown,allowOverlap=false,edit=false){
 const event=validateEvent(value);if(edit)await findLocal(db,user,id);
 else {const existing=await db.from('levelupos_calendar_events').select(eventFields).eq('user_id',user).eq('id',id).maybeSingle();if(existing.error)throw new CalendarError('Calendar unavailable.',503);if(existing.data){const e=existing.data;if(!e.source_id&&e.title===event.title&&Date.parse(e.starts_at)===Date.parse(event.starts_at)&&Date.parse(e.ends_at)===Date.parse(event.ends_at))return e as CalendarEvent;throw new CalendarError('Request ID already used.',409);}}
 if(event.busy&&!allowOverlap){const overlaps=(await calendarEvents(db,user,event.starts_at,event.ends_at,100,true)).filter(e=>e.id!==id);
 if(overlaps.length)throw new CalendarError('Conflict with '+overlaps.slice(0,3).map(e=>e.title+' ('+formatEvent(e)+')').join('; ')+'. Choose another time or explicitly allow overlap.',409);}
 const r=edit?await db.from('levelupos_calendar_events').update(event).eq('id',id).eq('user_id',user).is('source_id',null).select(eventFields).maybeSingle():await db.from('levelupos_calendar_events').insert({...event,id,user_id:user,source_id:null,external_key:null}).select(eventFields).maybeSingle();
 if(r.error||!r.data)throw new CalendarError('Event could not be saved. Refresh before retrying.',409);return r.data as CalendarEvent;
}
export async function cancelCalendarEvent(db:SupabaseClient,user:string,id:string){const e=await findLocal(db,user,id);const r=await db.from('levelupos_calendar_events').delete().eq('user_id',user).eq('id',id).is('source_id',null);if(r.error)throw new CalendarError('Event could not be canceled.',503);return e;}
export async function setCalendarReminder(db:SupabaseClient,user:string,id:string,minutes:number[]){const e=await findLocal(db,user,id);const v={...e,reminder_minutes:minutes};return saveCalendarEvent(db,user,id,v,true,true);}
export async function syncSource(admin:SupabaseClient,user:string,id:string,initial=false){
 const src=await admin.from('levelupos_calendar_sources').select(sourceFields).eq('user_id',user).eq('id',id).maybeSingle();
 if(src.error||!src.data||src.data.provider==='import')throw new CalendarError('Live calendar source not found.',404);
 if(!initial){
  const current=src.data.next_sync_at;
  if(current&&Date.parse(current)>Date.now()+14*60000)throw new CalendarError('Calendar was just refreshed. Try again in a minute.',429);
  let q=admin.from('levelupos_calendar_sources').update({next_sync_at:new Date(Date.now()+15*60000).toISOString()}).eq('id',id).eq('user_id',user);
  q=current?q.eq('next_sync_at',current):q.is('next_sync_at',null);
  const claim=await q.select('id').maybeSingle();if(claim.error||!claim.data)throw new CalendarError('Sync already running. Try again later.',409);
 }
 try{
  const secret=await admin.from('levelupos_calendar_feed_secrets').select('encrypted_url').eq('source_id',id).eq('user_id',user).maybeSingle();
  if(secret.error||!secret.data)throw Error('Unavailable');
  const events=parseFeed(await fetchFeed(openFeed(secret.data.encrypted_url)));
  const r=await admin.rpc('levelupos_calendar_replace',{p_owner:user,p_source:id,p_events:events});if(r.error)throw Error('Storage unavailable');
  return events.length;
 }catch{
  await admin.from('levelupos_calendar_sources').update({status:'error',next_sync_at:new Date(Date.now()+15*60000).toISOString()}).eq('user_id',user).eq('id',id);
  throw new CalendarError('Calendar sync failed. Cached events were preserved. Verify the feed URL or reconnect.',422);
 }
}
export async function addCalendarSource(user:string,label:string,raw:string,isImport:boolean){
 if(!label.trim()||label.trim().length>80)throw new CalendarError('Enter a calendar label (1–80 characters).');
 const admin=getServiceRoleSupabase();const existing=await calendarSources(admin,user);if(existing.length>=8)throw new CalendarError('You can connect up to eight external calendars.');
 const id=crypto.randomUUID();const parsed=isImport?null:providerURL(raw);const imported=isImport?parseFeed(raw):null;
 const encrypted=parsed?sealFeed(parsed.url):null;
 const result=await admin.from('levelupos_calendar_sources').insert({id,user_id:user,label:label.trim(),provider:parsed?.provider??'import',next_sync_at:parsed?new Date(Date.now()+15*60000).toISOString():null});
 if(result.error)throw new CalendarError('Calendar could not be added.',503);
 try{
  if(encrypted){const s=await admin.from('levelupos_calendar_feed_secrets').insert({source_id:id,user_id:user,encrypted_url:encrypted});if(s.error)throw new CalendarError('Calendar connection unavailable.',503);await syncSource(admin,user,id,true);}
  else{const r=await admin.rpc('levelupos_calendar_replace',{p_owner:user,p_source:id,p_events:imported});if(r.error)throw new CalendarError('Calendar import could not be saved.',503);}
 }catch(e){await admin.from('levelupos_calendar_sources').delete().eq('user_id',user).eq('id',id);throw e;}
}
export async function removeCalendarSource(user:string,id:string){const r=await getServiceRoleSupabase().from('levelupos_calendar_sources').delete().eq('id',id).eq('user_id',user);if(r.error)throw new CalendarError('Calendar could not be disconnected.',503);}
const days=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const dayPattern='today|tomorrow|(?:next )?(?:'+days.join('|')+')|\\d{4}-\\d{2}-\\d{2}';
function parseDay(s:string,now=new Date()){const today=localDateTime(now).slice(0,10);s=s.toLowerCase();if(s==='today')return today;if(s==='tomorrow')return dateOffset(today,1);if(/^\d{4}-\d\d-\d\d$/.test(s))return s;const index=days.indexOf(s.replace(/^next /,''));if(index<0)throw new CalendarError('Use today, tomorrow, a weekday, or YYYY-MM-DD.');const current=new Date(today+'T00:00:00Z').getUTCDay();let diff=(index-current+7)%7;if(!diff||s.startsWith('next '))diff=diff||7;return dateOffset(today,diff);}
const timing=new RegExp('('+dayPattern+')\\s+(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)(?:\\s+for\\s+(\\d+)\\s*(minutes?|mins?|hours?|hrs?))?$','i');
function timeSpec(s:string,duration=60){const m=s.match(timing);if(!m||m.index!==0)throw new CalendarError('Tell me the day and time including AM or PM, e.g. tomorrow at 3 PM for 30 minutes.');const day=parseDay(m[1]);const h=Number(m[2]),min=Number(m[3]??0);if(h<1||h>12||min>59)throw new CalendarError('Use a valid time.');const hour=h%12+(m[4].toLowerCase().startsWith('p')?12:0);const start=localInstant(day+'T'+String(hour).padStart(2,'0')+':'+String(min).padStart(2,'0'));const mins=m[5]?Number(m[5])*(m[6].toLowerCase().startsWith('h')?60:1):duration;if(mins<5||mins>1440)throw new CalendarError('Choose an event duration from 5 minutes to 24 hours.');return {starts_at:start.toISOString(),ends_at:new Date(start.getTime()+mins*60000).toISOString()};}
async function matchEvent(db:SupabaseClient,user:string,title:string){const start=new Date().toISOString(),end=new Date(Date.now()+366*86400000).toISOString();const r=await db.from('levelupos_calendar_events').select(eventFields).eq('user_id',user).gt('ends_at',start).lt('starts_at',end).ilike('title',title.replace(/[\\%_]/g,'\\$&')).limit(5);if(r.error)throw new CalendarError('Calendar unavailable.',503);const matches=r.data as CalendarEvent[];if(matches.length!==1)throw new CalendarError(matches.length?'Several upcoming events have that title. Choose the exact occurrence in Calendar.':'I could not find an upcoming event with that exact title.');return matches[0];}
export async function chiefCalendar(db:SupabaseClient,user:string,raw:string,requestId:string):Promise<string|null>{
 const q=raw.trim().replace(/[?!]+$/,'').replace(/^(?:hey chief,?\s*|please\s+|(?:can|could|would) you\s+)/i,'');
 const status=new RegExp('^(?:what(?:’|\x27)?s|what is|show me|tell me|list|do i have anything on)\\s+(?:on\\s+)?(?:my\\s+)?(?:calendar|schedule|appointments|events)(?:\\s+(?:for\\s+)?('+dayPattern+'))?$','i').exec(q);
 const free=new RegExp('^(?:am i free|am i available|do i have a conflict|is my calendar free)\\s+(.+)$','i').exec(q);
 const reminder=/^(?:remind me|set a reminder)\s+(\d+)\s*(minutes?|mins?|hours?|hrs?)\s+before\s+(?:my\s+)?(?:event\s+|appointment\s+)?(.+)$/i.exec(q);
 const cancel=/^(?:cancel|delete|remove)\s+(?:my\s+)?(?:calendar event|event|appointment)\s+(.+)$/i.exec(q);
 const move=/^(?:move|reschedule)\s+(?:my\s+)?(?:calendar event|event|appointment)\s+(.+?)\s+to\s+(.+)$/i.exec(q);
 const create=new RegExp('^(?:schedule|book|create(?: an?)? event(?: called)?|add(?: an?)? (?:calendar )?event(?: called)?)\\s+(.+?)\\s+(?:on\\s+)?((?:'+dayPattern+')\\s+(?:at\\s+)?\\d.+)$','i').exec(q);
 if(!status&&!free&&!reminder&&!cancel&&!move&&!create)return null;
 try{
  if(status){const day=parseDay(status[1]??'today'),[start,end]=dayWindow(day);const [events,sources]=await Promise.all([calendarEvents(db,user,start,end,21),calendarSources(db,user)]);return (events.length?day+': '+events.slice(0,20).map(e=>e.title+' ('+formatEvent(e)+')').join('; ')+(events.length>20?'; open Calendar for more.':'.'):'No events found for '+day+'.')+(coverage(sources,end)?' Some connected calendars may be stale or outside the 90-day sync window.':'');}
  if(free){const slot=timeSpec(free[1]);const [events,sources]=await Promise.all([calendarEvents(db,user,slot.starts_at,slot.ends_at,5,true),calendarSources(db,user)]);return (events.length?'You have a conflict with '+events.map(e=>e.title+' ('+formatEvent(e)+')').join('; ')+'.':'No conflicts in your loaded calendars for that time.')+(coverage(sources,slot.ends_at)?' Some calendars may be stale or outside the sync window.':'');}
  if(cancel){const e=await matchEvent(db,user,cancel[1]);await cancelCalendarEvent(db,user,e.id);return 'Canceled '+e.title+'.';}
  if(reminder){const mins=Number(reminder[1])*(reminder[2].toLowerCase().startsWith('h')?60:1);if(!REMINDERS.includes(mins))return 'Choose 5, 10, 15, 30, 60, 120 minutes, or 24 hours.';const e=await matchEvent(db,user,reminder[3]);await setCalendarReminder(db,user,e.id,[...new Set([...e.reminder_minutes,mins])]);return 'Added a '+mins+'-minute push reminder for '+e.title+'. Enable notifications on your device.';}
  const override=/\s+(?:allow overlap|despite the conflict)$/i.test(q);
  if(move){const e=await matchEvent(db,user,move[1]);if(e.source_id)return 'That event belongs to an external calendar. Edit it in its original calendar.';const slot=timeSpec(move[2].replace(/\s+(?:allow overlap|despite the conflict)$/i,''),(Date.parse(e.ends_at)-Date.parse(e.starts_at))/60000);const saved=await saveCalendarEvent(db,user,e.id,{...e,...slot,all_day:false},override,true);return 'Rescheduled '+saved.title+' to '+formatEvent(saved)+'.';}
  if(create){const slot=timeSpec(create[2].replace(/\s+(?:allow overlap|despite the conflict)$/i,''));const event:EventInput={title:create[1],...slot,all_day:false,busy:true,reminder_minutes:[15]};const saved=await saveCalendarEvent(db,user,requestId,event,override);const sources=await calendarSources(db,user);return 'Scheduled '+saved.title+' · '+formatEvent(saved)+' Eastern. A 15-minute reminder is set in LevelUpOS.'+(coverage(sources,saved.ends_at)?' Some connected calendars may be stale or outside the sync window.':'');}
 }catch(e){return e instanceof CalendarError||e instanceof Error&&['Use a valid date and time.','Invalid date/time.','This local time does not exist (daylight saving). Choose another time.'].includes(e.message)?e.message:'Calendar request failed. Check Calendar before retrying.';}
 return null;
}
