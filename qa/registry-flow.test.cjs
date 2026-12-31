const {test}=require('node:test');
const assert=require('node:assert/strict');
const {exerciseRegistry,REGISTRY_ROUTES}=require('./registry-flow.cjs');
function fake(state,{error=false,overflow=false,link='/levelupos/development#work-registry'}={}){
 const present=t=>{if(typeof t==='string') return t==='QA registry synthetic stale work'||t==='qa:registry-fixture'?state==='populated-stale':true;
 const s=t.source;return s.includes('Coordination data unavailable')?error:s.includes('No active registered work')?state==='empty':s.includes('Expired reservations')?state==='populated-stale':true;};
 const locator=t=>({waitFor:async()=>assert(present(t)),count:async()=>Number(present(t)),getAttribute:async()=>link});
 const panel={getByRole:(_r,o)=>locator(o.name),getByText:t=>locator(t)};
 return {getByRole:()=>panel,evaluate:async()=>!overflow};
}
for(const route of REGISTRY_ROUTES)for(const state of ['empty','populated-stale'])test(route+' '+state,()=>exerciseRegistry(fake(state),route,state,'QA registry synthetic stale work'));
test('fail closed on registry read error',()=>assert.rejects(()=>exerciseRegistry(fake('empty',{error:true}),REGISTRY_ROUTES[0],'empty','')));
test('fails mismatched fixture state',()=>assert.rejects(()=>exerciseRegistry(fake('empty'),REGISTRY_ROUTES[1],'populated-stale','QA registry synthetic stale work')));
test('fails missing navigation destination and overflow',async()=>{await assert.rejects(()=>exerciseRegistry(fake('empty',{link:'/wrong'}),REGISTRY_ROUTES[0],'empty',''));await assert.rejects(()=>exerciseRegistry(fake('empty',{overflow:true}),REGISTRY_ROUTES[1],'empty',''));});
test('rejects unrecognized state or route',async()=>{await assert.rejects(()=>exerciseRegistry(fake('empty'),'/wrong','empty',''));await assert.rejects(()=>exerciseRegistry(fake('empty'),REGISTRY_ROUTES[0],'error',''));});
