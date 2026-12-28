import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {test} from 'node:test';
registerHooks({resolve(s,c,next){try{return next(s,c);}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&s.startsWith('.')&&!s.endsWith('.ts'))return next(s+'.ts',c);throw e;}}});
const {priorityConversation,normalizePriorityFlow,normalizePriorityReceipt}=await import('../src/lib/levelupos/chief-priorities.ts');
const {normalizeContext}=await import('../src/lib/levelupos/chief-memory.ts');
const day='2026-12-28';
const brief={day,tasks:[]};
const initial=()=>priorityConversation('Update my priorities',{},brief).context;
const titles=ctx=>ctx.priorityFlow?.items.map(i=>i.title)??[];
const next=(msg,ctx,view=brief)=>{const r=priorityConversation(msg,ctx,view);assert.ok(r,msg);return r;};
test('complete reported transcript: safe acknowledgements, questions, additions, actual commit intent and receipt',()=>{
 let ctx={};
 for(const msg of ["Update my priorities ask me what they are and I'll tell you","Update my plan","What option what do I need to say","Update my priorities"]){const r=next(msg,ctx);assert.ok(!r.save);assert.match(r.reply,msg.startsWith('What option')?/You can just talk to me/:/What are your top priorities/);ctx=normalizeContext(r.context);}
 let r=next('Add a new priority to our dashboard call it pick the kids up from daycare',ctx);ctx=normalizeContext(r.context);assert.deepEqual(titles(ctx),['Pick the kids up from daycare']);
 r=next('Update priorities',ctx);assert.ok(!r.save);assert.match(r.reply,/current draft/);ctx=normalizeContext(r.context);assert.equal(titles(ctx).length,1);
 r=next('Thank you so much',ctx);assert.match(r.reply,/welcome/i);ctx=normalizeContext(r.context);assert.equal(titles(ctx).length,1);
 r=next('Pick kids up from daycare',ctx);ctx=normalizeContext(r.context);assert.equal(titles(ctx).length,1);
 r=next('What a ball game',ctx);ctx=normalizeContext(r.context);assert.deepEqual(titles(ctx),['Pick the kids up from daycare']);
 r=next('Also add reach out to business prospects',ctx);ctx=normalizeContext(r.context);assert.deepEqual(titles(ctx),['Pick the kids up from daycare','Reach out to business prospects']);
 r=next('All right go ahead you can add those now',ctx);assert.deepEqual(r.save.map(i=>i.title),titles(ctx));
 const receipt=normalizeContext({priorityReceipt:r.save.map(i=>i.title)});
 const saved={day,tasks:r.save.map((x,i)=>({id:String(i),title:x.title,completed:false,priority:'high',scope:x.scope,due_date:x.due}))};
 r=next('Were those at',receipt,saved);assert.match(r.reply,/Daily Plan → Tasks/);assert.match(r.reply,/Reach out to business prospects/);
 assert.equal(priorityConversation('Are you going',receipt,saved),null);
});
test('the later actual live exchange alone, not just the full transcript',()=>{
 let ctx=initial();
 for(const filler of ['Thank you so much','What a ball game','Are you going','Hey man','Okay','Hold on','Where are those at']){const r=next(filler,ctx);assert.ok(!r.save);ctx=r.context;assert.deepEqual(titles(ctx),[]);}
 ctx=next('Pick kids up from daycare',ctx).context;
 ctx=next('Also add reach out to business prospects',ctx).context;
 assert.deepEqual(titles(ctx),['Pick kids up from daycare','Reach out to business prospects']);
 assert.equal(next('All right go ahead you can add those now',ctx).save.length,2);
});
test('draft accumulates instead of destructive replacement, allows duplicate correction and no implicit save',()=>{
 let ctx=next('Finish the demo tomorrow',initial()).context;
 ctx=next('Call the attorney Friday',ctx).context;
 assert.deepEqual(titles(ctx),['Finish the demo','Call the attorney']);assert.equal(ctx.priorityFlow.items[0].due,'2026-12-29');
 for(const phrase of ['thanks so much','Thank you very much','all right','sounds good','what a game','are you going','where are those at','no','don’t save them','go ahead and do not add those','are you sure you should add them','no wait save those','I think I should call him']){const r=next(phrase,ctx);assert.ok(!r.save,phrase);assert.deepEqual(titles(r.context),titles(ctx),phrase);}
 for(const phrase of ['save them','yes','yes please','go ahead','all right go ahead you can add those now','okay go ahead and add those now','you can save them now','add both','save this','save those to my dashboard'])assert.equal(next(phrase,ctx).save?.length,2,phrase);
});
test('explicit draft edits, discard, and direct natural additions work',()=>{
 let ctx=next('Add a priority called daycare pickup',{}).context;assert.deepEqual(titles(ctx),['Daycare pickup']);
 ctx=next('Add another priority called send invoices',ctx).context;assert.deepEqual(titles(ctx),['Daycare pickup','Send invoices']);
 ctx=next('Change the first one to pick up the kids',ctx).context;assert.deepEqual(titles(ctx),['Pick up the kids','Send invoices']);
 ctx=next('Remove the second priority',ctx).context;assert.deepEqual(titles(ctx),['Pick up the kids']);
 assert.deepEqual(next('Cancel',ctx).context,{});
});
test('legacy unsafe drafts are quarantined without deleting historical chat or saved tasks',()=>{
 assert.equal(normalizePriorityFlow({mode:'confirm',items:[{title:'Are you going',due:null,scope:'personal'}]}),undefined);
 assert.equal(normalizePriorityFlow({version:2,mode:'confirm',items:[{title:'Thank you so much',due:null,scope:'personal'}]}),undefined);
 assert.equal(normalizePriorityFlow({version:2,mode:'confirm',items:[{title:'All right go ahead you can add those now',due:null,scope:'personal'}]}),undefined);
 assert.equal(normalizePriorityReceipt(['Pick up kids'])[0],'Pick up kids');
});
