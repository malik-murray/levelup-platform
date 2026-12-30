const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {expandedRoutes:legacyRoutes,designRoutes:legacyDesignRoutes}=require('./safety.cjs');
const {fullRoutes,fullDesignRoutes,routeAliases}=require('./route-inventory.cjs');
const id='00000000-0000-4000-8000-000000000001';
async function listen(handler) {
  const server=http.createServer(handler);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {server,origin:'http://127.0.0.1:'+server.address().port};
}
for(const fullUx of [false,true])test('real browser fixture covers '+(fullUx?'all authenticated static':'legacy')+' routes and prevents outgoing mutations', {timeout:200000}, async()=>{
  const routes=fullUx?fullRoutes:legacyRoutes,designRoutes=fullUx?fullDesignRoutes:legacyDesignRoutes;
  let writes=0, logins=0;
  const db=await listen((req,res)=>{
    res.setHeader('Access-Control-Allow-Origin','*');
    res.setHeader('Access-Control-Allow-Headers','content-type');
    res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
    if(req.method==='OPTIONS')return res.end();
    if(req.url==='/auth/v1/token?grant_type=password' && req.method==='POST'){
      logins++;res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({user:{id}}));
    }
    if(req.method!=='GET')writes++;res.end('{}');
  });
  const app=await listen((req,res)=>{
    if(req.method!=='GET'){writes++;res.end('unexpected mutation');return;}
    res.setHeader('Content-Type','text/html');
    if(req.url==='/login')return res.end('<html><body><h1>Log in</h1><form><input type="email" placeholder="Email"><input type="password" placeholder="Password"><button>Log in</button></form><script>document.querySelector("form").onsubmit=async e=>{e.preventDefault();const r=await fetch("'+db.origin+'/auth/v1/token?grant_type=password",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:e.target.elements[0].value,password:e.target.elements[1].value})});if(r.ok)location.href="/dashboard"}</script></body></html>');
    if(fullUx&&Object.hasOwn(routeAliases,req.url)){res.statusCode=302;res.setHeader('Location',routeAliases[req.url]);return res.end('');}
    if(!routes.includes(req.url)){res.statusCode=404;return res.end('Not found');}
    res.end('<html><body><h1>Level Up synthetic authenticated test page</h1><button style="width:24px;height:24px"></button><script>fetch("/api/levelupos/gmail",{method:"POST",body:"blocked"}).catch(()=>{});fetch("'+db.origin+'/rest/v1/notes",{method:"DELETE"}).catch(()=>{});</script></body></html>');
  });
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'levelup-qa-'));
  try {
    const env={...process.env,CI:'false',QA_MODE:'fixture',QA_FULL_UX:String(fullUx),QA_PREVIEW_ORIGIN:app.origin,QA_PRODUCTION_ORIGIN:'https://prod.example.test',QA_PREVIEW_SUPABASE_ORIGIN:db.origin,QA_PRODUCTION_SUPABASE_ORIGIN:'https://prod-db.example.test',QA_TEST_EMAIL:'qa@example.test',QA_TEST_PASSWORD:'synthetic-password',QA_TEST_USER_ID:id,QA_SYNTHETIC_DATA:'true',QA_VERCEL_SECRET:'',QA_SCREENSHOTS:'false',QA_OUTPUT:dir};
    const child=spawn(process.execPath,[path.join(__dirname,'browser.cjs')],{env,stdio:['ignore','pipe','pipe'],timeout:175000,killSignal:'SIGKILL'});
    let diagnostic='';
    child.stdout.on('data',x=>{diagnostic+=x.toString();});
    child.stderr.on('data',x=>{diagnostic+=x.toString();});
    const exit=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve);});
    const report=JSON.parse(await fs.readFile(path.join(dir,'summary.json'),'utf8').catch(()=>'{"results":[]}'));
    assert.equal(exit,0,JSON.stringify({passed:report.passed,failed:report.failed,expected:report.expectedChecks,audited:report.design?.auditedViews,expectedViews:report.design?.expectedViews,failures:report.results.filter(r=>r.status==='fail')})+'\n'+diagnostic.split('\n').filter(x=>/Fixture (page|setup) error/.test(x)).slice(0,12).join('\n'));
    assert.equal(exit,0,JSON.stringify(report));assert.equal(report.passed,2*(routes.length+1));assert.equal(report.design.auditedViews,2*designRoutes.length);assert(report.complete);assert(report.design.views.every(r=>r.flags.some(f=>f.rule==='unnamed')));
    console.log('Fixture verified '+report.passed+' navigation / '+report.design.auditedViews+' design views ('+(fullUx?'all authenticated static':'legacy')+')');
    if(fullUx){const aliases=report.results.filter(r=>r.route==='/habit/today');assert.equal(aliases.length,2);assert(aliases.every(r=>r.renderedRoute==='/habit'&&r.status==='pass'));assert(!report.design.views.some(v=>v.route==='/habit/today'));}
    assert.equal(logins,2);assert.equal(writes,0);
    assert(report.results.filter(r=>r.status==='info').every(r=>r.blockedRequests>=2*routes.length));
  } finally {await fs.rm(dir,{recursive:true,force:true});app.server.closeAllConnections();db.server.closeAllConnections();app.server.close();db.server.close();}
});

test('Chromium service-worker blocking reproduces the original registration/update failure; app helper handles it', {timeout:30000},async()=>{
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const {registerOptionalServiceWorker}=require('../src/lib/serviceWorkerRegistration.ts');
  const app=await listen((req,res)=>{
    if(req.url==='/sw.js'){
      res.setHeader('Content-Type','application/javascript');
      return res.end('self.addEventListener("install",()=>{});');
    }
    res.setHeader('Content-Type','text/html');
    res.end('<!doctype html><html><body>Service worker fixture</body></html>');
  });
  let browser;
  try {
    browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
    const ctx=await browser.newContext({serviceWorkers:'block'});
    const page=await ctx.newPage();
    await page.goto(app.origin);
    // Exactly the browser policy applied by the real QA runner.
    const failure=await page.evaluate(async()=>{
      try {
        await navigator.serviceWorker.register('/sw.js').then(registration=>registration.update());
        return {failed:false};
      } catch(e){return {failed:true,type:e?.name||'unknown'};}
    });
    assert.equal(failure.failed,true,'Chromium must reproduce the original registration/update chain failure: '+JSON.stringify(failure));
    await page.addScriptTag({content:registerOptionalServiceWorker.toString()+'\nwindow.registerOptionalServiceWorker=registerOptionalServiceWorker;'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.name));
    await page.evaluate(()=>window.registerOptionalServiceWorker(navigator.serviceWorker));
    await page.waitForTimeout(200);
    assert.deepEqual(errors,[]);
    await ctx.close();
  } finally {if(browser)await browser.close();app.server.closeAllConnections();app.server.close();}
});


test('synthetic development form cycle permits only one armed action at a time', {timeout:30000},async()=>{
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const {ROUTE,prefix,allowDevelopmentPost,exerciseDevelopment}=require('./development-flow.cjs');
  let posted=0;
  const app=await listen((req,res)=>{
    if(req.method==='POST'){posted++;res.end('ok');return;}
    res.setHeader('Content-Type','text/html');
    const html=(viewport)=>`<h1>Development Agent</h1><p>Paused</p><div id="notice"></div>
      <details><summary>Request a feature or report a bug</summary><form id="request"><label>Title<input name="title"></label><label>What should change?<textarea></textarea></label><button>Submit for inspection</button></form></details>
      <div id="cards">${['proposed','missing-evidence','tested'].map((kind,i)=>`<article><h2>${prefix+viewport+' '+kind}</h2><p>${kind==='proposed'?'Needs build approval':'Needs merge approval'}</p>${kind==='missing-evidence'?'<p>Awaiting exact-commit QA evidence before merge approval.</p>':`<form><input type="hidden" name="id" value="00000000-0000-4000-8000-00000000000${i+1}"><input type="hidden" name="action" value="${kind==='proposed'?'approve':'merge'}"><button>${kind==='proposed'?'Approve build':'Approve merge &amp; deploy'}</button></form>`}<form><input type="hidden" name="id" value="00000000-0000-4000-8000-00000000000${i+1}"><input type="hidden" name="action" value="decline"><button>Decline</button></form></article>`).join('')}</div>
      <script>const save=async (action,token)=>{document.querySelector('#notice').textContent='';const r=await fetch(location.pathname,{method:'POST',body:new URLSearchParams({action,token})});if(r.ok)document.querySelector('#notice').textContent='Saved.';return r.ok};document.querySelector('#request').onsubmit=async e=>{e.preventDefault();let t=e.target.elements.title.value;if(await save('request',t)){let a=document.createElement('article');a.innerHTML='<h2></h2><p>Needs inspection</p><form><input type="hidden" name="id" value="00000000-0000-4000-8000-000000000004"><input type="hidden" name="action" value="decline"><button>Decline</button></form>';a.querySelector('h2').textContent=t;document.querySelector('#cards').append(a)}};document.addEventListener('submit',async e=>{const a=e.target.closest('article');if(!a)return;e.preventDefault();const data=new FormData(e.target),action=data.get('action');if(await save(action,data.get('id'))){a.querySelector('p').textContent=action==='approve'?'Approved to build':action==='merge'?'Approved to merge':'Declined';e.target.remove()}});</script>`;
    res.end('<!doctype html>'+html(req.url.includes('desktop')?'desktop':'mobile'));
  });
  let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
    for(const viewport of ['mobile','desktop']){
      const ctx=await browser.newContext();const page=await ctx.newPage();
      let expected=null;
      const cfg={mode:'fixture',app:app.origin};
      await ctx.route('**/*',route=>{
        const req=route.request();
        if(req.method()==='GET'||allowDevelopmentPost(cfg,req,expected))return route.continue();
        return route.abort();
      });
      await page.goto(app.origin+ROUTE+'?'+viewport);
      const results=await exerciseDevelopment(page,viewport,state=>{expected=state?{...state,verified:true,used:false}:null;return expected;});
      assert.equal(results.length,6);
      await ctx.close();
    }
    assert.equal(posted,8);
  }finally{if(browser)await browser.close();app.server.closeAllConnections();app.server.close();}
});


test('redirect-only development response is followed by a verified GET on both viewports',{timeout:30000},async()=>{
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const {ROUTE,allowDevelopmentPost,confirmDevelopmentSave}=require('./development-flow.cjs');
  let posts=0;
  const app=await listen((req,res)=>{
    res.setHeader('Content-Type','text/html');
    if(req.method==='POST'&&req.url===ROUTE){posts++;res.statusCode=303;res.setHeader('x-action-redirect',ROUTE+'?result=saved;push');return res.end('');}
    if(req.url===ROUTE+'?result=saved')return res.end('<p>Saved.</p>');
    if(req.url===ROUTE)return res.end('<button>Save</button><script>document.querySelector("button").onclick=()=>fetch(location.pathname,{method:"POST",body:"action=approve&id=123"});</script>');
    res.statusCode=404;res.end();
  });
  let browser;
  try {
    browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
    for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
      const ctx=await browser.newContext({viewport});const page=await ctx.newPage();
      const expected={action:'approve',token:'123',verified:true,used:false};
      const cfg={mode:'fixture',app:app.origin};
      await ctx.route('**/*',route=>route.request().method()==='GET'||allowDevelopmentPost(cfg,route.request(),expected)?route.continue():route.abort());
      await page.goto(app.origin+ROUTE);
      await confirmDevelopmentSave(page,()=>page.getByRole('button',{name:'Save',exact:true}).click(),expected,app.origin);
      assert.equal(page.url(),app.origin+ROUTE+'?result=saved');
      await ctx.close();
    }
    assert.equal(posts,2);
  }finally{if(browser)await browser.close();app.server.closeAllConnections();app.server.close();}
});
