const assert=require('node:assert/strict');
const CENTER='/levelupos/chief-of-staff';
const TABS=Object.freeze([['overview','Overview'],['work','Work & approvals'],['inbox','Inbox'],['sales','Sales']]);
const UNAUTH_ROUTES=Object.freeze([
  CENTER,
  CENTER+'?view=overview',
  CENTER+'?view=work',
  CENTER+'?view=inbox',
  CENTER+'?view=sales',
  CENTER+'?view=unknown',
  CENTER+'?view=inbox&agent=sales',
  '/levelupos/development',
  '/levelupos/ask',
  '/levelupos/sales'
]);
const CHECKS=Object.freeze([
  'unauthenticated-tabs',
  'guest-isolation',
  'standalone-unauth',
  'overview-active',
  'tab-navigation',
  'keyboard-focus',
  'overflow',
  'direct-links',
  'unknown-fallback',
  'back-forward',
  'work-pane',
  'inbox-return',
  'sales-queues',
  'standalone-auth'
]);

function viewOf(url){
  const parsed=new URL(url);
  const view=parsed.searchParams.get('view');
  return TABS.some(([key])=>key===view)?view:'overview';
}
async function overflow(page){
  assert(await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)<=innerWidth+1),'Command Center caused horizontal overflow');
}
async function heading(page,name){
  await page.getByRole('heading',{name,exact:true}).waitFor({timeout:20000});
}
async function nav(page){
  const tabs=page.getByRole('navigation',{name:'Agent Command Center views'});
  await tabs.waitFor({timeout:20000});
  return tabs;
}
async function assertActive(page,key){
  const tabs=await nav(page);
  for(const [id,label] of TABS){
    const current=await tabs.getByRole('link',{name:label,exact:true}).getAttribute('aria-current');
    if(id===key) assert.equal(current,'page','Active Command Center tab mismatch');
    else assert.equal(current,null,'Inactive Command Center tab marked current');
  }
}
async function assertCenterUrl(page,origin,key,extra={}){
  const url=new URL(page.url());
  assert.equal(url.origin,origin,'Unexpected origin');
  assert.equal(url.pathname,CENTER,'Left Agent Command Center');
  assert.equal(viewOf(page.url()),key,'Unexpected Command Center view');
  for(const [name,value] of Object.entries(extra)) assert.equal(url.searchParams.get(name),value,'Unexpected Command Center query');
}
async function gotoPath(page,origin,path){
  const response=await page.goto(origin+path,{waitUntil:'domcontentloaded',timeout:45000});
  assert(response&&response.ok(),'Page HTTP failure');
  assert.equal(new URL(page.url()).origin,origin,'Unexpected origin');
}
async function exerciseUnauthenticatedCommandCenter(page,origin){
  for(const route of UNAUTH_ROUTES){
    await gotoPath(page,origin,route);
    assert.equal(new URL(page.url()).pathname,'/login','Unauthenticated Command Center route did not require login');
    assert.equal(await page.getByRole('heading',{name:'Agent Command Center',exact:true}).count(),0,'Unauthenticated page exposed Command Center');
  }
  await gotoPath(page,origin,'/guest');
  assert.equal(await page.getByRole('heading',{name:'Agent Command Center',exact:true}).count(),0,'Guest page exposed Command Center');
}
async function salesQueueGroup(page){
  try { await heading(page,'Sales Command Center'); }
  catch { throw Error('sales-heading'); }
  const width=page.viewportSize()?.width||0;
  const group=page.getByRole('group',{name:width<640?'Outreach queues':'Sales workspace'});
  try { await group.waitFor({state:'visible',timeout:45000}); }
  catch { throw Error('sales-group'); }
  return group;
}
function salesInventoryExpected(mode='off'){
  if(mode==='off') return null;
  if(mode==='zero') return 0;
  if(mode==='full') return 100;
  throw Error('sales-inventory-mode');
}
async function assertSalesInventory(page,channel,expected,timeout=15000){
  assert(['email','LinkedIn'].includes(channel),'sales-inventory-channel');
  assert([0,100].includes(expected),'sales-inventory-mode');
  const label=new RegExp('\\bUnused '+channel+' drafts:\\s*'+expected+'\\s*/\\s*100\\b','i');
  try { await page.getByText(label).waitFor({state:'visible',timeout}); }
  catch { throw Error(channel==='email'?'sales-inventory-email':'sales-inventory-linkedin'); }
}
async function exerciseSalesQueues(page,options={}){
  const queues=await salesQueueGroup(page);
  const linkedin=queues.getByRole('button',{name:'LinkedIn queue',exact:true});
  const email=queues.getByRole('button',{name:'Email queue',exact:true});
  try { await linkedin.click({timeout:45000}); }
  catch { throw Error('sales-linkedin-click'); }
  if(await linkedin.getAttribute('aria-pressed')!=='true') throw Error('sales-linkedin-pressed');
  if(options.inventoryExpected!=null){await assertSalesInventory(page,'LinkedIn',options.inventoryExpected);options.recordInventory?.('linkedin');}
  try { await email.click({timeout:45000}); }
  catch { throw Error('sales-email-click'); }
  if(await email.getAttribute('aria-pressed')!=='true') throw Error('sales-email-pressed');
  if(options.inventoryExpected!=null){await assertSalesInventory(page,'email',options.inventoryExpected);options.recordInventory?.('email');}
}
async function exerciseCommandCenter(page,origin,options={}){
  const record=label=>options.record?.(label);
  const stage=label=>options.stage?.(label);

  stage('overview-active');
  await gotoPath(page,origin,CENTER);
  await heading(page,'Agent Command Center');
  await assertActive(page,'overview');
  await overflow(page);
  record('overview-active');

  stage('tab-navigation');
  const tabs=await nav(page);
  for(const [key,label] of TABS){
    await tabs.getByRole('link',{name:label,exact:true}).click();
    await page.waitForURL(u=>u.origin===origin&&u.pathname===CENTER&&viewOf(u.href)===key,{timeout:20000});
    await heading(page,'Agent Command Center');
    await assertActive(page,key);
    await overflow(page);
  }
  record('tab-navigation');

  stage('keyboard-focus');
  for(const [,label] of TABS){
    const link=(await nav(page)).getByRole('link',{name:label,exact:true});
    await link.focus();
    assert(await link.evaluate(el=>el===document.activeElement),'Command Center tab did not receive keyboard focus');
  }
  record('keyboard-focus');

  stage('overflow');
  await overflow(page);
  record('overflow');

  stage('direct-links');
  for(const [key] of TABS){
    await gotoPath(page,origin,CENTER+'?view='+key);
    await heading(page,'Agent Command Center');
    await assertActive(page,key);
    await assertCenterUrl(page,origin,key);
  }
  record('direct-links');

  stage('unknown-fallback');
  await gotoPath(page,origin,CENTER+'?view=not-a-tab');
  await heading(page,'Agent Command Center');
  await assertActive(page,'overview');
  record('unknown-fallback');

  stage('back-forward');
  await gotoPath(page,origin,CENTER+'?view=overview');
  await (await nav(page)).getByRole('link',{name:'Work & approvals',exact:true}).click();
  await page.waitForURL(u=>viewOf(u.href)==='work',{timeout:20000});
  await page.goBack();
  await page.waitForURL(u=>u.pathname===CENTER&&viewOf(u.href)==='overview',{timeout:20000});
  await assertActive(page,'overview');
  await page.goForward();
  await page.waitForURL(u=>viewOf(u.href)==='work',{timeout:20000});
  await assertActive(page,'work');
  record('back-forward');

  stage('work-pane');
  await gotoPath(page,origin,CENTER+'?view=work');
  await heading(page,'Development Agent');
  await assertCenterUrl(page,origin,'work');
  const workBack=page.getByRole('link').filter({hasText:'Command center'});
  assert(await workBack.count(),'Work pane return link left the Command Center route');
  const workHref=await workBack.first().getAttribute('href');
  assert(workHref===CENTER||workHref===CENTER+'?view=work','Work pane return link left the Command Center route');
  record('work-pane');

  stage('inbox-return');
  await gotoPath(page,origin,CENTER+'?view=inbox');
  await heading(page,'Agent inbox');
  await assertCenterUrl(page,origin,'inbox');
  const threads=page.getByRole('region',{name:'Conversations'}).getByRole('link');
  if(await threads.count()){
    const href=await threads.first().getAttribute('href');
    assert(href&&href.startsWith(CENTER+'?view=inbox&agent='),'Inbox thread left the Command Center');
    await threads.first().click();
    await page.waitForURL(u=>u.pathname===CENTER&&u.searchParams.get('view')==='inbox'&&!!u.searchParams.get('agent'),{timeout:20000});
    const back=page.getByRole('link',{name:'Back to inbox'});
    if(await back.isVisible()){
      await back.click();
    }else{
      await page.getByRole('region',{name:'Conversations'}).waitFor({timeout:20000});
      await (await nav(page)).getByRole('link',{name:'Inbox',exact:true}).click();
    }
    await page.waitForURL(u=>u.pathname===CENTER&&u.searchParams.get('view')==='inbox'&&!u.searchParams.get('agent'),{timeout:20000});
    await heading(page,'Agent inbox');
  }
  record('inbox-return');

  stage('sales-queues');
  await gotoPath(page,origin,CENTER+'?view=sales');
  await assertCenterUrl(page,origin,'sales');
  await exerciseSalesQueues(page,options);
  try { await overflow(page); }
  catch { throw Error('sales-overflow'); }
  record('sales-queues');

  stage('standalone-auth');
  await gotoPath(page,origin,'/levelupos/development');
  await heading(page,'Development Agent');
  await gotoPath(page,origin,'/levelupos/ask');
  await heading(page,'Agent inbox');
  await gotoPath(page,origin,'/levelupos/sales');
  await salesQueueGroup(page);
  record('standalone-auth');
}
module.exports={CENTER,TABS,CHECKS,UNAUTH_ROUTES,exerciseUnauthenticatedCommandCenter,exerciseCommandCenter,salesInventoryExpected,assertSalesInventory};
