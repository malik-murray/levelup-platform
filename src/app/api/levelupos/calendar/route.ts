import {calendarPush} from '@/lib/levelupos/calendar-push';
import {NextRequest,NextResponse} from 'next/server';
import {getAuthenticatedUser,getServiceRoleSupabase} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import {addCalendarSource,calendarOverview,cancelCalendarEvent,removeCalendarSource,saveCalendarEvent,syncSource,CalendarError} from '@/lib/levelupos/calendar-server';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=30;
const json=(v:unknown,s=200)=>NextResponse.json(v,{status:s,headers:{'Cache-Control':'private, no-store'}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function auth(request:NextRequest){const a=await getAuthenticatedUser(request);if(!a)throw new CalendarError('Sign in required.',401);if(await resolveAccessTierForUser(a.user,a.supabase)!=='full')throw new CalendarError('Full access required.',403);return a;}
const fail=(e:unknown)=>e instanceof CalendarError?json({error:e.message},e.status):json({error:'Calendar request unavailable. Check details and retry.'},400);
export async function GET(request:NextRequest){try{const a=await auth(request);return json(await calendarOverview(a.supabase,a.user.id));}catch(e){return fail(e);}}
export async function POST(request:NextRequest){
 try{
  const origin=request.headers.get('origin');if(origin&&origin!==request.nextUrl.origin)throw new CalendarError('Cross-origin requests not allowed.',403);
  if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')throw new CalendarError('Expected JSON.',415);
  const a=await auth(request),db=a.supabase,user=a.user.id;
  const body=await request.text();if(body.length>2_100_000)throw new CalendarError('Calendar file exceeds 2 MB.',413);
  const input=JSON.parse(body);const id=typeof input.id==='string'&&uuid.test(input.id)?input.id:null;
  if(input.action==='create'||input.action==='edit'){if(!id)throw new CalendarError('Valid event ID required.');await saveCalendarEvent(db,user,id,input.event,input.allowOverlap===true,input.action==='edit');}
  else if(input.action==='cancel'){if(!id)throw new CalendarError('Valid event ID required.');await cancelCalendarEvent(db,user,id);}
  else if(input.action==='connect'||input.action==='import'){if(typeof input.label!=='string'||typeof input.content!=='string')throw new CalendarError('Calendar name and feed/file required.');try{await addCalendarSource(user,input.label,input.content,input.action==='import');}catch(e){if(e instanceof CalendarError)throw e;throw new CalendarError('Could not connect: use a supported calendar URL or a valid iCalendar file up to 2 MB.');}}
  else if(input.action==='testPush'){const result=await calendarPush(getServiceRoleSupabase(),user,'Calendar reminders are ready. This is a test.');if(result!=='sent')throw new CalendarError('No push delivery succeeded. Enable push in the Agent Inbox and try again.',409);return json({message:'Test accepted by the push service. Check your registered devices.'});}
  else if(input.action==='sync'){if(!id)throw new CalendarError('Valid calendar ID required.');await syncSource(getServiceRoleSupabase(),user,id);}
  else if(input.action==='disconnect'){if(!id)throw new CalendarError('Valid calendar ID required.');await removeCalendarSource(user,id);}
  else throw new CalendarError('Choose a calendar action.');
  return json(await calendarOverview(db,user));
 }catch(e){return fail(e);}
}
