import {registerHooks} from 'node:module';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
registerHooks({resolve(specifier,context,next){
 if(specifier.startsWith('@/'))return next(new URL('../src/'+specifier.slice(2)+'.ts',import.meta.url).href,context);
 try{return next(specifier,context);}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!specifier.endsWith('.ts'))return next(specifier+'.ts',context);throw e;}
}});
const {priorityConversation,normalizePriorityFlow}=await import('../src/lib/levelupos/chief-priorities.ts');
const {validateReviewEdit}=await import('../src/lib/finance/transaction-review.ts');
const brief={day:'2026-12-28',tasks:[{title:'Review resume',due_date:'2026-12-30',completed:false}]};
test('reported phrases begin a guided conversation, help preserves draft',()=>{
 for(const s of ["Update my priorities ask me what they are and I'll tell you","Update my plan","Update my priorities"]){
  const result=priorityConversation(s,{},brief);assert.match(result.reply,/What are your top priorities/);assert.equal(result.context.priorityFlow.mode,'collect');
 }
 const start=priorityConversation('Update my plan',{},brief);
 const help=priorityConversation('What option what do I need to say',start.context,brief);
 assert.match(help.reply,/You can just talk to me/);assert.deepEqual(help.context,start.context);
});
test('natural task list with deadlines is read back before explicit save',()=>{
 const start=priorityConversation('Update my priorities',{},brief);
 const draft=priorityConversation('My priorities are finish the demo tomorrow and call the attorney Friday',start.context,brief);
 assert.match(draft.reply,/Finish the demo — due 2026-12-29/);
 assert.match(draft.reply,/Call the attorney — due 2027-01-01/);
 assert.equal(draft.save,undefined);
 const add=priorityConversation('also review resume',draft.context,brief);
 assert.match(add.reply,/Review resume — keep due 2026-12-30/);
 assert.equal(priorityConversation('save them',add.context,brief).save.length,3);
 assert.deepEqual(priorityConversation('cancel',add.context,brief).context,{});
});
test('no empty or invalid draft confirmations; preserved compound nouns',()=>{
 const start=priorityConversation('Update my plan',{},brief);
 assert.equal(priorityConversation('yes',start.context,brief).save,undefined);
 const draft=priorityConversation('Review research and development',start.context,brief);
 assert.equal(draft.context.priorityFlow.items.length,1);
 assert.deepEqual(normalizePriorityFlow(draft.context.priorityFlow),draft.context.priorityFlow);
 assert.equal(normalizePriorityFlow({mode:'confirm',items:[]}),undefined);
 assert.equal(normalizePriorityFlow({mode:'confirm',items:[{title:'x',due:'2027-02-30',scope:'personal'}]}),undefined);
});
test('review requires explicit confirmation and category; transfer supported',()=>{
 const id='12345678-1234-1234-1234-123456789abc';
 const e={id,version:1,name:' Family groceries ',note:'',category_id:null,is_transfer:false,confirm:false};
 assert.equal(validateReviewEdit(e).name,'Family groceries');
 assert.throws(()=>validateReviewEdit({...e,confirm:true}));
 assert.equal(validateReviewEdit({...e,confirm:true,is_transfer:true}).is_transfer,true);
 assert.throws(()=>validateReviewEdit({...e,id:'bad'}));
 assert.throws(()=>validateReviewEdit({...e,name:'  '}));
 assert.throws(()=>validateReviewEdit({...e,version:-1}));
 assert.equal(validateReviewEdit({...e,confirm:true,category_id:id}).confirm,true);
});
test('review push has separate notification tag and opens review inbox',()=>{
 const handlers={};let notification;const self={addEventListener:(type,fn)=>handlers[type]=fn,registration:{showNotification:(title,opts)=>{notification={title,opts};return Promise.resolve();}}};
 runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self});
 handlers.push({data:{json:()=>({title:'LevelUp · Review transactions',body:'New bank activity is ready to review.',data:{kind:'transaction_review',url:'/finance/review'}})},waitUntil:()=>{}});
 assert.equal(notification.opts.tag,'levelup-finance-review');assert.equal(notification.opts.data.url,'/finance/review');assert.equal(notification.opts.actions.length,0);
});
