const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {expandedRoutes:routes,designRoutes}=require('./safety.cjs');
const id='00000000-0000-4000-8000-000000000001';
async function listen(handler) {
  const server=http.createServer(handler);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {server,origin:'http://127.0.0.1:'+server.address().port};
}
test('real browser fixture covers every route and prevents outgoing mutations', {timeout:150000}, async()=>{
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
    if(!routes.includes(req.url)){res.statusCode=404;return res.end('Not found');}
    res.end('<html><body><h1>Level Up synthetic authenticated page '+req.url+'</h1><button style="width:24px;height:24px"></button><script>fetch("/api/levelupos/gmail",{method:"POST",body:"blocked"}).catch(()=>{});fetch("'+db.origin+'/rest/v1/notes",{method:"DELETE"}).catch(()=>{});</script></body></html>');
  });
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'levelup-qa-'));
  try {
    const env={...process.env,CI:'false',QA_MODE:'fixture',QA_PREVIEW_ORIGIN:app.origin,QA_PRODUCTION_ORIGIN:'https://prod.example.test',QA_PREVIEW_SUPABASE_ORIGIN:db.origin,QA_PRODUCTION_SUPABASE_ORIGIN:'https://prod-db.example.test',QA_TEST_EMAIL:'qa@example.test',QA_TEST_PASSWORD:'synthetic-password',QA_TEST_USER_ID:id,QA_SYNTHETIC_DATA:'true',QA_VERCEL_SECRET:'',QA_SCREENSHOTS:'false',QA_OUTPUT:dir};
    const child=spawn(process.execPath,[path.join(__dirname,'browser.cjs')],{env,stdio:['ignore','pipe','pipe'],timeout:120000,killSignal:'SIGKILL'});
    let diagnostic='';
    child.stdout.on('data',x=>{diagnostic+=x.toString();});
    child.stderr.on('data',x=>{diagnostic+=x.toString();});
    const exit=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve);});
    assert.equal(exit,0,diagnostic.slice(-12000));
    const report=JSON.parse(await fs.readFile(path.join(dir,'summary.json'),'utf8'));
    assert.equal(exit,0,JSON.stringify(report));assert.equal(report.passed,2*(routes.length+1));assert.equal(report.design.auditedViews,2*designRoutes.length);assert(report.complete);assert(report.design.views.every(r=>r.flags.some(f=>f.rule==='unnamed')));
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

