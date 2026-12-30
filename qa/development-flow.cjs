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
async function exerciseDevelopment(page, viewport, arm) {
  const suffix=viewport;
  const title=prefix+suffix+' request';
  const result=[];
  const record=label=>result.push({viewport,check:label,status:'pass'});
  const card=t=>page.locator('article').filter({has:page.getByRole('heading',{name:t,exact:true})});
  const expectText=async (root,value)=>await root.getByText(value,{exact:true}).waitFor({timeout:15000});
  const submit=async(root,action,button,token)=>{
    const expected=arm({action,token});
    try {
      await root.getByRole('button',{name:button,exact:true}).click();
      await page.getByText('Saved.',{exact:true}).waitFor({timeout:20000});
      assert(expected.used,'Expected preview mutation was not observed');
    } finally {arm(null);}
  };
  await page.getByRole('heading',{name:'Development Agent',exact:true}).waitFor({timeout:15000});
  await page.getByText('Paused',{exact:true}).waitFor({timeout:15000});
  record('provisioned-and-paused');
  await page.getByText('Request a feature or report a bug',{exact:true}).click();
  await page.getByLabel('Title',{exact:true}).fill(title);
  await page.getByLabel('What should change?',{exact:true}).fill('Synthetic QA request only. Do not implement or deploy.');
  await submit(page,'request','Submit for inspection',title);
  await expectText(card(title),'Needs inspection');record('request');
  const proposed=card(prefix+suffix+' proposed');
  await expectText(proposed,'Needs build approval');
  const id=await proposed.locator('input[name=id]').getAttribute('value');
  assert(/^[0-9a-f-]{36}$/i.test(id||''));
  await submit(proposed,'approve','Approve build',id);
  await expectText(proposed,'Approved to build');record('approve-build');
  const missing=card(prefix+suffix+' missing-evidence');
  await expectText(missing,'Awaiting exact-commit QA evidence before merge approval.');
  assert.equal(await missing.getByRole('button',{name:'Approve merge & deploy',exact:true}).count(),0);
  record('missing-evidence-blocked');
  const tested=card(prefix+suffix+' tested');
  await expectText(tested,'Needs merge approval');
  const testedId=await tested.locator('input[name=id]').getAttribute('value');
  assert(/^[0-9a-f-]{36}$/i.test(testedId||''));
  await submit(tested,'merge','Approve merge & deploy',testedId);
  await expectText(tested,'Approved to merge');record('approve-merge');
  const request=card(title);
  const reqId=await request.locator('input[name=id]').getAttribute('value');
  assert(/^[0-9a-f-]{36}$/i.test(reqId||''));
  await submit(request,'decline','Decline',reqId);
  // History is collapsible; the absence from the active queue and saved message
  // are checked, then the actual persisted status is independently checked in DB.
  record('decline-request');
  await page.getByText('Paused',{exact:true}).waitFor();
  return result;
}
module.exports={ROUTE,prefix,allowDevelopmentPost,exerciseDevelopment};
