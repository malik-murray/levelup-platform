const {test}=require('node:test');
const assert=require('node:assert/strict');
const {expandedRoutes,designRoutes}=require('./safety.cjs');
const {summarizeAudit,makeReport,checkDeployment}=require('./agent-report.cjs');
const sha='a'.repeat(40);
const results=['mobile','desktop'].flatMap(viewport=>['/login',...expandedRoutes].map(route=>({viewport,route,status:'pass'})));
const audits=['mobile','desktop'].flatMap(viewport=>designRoutes.map(route=>summarizeAudit(viewport,route,{pages:2,findings:['unnamed']})));
test('expanded coverage retains every design screen',()=>{assert.equal(expandedRoutes.length,26);assert.equal(designRoutes.length,15);assert.equal(results.length,54);assert.equal(audits.length,30)});
test('preview evidence requires exact coverage, commit and complete audit',()=>{
 assert(makeReport('preview',sha,results,audits).complete);
 assert(!makeReport('preview',null,results,audits).complete);
 assert(!makeReport('preview',sha,[...results.slice(1),results[1]],audits).complete);
 assert(!makeReport('preview',sha,results,audits.slice(1)).complete);
 assert(!makeReport('preview',sha,[...results,{status:'fail'}],audits).complete);
});
test('flags use only trusted rules, numeric measurements and fixed routes',()=>{
 assert.deepEqual(summarizeAudit('mobile','/dashboard',{pages:1,findings:['overflow'],secret:'not retained'}),{viewport:'mobile',route:'/dashboard',pages:1,flags:[{rule:'overflow',severity:'High'}]});
 assert.throws(()=>summarizeAudit('mobile','/dashboard',{pages:1,findings:['private value']}));
 assert.throws(()=>summarizeAudit('mobile','/dashboard',{pages:Infinity,findings:[]}));
 assert.throws(()=>summarizeAudit('mobile','/unknown',{pages:1,findings:[]}));
});
test('version verification rejects mismatches, redirects, and missing SHA',async()=>{
 let disposed=0;
 const make=(value,ok=true)=>({request:{get:async(url,options)=>{assert.equal(url,'https://preview.example.test/api/qa/version');assert.equal(options.maxRedirects,0);return {ok:()=>ok,json:async()=>({sha:value}),dispose:async()=>{disposed++}}}}});
 const cfg={app:'https://preview.example.test'};
 await checkDeployment(make(sha),cfg,sha);
 await assert.rejects(checkDeployment(make('b'.repeat(40)),cfg,sha));
 await assert.rejects(checkDeployment(make(null),cfg,sha));
 await assert.rejects(checkDeployment(make(sha,false),cfg,sha));
 assert.equal(disposed,4);
});
test('production only accepts anonymous login results, not authenticated claims',()=>{
 const login=results.filter(x=>x.route==='/login');
 assert(makeReport('production-public',null,login,[]).complete);
 assert(!makeReport('production-public',null,results,audits).complete);
});

test('full UX verifies the exact habit alias and audits the canonical page once per viewport',()=>{
 const {fullRoutes,fullDesignRoutes,routeAliases}=require('./route-inventory.cjs');
 assert.equal(routeAliases['/habit/today'],'/habit');
 const rr=['mobile','desktop'].flatMap(viewport=>['/login',...fullRoutes].map(route=>({viewport,route,status:'pass',...(routeAliases[route]?{renderedRoute:routeAliases[route]}:{})})));
 const aa=['mobile','desktop'].flatMap(viewport=>fullDesignRoutes.map(route=>summarizeAudit(viewport,route,{pages:1,findings:[]},true)));
 const report=makeReport('preview',sha,rr,aa,true);
 assert(report.complete);assert.equal(report.design.auditedViews,2*fullDesignRoutes.length);assert.equal(report.coverage.expectedAliasDestinations['/habit/today'],'/habit');
 assert(!makeReport('preview',sha,rr.map(r=>r.route==='/habit/today'?{...r,renderedRoute:'/dashboard'}:r),aa,true).complete);
 assert(!makeReport('preview',sha,rr.map(r=>r.route==='/habit/today'?{...r,renderedRoute:undefined}:r),aa,true).complete);
 assert.throws(()=>summarizeAudit('mobile','/habit/today',{pages:1,findings:[]},true));
});
