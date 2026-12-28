export const CALENDAR_ZONE='America/New_York';
export const REMINDERS=[5,10,15,30,60,120,1440];
export type CalendarEvent={id:string;source_id:string|null;title:string;starts_at:string;ends_at:string;all_day:boolean;busy:boolean;reminder_minutes:number[]};
export type CalendarSource={id:string;label:string;provider:'google'|'icloud'|'outlook'|'import';status:'pending'|'ready'|'error';last_synced_at:string|null;next_sync_at:string|null};
export type EventInput={title:string;starts_at:string;ends_at:string;all_day:boolean;busy:boolean;reminder_minutes:number[]};
const parts=(d:Date,zone:string)=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));
export function localDateTime(d:Date,zone=CALENDAR_ZONE){const p=parts(d,zone);return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;}
export function localInstant(value:string,zone=CALENDAR_ZONE):Date {
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(value))throw Error('Use a valid date and time.');
 const target=value.length===16?value+':00':value, base=Date.parse(target+'Z');
 if(!Number.isFinite(base)||new Date(base).toISOString().slice(0,19)!==target)throw Error('Invalid date/time.');
 let guess=base;
 for(let i=0;i<4;i++){const p=parts(new Date(guess),zone),actual=Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+'Z');if(actual===base)break;guess+=base-actual;}
 const p=parts(new Date(guess),zone);
 if(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second!==target)throw Error('This local time does not exist (daylight saving). Choose another time.');
 return new Date(guess);
}
export function dateOffset(day:string,offset:number){const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
export function dayWindow(day:string){return [localInstant(day+'T00:00').toISOString(),localInstant(dateOffset(day,1)+'T00:00').toISOString()] as const;}
export function overlaps(a:Pick<CalendarEvent,'starts_at'|'ends_at'>,b:Pick<CalendarEvent,'starts_at'|'ends_at'>){return Date.parse(a.starts_at)<Date.parse(b.ends_at)&&Date.parse(b.starts_at)<Date.parse(a.ends_at);}
export function conflicts(events:CalendarEvent[],input:Pick<CalendarEvent,'starts_at'|'ends_at'>,exclude?:string){return events.filter(e=>e.busy&&e.id!==exclude&&overlaps(e,input));}
export function formatEvent(e:Pick<CalendarEvent,'starts_at'|'ends_at'|'all_day'>){const date=new Intl.DateTimeFormat('en-US',{timeZone:CALENDAR_ZONE,month:'short',day:'numeric',weekday:'short'}).format(new Date(e.starts_at));const time=(s:string)=>new Intl.DateTimeFormat('en-US',{timeZone:CALENDAR_ZONE,hour:'numeric',minute:'2-digit'}).format(new Date(s));return date+' · '+(e.all_day?'All day':time(e.starts_at)+' – '+time(e.ends_at));}
export function validateEvent(v:unknown):EventInput {
 if(!v||typeof v!=='object')throw Error('Enter event details.');
 const x=v as Record<string,unknown>;const title=typeof x.title==='string'?x.title.trim():'';
 if(!title||title.length>240)throw Error('Use an event title of 1–240 characters.');
 const start=typeof x.starts_at==='string'?Date.parse(x.starts_at):NaN,end=typeof x.ends_at==='string'?Date.parse(x.ends_at):NaN;
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>31*86400000)throw Error('End must be after start, within 31 days.');
 if(start<Date.now()-365*86400000||start>Date.now()+366*86400000)throw Error('Choose a date within one year.');
 if(!Array.isArray(x.reminder_minutes)||!x.reminder_minutes.every(m=>typeof m==='number'&&REMINDERS.includes(m)))throw Error('Choose supported reminder times.');
 return {title,starts_at:new Date(start).toISOString(),ends_at:new Date(end).toISOString(),all_day:x.all_day===true,busy:x.busy!==false,reminder_minutes:[...new Set(x.reminder_minutes as number[])]};
}
