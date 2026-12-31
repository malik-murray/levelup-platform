const assert=require('node:assert/strict');
const ROUTE='/levelupos/development';
const prefix='QA synthetic workflow ';
function allowDevelopmentPost(cfg,req,expected) {
  if(!expected || !['preview','fixture'].includes(cfg.mode) || !expected.verified || expected.used) return false;
  const u=new URL(req.url());
  if(req.method()!=='POST'||u.origin!==cfg.app||u.pathname!==ROUTE) return false;
  if(!['request','approve','merge','decline'].includes(expected.action)) return false;
  const body=req.postData()||'';
  // React/Next serializes form data into multipart or JSON; require the exact
  // one-use test token and submitted action. Never allow arbitrary route POSTs.
  const encoded=new URLSearchParams({token:expected.token}).toString().slice(6);
  if(!(body.includes(expected.token)||body.includes(encoded))||!body.includes(expected.action)) return false;
  expected.used=true;
  return true;
}
// A Next server action may send a 303/RSC redirect that the isolated browser
// cannot render. Only follow the exact same-origin success redirect as a GET;
// never synthesize success from a POST response or weaken the mutation gate.
function savedRedirect(origin, headers) {
  const values=[headers.location,headers['x-action-redirect']?.replace(/;(push|replace)$/,'')].filter(Boolean);
  if(!values.length)return null;
  try {
    const urls=values.map(v=>new URL(v,origin));
    if(urls.every(u=>u.origin===origin&&u.pathname===ROUTE&&u.search==='?result=saved'&&!u.hash&&!u.username&&!u.password))
      return urls[0].href;
  } catch {}
  return null;
}
async function confirmDevelopmentSave(page, click, expected, origin, phase=()=>{}) {
  phase('button-click');
  const response=page.waitForResponse(r=>{
    const u=new URL(r.url());
    return u.origin===origin&&u.pathname===ROUTE&&r.request().method()==='POST';
  },{timeout:45000});
  const [r]=await Promise.all([response,Promise.resolve().then(click).then(()=>phase('post-response'))]);
  phase('mutation-gate');
  assert(expected.used,'Expected preview mutation was not observed');
  phase('post-status');
  assert(r.ok()||r.status()===303,'Development action did not succeed');
  phase('success-redirect');
  const saved=savedRedirect(origin,r.headers());
  if(!saved){
    // Only allowlisted result codes, never raw response URLs, bodies or errors.
    for(const value of [r.headers().location,r.headers()['x-action-redirect']?.replace(/;(push|replace)$/,'')]){
      try{const u=new URL(value,origin),code=u.searchParams.get('result');if(u.origin===origin&&u.pathname===ROUTE&&['stale','invalid','error','unavailable'].includes(code))phase('server-result-'+code);}catch{}
    }
  }
  assert(saved,'Exact server success redirect missing');
  // Declining removes the active form from React's tree. Verify the exact
  // server-confirmed redirect in a fresh page in the already-guarded context.
  // Never accept a stale success notice from the preceding action or repeat the POST.
  if(expected.action==='decline') {
    phase('decline-fresh-get');
    const fresh=await page.context().newPage();
    try {
      const response=await fresh.goto(saved,{waitUntil:'domcontentloaded',timeout:20000});
      assert(response?.ok(),'Saved state reload failed');
      assert.equal(fresh.url(),saved,'Saved state redirected elsewhere');
      phase('saved-notice');
      await fresh.getByText('Saved.',{exact:true}).waitFor({timeout:20000});
      return fresh;
    } catch(error) { await fresh.close(); throw error; }
  }
  phase('saved-get');
  const get=await page.goto(saved,{waitUntil:'domcontentloaded',timeout:20000});
  assert(get?.ok(),'Saved state reload failed');
  phase('saved-notice');
  await page.getByText('Saved.',{exact:true}).waitFor({timeout:20000});
  return page;
}
async function exerciseDevelopment(page, viewport, arm, options={}) {
  const suffix=viewport;
  const title=prefix+suffix+' request';
  const result=[];
  const record=label=>{const entry={viewport,check:label,status:'pass'};result.push(entry);options.record?.(entry);};
  const step=label=>options.stage?.(label);
  const card=t=>page.locator('article').filter({has:page.getByRole('heading',{name:t,exact:true})});
  const expectText=async (root,value)=>await root.getByText(value,{exact:true}).waitFor({timeout:15000});
  const submit=async(root,action,button,token)=>{
    const expected=arm({action,token});
    try {
      const click=()=>root.getByRole('button',{name:button,exact:true}).click();
      if(options.origin) return await confirmDevelopmentSave(page,click,expected,options.origin,phase=>step(action+':'+phase));
      else {
        await click();
        await page.getByText('Saved.',{exact:true}).waitFor({timeout:20000});
        assert(expected.used,'Expected preview mutation was not observed');
        return page;
      }
    } finally {arm(null);}
  };
  step('provisioned-and-paused');
  await page.getByRole('heading',{name:'Development Agent',exact:true}).waitFor({timeout:15000});
  await page.getByText('Paused',{exact:true}).waitFor({timeout:15000});
  record('provisioned-and-paused');
  step('request');
  await page.getByText('Request a feature or report a bug',{exact:true}).click();
  await page.getByLabel('Title',{exact:true}).fill(title);
  await page.getByLabel('What should change?',{exact:true}).fill('Synthetic QA request only. Do not implement or deploy.');
  await submit(page,'request','Submit for inspection',title);
  await expectText(card(title),'Needs inspection');record('request');
  step('approve-build');
  const proposed=card(prefix+suffix+' proposed');
  step('approve-build:card');
  await expectText(proposed,'Needs build approval');
  step('approve-build:task-id');
  const id=await proposed.locator('form').filter({has:page.getByRole('button',{name:'Approve build',exact:true})}).locator('input[name=id]').getAttribute('value');
  assert(/^[0-9a-f-]{36}$/i.test(id||''));
  await submit(proposed,'approve','Approve build',id);
  step('approve-build:persisted');
  await expectText(proposed,'Approved to build');record('approve-build');
  step('missing-evidence-blocked');
  const missing=card(prefix+suffix+' missing-evidence');
  await expectText(missing,'Awaiting exact-commit QA evidence before merge approval.');
  assert.equal(await missing.getByRole('button',{name:'Approve merge & deploy',exact:true}).count(),0);
  record('missing-evidence-blocked');
  step('approve-merge');
  const tested=card(prefix+suffix+' tested');
  step('approve-merge:card');
  await expectText(tested,'Needs merge approval');
  step('approve-merge:task-id');
  const testedId=await tested.locator('form').filter({has:page.getByRole('button',{name:'Approve merge & deploy',exact:true})}).locator('input[name=id]').getAttribute('value');
  assert(/^[0-9a-f-]{36}$/i.test(testedId||''));
  await submit(tested,'merge','Approve merge & deploy',testedId);
  step('approve-merge:persisted');
  await expectText(tested,'Approved to merge');record('approve-merge');
  step('decline-request');
  const request=card(title);
  const reqId=await request.locator('form').filter({has:page.getByRole('button',{name:'Decline',exact:true})}).locator('input[name=id]').getAttribute('value');
  assert(/^[0-9a-f-]{36}$/i.test(reqId||''));
  const confirmedPage=await submit(request,'decline','Decline',reqId);
  try {
    step('decline-request:history');
    const declined=confirmedPage.locator('article').filter({has:confirmedPage.getByRole('heading',{name:title,exact:true})});
    // In the real app history is collapsible; the synthetic app may show it directly.
    const history=confirmedPage.locator('summary').filter({hasText:/^History \(\d+\)$/});
    if(await history.count()) {
      if(!(await declined.getByText('Declined',{exact:true}).isVisible())) await history.click();
    }
    await declined.getByText('Declined',{exact:true}).waitFor({timeout:15000});
    assert.equal(await declined.getByRole('button',{name:'Decline',exact:true}).count(),0,'Declined item still has an active action');
    await confirmedPage.getByText('Paused',{exact:true}).waitFor();
    record('decline-request');
  } finally {if(confirmedPage!==page) await confirmedPage.close();}
  return result;
}
module.exports={ROUTE,prefix,allowDevelopmentPost,exerciseDevelopment,savedRedirect,confirmDevelopmentSave};
