const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {exerciseUnauthenticatedCommandCenter,exerciseCommandCenter,CHECKS,salesInventoryExpected,assertSalesInventory}=require('./command-center-flow.cjs');

function listen(handler){
  const server=http.createServer(handler);
  return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve({server,origin:'http://127.0.0.1:'+server.address().port})));
}
function pageHtml({view='overview',agent='',auth=true,guest=false,brokenBack=false,brokenInbox=false,overflow=false}={}){
  if(guest) return '<html><body><h1>Guest</h1><p>Public guest page for isolated checks.</p></body></html>';
  if(!auth) return '<html><body><h1>Log in</h1><form><input placeholder="Email"><input placeholder="Password"><button>Log in</button></form></body></html>';
  const current=key=>view===key?'page':'';
  const inboxHref=brokenInbox?'/levelupos/ask?agent=sales':'/levelupos/chief-of-staff?view=inbox&agent=sales';
  const workHref=brokenBack?'/levelupos':'/levelupos/chief-of-staff';
  const pane=view==='work'
    ? '<h1>Development Agent</h1><a href="'+workHref+'">‹ Command center</a>'
    : view==='inbox'
      ? (agent
        ? '<h1>Agent inbox</h1><section aria-label="Conversations"><a href="'+inboxHref+'">Sales</a></section><a href="/levelupos/chief-of-staff?view=inbox" aria-label="Back to inbox">‹</a>'
        : '<h1>Agent inbox</h1><section aria-label="Conversations"><a href="'+inboxHref+'">Sales</a></section>')
        : view==='sales'
        ? '<h1>Sales Command Center</h1><div role="group" aria-label="Outreach queues" class="mobile-queues"><button type="button" aria-pressed="true" onclick="this.setAttribute(\'aria-pressed\',\'true\');this.nextElementSibling.setAttribute(\'aria-pressed\',\'false\')">Email queue</button><button type="button" aria-pressed="false" onclick="this.previousElementSibling.setAttribute(\'aria-pressed\',\'false\');this.setAttribute(\'aria-pressed\',\'true\')">LinkedIn queue</button></div><div role="group" aria-label="Sales workspace" class="desktop-queues"><button type="button" aria-pressed="true" onclick="this.setAttribute(\'aria-pressed\',\'true\');this.nextElementSibling.setAttribute(\'aria-pressed\',\'false\')">Email queue</button><button type="button" aria-pressed="false" onclick="this.previousElementSibling.setAttribute(\'aria-pressed\',\'false\');this.setAttribute(\'aria-pressed\',\'true\')">LinkedIn queue</button></div>'
        : '<section aria-label="Chief of Staff daily plan"><h2>Your daily plan</h2></section>';
  return '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>@media (min-width:761px){a[aria-label="Back to inbox"]{display:none}.mobile-queues{display:none}}@media (max-width:760px){.desktop-queues{display:none}}</style></head><body'+(overflow?' style="min-width:2000px"':'')+'><h1>Agent Command Center</h1><nav aria-label="Agent Command Center views">'+
    [['overview','Overview'],['work','Work & approvals'],['inbox','Inbox'],['sales','Sales']].map(([key,label])=>'<a href="/levelupos/chief-of-staff?view='+key+'"'+(current(key)?' aria-current="page"':'')+'>'+label+'</a>').join('')+
    '</nav>'+pane+'</body></html>';
}

test('Command Center fixture covers unauthenticated isolation and authenticated tab return checks',{timeout:60000},async()=>{
  let authed=false;
  const app=await listen((req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    res.setHeader('Content-Type','text/html');
    if(url.pathname==='/login') return res.end(pageHtml({auth:false}));
    if(url.pathname==='/guest') return res.end(pageHtml({guest:true}));
    if(!authed){res.statusCode=302;res.setHeader('Location','/login');return res.end('');}
    if(url.pathname==='/levelupos/development') return res.end('<html><body><h1>Development Agent</h1><p>Standalone development route remains available.</p></body></html>');
    if(url.pathname==='/levelupos/ask') return res.end('<html><body><h1>Agent inbox</h1><p>Standalone inbox route remains available.</p></body></html>');
    if(url.pathname==='/levelupos/sales') return res.end('<html><head><style>@media (min-width:761px){.mobile-queues{display:none}}@media (max-width:760px){.desktop-queues{display:none}}</style></head><body><h1>Sales Command Center</h1><div role="group" aria-label="Outreach queues" class="mobile-queues"><button aria-pressed="true">Email queue</button><button aria-pressed="false">LinkedIn queue</button></div><div role="group" aria-label="Sales workspace" class="desktop-queues"><button aria-pressed="true">Email queue</button><button aria-pressed="false">LinkedIn queue</button></div></body></html>');
    if(url.pathname!=='/levelupos/chief-of-staff'){res.statusCode=404;return res.end('Not found');}
    const requested=url.searchParams.get('view');
    const view=['overview','work','inbox','sales'].includes(requested)?requested:'overview';
    res.end(pageHtml({view,agent:url.searchParams.get('agent')||''}));
  });
  const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
  try{
    for(const [width,height] of [[390,844],[1440,900]]){
      authed=false;
      const page=await browser.newPage({viewport:{width,height}});
      await exerciseUnauthenticatedCommandCenter(page,app.origin);
      authed=true;
      const passed=[];
      await exerciseCommandCenter(page,app.origin,{record:label=>passed.push(label)});
      assert.deepEqual(passed,CHECKS.filter(c=>!['unauthenticated-tabs','guest-isolation','standalone-unauth'].includes(c)));
      await page.close();
    }
  }finally{await browser.close();app.server.closeAllConnections();app.server.close();}
});

test('Command Center fixture fails closed on overflow, return-path and inbox leaks',{timeout:60000},async()=>{
  const cases=[
    {overflow:true,match:/horizontal overflow/},
    {brokenBack:true,match:/Work pane return link left the Command Center route/},
    {brokenInbox:true,match:/Inbox thread left the Command Center/}
  ];
  const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
  try{
    for(const broken of cases){
      const app=await listen((req,res)=>{
        const url=new URL(req.url,'http://127.0.0.1');
        res.setHeader('Content-Type','text/html');
        if(url.pathname!=='/levelupos/chief-of-staff'){res.statusCode=404;return res.end('Not found');}
        const requested=url.searchParams.get('view');
        const view=['overview','work','inbox','sales'].includes(requested)?requested:'overview';
        res.end(pageHtml({view,agent:url.searchParams.get('agent')||'',...broken}));
      });
      const page=await browser.newPage({viewport:{width:390,height:844}});
      await assert.rejects(()=>exerciseCommandCenter(page,app.origin),broken.match);
      await page.close();
      app.server.closeAllConnections();
      app.server.close();
    }
  }finally{await browser.close();}
});

test('Sales inventory modes are explicit and fail closed',()=>{
  assert.equal(salesInventoryExpected('off'),null);
  assert.equal(salesInventoryExpected('zero'),0);
  assert.equal(salesInventoryExpected('full'),100);
  assert.throws(()=>salesInventoryExpected('23'),/sales-inventory-mode/);
});
test('Visible inventory assertions distinguish zero, full, wrong, hidden and missing counts at both viewports',{timeout:60000},async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
  try{
    for(const [width,height] of [[390,844],[1440,900]]){
      const page=await browser.newPage({viewport:{width,height}});
      for(const expected of [0,100]){
        await page.setContent('<p>Unused email drafts: '+expected+' / 100</p><p>Unused LinkedIn drafts: '+expected+' / 100</p>');
        await assertSalesInventory(page,'email',expected,500);
        await assertSalesInventory(page,'LinkedIn',expected,500);
      }
      await page.setContent('<p>Unused email drafts: 1000 / 100</p><p hidden>Unused LinkedIn drafts: 100 / 100</p>');
      await assert.rejects(()=>assertSalesInventory(page,'email',100,300),/sales-inventory-email/);
      await assert.rejects(()=>assertSalesInventory(page,'LinkedIn',100,300),/sales-inventory-linkedin/);
      await page.setContent('<p>No inventory counters</p>');
      await assert.rejects(()=>assertSalesInventory(page,'email',0,300),/sales-inventory-email/);
      await page.close();
    }
  }finally{await browser.close();}
});
