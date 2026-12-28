import {registerHooks} from 'node:module';
import {test} from 'node:test';
import assert from 'node:assert/strict';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!specifier.endsWith('.ts'))return next(specifier+'.ts',context);throw e;}}});
const {easternDay,parseCommand,health,makeBrief,matchTask,replyFor}=await import('../src/lib/levelupos/chief.ts');
const day='2026-12-27';
const task={id:'1',title:'Review resume',scope:'personal',due_date:'2026-12-26',priority:'normal',completed:false,version:0};
const signal=(id,scope,deadline,weight,researchOnly=false)=>({id,scope,title:id,reason:'Fixture',action:'Check source',deadline,weight,asOf:day,researchOnly});
const base={day,generatedAt:'2026-12-28T02:00:00Z',agents:[],focus:'sales',reviewed:[],tasks:[task],pending:0,answers:[],storageReady:true,signals:[signal('sales','sales',null,90),signal('career','career',day,60),signal('federal','contracting',day,90,true)]};
test('Eastern day / tomorrow / date validation',()=>{assert.equal(easternDay(new Date('2026-12-28T02:00:00Z')),day);assert.deepEqual(parseCommand('Remind me to review my resume by tomorrow',day),{kind:'add',title:'review my resume',scope:'personal',due:'2026-12-28',priority:'normal'});assert.throws(()=>parseCommand('Add task: report due 2027-02-30',day));assert.equal(parseCommand('Remind me to review funding by January 4th',day).due,'2027-01-04');assert.equal(parseCommand('Remind me to review funding by Monday',day).due,'2026-12-28');});
test('voice-friendly task updates and scope',()=>{assert.equal(parseCommand('Add sales task Review five leads due today',day).scope,'sales');assert.deepEqual(parseCommand('Move task: Review resume to tomorrow',day),{kind:'move',target:'Review resume',due:'2026-12-28'});assert.equal(parseCommand('I finished Review resume',day).kind,'complete');assert.equal(parseCommand('Focus on sales today',day).scope,'sales');});
test('delegation, agent status and context',()=>{assert.equal(parseCommand('Ask career: What jobs should I research?',day).scope,'career');assert.equal(parseCommand('Tell sales to look for law firms',day).kind,'ask');assert.deepEqual(parseCommand('Add funding context: Maryland hardware R&D',day),{kind:'context',scope:'funding',note:'Maryland hardware R&D'});assert.equal(parseCommand('How are my finances?',day).scope,'finance');assert.equal(parseCommand('Add sales context Focus on small law firms',day).kind,'context');assert.throws(()=>parseCommand('Sell all stocks',day));});
test('deadlines outrank focus, including overdue; federal research not a bid',()=>{const b=makeBrief(base);assert.equal(b.priorities[0].id,'task:1');assert.equal(b.priorities[1].id,'career');assert.deepEqual(b.deadlines.map(x=>x.id),['task:1','career']);assert.ok(replyFor({kind:'deadlines'},b).includes(day));});
test('reviewed recommendation hidden from priorities, deadline stays',()=>{const b=makeBrief({...base,reviewed:[{id:'career',title:'career'}]});assert.ok(!b.priorities.some(x=>x.id==='career'));assert.ok(b.deadlines.some(x=>x.id==='career'));});
test('agent health complete/partial/missing/stale',()=>{assert.equal(health('sales','2026-12-23','complete',day,'').status,'stale');assert.equal(health('finance',null,null,day,'').status,'waiting');assert.equal(health('funding',day,'partial',day,'').status,'partial');assert.equal(health('markets',day,'unavailable',day,'').status,'unavailable');});
test('ambiguous task titles cannot mutate another task',()=>{assert.equal(matchTask([task],'review resume').id,'1');assert.throws(()=>matchTask([task],'review'));assert.throws(()=>matchTask([task,{...task,id:'2'}],'Review resume'));});
const {readChief}=await import('../src/lib/levelupos/chief-server.ts');
function fake(tables){return {from(table){let single=false;const c={select(){return c},eq(){return c},not(){return c},gte(){return c},order(){return c},limit(){return c},maybeSingle(){single=true;return c},then(resolve,reject){const t=tables[table];return Promise.resolve(t===undefined?{error:{code:'missing'},data:null,count:null}:{error:null,data:single?t[0]??null:t,count:t.length}).then(resolve,reject)}};return c}}}
test('all six failures are isolated, own tasks remain visible',async()=>{const b=await readChief(fake({levelupos_chief_tasks:[task],levelupos_chief_focus:[],levelupos_chief_reviews:[]}), 'test',new Date('2026-12-28T02:00:00Z'));assert.equal(b.agents.length,6);assert.ok(b.agents.every(a=>a.status==='unavailable'));assert.equal(b.storageReady,true);assert.equal(b.priorities[0].id,'task:1');});
test('all six read adapters return no fake records',async()=>{const b=await readChief(fake({levelupos_sales_prospects:[],levelupos_sales_research_runs:[],career_digests:[],career_opportunities:[],levelupos_finance_reports:[],levelupos_funding_opportunities:[],levelupos_funding_runs:[],levelupos_contract_opportunities:[],levelupos_contract_runs:[],levelupos_market_reports:[],market_watchlist:[],levelupos_chief_tasks:[],levelupos_chief_focus:[],levelupos_chief_reviews:[],levelupos_agent_questions:[]}), 'test',new Date('2026-12-28T02:00:00Z'));assert.equal(b.agents.length,6);assert.ok(b.agents.every(a=>a.status==='waiting'));assert.equal(b.priorities.length,0);assert.equal(b.pending,0);});
const {resolveFollowup}=await import('../src/lib/levelupos/chief.ts');
test('explicit task context resolves spoken follow-ups without guessing titles',()=>{
 const c={taskId:'exact-task-id',awaitingDeadline:true};
 assert.deepEqual(resolveFollowup('Tomorrow.',c,day),{message:'Move task: exact-task-id to 2026-12-28'});
 assert.deepEqual(resolveFollowup('Make it high priority.',c,day),{message:'Prioritize task: exact-task-id'});
 assert.deepEqual(resolveFollowup('Move it to Friday',c,day),{message:'Move task: exact-task-id to Friday'});
 assert.deepEqual(resolveFollowup('Mark it done',c,day),{message:'Complete task: exact-task-id'});
 assert.deepEqual(resolveFollowup('Reopen it',c,day),{message:'Reopen task: exact-task-id'});
 assert.ok('reply' in resolveFollowup('Mark it done',{},day));
 assert.deepEqual(resolveFollowup('Tomorrow',{},day),{message:'Tomorrow'});
 assert.equal(resolveFollowup('No deadline',c,day).context.taskId,'exact-task-id');
});
test('agent follow-ups require an explicitly selected agent',()=>{
 assert.deepEqual(resolveFollowup('What about career?',{},day),{message:'Show career'});
 assert.deepEqual(resolveFollowup('Ask them to find new jobs',{agent:'career'},day),{message:'Ask career: find new jobs'});
 assert.ok('reply' in resolveFollowup('Tell them to research',{},day));
 assert.ok('reply' in resolveFollowup('Thank you',{},day));
});
