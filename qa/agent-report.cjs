const assert=require('node:assert/strict');
const {expandedRoutes,designRoutes}=require('./safety.cjs');
const {inventory,fullRoutes,fullDesignRoutes,routeAliases}=require('./route-inventory.cjs');
const {rules}=require('../src/components/designAudit.ts');
const viewports=['mobile','desktop'];
const validRules=Object.keys(rules);
// Only allow fixed identifiers and bounded numerical measurements across the boundary.
function summarizeAudit(viewport,route,audit,fullUx=false){
  assert(viewports.includes(viewport)&&(fullUx?fullDesignRoutes:designRoutes).includes(route));
  assert(Number.isFinite(audit.pages)&&audit.pages>=0&&audit.pages<=10000);
  assert(Array.isArray(audit.findings)&&audit.findings.length<=validRules.length);
  assert(audit.findings.every(r=>validRules.includes(r)));
  assert.equal(new Set(audit.findings).size,audit.findings.length);
  return {viewport,route,pages:audit.pages,flags:audit.findings.map(rule=>({rule,severity:rules[rule][0]}))};
}
async function checkDeployment(ctx,cfg,sha){
  const response=await ctx.request.get(cfg.app+'/api/qa/version',{maxRedirects:0,timeout:15000});
  try {
    assert(response.ok(),'Deployment identity unavailable');
    const json=await response.json();
    assert.equal(json.sha,sha,'Preview deployment SHA mismatch');
  } finally {await response.dispose();}
}
function makeReport(mode,sha,results,audits,fullUx=false){
  const expectedRoutes=mode==='production-public'?['/login']:['/login',...(fullUx?fullRoutes:expandedRoutes)];
  const expected=expectedRoutes.flatMap(route=>viewports.map(viewport=>viewport+':'+route));
  const passed=results.filter(r=>r.status==='pass');
  const failed=results.filter(r=>r.status==='fail').length;
  const keys=new Set(passed.map(r=>r.viewport+':'+r.route));
  const expectedAudit=mode==='production-public'?[]:(fullUx?fullDesignRoutes:designRoutes).flatMap(route=>viewports.map(viewport=>viewport+':'+route));
  const auditKeys=new Set(audits.map(r=>r.viewport+':'+r.route));
  const aliasesVerified=!fullUx||passed.every(r=>Object.hasOwn(routeAliases,r.route)?r.renderedRoute===routeAliases[r.route]:r.renderedRoute===undefined);
  const complete=aliasesVerified&&failed===0&&passed.length===expected.length&&keys.size===expected.length&&expected.every(k=>keys.has(k))&&
    audits.length===expectedAudit.length&&auditKeys.size===expectedAudit.length&&expectedAudit.every(k=>auditKeys.has(k))&&
    (mode!=='preview'||/^[a-f0-9]{40}$/.test(sha||''));
  return {schema:2,mode,...(fullUx?{scope:'authenticated-static',coverage:{...inventory(),expectedAliasDestinations:routeAliases}}:{}),checkedAt:new Date().toISOString(),deploymentSha:mode==='preview'?sha:null,expectedChecks:expected.length,passed:passed.length,failed,complete,results,design:{expectedViews:expectedAudit.length,auditedViews:audits.length,views:audits}};
}
module.exports={summarizeAudit,checkDeployment,makeReport};
