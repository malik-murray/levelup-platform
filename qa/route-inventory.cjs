const fs=require('node:fs');
const path=require('node:path');
// The trusted runner may be deployed before the expanded application registry.
// Report unregistered routes against whichever reviewed registry is available.
const designAudit=require('../src/components/designAudit.ts');
const appScreens=designAudit.appScreens??designAudit.screens;
const appScreen=designAudit.appScreen??(p=>appScreens[p]);
function inventory(root=path.join(__dirname,'../src/app')){
  const routes=[];
  function visit(dir,segments){
    if(fs.existsSync(path.join(dir,'page.tsx'))||fs.existsSync(path.join(dir,'page.js')))routes.push('/'+segments.join('/'));
    for(const item of fs.readdirSync(dir,{withFileTypes:true})){
      if(!item.isDirectory()||item.name.startsWith('_')||item.name.startsWith('@')||item.name.startsWith('.'))continue;
      visit(path.join(dir,item.name),item.name.startsWith('(')&&item.name.endsWith(')')?segments:[...segments,item.name]);
    }
  }
  visit(root,[]);
  const all=[...new Set(routes)].sort();
  const alternate=p=>p==='/'||/^\/(auth|guest|preview|onboarding|landing|login|upgrade|coming-soon)(\/|$)/.test(p)||p==='/levelupos/preview';
  const dynamic=all.filter(p=>p.includes('['));
  const alternateRoutes=all.filter(p=>!p.includes('[')&&alternate(p));
  const staticAuthenticated=all.filter(p=>!p.includes('[')&&!alternate(p));
  // Static routes discovered from the reviewed source tree only. No user IDs,
  // URLs from page content, API routes or real detail records are visited.
  return {all,staticAuthenticated,dynamic,alternate:alternateRoutes,unregistered:staticAuthenticated.filter(p=>!appScreen(p))};
}
// Source-proven canonical alias: src/app/habit/today/page.tsx replaces the route with /habit.
const routeAliases=Object.freeze({'/habit/today':'/habit'});
const full=inventory();
const fullRoutes=Object.freeze(full.staticAuthenticated);
const fullDesignRoutes=Object.freeze(fullRoutes.filter(p=>!Object.hasOwn(routeAliases,p)));
const fullScreens=Object.fromEntries(fullRoutes.map(p=>[p,appScreens[p]??p.split('/').filter(Boolean).join(' · ')]));
module.exports={inventory,fullRoutes,fullDesignRoutes,fullScreens,routeAliases};
