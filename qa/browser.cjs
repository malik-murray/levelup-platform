const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {config, permit, expandedRoutes: legacyRoutes, designRoutes: legacyDesignRoutes} = require('./safety.cjs');
const {inspect,screens,rules} = require('../src/components/designAudit.ts');
const {fullRoutes,fullDesignRoutes,fullScreens,routeAliases}=require('./route-inventory.cjs');
const {summarizeAudit,checkDeployment,makeReport} = require('./agent-report.cjs');
const {exerciseChief}=require('./chief-flow.cjs');
const {CHECKS,exerciseCommandCenter,exerciseUnauthenticatedCommandCenter,salesInventoryExpected}=require('./command-center-flow.cjs');
const {ROUTE,allowDevelopmentPost,exerciseDevelopment} = require('./development-flow.cjs');
const {REGISTRY_ROUTES,STATES,exerciseRegistry}=require('./registry-flow.cjs');
const {settleRoute} = require('./route-settlement.cjs');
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
  const fullUx=process.env.QA_FULL_UX==='true';
  assert(!fullUx||['preview','fixture'].includes(cfg.mode),'Full UX scan is isolated only');
  const routes=fullUx?fullRoutes:legacyRoutes,designRoutes=fullUx?fullDesignRoutes:legacyDesignRoutes,screenNames=fullUx?fullScreens:screens;
  await fs.mkdir(output,{recursive:true});
  const results = [];
  const audits = [];
  const devFlow = process.env.QA_CHECK_DEVELOPMENT === 'true';
  assert(!devFlow || (cfg.mode === 'preview'&&!fullUx), 'Development flow is preview only');
  const development = [];
  const chiefFlow=process.env.QA_CHECK_CHIEF === 'true';
  assert(!chiefFlow||(cfg.mode==='preview'&&fullUx&&!devFlow),'Chief feature checks are authenticated isolated preview only');
  const chief=[];
  const commandCenterFlow=process.env.QA_CHECK_COMMAND_CENTER === 'true';
  assert(!commandCenterFlow||(cfg.mode==='preview'&&!fullUx&&!devFlow&&!chiefFlow),'Command Center checks are authenticated isolated preview only');
  const commandCenter=[];
  const inventoryExpected=salesInventoryExpected(process.env.QA_SALES_INVENTORY||'off');
  assert(inventoryExpected===null||(commandCenterFlow&&cfg.mode==='preview'),'Sales inventory is authenticated isolated preview only');
  const salesInventory=[];
  const registryState=process.env.QA_REGISTRY_STATE||'';
  assert(!registryState||(cfg.mode==='preview'&&fullUx&&STATES.includes(registryState)&&!devFlow),'Registry checks require isolated authenticated full UX');
  const registry=[];
  const expectedSha = process.env.QA_EXPECTED_SHA || null;
  if (cfg.mode === "preview") assert(/^[a-f0-9]{40}$/.test(expectedSha || ""), "Expected preview commit required");
  const logFixture = (message) => { if (cfg.mode === 'fixture') console.log(message); };
  logFixture('Launching Chromium');
  const browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE ? {executablePath:process.env.CHROMIUM_EXECUTABLE} : {})});
  try {
    for (const {name,width,height} of viewports) {
      logFixture('Starting '+name);
      const ctx = await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
      let blocked = 0;
      let closing = false;
      let routeFailures = 0;
      const pendingRoutes=new Set();
      const settle = (route, method, ...args) => settleRoute(route,method,args,()=>closing,()=>{routeFailures++;});
      let authenticatedUserId;
      let approvedPost=null;
      let stage = 'setup';
      try {
        // Use the Vercel-supported cookie flow, without putting the secret in a URL.
        if (cfg.vercel) {
          const r = await ctx.request.get(cfg.app+'/login',{headers:{'x-vercel-protection-bypass':cfg.vercel,'x-vercel-set-bypass-cookie':'true'},maxRedirects:0,timeout:30000});
          assert(r.status()<400,'Vercel preview access failed');
          await r.dispose();
        }
        const guardRoute = async route => {
          if (closing) {blocked++;return settle(route,'abort');}
          const req=route.request();
          const devPost=devFlow&&allowDevelopmentPost(cfg,req,approvedPost);
          if (!devPost&&!permit(cfg,req.url(),req.method())) {blocked++;return settle(route,'abort');}
          // Only the loopback fixture is trusted to return no redirects; let Chromium
          // use native network handling for its local test servers. Live mode retains
          // explicit redirect checking before any authenticated request can be forwarded.
          const requestUrl = new URL(req.url());
          const passwordGrant = cfg.mode !== 'production-public' && requestUrl.origin === cfg.db && requestUrl.pathname === '/auth/v1/token' && requestUrl.searchParams.get('grant_type') === 'password' && req.method() === 'POST';
          if (cfg.mode === 'fixture' && !passwordGrant) return settle(route,'continue');
          // Do not follow an untrusted redirect in the network client (including 307/308
          // redirects that could otherwise forward a password or authorization header).
          let response;
          try {
            try {
              response = await route.fetch({maxRedirects:0,timeout:30000});
              const location = response.headers().location;
              if (response.status() >= 300 && response.status() < 400 && location) {
                const next = new URL(location,req.url());
                if (next.origin !== new URL(req.url()).origin || !(devPost&&response.status()===303&&next.pathname===ROUTE ? permit(cfg,next.href,'GET') : permit(cfg,next.href,req.method())&&['GET','HEAD'].includes(req.method()))) {
                  return await settle(route,'abort');
                }
              }
              // Capture identity before fulfilling; never retry a terminal route operation.
              if (passwordGrant && response.ok()) {
                const payload = await response.json();
                authenticatedUserId = payload.user?.id;
              }
            } catch {
              return await settle(route,'abort');
            }
            return await settle(route,'fulfill',{response});
          } finally {
            if (response) await response.dispose().catch(()=>{});
          }
        };
        await ctx.route('**/*',route=>{
          const pending=guardRoute(route).catch(()=>{routeFailures++;});
          pendingRoutes.add(pending);
          pending.then(()=>pendingRoutes.delete(pending));
          return pending;
        });
        // Prevent realtime connections from bypassing the HTTP mutation guard.
        await ctx.routeWebSocket('**/*', ws => ws.close());
        const page=await ctx.newPage();
        stage='login';
        logFixture(name+' login page');
        if (cfg.mode === 'preview') await checkDeployment(ctx,cfg,expectedSha);
        if(commandCenterFlow){
          stage='command-center-unauth';
          await exerciseUnauthenticatedCommandCenter(page,cfg.app);
          commandCenter.push({viewport:name,check:'unauthenticated-tabs',status:'pass'},{viewport:name,check:'guest-isolation',status:'pass'},{viewport:name,check:'standalone-unauth',status:'pass'});
        }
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
            const canonical=fullUx?routeAliases[route]:undefined;
            if(canonical)await page.waitForURL(cfg.app+canonical,{timeout:cfg.mode==='fixture'?5000:20000});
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
            assert.equal(metrics.path.replace(/\/$/,''),canonical??route,'Unexpected redirect');
            assert(!metrics.frameworkError && metrics.textLength>30,'Empty or error page');
            assert.equal(errors,0,'Uncaught browser error');
            assert(metrics.scrollWidth<=metrics.width+1,'Horizontal overflow');
            if (cfg.screenshots) await page.screenshot({path:path.join(output,name+'-'+route.slice(1).replaceAll('/','-')+'.png'),fullPage:true,timeout:15000});
            if (designRoutes.includes(route)) {
              const audit = await page.evaluate(({source,screen}) => {
                // The trusted local function source is compiled outside the page and
                // takes a static screen name; no page content is executed as code.
                const inspectPage = new Function('return ('+source+')')();
                const {report} = inspectPage(screen);
                return {pages:report.pages, findings:report.findings.map(f=>f.rule)};
              },{source:inspect.toString(),screen:screenNames[route]});
              audits.push(summarizeAudit(name,route,audit,fullUx));
            }
            results.push({viewport:name,route,...(canonical?{renderedRoute:canonical}:{}),status:'pass',horizontalOverflow:Math.max(0,metrics.scrollWidth-metrics.width)});
          } catch (error) { logFixture('Fixture page error: '+error.message); results.push({viewport:name,route,status:'fail',reason:'Navigation, render, access, browser error or overflow check failed',browserErrors:errors}); }
          finally {page.off('pageerror',onError);}
        }
        if(registryState){
          for(const route of REGISTRY_ROUTES){
            stage='registry:'+route;
            await checkDeployment(ctx,cfg,expectedSha);
            await navigate(page,cfg,route);
            await exerciseRegistry(page,route,registryState,'QA registry synthetic stale work');
            registry.push({viewport:name,route,status:'pass'});
          }
        }
        if(chiefFlow){stage='chief-flow';await checkDeployment(ctx,cfg,expectedSha);await navigate(page,cfg,'/levelupos/chief-of-staff');await exerciseChief(page);chief.push({viewport:name,status:'pass'});}
        if(commandCenterFlow){
          stage='command-center';
          await checkDeployment(ctx,cfg,expectedSha);
          await exerciseCommandCenter(page,cfg.app,{
            stage:label=>{stage='command-center:'+label;},
            record:check=>commandCenter.push({viewport:name,check,status:'pass'}),
            inventoryExpected,
            recordInventory:channel=>salesInventory.push({viewport:name,channel,status:'pass'})
          });
        }
        if(devFlow){
          stage='development-flow';
          await checkDeployment(ctx,cfg,expectedSha);
          await navigate(page,cfg,ROUTE);
          const arm=state=>{approvedPost=state?{...state,verified:authenticatedUserId===cfg.userId,used:false}:null;return approvedPost;};
          await exerciseDevelopment(page,name,arm,{
            origin:cfg.app,
            stage:label=>{stage='development-flow:'+label;},
            record:entry=>development.push(entry)
          });
        }
        if (cfg.mode === 'preview') {stage='deployment'; await checkDeployment(ctx,cfg,expectedSha);}
      } catch (error) {logFixture('Fixture setup error: '+error.message);const salesCode=/^sales-[a-z-]+$/.test(error.message||'')?error.message:'';results.push({viewport:name,route:stage,status:'fail',reason:stage.startsWith('development-flow:')?'Development flow check failed; fixed stage only':stage.startsWith('command-center')?(salesCode?('Command Center check failed; '+salesCode):'Command Center check failed; fixed stage only'):'Setup or authentication check failed; no credential or page data logged'});}
      finally {logFixture('Closing '+name);closing=true;await ctx.close();await Promise.all([...pendingRoutes]);if(routeFailures)results.push({viewport:name,route:'request-guard',status:'fail',reason:'Unexpected route settlement error'});results.push({viewport:name,blockedRequests:blocked,status:'info'});}
    }
  } finally {await browser.close();}
  const report=makeReport(cfg.mode,expectedSha,results,audits,fullUx);
  if(chiefFlow){report.chief={expectedChecks:2,passed:chief.length,results:chief};report.complete=report.complete&&chief.length===2;}
  if(registryState){report.registry={state:registryState,expectedChecks:4,passed:registry.length,results:registry};report.complete=report.complete&&registry.length===4;}
  if(devFlow){report.development={expectedChecks:12,passed:development.length,results:development};report.complete=report.complete&&development.length===12;}
  if(commandCenterFlow){report.commandCenter={expectedChecks:CHECKS.length*2,passed:commandCenter.length,results:commandCenter};report.complete=report.complete&&commandCenter.length===CHECKS.length*2;}
  if(inventoryExpected!==null){report.salesInventory={expectedPerChannel:inventoryExpected,expectedChecks:4,passed:salesInventory.length,results:salesInventory};report.complete=report.complete&&salesInventory.length===4;}
  await fs.writeFile(path.join(output,'summary.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
  if(!report.complete) process.exitCode=1;
}
run().catch(()=>{console.error('QA failed before completion; verify configuration and browser installation.');process.exitCode=1;});
