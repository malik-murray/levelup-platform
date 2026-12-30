const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {exerciseChief}=require('./chief-flow.cjs');
const destinations=['/levelupos/sales','/career','/finance/agent','/levelupos/funding','/levelupos/contracts','/markets/agent','/levelupos/development','/dashboard?view=Agents#design-agent','/levelupos/performance','/fitness/workout-generator'];
test('Chief read-only live feature contract checks both viewports and rejects wrong destination or absent countdown',{timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
 try {
  for(const [width,height] of [[390,844],[1440,900]]){
   const page=await browser.newPage({viewport:{width,height}});
   const fixture=(wrong=false,noClock=false)=>'<meta name="viewport" content="width=device-width,initial-scale=1"><section aria-label="Chief of Staff daily plan"><h2>Your daily plan</h2><section aria-label="Next agent runs"><ul><li>'+ (noClock?'Not scheduled':'In 2h 0m')+'</li></ul><button onclick="this.parentElement.hidden=true;document.getElementById(\'all\').hidden=false">All agents (10)</button></section><div id="all" hidden><h3>Set today’s focus</h3>'+destinations.map((d,i)=>'<a href="'+(wrong&&i===0?'/wrong':d)+'">Agent</a><br>').join('')+['Scheduled','Paused','Awaiting update','Schedule not verified','On demand','Last report: Dec 30, 4 AM','Expected: Dec 30, 6 AM'].map(s=>'<p>'+s+'</p>').join('')+'</div></section>';
   await page.setContent(fixture());await exerciseChief(page);
   await page.setContent(fixture(true));await assert.rejects(exerciseChief(page),/Missing verified agent destination/);
   await page.setContent(fixture(false,true));await assert.rejects(exerciseChief(page),/No visible countdown/);
   await page.close();
  }
 }finally{await browser.close();}
});
