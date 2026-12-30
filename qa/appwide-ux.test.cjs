const {test}=require('node:test');
const assert=require('node:assert/strict');
const {inventory,fullRoutes,fullDesignRoutes,routeAliases}=require('./route-inventory.cjs');
const {appScreen,screenRoute,viewBucket}=require('../src/components/designAudit.ts');
const {runTiming,parseSchedule,remainingLabel}=require('../src/lib/levelupos/agent-run-timing.ts');
const {makeReport,summarizeAudit}=require('./agent-report.cjs');
test('full route inventory includes every static authenticated Finance page and excludes record IDs',()=>{
 const inv=inventory();
 assert(fullRoutes.includes('/finance/transactions'));assert(fullRoutes.includes('/finance/concierge/budget'));
 assert(inv.dynamic.includes('/finance/categorize/[id]'));assert(!fullRoutes.some(p=>p.includes('[')));
 assert(inv.alternate.includes('/login'));assert(fullRoutes.length>26);
 assert.equal(appScreen('/finance/categorize/private-record-id'),'Finance · Categorize · Detail');
 assert.equal(screenRoute('Finance · Categorize · Detail'),'/finance');
 assert.equal(viewBucket(390),'mobile');assert.equal(viewBucket(1440),'desktop');
});
test('full reports require every static route and never claim dynamic/public coverage',()=>{
 const results=['mobile','desktop'].flatMap(viewport=>['/login',...fullRoutes].map(route=>({viewport,route,status:'pass',...(routeAliases[route]?{renderedRoute:routeAliases[route]}:{})})));
 const audits=['mobile','desktop'].flatMap(viewport=>fullDesignRoutes.map(route=>summarizeAudit(viewport,route,{pages:1,findings:[]},true)));
 const r=makeReport('preview','a'.repeat(40),results,audits,true);
 assert(r.complete);assert.equal(r.scope,'authenticated-static');assert(r.coverage.dynamic.length);assert(!makeReport('preview','a'.repeat(40),results.slice(1),audits,true).complete);
});
const sample={scope:'sales',state:'scheduled',cadence:'daily',next_run_at:'2026-12-30T13:00:00Z',last_check_at:'2026-12-29T13:00:00Z',verified_at:'2026-12-30T11:00:00Z'};
test('timing distinguishes scheduled, overdue, completed occurrence, paused and stale',()=>{
 const now=Date.parse('2026-12-30T12:00:00Z'),schedule=parseSchedule(sample);
 let a={scope:'sales',lastRunAt:'2026-12-29T13:00:00Z',schedule};
 assert.equal(runTiming(a,now).status,'Scheduled');assert.equal(remainingLabel(runTiming(a,now).remaining),'1h 0m');
 assert.equal(runTiming(a,Date.parse('2026-12-30T14:00:00Z')).status,'Awaiting update');
 a={...a,lastRunAt:'2026-12-30T13:30:00Z'};assert.equal(new Date(runTiming(a,Date.parse('2026-12-30T14:00:00Z')).next).toISOString(),'2026-12-31T13:00:00.000Z');
 assert.equal(runTiming({...a,schedule:parseSchedule({...sample,state:'paused'})},now).status,'Paused');
 assert.equal(runTiming(a,Date.parse('2027-01-04T00:00:00Z')).status,'Schedule not verified');
 assert.equal(runTiming({...a,running:true},now).status,'Running');
});
test('daily Eastern countdown preserves local time across DST',()=>{
 const schedule=parseSchedule({...sample,verified_at:'2027-03-13T11:00:00Z',next_run_at:'2027-03-13T13:00:00Z'});
 const r=runTiming({scope:'sales',lastRunAt:'2027-03-13T13:01:00Z',schedule},Date.parse('2027-03-13T14:00:00Z'));
 assert.equal(new Date(r.next).toISOString(),'2027-03-14T12:00:00.000Z');
});
