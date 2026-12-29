const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.GMAIL_TEST_BASE_URL||'http://localhost:3030';
(async()=>{
 const b=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage'],headless:true});
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
 const p=await b.newPage({viewport});let connected=false,sendCount=0,authCount=0,readCount=0;
 const lead={id:'00000000-0000-4000-8000-000000000001',firm_key:'fixture',source_id:'fixture',title:'Synthetic Law Firm',rank:1,fit:'8/10',outlook:'Unknown',reason:'Fixture evidence',blocker:'Fixture only',source:'https://example.test',recipient:'test@example.test',suggested_channel:'Business email',suggestions:{email_subject:'Fixture subject',email_body:'Synthetic outreach.',linkedin_body:'',discovery_question:'',objection:'',objection_response:''},stage:'new',draft:{channel:'email',destination:'test@example.test',subject:'Fixture subject',body:'Synthetic outreach.'},approved_at:null,touches:[],replied_at:null,discovery_at:null,won_at:null,notes:'',version:0,created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
 await p.route('**/api/levelupos/gmail**',async r=>{
 const u=new URL(r.request().url()),method=r.request().method();
 if(u.pathname.endsWith('/authorize')){authCount++;connected=true;return r.fulfill({json:{url:base+'/gmail-test-fixture?gmail=connected'}});}
 if(method==='GET')return r.fulfill({json:{configured:true,connected,email:'business@example.test',review:0}});
 const x=r.request().postDataJSON();
 if(x.kind==='send'){assert(x.confirm===true&&x.version===lead.version&&lead.approved_at);sendCount++;lead.touches.push({...lead.draft,at:new Date().toISOString(),approved_at:lead.approved_at});lead.approved_at=null;lead.stage='contacted';lead.version++;lead.draft={...lead.draft,subject:'',body:''};return r.fulfill({json:{recorded:true}});}
 if(x.kind==='conversations'){readCount++;lead.stage='replied';lead.replied_at=new Date().toISOString();lead.version++;return r.fulfill({json:{deliveries:[{id:'fixture-1',status:'sent',created_at:lead.created_at}],messages:[{id:'msg-1',at:lead.created_at,from:'test@example.test',subject:'Fixture reply',text:'Yes, please discuss.',inbound:true}]}});}
 if(x.kind==='disconnect'){connected=false;return r.fulfill({json:{connected:false}});}
 return r.fulfill({status:400,json:{error:'Invalid fixture'}});
 });
 await p.route('**/api/levelupos/sales**',async r=>{
 const u=new URL(r.request().url());
 if(u.pathname!=='/api/levelupos/sales')return r.fulfill({json:{enabled:false,runs:[],status:'idle'}});
 if(r.request().method()==='PATCH'){const x=r.request().postDataJSON();assert(x.version===lead.version);if(x.action.kind==='approve'){lead.approved_at=new Date().toISOString();lead.version++;}return r.fulfill({json:{lead}});}
 return r.fulfill({json:{leads:[lead],total:1,pageSize:100}});
 });
 await p.goto(base+'/gmail-test-fixture',{waitUntil:'domcontentloaded',timeout:90000});
 await p.getByRole('button',{name:'Connect Gmail',exact:true}).click({timeout:90000});
 await p.getByText('Connected · business@example.test',{exact:true}).waitFor({timeout:30000});assert.equal(authCount,1);
 await p.getByRole('button',{name:/^Synthetic Law Firm/}).click();
 assert(await p.getByRole('button',{name:'Send approved email',exact:true}).isDisabled());
 await p.getByRole('button',{name:'Approve saved version'}).click();
 await p.getByRole('button',{name:'Send approved email',exact:true}).click();
 await p.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(sendCount,0);
 await p.getByRole('button',{name:'Send approved email',exact:true}).click();
 await p.getByRole('button',{name:'Confirm & send',exact:true}).click();
 await p.getByText('Gmail accepted the email and CRM recorded the contact.',{exact:true}).waitFor();assert.equal(sendCount,1);
 await p.getByRole('button',{name:'Pipeline',exact:true}).last().click();
 await p.getByRole('button',{name:/^Synthetic Law Firm/}).click();
 await p.getByRole('button',{name:'View conversation & sync replies'}).click();
 await p.getByText('Reply · Fixture reply',{exact:true}).click();await p.getByText('Yes, please discuss.',{exact:true}).waitFor();assert.equal(readCount,1);
 await p.getByRole('button',{name:'Refresh CRM status'}).click();await p.getByRole('button',{name:/^Synthetic Law Firm/}).waitFor();assert.equal(lead.stage,'replied');
 const width=await p.evaluate(()=>document.documentElement.scrollWidth);assert(width<=viewport.width+1, 'horizontal overflow '+width);
 await p.getByRole('button',{name:'Disconnect Gmail'}).click();await p.getByText('Not connected · business@example.test',{exact:true}).waitFor();
 if(process.env.GMAIL_TEST_SCREENSHOTS)await p.screenshot({path:process.env.GMAIL_TEST_SCREENSHOTS+'/gmail-ui-'+viewport.width+'.png',fullPage:true});await p.close();
 console.log('PASS',viewport.width+'x'+viewport.height,'connect, saved approval gate, cancel, confirm exactly once, reply view/sync, disconnect, viewport overflow');
 }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1);});
