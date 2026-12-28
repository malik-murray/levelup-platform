import ICAL from 'ical.js';
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {CALENDAR_ZONE,localInstant,type CalendarSource} from './calendar';
type FeedProvider=Exclude<CalendarSource['provider'],'import'>;
export function providerURL(raw:string):{url:string;provider:FeedProvider}{
 const u=new URL(raw.trim().replace(/^webcal:/i,'https:'));
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.href.length>4096)throw Error('Use a supported HTTPS calendar feed.');
 const host=u.hostname.toLowerCase(),p=u.pathname;
 if(host==='calendar.google.com'&&p.startsWith('/calendar/ical/')&&p.endsWith('.ics'))return {url:u.href,provider:'google'};
 if((host==='icloud.com'||host==='www.icloud.com'||/^(?:p\d{2,3}-)?caldav\.icloud\.com$/.test(host))&&p.includes('/published/'))return {url:u.href,provider:'icloud'};
 if(['outlook.live.com','outlook.office.com','outlook.office365.com'].includes(host)&&p.toLowerCase().endsWith('.ics')&&p.toLowerCase().includes('/calendar/'))return {url:u.href,provider:'outlook'};
 throw Error('Only Google, iCloud, and Outlook published iCalendar URLs are supported.');
}
function key(){const secret=process.env.CALENDAR_FEED_KEY||process.env.CRON_SECRET;if(!secret)throw Error('Calendar feed encryption is not configured.');return createHash('sha256').update('levelupos-calendar-feed-v1:'+secret).digest();}
export function sealFeed(url:string){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv),data=Buffer.concat([cipher.update(url,'utf8'),cipher.final()]);return [iv,cipher.getAuthTag(),data].map(x=>x.toString('base64url')).join('.');}
export function openFeed(value:string){const [iv,tag,data]=value.split('.').map(x=>Buffer.from(x,'base64url'));const d=createDecipheriv('aes-256-gcm',key(),iv);d.setAuthTag(tag);return Buffer.concat([d.update(data),d.final()]).toString('utf8');}
export const MAX_FEED=2_000_000;
export async function fetchFeed(raw:string){const {url}=providerURL(raw);const response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{Accept:'text/calendar, application/octet-stream'}});if(!response.ok||!response.body||Number(response.headers.get('content-length'))>MAX_FEED)throw Error('Calendar feed unavailable or too large.');const reader=response.body.getReader();let n=0;const chunks:Uint8Array[]=[];try{for(;;){const r=await reader.read();if(r.done)break;n+=r.value.length;if(n>MAX_FEED)throw Error('Calendar feed exceeds 2 MB.');chunks.push(r.value);}}finally{await reader.cancel().catch(()=>{});}return Buffer.concat(chunks).toString('utf8');}
type FeedEvent={external_key:string;title:string;starts_at:string;ends_at:string;all_day:boolean;busy:boolean};
function date(t:ICAL.Time,prop?:ICAL.Property|null){
 if(t.isDate||t.zone===ICAL.Timezone.localTimezone||t.zone.tzid==='floating'){
  const tz=prop?.getParameter('tzid');
  return localInstant(t.toString().slice(0,10)+'T'+(t.isDate?'00:00:00':t.toString().slice(11,19)),typeof tz==='string'?tz:CALENDAR_ZONE);
 }
 return t.toJSDate();
}
export function parseFeed(text:string,now=new Date()):FeedEvent[]{
 if(text.length>MAX_FEED||!/^\s*BEGIN:VCALENDAR\s*$/m.test(text)||!/^END:VCALENDAR\s*$/m.test(text))throw Error('Invalid or oversized iCalendar file.');
 ICAL.TimezoneService.reset();
 try{
  const cal=new ICAL.Component(ICAL.parse(text));
  if(cal.name!=='vcalendar')throw Error('Expected one iCalendar.');
  for(const z of cal.getAllSubcomponents('vtimezone'))ICAL.TimezoneService.register(new ICAL.Timezone({component:z}));
  const components=cal.getAllSubcomponents('vevent');if(components.length>4000)throw Error('Calendar contains too many events.');
  const lo=now.getTime()-2*86400000,hi=now.getTime()+90*86400000,out=new Map<string,FeedEvent>(),exceptions=new Map<string,ICAL.Component[]>(),masters=new Set<string>();
  for(const c of components){const uid=String(c.getFirstPropertyValue('uid')||'');if(!uid)throw Error('Calendar event is missing UID.');if(c.hasProperty('recurrence-id')){const a=exceptions.get(uid)??[];a.push(c);exceptions.set(uid,a);}else masters.add(uid);}
  let iterations=0;
  const add=(e:ICAL.Event,start:ICAL.Time,end:ICAL.Time,key:string)=>{
   if(String(e.component.getFirstPropertyValue('status')).toUpperCase()==='CANCELLED')return;
   const s=date(start,e.component.getFirstProperty('dtstart')),d=date(end,e.component.getFirstProperty('dtend')||e.component.getFirstProperty('dtstart'));
   if(!Number.isFinite(s.getTime())||!Number.isFinite(d.getTime()))throw Error('Invalid event date.');
   if(d<=s){if(start.isDate)d.setTime(s.getTime()+86400000);else d.setTime(s.getTime()+60000);}
   if(d.getTime()<=lo||s.getTime()>=hi)return;
   const id=createHash('sha256').update(e.uid+'|'+key).digest('hex');
   const title=(e.summary||'Busy').slice(0,240);
   out.set(id,{external_key:id,title,starts_at:s.toISOString(),ends_at:d.toISOString(),all_day:start.isDate,busy:String(e.component.getFirstPropertyValue('transp')).toUpperCase()!=='TRANSPARENT'});
   if(out.size>2000)throw Error('Calendar has more than 2,000 events in the sync window.');
  };
  for(const c of components){
   const uid=String(c.getFirstPropertyValue('uid'));if(c.hasProperty('recurrence-id')&&masters.has(uid))continue;
   if(String(c.getFirstPropertyValue('status')).toUpperCase()==='CANCELLED')continue;
   const e=new ICAL.Event(c,{exceptions:exceptions.get(uid)??[]});
   if(!e.startDate)throw Error('Calendar event missing start date.');
   if(!e.isRecurring()){add(e,e.startDate,e.endDate,e.recurrenceId?.toString()??'single');continue;}
   const it=e.iterator();let t:ICAL.Time|null;
   while((t=it.next())){if(++iterations>40000)throw Error('Calendar recurrence is too complex.');if(date(t,c.getFirstProperty('dtstart')).getTime()>hi+7*86400000)break;const detail=e.getOccurrenceDetails(t);add(detail.item,detail.startDate,detail.endDate,t.toString());}
  }
  return [...out.values()].sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
 }finally{ICAL.TimezoneService.reset();}
}
