const assert=require('node:assert/strict');
const REGISTRY_ROUTES=Object.freeze(['/levelupos/chief-of-staff','/levelupos/development']);
const STATES=Object.freeze(['empty','populated-stale']);
async function exerciseRegistry(page,route,state,fixtureTitle){
 assert(REGISTRY_ROUTES.includes(route)&&STATES.includes(state));
 const panel=page.getByRole('region',{name:'Work registry',exact:true});
 await panel.getByRole('heading',{name:'Work registry',exact:true}).waitFor({timeout:20000});
 assert.equal(await panel.getByText(/Coordination data unavailable/).count(),0,'Registry read failed');
 for(const label of ['Working / testing','Blocked','Review','Stale reservations']) await panel.getByText(label,{exact:true}).waitFor({timeout:10000});
 await panel.getByText(/Registered work only. Existing approvals are unchanged/).waitFor({timeout:10000});
 if(state==='empty'){
  await panel.getByText(/No active registered work/).waitFor({timeout:10000});
  assert.equal(await panel.getByText(/Expired reservations are still held/).count(),0);
 }else{
  assert.equal(fixtureTitle,'QA registry synthetic stale work');
  await panel.getByRole('heading',{name:fixtureTitle,exact:true}).waitFor({timeout:10000});
  await panel.getByText(/Expired reservations are still held/).waitFor({timeout:10000});
  assert.equal(await panel.getByText(/No active registered work/).count(),0);
  if(route==='/levelupos/development') await panel.getByText('qa:registry-fixture',{exact:false}).waitFor({timeout:10000});
 }
 if(route==='/levelupos/chief-of-staff'){
  const link=panel.getByRole('link',{name:'Open coordination',exact:true});
  assert.equal(await link.getAttribute('href'),'/levelupos/development#work-registry');
 }
 assert(await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)<=innerWidth+1),'Registry horizontal overflow');
}
module.exports={REGISTRY_ROUTES,STATES,exerciseRegistry};
