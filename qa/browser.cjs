const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {config, permit, routes} = require('./safety.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const output = process.env.QA_OUTPUT || 'qa-results';
const viewports = [{name:'mobile',width:390,height:844},{name:'desktop',width:1440,height:900}];
async function navigate(page, cfg, route) {
  const res = await page.goto(cfg.app + route,{waitUntil:'domcontentloaded',timeout:cfg.mode==='fixture'?8000:45000});
  assert(res && res.ok(), 'Page HTTP failure');
  assert.equal(new URL(page.url()).origin,cfg.app,'Unexpected origin');
}
async function run() {
  const cfg = config(process.env);
  await fs.mkdir(output,{recursive:true});
  const results = [];
  const logFixture = (message) => { if (cfg.mode === 'fixture') console.log(message); };
  logFixture('Launching Chromium');
  const browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE ? {executablePath:process.env.CHROMIUM_EXECUTABLE} : {})});
  try {
    for (const {name,width,height} of viewports) {
      logFixture('Starting '+name);
      const ctx = await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
      let blocked = 0;
      let authenticatedUserId;
      let stage = 'setup';
      try {
        // Use the Vercel-supported cookie flow, without putting the secret in a URL.
        if (cfg.vercel) {
          const r = await ctx.request.get(cfg.app+'/login',{headers:{'x-vercel-protection-bypass':cfg.vercel,'x-vercel-set-bypass-cookie':'true'},maxRedirects:0,timeout:30000});
          assert(r.status()<400,'Vercel preview access failed');
          await r.dispose();
        }
        await ctx.route('**/*', async route => {
          const req=route.request();
          if (!permit(cfg,req.url(),req.method())) {blocked++;return route.abort();}
          // Only the loopback fixture is trusted to return no redirects; let Chromium
          // use native network handling for its local test servers. Live mode retains
          // explicit redirect checking before any authenticated request can be forwarded.
          const requestUrl = new URL(req.url());
          const passwordGrant = cfg.mode !== 'production-public' && requestUrl.origin === cfg.db && requestUrl.pathname === '/auth/v1/token' && requestUrl.searchParams.get('grant_type') === 'password' && req.method() === 'POST';
          if (cfg.mode === 'fixture' && !passwordGrant) return route.continue();
          // Do not follow an untrusted redirect in the network client (including 307/308
          // redirects that could otherwise forward a password or authorization header).
          try {
            const response = await route.fetch({maxRedirects:0,timeout:30000});
            const location = response.headers().location;
            if (response.status() >= 300 && response.status() < 400 && location) {
              const next = new URL(location,req.url());
              if (next.origin !== new URL(req.url()).origin || !permit(cfg,next.href,req.method()) || !['GET','HEAD'].includes(req.method())) {
                await response.dispose();
                return route.abort();
              }
            }
            // Capture the identity before fulfilling the response: client navigation can
            // destroy the page response body before Playwright reads it.
            if (passwordGrant && response.ok()) {
              const payload = await response.json();
              authenticatedUserId = payload.user?.id;
            }
            await route.fulfill({response});
            await response.dispose();
          } catch { return route.abort(); }
        });
        // Prevent realtime connections from bypassing the HTTP mutation guard.
        await ctx.routeWebSocket('**/*', ws => ws.close());
        const page=await ctx.newPage();
        stage='login';
        logFixture(name+' login page');
        await navigate(page,cfg,'/login');
        await page.getByPlaceholder('Email',{exact:true}).waitFor({timeout:20000});
        await page.getByPlaceholder('Password',{exact:true}).waitFor({timeout:20000});
        await page.getByRole('button',{name:'Log in',exact:true}).waitFor({timeout:20000});
        if (cfg.mode==='production-public') {
          results.push({viewport:name,route:'/login',status:'pass'});
          continue;
        }
        const login=page.waitForResponse(r => {
          const u=new URL(r.url());
          return u.origin===cfg.db && u.pathname==='/auth/v1/token' && u.searchParams.get('grant_type')==='password' && r.request().method()==='POST';
        },{timeout:30000});
        await page.getByPlaceholder('Email',{exact:true}).fill(cfg.email);
        await page.getByPlaceholder('Password',{exact:true}).fill(cfg.password);
        await page.getByRole('button',{name:'Log in',exact:true}).click();
        const auth=await login;
        logFixture(name+' authentication response');
        assert(auth.ok(),'Preview authentication failed');
        assert.equal(authenticatedUserId,cfg.userId,'Authenticated identity does not match dedicated test account');
        await page.waitForURL(u=>u.origin===cfg.app && u.pathname==='/dashboard',{timeout:30000});
        results.push({viewport:name,route:'/login',status:'pass'});
        for (const route of routes) {
          stage=route;
          logFixture(name+' '+route);
          let errors=0;
          const onError=()=>errors++;
          page.on('pageerror',onError);
          try {
            await navigate(page,cfg,route);
            await page.waitForFunction(() => {
              const text=document.body?.innerText?.trim() || '';
              return text.length>30 && !/^loading[….\s]*$/i.test(text);
            },{},{timeout:cfg.mode==='fixture'?5000:20000});
            // Allow client-side auth/access redirects and hydration to settle.
            await page.waitForTimeout(cfg.mode === 'fixture' ? 100 : 1200);
            const metrics=await page.evaluate(()=>({
              path:location.pathname,
              scrollWidth:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth),
              width:innerWidth,
              textLength:document.body.innerText.trim().length,
              frameworkError:/application error:|internal server error|404\s*\|\s*this page/i.test(document.body.innerText)
            }));
            assert.equal(metrics.path.replace(/\/$/,''),route,'Page redirected');
            assert(!metrics.frameworkError && metrics.textLength>30,'Empty or error page');
            assert.equal(errors,0,'Uncaught browser error');
            assert(metrics.scrollWidth<=metrics.width+1,'Horizontal overflow');
            if (cfg.screenshots) await page.screenshot({path:path.join(output,name+'-'+route.slice(1).replaceAll('/','-')+'.png'),fullPage:true,timeout:15000});
            results.push({viewport:name,route,status:'pass',horizontalOverflow:Math.max(0,metrics.scrollWidth-metrics.width)});
          } catch (error) { logFixture('Fixture page error: '+error.message); results.push({viewport:name,route,status:'fail',reason:'Navigation, render, access, browser error or overflow check failed',browserErrors:errors}); }
          finally {page.off('pageerror',onError);}
        }
      } catch (error) {logFixture('Fixture setup error: '+error.message);results.push({viewport:name,route:stage,status:'fail',reason:'Setup or authentication check failed; no credential or page data logged'});}
      finally {logFixture('Closing '+name);await ctx.close();results.push({viewport:name,blockedRequests:blocked,status:'info'});}
    }
  } finally {await browser.close();}
  const report={mode:cfg.mode,checkedAt:new Date().toISOString(),expectedChecks:cfg.mode==='production-public'?2:34,passed:results.filter(r=>r.status==='pass').length,failed:results.filter(r=>r.status==='fail').length,results};
  await fs.writeFile(path.join(output,'summary.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
  if(report.failed || report.passed!==report.expectedChecks) process.exitCode=1;
}
run().catch(()=>{console.error('QA failed before completion; verify configuration and browser installation.');process.exitCode=1;});
