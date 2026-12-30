const assert=require('node:assert/strict');
// Fixed, read-only assertions for the explicitly seeded synthetic QA account.
// Never logs page text or real record IDs. The route guard remains active.
async function exerciseChief(page){
 const section=page.getByRole('region',{name:'Chief of Staff daily plan'});
 await section.getByRole('heading',{name:'Your daily plan',exact:true}).waitFor({timeout:20000});
 const next=section.getByRole('region',{name:'Next agent runs'});
 await next.waitFor({timeout:20000});
 assert(await next.locator('li').count()<=2,'Landing must show at most two run cards');
 assert(await next.getByText(/^In (\d+[dhm])/, {exact:false}).count()>0,'No visible countdown on landing');
 await next.getByRole('button',{name:/^All agents \(\d+\)$/}).click();
 await section.getByRole('heading',{name:'Set today’s focus',exact:true}).waitFor({timeout:10000});
 for(const href of ['/levelupos/sales','/career','/finance/agent','/levelupos/funding','/levelupos/contracts','/markets/agent','/levelupos/development','/dashboard?view=Agents#design-agent','/levelupos/performance','/fitness/workout-generator']){
  assert(await section.locator('a').evaluateAll((links,target)=>links.some(a=>a.getAttribute('href')===target),href),'Missing verified agent destination');
 }
 for(const status of ['Scheduled','Paused','Awaiting update','Schedule not verified','On demand']){
  assert(await section.getByText(status,{exact:true}).count()>0,'Missing required schedule state');
 }
 assert(await section.getByText(/^Last report:/).count()>0,'Last run time unavailable in interface');
 assert(await section.getByText(/^Expected:/).count()>0,'Expected time unavailable in interface');
 assert(await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)<=innerWidth+1),'Chief interaction caused horizontal overflow');
}
module.exports={exerciseChief};
