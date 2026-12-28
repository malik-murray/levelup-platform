import {registerHooks} from 'node:module';
import {test} from 'node:test';import assert from 'node:assert/strict';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!specifier.endsWith('.ts'))return next(specifier+'.ts',context);throw e;}}});
const {localInstant,dayWindow,conflicts,validateEvent}=await import('../src/lib/levelupos/calendar.ts');
const {parseFeed,providerURL,sealFeed,openFeed}=await import('../src/lib/levelupos/calendar-feeds.ts');
const now=new Date('2026-12-28T12:00:00Z');
const ics=(events)=>['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Calendar test//EN',...events,'END:VCALENDAR'].join('\r\n')+'\r\n';
const e=(uid,fields)=>['BEGIN:VEVENT','UID:'+uid,'DTSTAMP:20261228T000000Z',...fields,'END:VEVENT'];
test('DST boundaries and Eastern conversion',()=>{assert.equal(localInstant('2026-12-29T14:00').toISOString(),'2026-12-29T19:00:00.000Z');assert.throws(()=>localInstant('2027-03-14T02:30'));const [a,b]=dayWindow('2027-03-14');assert.equal(Date.parse(b)-Date.parse(a),23*3600000);});
test('URL validation prevents SSRF and rejects userinfo and redirects by design',()=>{assert.equal(providerURL('webcal://p01-caldav.icloud.com/published/abc').provider,'icloud');assert.equal(providerURL('https://calendar.google.com/calendar/ical/sample/private-token/basic.ics').provider,'google');assert.equal(providerURL('https://outlook.live.com/owa/calendar/sample/calendar.ics').provider,'outlook');for(const u of ['https://127.0.0.1/published/a','https://calendar.google.com.evil.example/calendar/ical/x.ics','https://user@calendar.google.com/calendar/ical/x.ics','http://calendar.google.com/calendar/ical/x.ics'])assert.throws(()=>providerURL(u));});
test('feed credentials are encrypted, tampering fails',()=>{process.env.CALENDAR_FEED_KEY='fixture-not-a-real-key';const raw='https://calendar.google.com/calendar/ical/demo/private/basic.ics';const encrypted=sealFeed(raw);assert.ok(!encrypted.includes(raw));assert.equal(openFeed(encrypted),raw);assert.throws(()=>openFeed(encrypted.slice(0,-5)+'zzzzz'));});
test('recurring events, exceptions, all-day and Eastern timestamps',()=>{const v=ics([...e('r',['DTSTART;TZID=America/New_York:20261229T140000','DTEND;TZID=America/New_York:20261229T150000','RRULE:FREQ=DAILY;COUNT=3','EXDATE;TZID=America/New_York:20261230T140000','SUMMARY:Client meeting']),...e('a',['DTSTART;VALUE=DATE:20261229','DTEND;VALUE=DATE:20261230','SUMMARY:Holiday','TRANSP:TRANSPARENT'])]);const rows=parseFeed(v,now);assert.equal(rows.length,3);assert.equal(rows[0].all_day,true);assert.equal(rows[0].busy,false);assert.equal(rows[1].starts_at,'2026-12-29T19:00:00.000Z');assert.equal(rows[2].starts_at,'2026-12-31T19:00:00.000Z');assert.deepEqual(parseFeed(v,now),rows);});
test('conflict uses half-open intervals and ignores transparent events',()=>{const a={id:'a',title:'Appointment',starts_at:'2026-12-29T19:00:00Z',ends_at:'2026-12-29T20:00:00Z',busy:true};assert.equal(conflicts([a],{starts_at:'2026-12-29T19:30:00Z',ends_at:'2026-12-29T20:30:00Z'}).length,1);assert.equal(conflicts([a],{starts_at:'2026-12-29T20:00:00Z',ends_at:'2026-12-29T21:00:00Z'}).length,0);assert.equal(conflicts([{...a,busy:false}],a).length,0);});
test('invalid feed is rejected and invalid dates cannot save',()=>{assert.throws(()=>parseFeed('<html>not a calendar</html>',now));assert.throws(()=>validateEvent({title:'Bad',starts_at:'2026-12-29T20:00:00Z',ends_at:'2026-12-29T19:00:00Z',reminder_minutes:[15]}));});
test('fetch uses restricted URL, no redirects, and returns a valid synthetic feed',async()=>{
 const {fetchFeed}=await import('../src/lib/levelupos/calendar-feeds.ts');const original=globalThis.fetch;
 try{globalThis.fetch=async(url,opts)=>{assert.ok(url.startsWith('https://calendar.google.com/'));assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');return new Response(ics(e('mock',['DTSTART:20261229T190000Z','DTEND:20261229T200000Z','SUMMARY:Mock'])),{headers:{'Content-Type':'text/calendar'}});};
 assert.equal(parseFeed(await fetchFeed('https://calendar.google.com/calendar/ical/test/private/basic.ics'),now).length,1);
 await assert.rejects(()=>fetchFeed('https://evil.google.com/calendar/ical/test/basic.ics'));
 }finally{globalThis.fetch=original;}
});
test('service worker shows a calendar reminder with its own tag and calendar click target',async()=>{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');const handlers={};let notification;
 const self={addEventListener:(type,fn)=>handlers[type]=fn,registration:{showNotification:(title,opts)=>{notification={title,opts};return Promise.resolve();}}};
 runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self});
 handlers.push({data:{json:()=>({title:'LevelUp · Calendar reminder',body:'Open Calendar for details.',data:{kind:'calendar',tag:'fixture',url:'/levelupos/calendar'}})},waitUntil:()=>{}});
 assert.equal(notification.opts.tag,'levelup-calendar-fixture');assert.equal(notification.opts.data.url,'/levelupos/calendar');
});
